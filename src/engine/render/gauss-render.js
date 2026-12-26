/*
 * gauss-render.js — WebGPU renderer for the Euclid web port.
 *
 * Runs inside a dedicated module worker (owns the GPUDevice and an OffscreenCanvas) and mirrors the
 * native euclid.c renderer: shadow -> deferred -> lighting -> main passes, the same descriptor
 * (bind group) bindings, the same per-mesh uniform layout, creation / rec* / destroy_* semantics
 * and generation counters (matrec / trec / mrec).
 *
 * The same class can also be driven directly on the main thread (loopback fallback):
 *     const r = new GaussRenderer((msg, transfer) => { ... });  r.handleMessage(msg);
 *
 * ───────────────────────────── MESSAGES  main -> renderer ─────────────────────────────
 *  neweng        {eh, canvas, shadowMapResolution, debug, pacing}      pacing: 'auto' | 'raf' | 'tick'
 *  destroy       {eh}
 *  frame         {eh, buf}              ArrayBuffer laid out as PACKET (see below); buffer is returned
 *  tick          {}                     renders one frame when pacing === 'tick'
 *  newmaterial   {eh, es, vert, frag, shadow, cullmode, scullmode}     WGSL strings, entry point "main"
 *  recmaterial   {...same}
 *  newmodel      {eh, em, vertices, uv, normals, size}                 Float32Arrays (copies), size = vertex count
 *  recmodel      {...same}
 *  newtexture    {eh, te, xsize, ysize, zsize, byteperpixel, pixels, is3d, imageformat, genmips}
 *  rectexture    {...same}
 *  newmesh       {eh, eme, es, em, te:[ids], usage}
 *  recmesh       {eh, eme, es, em, te:[ids], usage, reset}
 *  destroy_material / destroy_model / destroy_texture / destroy_mesh   {eh, id}
 *
 * ───────────────────────────── MESSAGES  renderer -> main ─────────────────────────────
 *  ready  {protocol, layout}          device is up; gauss.js checks protocol/layout against its own copy
 *  buf    {buf}                       a frame packet buffer to reuse (transferred back)
 *  stats  {eh, gpufps, gpuframetime, resizeCount, created, frames}   (<= 10 Hz, immediately on resize)
 *  log    {level, text}
 *  fatal  {text}
 *
 * ───────────────────────────── FRAME PACKET (Float32Array) ─────────────────────────────
 *  [0..15]     header (see PACKET.H_*)
 *  [16..2415]  shadow matrices (2400 floats)
 *  [2416..2815] deferred matrices (400 floats)
 *  [2816.. ]   entryCount * 59 floats: id, drawable, camrend, lub[8..63]
 *  Only meshes whose drawable / camrend / setmeshbuf values changed need an entry; the renderer keeps
 *  the last values. A newly created mesh should be sent once with its initial values.
 *
 * ───────────────────────────── BINDINGS (group 0, same numbers as native) ─────────────────────────────
 *  MAIN (usage 0):     0 mesh ubo | 1 shadow matrices[2400] | 2 deferred matrices[400] | 3 tex0 |
 *                      4 lighting colour (2d-array, 2 layers) | 5 lighting depth | 6 deferred colour (3 layers per
 *                      camera) | 7 deferred depth | 8 shadow depth | 9 sampler tex0 | 10 attachment sampler
 *                      (nearest, non-filtering) | 11+2(j-1) tex j | 12+2(j-1) sampler j
 *  LIGHTING (usage 4): 0 mesh ubo | 1 shadow m | 2 deferred m | 3 tex0 | 4 deferred colour | 5 deferred depth |
 *                      6 shadow depth | 7 sampler tex0 | 8 attachment sampler | 9+2(j-1) tex j | 10+2(j-1) sampler j
 *  DEFERRED (1, 3):    0 deferred camera matrix (mat4) | 1 mesh ubo | 2+2j tex j | 3+2j sampler j
 *  SHADOW (2, 3):      0 shadow matrix (mat4) | 1 mesh ubo                      (vertex stage only)
 *  Vertex input: one interleaved buffer, stride 56: pos(0) vec3 | uv(1) vec2 | normal(2) | tangent(3) | cotangent(4)
 *  Mesh ubo = 64 floats: [0..7] engine globals, [8..63] setmeshbuf(i) = lub[i+8]
 *    deferred/shadow meshes: resX, resY, shadowRes, totalFrames, shadowCount, renderResX, renderResY, lights
 *    main meshes:            resX, resY, shadowRes, lightattn,   shadowCount, resolutionScale, deferredCount, lights
 *    lighting meshes:        renderResX, renderResY, shadowRes, lightattn, shadowCount, resolutionScale, deferredCount, lights
 */

/* ───────────────────────────── constants ───────────────────────────── */

export const PROTOCOL = 1;   // bump together with gauss.js when the packet layout changes

export const PASS = Object.freeze({ SHADOW: 0, DEFFERED: 1, LIGHTING: 2, MAIN: 3, COUNT: 4 });

export const PACKET = Object.freeze({
    HEADER: 16,
    SHADOW_FLOATS: 2400,
    DEFF_FLOATS: 400,
    ENTRY_FLOATS: 59,
    SHADOW_OFFSET: 16,
    DEFF_OFFSET: 16 + 2400,
    ENTRY_OFFSET: 16 + 2400 + 400,
    H_SEQ: 0,
    H_RESX: 1,
    H_RESY: 2,
    H_SCALE: 3,
    H_DEFF_COUNT: 4,
    H_SHADOW_COUNT: 5,
    H_SHADOW_RES: 6,
    H_LIGHTS: 7,
    H_SHADOW_ENABLE: 8,
    H_PASS_ACTIVE: 9,          // bitmask, bit i = PASS i
    H_PASS_ACTIVE_RESIZE: 10,  // bitmask
    H_ENTRY_COUNT: 11,
});

export function packetFloats(entryCount) {
    return PACKET.ENTRY_OFFSET + entryCount * PACKET.ENTRY_FLOATS;
}

const MAX_SHADOW_MAPS = 100;
const MAX_DEFFERED = 10;
const MESH_UBO_FLOATS = 64;
const VERTEX_STRIDE = 56;
const DEPTH_FORMAT = 'depth32float';
const GBUFFER_FORMAT = 'rgba16float';
const LIGHTING_FORMAT = 'rgba16float';

const BU = { COPY_DST: 8, VERTEX: 32, UNIFORM: 64 };
const TU = { COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 };
const SS = { VERTEX: 1, FRAGMENT: 2 };
const VF = SS.VERTEX | SS.FRAGMENT;

const VERTEX_LAYOUT = {
    arrayStride: VERTEX_STRIDE,
    attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x2' },
        { shaderLocation: 2, offset: 20, format: 'float32x3' },
        { shaderLocation: 3, offset: 32, format: 'float32x3' },
        { shaderLocation: 4, offset: 44, format: 'float32x3' },
    ],
};

/* VkFormat number -> WebGPU format. bpp = bytes per texel, ch = channels, kind selects mip filtering. */
const fmt = (gpu, bpp, ch, kind, srgb = false) => ({ gpu, bpp, ch, kind, srgb });
export const VK_FORMATS = {
    9: fmt('r8unorm', 1, 1, 'u8'),
    10: fmt('r8snorm', 1, 1, 's8'),
    13: fmt('r8uint', 1, 1, 'uint'),
    14: fmt('r8sint', 1, 1, 'sint'),
    16: fmt('rg8unorm', 2, 2, 'u8'),
    37: fmt('rgba8unorm', 4, 4, 'u8'),
    38: fmt('rgba8snorm', 4, 4, 's8'),
    41: fmt('rgba8uint', 4, 4, 'uint'),
    42: fmt('rgba8sint', 4, 4, 'sint'),
    43: fmt('rgba8unorm-srgb', 4, 4, 'u8', true),
    44: fmt('bgra8unorm', 4, 4, 'u8'),
    50: fmt('bgra8unorm-srgb', 4, 4, 'u8', true),
    76: fmt('r16float', 2, 1, 'f16'),
    83: fmt('rg16float', 4, 2, 'f16'),
    97: fmt('rgba16float', 8, 4, 'f16'),
    100: fmt('r32float', 4, 1, 'f32'),
    103: fmt('rg32float', 8, 2, 'f32'),
    109: fmt('rgba32float', 16, 4, 'f32'),
};

/* ───────────────────────────── pure helpers (exported for tests) ───────────────────────────── */

/* Same maths as newmodel_real in euclid.c: flat per-triangle tangent / cotangent, uv.y flipped for the
 * tangent maths only. Output: interleaved 14 floats per vertex. A zero uv determinant gives 0 instead of
 * NaN/Inf (native would produce Inf there). */
export function buildInterleaved(vertices, uv, normals, size) {
    const tg = new Float32Array(size * 3);
    const ctg = new Float32Array(size * 3);
    for (let i = 0, u = 0; i + 8 < size * 3; i += 9, u += 6) {
        const d1x = vertices[i + 3] - vertices[i], d1y = vertices[i + 4] - vertices[i + 1], d1z = vertices[i + 5] - vertices[i + 2];
        const d2x = vertices[i + 6] - vertices[i], d2y = vertices[i + 7] - vertices[i + 1], d2z = vertices[i + 8] - vertices[i + 2];
        const u0 = uv[u], v0 = 1.0 - uv[u + 1];
        const du1 = uv[u + 2] - u0, dv1 = (1.0 - uv[u + 3]) - v0;
        const du2 = uv[u + 4] - u0, dv2 = (1.0 - uv[u + 5]) - v0;
        const det = du1 * dv2 - dv1 * du2;
        const r = det !== 0 ? 1.0 / det : 0.0;
        const tx = (d1x * dv2 - d2x * dv1) * r, ty = (d1y * dv2 - d2y * dv1) * r, tz = (d1z * dv2 - d2z * dv1) * r;
        const cx = (d2x * du1 - d1x * du2) * r, cy = (d2y * du1 - d1y * du2) * r, cz = (d2z * du1 - d1z * du2) * r;
        for (let k = 0; k < 9; k += 3) {
            tg[i + k] = tx; tg[i + k + 1] = ty; tg[i + k + 2] = tz;
            ctg[i + k] = cx; ctg[i + k + 1] = cy; ctg[i + k + 2] = cz;
        }
    }
    const out = new Float32Array(size * 14);
    for (let i = 0, v = 0, u = 0; i < size * 14; i += 14, v += 3, u += 2) {
        out[i] = vertices[v]; out[i + 1] = vertices[v + 1]; out[i + 2] = vertices[v + 2];
        out[i + 3] = uv[u]; out[i + 4] = uv[u + 1];
        out[i + 5] = normals[v]; out[i + 6] = normals[v + 1]; out[i + 7] = normals[v + 2];
        out[i + 8] = tg[v]; out[i + 9] = tg[v + 1]; out[i + 10] = tg[v + 2];
        out[i + 11] = ctg[v]; out[i + 12] = ctg[v + 1]; out[i + 13] = ctg[v + 2];
    }
    return out;
}

let HALF_TO_F32 = null;
function halfTable() {
    if (HALF_TO_F32) return HALF_TO_F32;
    HALF_TO_F32 = new Float32Array(65536);
    for (let h = 0; h < 65536; h++) {
        const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
        let v;
        if (e === 0) v = s * Math.pow(2, -14) * (m / 1024);
        else if (e === 31) v = m ? NaN : s * Infinity;
        else v = s * Math.pow(2, e - 15) * (1 + m / 1024);
        HALF_TO_F32[h] = v;
    }
    return HALF_TO_F32;
}

const _f32 = new Float32Array(1);
const _u32 = new Uint32Array(_f32.buffer);
export function floatToHalf(x) {
    _f32[0] = x;
    const v = _u32[0];
    const s = (v >>> 16) & 0x8000;
    const e8 = (v >>> 23) & 0xff;
    let m = v & 0x7fffff;
    if (e8 === 0xff) return s | 0x7c00 | (m ? 0x200 : 0);
    const e = e8 - 127 + 15;
    if (e >= 31) return s | 0x7c00;
    if (e <= 0) {
        if (e < -10) return s;
        m = (m | 0x800000) >> (1 - e);
        return s | ((m + 0x1000) >> 13);
    }
    let r = (e << 10) | (m >> 13);
    if (m & 0x1000) r++;
    return s | r;
}

let SRGB_TO_LIN = null;
function srgbTable() {
    if (SRGB_TO_LIN) return SRGB_TO_LIN;
    SRGB_TO_LIN = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
        const c = i / 255;
        SRGB_TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    return SRGB_TO_LIN;
}
function linToSrgb8(c) {
    const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.min(255, Math.max(0, Math.round(s * 255)));
}

export function typedArrayFor(kind, buffer, byteOffset, length) {
    switch (kind) {
        case 'u8': case 'uint': return new Uint8Array(buffer, byteOffset, length);
        case 's8': case 'sint': return new Int8Array(buffer, byteOffset, length);
        case 'f16': return new Uint16Array(buffer, byteOffset, length);
        default: return new Float32Array(buffer, byteOffset, length);
    }
}

/* One box-filter step. src holds `sd` slices of sw*sh texels (ch interleaved channels).
 * volume=true halves the depth too (3D texture); false filters every array layer on its own. */
export function downsample(src, kind, srgb, ch, sw, sh, sd, volume) {
    const dw = Math.max(1, sw >> 1), dh = Math.max(1, sh >> 1), dd = volume ? Math.max(1, sd >> 1) : sd;
    const dst = typedArrayFor(kind, new ArrayBuffer(dw * dh * dd * ch * src.BYTES_PER_ELEMENT), 0, dw * dh * dd * ch);
    const hl = kind === 'f16' ? halfTable() : null;
    const sl = (srgb && kind === 'u8') ? srgbTable() : null;
    const zs = volume ? 2 : 1;
    const n = 4 * zs;
    for (let z = 0; z < dd; z++) {
        const zA = volume ? Math.min(2 * z, sd - 1) : z;
        const zB = volume ? Math.min(2 * z + 1, sd - 1) : z;
        for (let y = 0; y < dh; y++) {
            const y0 = Math.min(2 * y, sh - 1), y1 = Math.min(2 * y + 1, sh - 1);
            for (let x = 0; x < dw; x++) {
                const x0 = Math.min(2 * x, sw - 1), x1 = Math.min(2 * x + 1, sw - 1);
                const o = ((z * dh + y) * dw + x) * ch;
                for (let c = 0; c < ch; c++) {
                    let sum = 0;
                    for (let zi = 0; zi < zs; zi++) {
                        const zz = zi === 0 ? zA : zB;
                        const base = zz * sw * sh;
                        const a0 = ((y0 * sw + x0) + base) * ch + c, a1 = ((y0 * sw + x1) + base) * ch + c;
                        const b0 = ((y1 * sw + x0) + base) * ch + c, b1 = ((y1 * sw + x1) + base) * ch + c;
                        if (hl) sum += hl[src[a0]] + hl[src[a1]] + hl[src[b0]] + hl[src[b1]];
                        else if (sl && c < 3) sum += sl[src[a0]] + sl[src[a1]] + sl[src[b0]] + sl[src[b1]];
                        else sum += src[a0] + src[a1] + src[b0] + src[b1];
                    }
                    const avg = sum / n;
                    if (kind === 'f16') dst[o + c] = floatToHalf(avg);
                    else if (kind === 'f32') dst[o + c] = avg;
                    else if (sl && c < 3) dst[o + c] = linToSrgb8(avg);
                    else dst[o + c] = Math.round(avg);
                }
            }
        }
    }
    return { data: dst, w: dw, h: dh, d: dd };
}

export function mipCount(xs, ys, zs, is3d, genmips) {
    if (!genmips) return 1;
    const m = is3d ? Math.max(xs, ys, zs) : Math.max(xs, ys);
    return Math.floor(Math.log2(Math.max(1, m))) + 1;
}

/* ───────────────────────────── renderer ───────────────────────────── */

export class GaussRenderer {
    constructor(post) {
        this.post = post;
        this.device = null;
        this.ready = false;
        this.backlog = [];
        this.handles = [];
        this.layoutCache = new Map();
        this.layoutIds = 0;
        this.loopRunning = false;
        this.loopMode = 'raf';
        this.lastErrorLog = 0;
        this.initPromise = this._initDevice().catch((e) => {
            this.post({ type: 'fatal', text: 'GaussRenderer init failed: ' + (e && e.message ? e.message : e) });
        });
    }

    /* ─── device ─── */

    async _initDevice() {
        if (typeof navigator === 'undefined' || !navigator.gpu) throw new Error('WebGPU not supported');
        const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!adapter) throw new Error('No appropriate GPUAdapter found');
        const requiredFeatures = [];
        if (adapter.features && adapter.features.has('float32-filterable')) requiredFeatures.push('float32-filterable');
        const requiredLimits = {};
        for (const k of ['maxTextureDimension2D', 'maxTextureDimension3D', 'maxTextureArrayLayers', 'maxBufferSize']) {
            if (adapter.limits && typeof adapter.limits[k] === 'number') requiredLimits[k] = adapter.limits[k];
        }
        this.device = await adapter.requestDevice({ requiredFeatures, requiredLimits });
        this.float32Filterable = requiredFeatures.includes('float32-filterable');
        this.canvasFormat = navigator.gpu.getPreferredCanvasFormat();
        this.device.lost.then((info) => this.post({ type: 'fatal', text: 'GPU device lost: ' + info.message }));
        if (this.device.addEventListener) {
            this.device.addEventListener('uncapturederror', (e) => this._log('error', 'WebGPU: ' + e.error.message));
        }
        this._makeDummy();
        this.ready = true;
        const q = this.backlog;
        this.backlog = [];
        for (const m of q) this._dispatch(m);
        this.post({ type: 'ready', protocol: PROTOCOL, layout: [PACKET.HEADER, PACKET.SHADOW_FLOATS, PACKET.DEFF_FLOATS, PACKET.ENTRY_FLOATS] });
    }

    _makeDummy() {
        const d = this.device;
        const tex = d.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
        d.queue.writeTexture({ texture: tex }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1, 1]);
        this.dummyTex = {
            id: -1, dummy: true, texture: tex, view: tex.createView({ dimension: '2d-array' }),
            sampler: d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' }),
            is3d: false, sampleType: 'float', samplerType: 'filtering', layoutKey: '2d-array:float:filtering', trec: 0, mips: 1,
        };
    }

    _log(level, text) {
        this.post({ type: 'log', level, text });
    }

    /* ─── message dispatch ─── */

    handleMessage(msg) {
        if (!this.ready) { this.backlog.push(msg); return; }
        this._dispatch(msg);
    }

    _dispatch(msg) {
        try {
            switch (msg.type) {
                case 'neweng': return this._neweng(msg);
                case 'destroy': return this._destroyHandle(msg.eh);
                case 'frame': return this._applyPacket(msg);
                case 'tick': return this._frameAll();
                case 'newmaterial': case 'recmaterial': return this._material(msg, msg.type === 'recmaterial');
                case 'newmodel': case 'recmodel': return this._model(msg, msg.type === 'recmodel');
                case 'newtexture': case 'rectexture': return this._texture(msg, msg.type === 'rectexture');
                case 'newmesh': case 'recmesh': return this._mesh(msg, msg.type === 'recmesh');
                case 'destroy_material': return this._destroyMaterial(msg);
                case 'destroy_model': return this._destroyModel(msg);
                case 'destroy_texture': return this._destroyTexture(msg);
                case 'destroy_mesh': return this._destroyMesh(msg);
                default: this._log('warn', 'GaussRenderer: unknown message ' + msg.type);
            }
        } catch (e) {
            this._log('error', `GaussRenderer: ${msg.type} failed: ${e && e.stack ? e.stack : e}`);
        }
    }

    /* ─── engine handle ─── */

    _neweng(msg) {
        const d = this.device;
        const eh = msg.eh;
        const canvas = msg.canvas;
        const context = canvas.getContext('webgpu');
        context.configure({ device: d, format: this.canvasFormat, alphaMode: 'opaque' });
        const shadowRes = msg.shadowMapResolution > 0 ? msg.shadowMapResolution | 0 : 1;
        const h = {
            eh, canvas, context, debug: !!msg.debug,
            materials: [], models: [], textures: [], meshes: [],
            pipeCache: new Map(),
            stage: {
                resX: 800, resY: 600, scale: 1, deffCount: 1, shadowCount: 1, shadowRes, lights: 1, shadowEnable: 1,
                passActive: [1, 1, 1, 1], passActiveOnResize: [1, 1, 1, 1],
                shadowM: new Float32Array(PACKET.SHADOW_FLOATS), deffM: new Float32Array(PACKET.DEFF_FLOATS),
            },
            live: {
                resX: 800, resY: 600, scale: 1, deffCount: 1, shadowCount: 1, shadowRes, lights: 1, shadowEnable: 1,
                passActive: [1, 1, 1, 1], passActiveOnResize: [1, 1, 1, 1],
            },
            oldx: -1, oldy: -1, oldScale: -1, oldDeffCount: -1, oldShadowRes: -1, oldShadowCount: -1,
            renderResX: 1, renderResY: 1,
            mrec: 0, lightattn: 0, totalFrames: 0, resizeCount: 0, created: 0,
            lastFrameStart: 0, gpuFrameTime: 0, cumTime: 0, cumFrames: 0, gpufps: 0, framesDone: 0,
            lastStats: 0, lastResizeSent: 0, destroyed: false,
            tx: {},
        };
        h.shbuf = [];
        h.deffbuf = [];
        for (let i = 0; i < MAX_SHADOW_MAPS; i++) h.shbuf.push(d.createBuffer({ size: 64, usage: BU.UNIFORM | BU.COPY_DST }));
        for (let i = 0; i < MAX_DEFFERED; i++) h.deffbuf.push(d.createBuffer({ size: 64, usage: BU.UNIFORM | BU.COPY_DST }));
        h.mshbuf = d.createBuffer({ size: PACKET.SHADOW_FLOATS * 4, usage: BU.UNIFORM | BU.COPY_DST });
        h.mdeffbuf = d.createBuffer({ size: PACKET.DEFF_FLOATS * 4, usage: BU.UNIFORM | BU.COPY_DST });
        h.attSampler = d.createSampler({ magFilter: 'nearest', minFilter: 'nearest', mipmapFilter: 'nearest', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
        this.handles[eh] = h;

        canvas.width = h.live.resX;
        canvas.height = h.live.resY;
        this._rebuildResolutionData(h);
        this._rebuildShadow(h);
        h.oldx = h.live.resX; h.oldy = h.live.resY;

        const pacing = msg.pacing || 'auto';
        if (pacing === 'tick') this.loopMode = 'tick';
        else if (pacing === 'raf' || typeof requestAnimationFrame === 'function') this.loopMode = 'raf';
        else this.loopMode = 'timer';
        this._startLoop();
    }

    _destroyHandle(eh) {
        const h = this.handles[eh];
        if (!h) return;
        h.destroyed = true;
        this._destroyTargets(h);
        this._destroyShadowTarget(h);
        for (const b of [...h.shbuf, ...h.deffbuf, h.mshbuf, h.mdeffbuf]) b.destroy();
        for (const m of h.meshes) if (m) m.ubuf.destroy();
        for (const m of h.models) if (m) m.vbuf.destroy();
        for (const t of h.textures) if (t) t.texture.destroy();
        try { h.context.unconfigure(); } catch (e) { /* ignore */ }
        this.handles[eh] = undefined;
    }

    /* ─── frame packet ─── */

    _applyPacket(msg) {
        const h = this.handles[msg.eh];
        const buf = msg.buf;
        if (!buf) return;
        if (!h) { this.post({ type: 'buf', buf }, [buf]); return; }
        const f = new Float32Array(buf);
        const P = PACKET;
        const s = h.stage;
        s.resX = f[P.H_RESX] | 0; s.resY = f[P.H_RESY] | 0;
        s.scale = f[P.H_SCALE];
        s.deffCount = f[P.H_DEFF_COUNT] | 0;
        s.shadowCount = f[P.H_SHADOW_COUNT] | 0;
        s.shadowRes = f[P.H_SHADOW_RES] | 0;
        s.lights = f[P.H_LIGHTS];
        s.shadowEnable = f[P.H_SHADOW_ENABLE] | 0;
        const pa = f[P.H_PASS_ACTIVE] | 0, pr = f[P.H_PASS_ACTIVE_RESIZE] | 0;
        for (let i = 0; i < PASS.COUNT; i++) {
            s.passActive[i] = (pa >> i) & 1;
            s.passActiveOnResize[i] = (pr >> i) & 1;
        }
        s.shadowM.set(f.subarray(P.SHADOW_OFFSET, P.SHADOW_OFFSET + P.SHADOW_FLOATS));
        s.deffM.set(f.subarray(P.DEFF_OFFSET, P.DEFF_OFFSET + P.DEFF_FLOATS));
        const n = f[P.H_ENTRY_COUNT] | 0;
        for (let k = 0; k < n; k++) {
            const b = P.ENTRY_OFFSET + k * P.ENTRY_FLOATS;
            const m = h.meshes[f[b] | 0];
            if (!m) continue;
            m.drawable = f[b + 1] | 0;
            m.camrend = f[b + 2] | 0;
            m.lub.set(f.subarray(b + 3, b + P.ENTRY_FLOATS), 8);
        }
        this.post({ type: 'buf', buf }, [buf]);
    }

    /* ─── render targets ─── */

    _destroyTargets(h) {
        for (const k of ['maindepth', 'deffTex', 'deffDepthTex', 'lightTex', 'lightDepthTex']) {
            if (h.tx[k]) { h.tx[k].destroy(); h.tx[k] = null; }
        }
    }

    _destroyShadowTarget(h) {
        if (h.tx.shadowTex) { h.tx.shadowTex.destroy(); h.tx.shadowTex = null; }
    }

    _clampDim(v) {
        const max = this.device.limits ? this.device.limits.maxTextureDimension2D : 8192;
        return Math.max(1, Math.min(v | 0, max));
    }

    _rebuildResolutionData(h) {
        const d = this.device, L = h.live;
        this._destroyTargets(h);
        const dc = Math.max(1, Math.min(L.deffCount, MAX_DEFFERED));
        h.renderResX = this._clampDim(Math.floor(L.resX * L.scale));
        h.renderResY = this._clampDim(Math.floor(L.resY * L.scale));
        const rw = h.renderResX, rh = h.renderResY;
        h.canvas.width = L.resX;
        h.canvas.height = L.resY;
        const RA = TU.RENDER_ATTACHMENT, TB = TU.TEXTURE_BINDING;
        h.tx.maindepth = d.createTexture({ label: 'maindepth', format: DEPTH_FORMAT, size: [L.resX, L.resY, 1], usage: RA });
        h.tx.deffTex = d.createTexture({ label: 'deffered', format: GBUFFER_FORMAT, size: [rw, rh, dc * 3], usage: RA | TB });
        h.tx.deffDepthTex = d.createTexture({ label: 'defferedDepth', format: DEPTH_FORMAT, size: [rw, rh, dc], usage: RA | TB });
        h.tx.lightTex = d.createTexture({ label: 'lighting', format: LIGHTING_FORMAT, size: [rw, rh, 2], usage: RA | TB });
        h.tx.lightDepthTex = d.createTexture({ label: 'lightingDepth', format: DEPTH_FORMAT, size: [rw, rh, 2], usage: RA | TB });
        h.maindepthView = h.tx.maindepth.createView();
        h.deffView = h.tx.deffTex.createView({ dimension: '2d-array' });
        h.deffDepthView = h.tx.deffDepthTex.createView({ dimension: '2d-array' });
        h.lightView = h.tx.lightTex.createView({ dimension: '2d-array' });
        h.lightDepthView = h.tx.lightDepthTex.createView({ dimension: '2d-array' });
        h.deffRender = [];
        h.deffDepthRender = [];
        for (let i = 0; i < dc; i++) {
            for (let j = 0; j < 3; j++) h.deffRender.push(h.tx.deffTex.createView({ dimension: '2d', baseArrayLayer: i * 3 + j, arrayLayerCount: 1 }));
            h.deffDepthRender.push(h.tx.deffDepthTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
        }
        h.lightRender = [0, 1].map((i) => h.tx.lightTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
        h.lightDepthRender = [0, 1].map((i) => h.tx.lightDepthTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
        h.oldx = L.resX; h.oldy = L.resY;
        h.oldScale = L.scale; h.oldDeffCount = L.deffCount;
        h.deffCountBuilt = dc;
        h.mrec = (h.mrec + 1) % 1000000;
        if (h.debug) this._log('info', `Euclid: resolution data rebuilt ${L.resX}x${L.resY}, render ${rw}x${rh}, deferred cameras ${dc}`);
    }

    _rebuildShadow(h) {
        const d = this.device, L = h.live;
        this._destroyShadowTarget(h);
        const res = this._clampDim(L.shadowRes);
        const cnt = Math.max(1, Math.min(L.shadowCount, MAX_SHADOW_MAPS));
        h.tx.shadowTex = d.createTexture({ label: 'shadow', format: DEPTH_FORMAT, size: [res, res, cnt], usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
        h.shadowView = h.tx.shadowTex.createView({ dimension: '2d-array' });
        h.shadowRender = [];
        for (let i = 0; i < cnt; i++) h.shadowRender.push(h.tx.shadowTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
        h.oldShadowRes = L.shadowRes;
        h.oldShadowCount = L.shadowCount;
        h.shadowCountBuilt = cnt;
        h.mrec = (h.mrec + 1) % 1000000;
    }

    /* ─── resources ─── */

    _watchModule(mod, label) {
        if (!mod || typeof mod.getCompilationInfo !== 'function') return;
        const p = mod.getCompilationInfo();
        if (!p || typeof p.then !== 'function') return;
        p.then((info) => {
            for (const m of info.messages) {
                if (m.type === 'error') this._log('error', `[${label}] ${m.lineNum}:${m.linePos} ${m.message}`);
            }
        }).catch(() => {});
    }

    _material(msg, isRec) {
        const h = this.handles[msg.eh];
        if (!h) return;
        const d = this.device;
        const cull = (c) => (c === 1 ? 'front' : c === 2 ? 'back' : 'none');
        const old = h.materials[msg.es];
        const mat = {
            id: msg.es,
            vert: d.createShaderModule({ label: `mat${msg.es}.vert`, code: msg.vert }),
            frag: d.createShaderModule({ label: `mat${msg.es}.frag`, code: msg.frag }),
            shadow: d.createShaderModule({ label: `mat${msg.es}.shadow`, code: msg.shadow }),
            cull: cull(msg.cullmode), scull: cull(msg.scullmode),
            matrec: old ? (old.matrec + 1) % 255 : 0,
        };
        this._watchModule(mat.vert, `material ${msg.es} vertex`);
        this._watchModule(mat.frag, `material ${msg.es} fragment`);
        this._watchModule(mat.shadow, `material ${msg.es} shadow`);
        h.materials[msg.es] = mat;
        if (isRec) {
            const prefix = `${msg.es}:`;
            for (const k of [...h.pipeCache.keys()]) if (k.startsWith(prefix)) h.pipeCache.delete(k);
        }
        h.created++;
    }

    _model(msg, isRec) {
        const h = this.handles[msg.eh];
        if (!h) return;
        const old = h.models[msg.em];
        if (old) old.vbuf.destroy();
        const size = msg.size | 0;
        const data = buildInterleaved(msg.vertices, msg.uv, msg.normals, size);
        const vbuf = this.device.createBuffer({ label: `model${msg.em}`, size: Math.max(16, data.byteLength), usage: BU.VERTEX | BU.COPY_DST });
        if (data.byteLength) this.device.queue.writeBuffer(vbuf, 0, data);
        h.models[msg.em] = { id: msg.em, vbuf, vertnum: size };
        h.created++;
    }

    _formatInfo(vk) {
        const f = VK_FORMATS[vk];
        if (f) return f;
        this._log('warn', `Euclid: unsupported imageformat ${vk}, falling back to rgba8unorm`);
        return VK_FORMATS[37];
    }

    _texture(msg, isRec) {
        const h = this.handles[msg.eh];
        if (!h) return;
        const d = this.device;
        const info = this._formatInfo(msg.imageformat);
        if (msg.byteperpixel && msg.byteperpixel !== info.bpp) {
            this._log('warn', `Euclid: texture ${msg.te}: byteperpixel ${msg.byteperpixel} does not match format (${info.bpp}); using the format`);
        }
        const xs = Math.max(1, msg.xsize | 0), ys = Math.max(1, msg.ysize | 0), zs = Math.max(1, msg.zsize | 0);
        const is3d = !!msg.is3d;
        const integer = info.kind === 'uint' || info.kind === 'sint';
        let genmips = !!msg.genmips;
        if (genmips && integer) {
            this._log('warn', `Euclid: texture ${msg.te}: mip generation is not supported for integer formats`);
            genmips = false;
        }
        const mips = mipCount(xs, ys, zs, is3d, genmips);
        const old = h.textures[msg.te];
        if (old) old.texture.destroy();

        const texture = d.createTexture({
            label: `tex${msg.te}`,
            dimension: is3d ? '3d' : '2d',
            size: [xs, ys, zs],
            mipLevelCount: mips,
            format: info.gpu,
            usage: TU.TEXTURE_BINDING | TU.COPY_DST,
        });

        const need = xs * ys * zs * info.bpp;
        let bytes = msg.pixels;
        if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes.buffer ? bytes.buffer : bytes, bytes.byteOffset || 0, bytes.byteLength);
        if (bytes.byteLength < need) {
            this._log('warn', `Euclid: texture ${msg.te}: pixel data is ${bytes.byteLength} bytes, expected ${need}; padding with zeros`);
            const padded = new Uint8Array(need);
            padded.set(bytes);
            bytes = padded;
        }
        // Own the memory and guarantee typed-array alignment.
        const own = bytes.byteOffset === 0 && bytes.buffer.byteLength === bytes.byteLength && bytes.byteLength === need ? bytes : bytes.slice(0, need);
        d.queue.writeTexture({ texture, mipLevel: 0 }, own, { bytesPerRow: xs * info.bpp, rowsPerImage: ys }, [xs, ys, zs]);

        if (mips > 1) {
            let cur = typedArrayFor(info.kind, own.buffer, own.byteOffset, need / (info.kind === 'f16' ? 2 : info.kind === 'f32' ? 4 : 1));
            let w = xs, hh = ys, dd = zs;
            for (let m = 1; m < mips; m++) {
                const r = downsample(cur, info.kind, info.srgb, info.ch, w, hh, dd, is3d);
                d.queue.writeTexture({ texture, mipLevel: m }, r.data, { bytesPerRow: r.w * info.bpp, rowsPerImage: r.h }, [r.w, r.h, r.d]);
                cur = r.data; w = r.w; hh = r.h; dd = r.d;
            }
        }

        const sampleType = info.kind === 'uint' ? 'uint' : info.kind === 'sint' ? 'sint'
            : (info.kind === 'f32' && !this.float32Filterable) ? 'unfilterable-float' : 'float';
        const filterable = sampleType === 'float';
        const samplerType = filterable ? 'filtering' : 'non-filtering';
        const sampler = d.createSampler(filterable ? {
            magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
            addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat',
            lodMinClamp: 0, lodMaxClamp: mips, maxAnisotropy: 16,
        } : {
            magFilter: 'nearest', minFilter: 'nearest', mipmapFilter: 'nearest',
            addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat',
            lodMinClamp: 0, lodMaxClamp: mips,
        });
        const viewDim = is3d ? '3d' : '2d-array';
        h.textures[msg.te] = {
            id: msg.te, texture, view: texture.createView({ dimension: viewDim }), sampler, is3d, sampleType, samplerType,
            layoutKey: `${viewDim}:${sampleType}:${samplerType}`,
            trec: old ? (old.trec + 1) % 255 : 0, mips,
        };
        h.created++;
    }

    _mesh(msg, isRec) {
        const h = this.handles[msg.eh];
        if (!h) return;
        if (msg.usage < 0 || msg.usage > 4) this._log('warn', `Euclid: mesh ${msg.eme}: unknown usage ${msg.usage}`);
        const old = h.meshes[msg.eme];
        let m;
        if (old && isRec) {
            m = old;
            if (msg.reset) { m.lub.fill(0); m.drawable = 1; m.camrend = -1; }
        } else {
            if (old) old.ubuf.destroy();
            m = {
                id: msg.eme, drawable: 1, camrend: -1, lub: new Float32Array(MESH_UBO_FLOATS),
                ubuf: this.device.createBuffer({ label: `mesh${msg.eme}.ubo`, size: MESH_UBO_FLOATS * 4, usage: BU.UNIFORM | BU.COPY_DST }),
            };
        }
        m.es = msg.es; m.em = msg.em; m.tex = Array.from(msg.te || []); m.usage = msg.usage | 0;
        m.pipeRev = null; m.bgRev = null; m.texs = null;
        m.bgMain = null; m.dbg = []; m.sbg = [];
        m.dpipe = m.spipe = m.pipe = null;
        h.meshes[msg.eme] = m;
        h.created++;
        this._ensureMesh(h, m);
    }

    _destroyMaterial(msg) {
        const h = this.handles[msg.eh];
        if (!h || !h.materials[msg.id]) return;
        h.materials[msg.id] = undefined;
        const prefix = `${msg.id}:`;
        for (const k of [...h.pipeCache.keys()]) if (k.startsWith(prefix)) h.pipeCache.delete(k);
    }

    _destroyModel(msg) {
        const h = this.handles[msg.eh];
        if (!h || !h.models[msg.id]) return;
        h.models[msg.id].vbuf.destroy();
        h.models[msg.id] = undefined;
    }

    _destroyTexture(msg) {
        const h = this.handles[msg.eh];
        if (!h || !h.textures[msg.id]) return;
        h.textures[msg.id].texture.destroy();
        h.textures[msg.id] = undefined;
    }

    _destroyMesh(msg) {
        const h = this.handles[msg.eh];
        if (!h || !h.meshes[msg.id]) return;
        h.meshes[msg.id].ubuf.destroy();
        h.meshes[msg.id] = undefined;
    }

    /* ─── layouts / pipelines / bind groups ─── */

    _layout(kind, texs) {
        const key = `${kind}|${kind === 'shadow' ? '' : texs.map((t) => t.layoutKey).join(',')}`;
        let e = this.layoutCache.get(key);
        if (e) return e;
        const d = this.device;
        const ubo = (binding, vis = VF) => ({ binding, visibility: vis, buffer: { type: 'uniform' } });
        const tex = (binding, t) => ({ binding, visibility: VF, texture: { sampleType: t.sampleType, viewDimension: t.is3d ? '3d' : '2d-array' } });
        const smp = (binding, t) => ({ binding, visibility: VF, sampler: { type: t.samplerType } });
        const att = (binding, sampleType) => ({ binding, visibility: VF, texture: { sampleType, viewDimension: '2d-array' } });
        const attSampler = (binding) => ({ binding, visibility: VF, sampler: { type: 'non-filtering' } });
        let entries;
        if (kind === 'main') {
            entries = [ubo(0), ubo(1), ubo(2), tex(3, texs[0]), att(4, 'float'), att(5, 'depth'), att(6, 'float'), att(7, 'depth'), att(8, 'depth'), smp(9, texs[0]), attSampler(10)];
            for (let j = 1; j < texs.length; j++) { entries.push(tex(11 + 2 * (j - 1), texs[j])); entries.push(smp(12 + 2 * (j - 1), texs[j])); }
        } else if (kind === 'lighting') {
            entries = [ubo(0), ubo(1), ubo(2), tex(3, texs[0]), att(4, 'float'), att(5, 'depth'), att(6, 'depth'), smp(7, texs[0]), attSampler(8)];
            for (let j = 1; j < texs.length; j++) { entries.push(tex(9 + 2 * (j - 1), texs[j])); entries.push(smp(10 + 2 * (j - 1), texs[j])); }
        } else if (kind === 'deferred') {
            entries = [ubo(0), ubo(1)];
            for (let j = 0; j < texs.length; j++) { entries.push(tex(2 + 2 * j, texs[j])); entries.push(smp(3 + 2 * j, texs[j])); }
        } else {
            entries = [ubo(0, SS.VERTEX), ubo(1, SS.VERTEX)];
        }
        const bgl = d.createBindGroupLayout({ label: `${kind}Layout`, entries });
        e = { id: ++this.layoutIds, bgl, pl: d.createPipelineLayout({ bindGroupLayouts: [bgl] }) };
        this.layoutCache.set(key, e);
        return e;
    }

    _pipeline(h, kind, mat, layout) {
        const key = `${mat.id}:${mat.matrec}:${kind}:${layout.id}`;
        let p = h.pipeCache.get(key);
        if (p) return p;
        const d = this.device;
        const depth = { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less-equal' };
        const vbuf = [VERTEX_LAYOUT];
        if (kind === 'shadow') {
            p = d.createRenderPipeline({
                label: `m${mat.id}.shadow`, layout: layout.pl,
                vertex: { module: mat.shadow, entryPoint: 'main', buffers: vbuf },
                depthStencil: depth, primitive: { topology: 'triangle-list', cullMode: mat.scull },
            });
        } else {
            const targets = kind === 'main' ? [{ format: this.canvasFormat }]
                : kind === 'lighting' ? [{ format: LIGHTING_FORMAT }]
                : [{ format: GBUFFER_FORMAT }, { format: GBUFFER_FORMAT }, { format: GBUFFER_FORMAT }];
            p = d.createRenderPipeline({
                label: `m${mat.id}.${kind}`, layout: layout.pl,
                vertex: { module: mat.vert, entryPoint: 'main', buffers: vbuf },
                fragment: { module: mat.frag, entryPoint: 'main', targets },
                depthStencil: depth, primitive: { topology: 'triangle-list', cullMode: mat.cull },
            });
        }
        h.pipeCache.set(key, p);
        return p;
    }

    /* Make sure layouts / pipelines / bind groups of a mesh are current. Returns false if a dependency
     * (material or model) has not arrived yet. */
    _ensureMesh(h, m) {
        const mat = h.materials[m.es];
        if (!mat || !h.models[m.em]) return false;
        const texs = m.tex.length ? m.tex.map((id) => h.textures[id] || this.dummyTex) : [this.dummyTex];
        m.texs = texs;
        const layoutKey = texs.map((t) => t.layoutKey).join(',');
        const pipeRev = `${mat.matrec}|${layoutKey}`;
        if (m.pipeRev !== pipeRev) {
            m.pipeRev = pipeRev;
            m.bgRev = null;
            m.pipe = m.dpipe = m.spipe = null;
            if (m.usage === 0) { m.layout = this._layout('main', texs); m.pipe = this._pipeline(h, 'main', mat, m.layout); }
            else if (m.usage === 4) { m.layout = this._layout('lighting', texs); m.pipe = this._pipeline(h, 'lighting', mat, m.layout); }
            else {
                if (m.usage === 1 || m.usage === 3) { m.dlayout = this._layout('deferred', texs); m.dpipe = this._pipeline(h, 'deferred', mat, m.dlayout); }
                if (m.usage === 2 || m.usage === 3) { m.slayout = this._layout('shadow', texs); m.spipe = this._pipeline(h, 'shadow', mat, m.slayout); }
            }
        }
        const targets = m.usage === 0 || m.usage === 4;
        const bgRev = texs.map((t) => `${t.id}.${t.trec}`).join(',') + '|' + (targets ? h.mrec : 0);
        if (m.bgRev !== bgRev) {
            m.bgRev = bgRev;
            m.bgMain = null; m.dbg = []; m.sbg = [];
        }
        return true;
    }

    _texEntries(texs, from, imageBinding, samplerBinding) {
        const out = [];
        for (let j = from; j < texs.length; j++) {
            out.push({ binding: imageBinding(j), resource: texs[j].view });
            out.push({ binding: samplerBinding(j), resource: texs[j].sampler });
        }
        return out;
    }

    _bindMain(h, m) {
        if (m.bgMain) return m.bgMain;
        const t = m.texs;
        const entries = [
            { binding: 0, resource: { buffer: m.ubuf } },
            { binding: 1, resource: { buffer: h.mshbuf } },
            { binding: 2, resource: { buffer: h.mdeffbuf } },
            { binding: 3, resource: t[0].view },
            { binding: 4, resource: h.lightView },
            { binding: 5, resource: h.lightDepthView },
            { binding: 6, resource: h.deffView },
            { binding: 7, resource: h.deffDepthView },
            { binding: 8, resource: h.shadowView },
            { binding: 9, resource: t[0].sampler },
            { binding: 10, resource: h.attSampler },
            ...this._texEntries(t, 1, (j) => 11 + 2 * (j - 1), (j) => 12 + 2 * (j - 1)),
        ];
        m.bgMain = this.device.createBindGroup({ label: `mesh${m.id}.main`, layout: m.layout.bgl, entries });
        return m.bgMain;
    }

    _bindLighting(h, m) {
        if (m.bgMain) return m.bgMain;
        const t = m.texs;
        const entries = [
            { binding: 0, resource: { buffer: m.ubuf } },
            { binding: 1, resource: { buffer: h.mshbuf } },
            { binding: 2, resource: { buffer: h.mdeffbuf } },
            { binding: 3, resource: t[0].view },
            { binding: 4, resource: h.deffView },
            { binding: 5, resource: h.deffDepthView },
            { binding: 6, resource: h.shadowView },
            { binding: 7, resource: t[0].sampler },
            { binding: 8, resource: h.attSampler },
            ...this._texEntries(t, 1, (j) => 9 + 2 * (j - 1), (j) => 10 + 2 * (j - 1)),
        ];
        m.bgMain = this.device.createBindGroup({ label: `mesh${m.id}.lighting`, layout: m.layout.bgl, entries });
        return m.bgMain;
    }

    _bindDeferred(h, m, i) {
        let bg = m.dbg[i];
        if (bg) return bg;
        const entries = [
            { binding: 0, resource: { buffer: h.deffbuf[i] } },
            { binding: 1, resource: { buffer: m.ubuf } },
            ...this._texEntries(m.texs, 0, (j) => 2 + 2 * j, (j) => 3 + 2 * j),
        ];
        bg = m.dbg[i] = this.device.createBindGroup({ label: `mesh${m.id}.deff${i}`, layout: m.dlayout.bgl, entries });
        return bg;
    }

    _bindShadow(h, m, i) {
        let bg = m.sbg[i];
        if (bg) return bg;
        bg = m.sbg[i] = this.device.createBindGroup({
            label: `mesh${m.id}.sh${i}`, layout: m.slayout.bgl,
            entries: [{ binding: 0, resource: { buffer: h.shbuf[i] } }, { binding: 1, resource: { buffer: m.ubuf } }],
        });
        return bg;
    }

    /* ─── frame loop ─── */

    _startLoop() {
        if (this.loopRunning || this.loopMode === 'tick') return;
        this.loopRunning = true;
        const step = () => {
            if (!this.loopRunning) return;
            this._frameAll();
            if (this.loopMode === 'raf') requestAnimationFrame(step);
            else setTimeout(step, 16);
        };
        if (this.loopMode === 'raf') requestAnimationFrame(step); else setTimeout(step, 16);
    }

    stop() { this.loopRunning = false; }

    _frameAll() {
        for (const h of this.handles) {
            if (!h || h.destroyed) continue;
            try {
                this.renderFrame(h);
            } catch (e) {
                const now = performance.now();
                if (now - this.lastErrorLog > 1000) {
                    this.lastErrorLog = now;
                    this._log('error', `Euclid: render frame failed: ${e && e.stack ? e.stack : e}`);
                }
            }
        }
    }

    _notifyResize(h) {
        h.resizeCount++;
        for (let i = 0; i < PASS.COUNT; i++) if (h.live.passActiveOnResize[i]) h.live.passActive[i] = 1;
    }

    _startrender(h) {
        const S = h.stage, L = h.live;
        for (let i = 0; i < PASS.COUNT; i++) { L.passActive[i] = S.passActive[i]; L.passActiveOnResize[i] = S.passActiveOnResize[i]; }
        L.resX = S.resX; L.resY = S.resY;
        if (L.resX <= 0) { L.resX = 1; S.resX = 1; }
        if (L.resY <= 0) { L.resY = 1; S.resY = 1; }
        L.deffCount = S.deffCount < 1 ? 1 : Math.min(S.deffCount, MAX_DEFFERED);
        L.scale = S.scale > 0 ? S.scale : 1;
        L.shadowRes = S.shadowRes; L.shadowCount = Math.min(S.shadowCount, MAX_SHADOW_MAPS);
        L.lights = S.lights; L.shadowEnable = S.shadowEnable;
        h.totalFrames++;

        const resized = h.oldx !== L.resX || h.oldy !== L.resY;
        if (resized || L.scale !== h.oldScale || L.deffCount !== h.oldDeffCount) this._rebuildResolutionData(h);
        if (resized) this._notifyResize(h);
        if (L.shadowRes < 1 || L.shadowCount < 1) {
            L.shadowRes = 1; L.shadowCount = 1; S.shadowRes = 1; S.shadowCount = 1;
        }
        if (L.shadowRes !== h.oldShadowRes || L.shadowCount !== h.oldShadowCount) this._rebuildShadow(h);
    }

    _uploadMatrices(h) {
        const q = this.device.queue, S = h.stage, L = h.live;
        q.writeBuffer(h.mshbuf, 0, S.shadowM);
        q.writeBuffer(h.mdeffbuf, 0, S.deffM);
        const sc = Math.min(L.shadowCount, MAX_SHADOW_MAPS), dc = Math.min(L.deffCount, MAX_DEFFERED);
        for (let i = 0; i < sc; i++) q.writeBuffer(h.shbuf[i], 0, S.shadowM, i * 16, 16);
        for (let i = 0; i < dc; i++) q.writeBuffer(h.deffbuf[i], 0, S.deffM, i * 16, 16);
    }

    _shadowEligible(h, m) {
        return h.live.shadowEnable && (m.drawable === 1 || m.drawable === 2) && (m.usage === 2 || m.usage === 3);
    }
    _deferredEligible(m) {
        return (m.drawable === 1 || m.drawable === 3) && (m.usage === 1 || m.usage === 3);
    }

    _uploadMeshUniforms(h, act) {
        const q = this.device.queue, L = h.live;
        for (let i = 0; i < h.meshes.length; i++) {
            const m = h.meshes[i];
            if (!m) continue;
            const u = m.lub;
            if (m.usage === 0) {
                if (!act[PASS.MAIN] || m.drawable !== 1) continue;
                u[0] = L.resX; u[1] = L.resY; u[2] = L.shadowRes; u[3] = h.lightattn;
                u[4] = L.shadowCount; u[5] = L.scale; u[6] = L.deffCount; u[7] = L.lights;
            } else if (m.usage === 4) {
                if (!act[PASS.LIGHTING] || m.drawable !== 1) continue;
                u[0] = h.renderResX; u[1] = h.renderResY; u[2] = L.shadowRes; u[3] = h.lightattn;
                u[4] = L.shadowCount; u[5] = L.scale; u[6] = L.deffCount; u[7] = L.lights;
            } else {
                const s = act[PASS.SHADOW] && this._shadowEligible(h, m);
                const df = act[PASS.DEFFERED] && this._deferredEligible(m);
                if (!s && !df) continue;
                u[0] = L.resX; u[1] = L.resY; u[2] = L.shadowRes; u[3] = h.totalFrames;
                u[4] = L.shadowCount; u[5] = h.renderResX; u[6] = h.renderResY; u[7] = L.lights;
            }
            q.writeBuffer(m.ubuf, 0, u);
        }
    }

    renderFrame(h) {
        const t0 = performance.now();
        this._startrender(h);
        const L = h.live, d = this.device;
        const act = L.passActive;
        this._uploadMatrices(h);
        if (act[PASS.LIGHTING]) h.lightattn = (h.lightattn + 1) % 2;
        this._uploadMeshUniforms(h, act);

        const cbs = [];
        if (act[PASS.SHADOW] && L.shadowEnable) cbs.push(this._shadowPass(h));
        if (act[PASS.DEFFERED]) cbs.push(this._deferredPass(h));
        if (act[PASS.LIGHTING]) cbs.push(this._lightingPass(h));
        if (act[PASS.MAIN]) cbs.push(this._mainPass(h));
        d.queue.submit(cbs);

        // frame statistics (frame-to-frame interval, like the native render-thread timer)
        const now = t0;
        if (h.lastFrameStart) {
            h.gpuFrameTime = (now - h.lastFrameStart) / 1000;
            h.cumTime += h.gpuFrameTime;
            h.cumFrames++;
            if (h.cumTime >= 1) { h.gpufps = h.cumFrames; h.cumTime = 0; h.cumFrames = 0; }
        }
        h.lastFrameStart = now;
        h.framesDone++;
        if (now - h.lastStats > 100 || h.resizeCount !== h.lastResizeSent) {
            h.lastStats = now;
            h.lastResizeSent = h.resizeCount;
            this.post({ type: 'stats', eh: h.eh, gpufps: h.gpufps, gpuframetime: h.gpuFrameTime, resizeCount: h.resizeCount, created: h.created, frames: h.framesDone });
        }
    }

    _setVertex(pass, model) {
        pass.setVertexBuffer(0, model.vbuf);
        pass.draw(model.vertnum);
    }

    _shadowPass(h) {
        const enc = this.device.createCommandEncoder({ label: 'shadow' });
        const n = Math.min(h.live.shadowCount, h.shadowCountBuilt);
        for (let i = 0; i < n; i++) {
            const pass = enc.beginRenderPass({
                colorAttachments: [],
                depthStencilAttachment: { view: h.shadowRender[i], depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
            });
            for (let j = 0; j < h.meshes.length; j++) {
                const m = h.meshes[j];
                if (!m || !this._shadowEligible(h, m) || !this._ensureMesh(h, m)) continue;
                pass.setPipeline(m.spipe);
                pass.setBindGroup(0, this._bindShadow(h, m, i));
                this._setVertex(pass, h.models[m.em]);
            }
            pass.end();
        }
        return enc.finish();
    }

    _deferredPass(h) {
        const enc = this.device.createCommandEncoder({ label: 'deferred' });
        const n = Math.min(h.live.deffCount, h.deffCountBuilt);
        const clear = { r: 0, g: 0, b: 0, a: 1 };
        for (let i = 0; i < n; i++) {
            const pass = enc.beginRenderPass({
                colorAttachments: [0, 1, 2].map((j) => ({ view: h.deffRender[i * 3 + j], loadOp: 'clear', clearValue: clear, storeOp: 'store' })),
                depthStencilAttachment: { view: h.deffDepthRender[i], depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
            });
            for (let j = 0; j < h.meshes.length; j++) {
                const m = h.meshes[j];
                if (!m || !this._deferredEligible(m)) continue;
                const c = m.camrend;
                if (!(c === -1 || c === i || (c >= 10 && c - 10 !== i))) continue;
                if (!this._ensureMesh(h, m)) continue;
                pass.setPipeline(m.dpipe);
                pass.setBindGroup(0, this._bindDeferred(h, m, i));
                this._setVertex(pass, h.models[m.em]);
            }
            pass.end();
        }
        return enc.finish();
    }

    _lightingPass(h) {
        const enc = this.device.createCommandEncoder({ label: 'lighting' });
        const pass = enc.beginRenderPass({
            colorAttachments: [{ view: h.lightRender[h.lightattn], loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }],
            depthStencilAttachment: { view: h.lightDepthRender[h.lightattn], depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        for (let j = 0; j < h.meshes.length; j++) {
            const m = h.meshes[j];
            if (!m || m.usage !== 4 || m.drawable !== 1 || !this._ensureMesh(h, m)) continue;
            pass.setPipeline(m.pipe);
            pass.setBindGroup(0, this._bindLighting(h, m));
            this._setVertex(pass, h.models[m.em]);
        }
        pass.end();
        return enc.finish();
    }

    _mainPass(h) {
        const enc = this.device.createCommandEncoder({ label: 'main' });
        const pass = enc.beginRenderPass({
            colorAttachments: [{ view: h.context.getCurrentTexture().createView(), loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }],
            depthStencilAttachment: { view: h.maindepthView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        for (let j = 0; j < h.meshes.length; j++) {
            const m = h.meshes[j];
            if (!m || m.usage !== 0 || m.drawable !== 1 || !this._ensureMesh(h, m)) continue;
            pass.setPipeline(m.pipe);
            pass.setBindGroup(0, this._bindMain(h, m));
            this._setVertex(pass, h.models[m.em]);
        }
        pass.end();
        return enc.finish();
    }
}

/* ───────────────────────────── worker bootstrap ───────────────────────────── */

const IS_WORKER = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope;
if (IS_WORKER) {
    const renderer = new GaussRenderer((msg, transfer) => self.postMessage(msg, transfer || []));
    self.onmessage = (e) => renderer.handleMessage(e.data);
}
