/*
 * gauss.js — main-thread interface layer of the Euclid web port.
 *
 * Exposes the same functions as the native euclid.c (same names, same argument order, same units) and forwards
 * the work to gauss-render.js, which owns the GPU. By default the renderer lives in a module worker with an
 * OffscreenCanvas; if that is not available it runs on the main thread behind the same message interface.
 *
 *   Rust / game logic ──► gauss.js (staging, input, resource-id reservation)
 *                              │  frame packet once per loopcont(), creation messages immediately
 *                              ▼
 *                         gauss-render.js (worker): passes, pipelines, textures, free-running render loop
 *
 * Frame boundary: loopcont(eh) — call it once per logic frame, like native. renderloop(func) still drives the
 * logic frame from requestAnimationFrame because a browser cannot block in a `while(loopcont())` loop.
 * rn(eh) is kept as an alias of loopcont(eh) for older Rust bindings.
 *
 * Differences from native that cannot be avoided:
 *  - shaders are WGSL strings, not SPIR-V words (size arguments are accepted and ignored);
 *  - neweng takes a canvas id first: neweng(canvasid, shadowMapResolution, debug);
 *    the native form neweng(shadowMapResolution, debug, debug_only_init) is accepted too and uses
 *    gauss_configure({canvasId}) (default "render");
 *  - the canvas must be sized with CSS (its pixel size follows its CSS size × config.dpr), must not have a
 *    context yet, and is handed to the worker (transferControlToOffscreen);
 *  - setresolution / swapFIFO / swapImediate are no-ops, loopcont always returns 1.
 *
 * Older web bindings are still understood where the argument list is unambiguous (no `eh` on the legacy
 * newmaterial / newmodel / newtexture / setrendercamera / setmeshbuf / setdrawable forms; they use handle 0).
 */

/* gauss.js is deliberately self-contained: wasm-bindgen's `#[wasm_bindgen(module = "...")]` copies ONLY this one
 * file into the build output, so it must not import its siblings. gauss-render.js is therefore a plain static asset
 * that is loaded by URL (as a module worker, or via dynamic import for the main-thread fallback). Its location is set
 * with gauss_configure({ workerUrl }) — a path or URL relative to the page, e.g. "/gauss-render.js".
 * The packet layout below must match gauss-render.js; the renderer reports its layout in its `ready` message and
 * a mismatch (for example a stale cached copy) is reported as an error. */
const PROTOCOL = 1;
const PASS = Object.freeze({ SHADOW: 0, DEFFERED: 1, LIGHTING: 2, MAIN: 3, COUNT: 4 });
const PACKET = Object.freeze({
    HEADER: 16, SHADOW_FLOATS: 2400, DEFF_FLOATS: 400, ENTRY_FLOATS: 59,
    SHADOW_OFFSET: 16, DEFF_OFFSET: 16 + 2400, ENTRY_OFFSET: 16 + 2400 + 400,
    H_SEQ: 0, H_RESX: 1, H_RESY: 2, H_SCALE: 3, H_DEFF_COUNT: 4, H_SHADOW_COUNT: 5, H_SHADOW_RES: 6, H_LIGHTS: 7,
    H_SHADOW_ENABLE: 8, H_PASS_ACTIVE: 9, H_PASS_ACTIVE_RESIZE: 10, H_ENTRY_COUNT: 11,
});
const packetFloats = (entryCount) => PACKET.ENTRY_OFFSET + entryCount * PACKET.ENTRY_FLOATS;

/* ───────────────────────────── configuration ───────────────────────────── */

const config = {
    transport: 'auto',          // 'auto' | 'worker' | 'main'
    pacing: 'auto',             // renderer pacing: 'auto' | 'raf' | 'tick'
    dpr: 1,                     // canvas pixels per CSS pixel; number, or 'device' for window.devicePixelRatio
    canvasId: 'render',         // used by the native-style neweng(shadowMapResolution, debug, ...)
    workerUrl: 'gauss-render.js',   // resolved against this file's URL unless absolute; see gauss_configure
};

/* Must be called before the first neweng() to have any effect on transport / pacing. */
export function gauss_configure(opts) {   // { transport, pacing, dpr, canvasId, workerUrl }
    Object.assign(config, opts || {});
}

const resolveWorkerUrl = () => new URL(String(config.workerUrl), import.meta.url).href;

const MAX_HANDLES = 100;
const MAX_INFLIGHT = 4;
const MESH_USER_FLOATS = PACKET.ENTRY_FLOATS - 3;   // lub[8..63]

/* ───────────────────────────── small helpers ───────────────────────────── */

function bytesOf(p) {
    if (p instanceof Uint8Array) return p;
    if (ArrayBuffer.isView(p)) return new Uint8Array(p.buffer, p.byteOffset, p.byteLength);
    if (p instanceof ArrayBuffer) return new Uint8Array(p);
    return new Uint8Array(0);
}
const copyBytes = (p) => bytesOf(p).slice();                       // own buffer (the source may be wasm memory)
const copyF32 = (a) => (a instanceof Float32Array ? a.slice() : Float32Array.from(a || []));

function texList(te, tn) {
    if (te == null) return [];
    if (typeof te === 'number') return [te];
    const arr = Array.from(te);
    const n = (typeof tn === 'number' && tn <= arr.length) ? tn : arr.length;
    return arr.slice(0, n);
}

/* ───────────────────────────── transport to the renderer ───────────────────────────── */

let transport = null;            // { kind: 'worker' | 'main', send(msg, transfer) }
let transportInit = null;
let worker = null;
let renderer = null;
let readyResolve;
let readyPromise = new Promise((r) => { readyResolve = r; });
const outbox = [];               // messages (or thunks producing them) queued until the transport exists
const freeBufs = [];
let inflight = 0;

function send(msg, transfer) {
    if (transport) transport.send(msg, transfer);
    else outbox.push([msg, transfer]);
}

function sendLazy(thunk) {
    if (transport) { const [m, t] = thunk(); transport.send(m, t); }
    else outbox.push(thunk);
}

async function canUseWorker() {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;
    if (typeof HTMLCanvasElement === 'undefined' || !HTMLCanvasElement.prototype.transferControlToOffscreen) return false;
    if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return false;
    return new Promise((resolve) => {
        let url = null, w = null;
        const done = (v) => { clearTimeout(timer); try { if (w) w.terminate(); if (url) URL.revokeObjectURL(url); } catch (e) { /* ignore */ } resolve(v); };
        const timer = setTimeout(() => done(false), 3000);
        try {
            url = URL.createObjectURL(new Blob(['postMessage(!!(typeof OffscreenCanvas!=="undefined"&&self.navigator&&self.navigator.gpu))'], { type: 'text/javascript' }));
            w = new Worker(url);
            w.onmessage = (e) => done(!!e.data);
            w.onerror = () => done(false);
        } catch (e) { done(false); }
    });
}

function startTransport() {
    if (transportInit) return;
    transportInit = (async () => {
        let mode = config.transport;
        if (mode === 'auto') mode = (await canUseWorker()) ? 'worker' : 'main';
        if (mode === 'worker') {
            try {
                worker = new Worker(resolveWorkerUrl(), { type: 'module' });
                worker.onmessage = (e) => onRendererMessage(e.data);
                worker.onerror = (e) => console.error('[gauss] render worker error:', e.message || e);
                transport = { kind: 'worker', send: (m, t) => worker.postMessage(m, t || []) };
            } catch (e) {
                console.warn('[gauss] module worker unavailable, rendering on the main thread:', e);
                mode = 'main';
            }
        }
        if (mode === 'main') {
            const mod = await import(/* webpackIgnore: true */ /* @vite-ignore */ resolveWorkerUrl());
            renderer = new mod.GaussRenderer((m) => onRendererMessage(m));
            transport = { kind: 'main', send: (m) => renderer.handleMessage(m) };
        }
        for (const item of outbox.splice(0)) {
            const [m, t] = typeof item === 'function' ? item() : item;
            transport.send(m, t);
        }
        if (config.pacing === 'tick') {
            const tick = () => { if (transport) { transport.send({ type: 'tick' }); requestAnimationFrame(tick); } };
            requestAnimationFrame(tick);
        }
    })().catch((e) => console.error('[gauss] transport init failed:', e));
}

function shutdownTransport() {
    if (worker) { worker.terminate(); worker = null; }
    if (renderer) { renderer.stop(); renderer = null; }
    transport = null; transportInit = null;
    outbox.length = 0; freeBufs.length = 0; inflight = 0;
    readyPromise = new Promise((r) => { readyResolve = r; });
}

function onRendererMessage(m) {
    switch (m.type) {
        case 'buf':
            inflight = Math.max(0, inflight - 1);
            if (freeBufs.length < 6) freeBufs.push(m.buf);
            break;
        case 'stats': {
            const h = handles[m.eh];
            if (h) h.stats = m;
            break;
        }
        case 'ready': {
            const L = m.layout || [];
            const ok = m.protocol === PROTOCOL && L[0] === PACKET.HEADER && L[1] === PACKET.SHADOW_FLOATS && L[2] === PACKET.DEFF_FLOATS && L[3] === PACKET.ENTRY_FLOATS;
            if (!ok) {
                const text = `gauss.js (protocol ${PROTOCOL}) and gauss-render.js (protocol ${m.protocol}) do not match - clear the cache or redeploy both files together`;
                console.error('[gauss]', text);
                if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('gauss-fatal', { detail: text }));
            }
            readyResolve();
            break;
        }
        case 'log': {
            const fn = m.level === 'error' ? console.error : m.level === 'warn' ? console.warn : console.log;
            fn('[gauss-render]', m.text);
            break;
        }
        case 'fatal':
            console.error('[gauss-render] FATAL:', m.text);
            if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('gauss-fatal', { detail: m.text }));
            break;
        default: break;
    }
}

/* Resolves when the GPU device is up. Optional: resources and frames sent earlier are queued. */
export function gauss_ready() { return readyPromise; }

/* ───────────────────────────── handles ───────────────────────────── */

const handles = [];
const H = (eh) => {
    const h = handles[eh];
    if (!h) console.warn(`[gauss] invalid engine handle ${eh}`);
    return h;
};

function makeHandle(eh, canvas, shadowRes) {
    return {
        eh, canvas,
        stage: {
            resX: 1, resY: 1, scale: 1, deffCount: 1, shadowCount: 1, shadowRes, lights: 1, shadowEnable: 1,
            passActive: [1, 1, 1, 1], passActiveOnResize: [1, 1, 1, 1],
            shadowM: new Float32Array(PACKET.SHADOW_FLOATS), deffM: new Float32Array(PACKET.DEFF_FLOATS),
        },
        ids: { material: 0, model: 0, texture: 0, mesh: 0 },
        meshes: [],
        dirty: new Set(),
        seq: 0,
        frametime: 0, lasttime: performance.now(),
        stats: { gpufps: 0, gpuframetime: 0, resizeCount: 0 },
    };
}

function measure(h) {
    const k = config.dpr === 'device' ? (typeof window !== 'undefined' && window.devicePixelRatio) || 1 : config.dpr;
    h.stage.resX = Math.max(1, Math.round(h.canvas.offsetWidth * k));
    h.stage.resY = Math.max(1, Math.round(h.canvas.offsetHeight * k));
}

function takeBuf(bytes) {
    for (let i = 0; i < freeBufs.length; i++) {
        if (freeBufs[i].byteLength >= bytes) return freeBufs.splice(i, 1)[0];
    }
    return new ArrayBuffer(Math.max(bytes, packetFloats(64) * 4));      // headroom so the buffer is reusable
}

/* Build and send one frame packet. If the renderer is behind (no free packet slot) nothing is lost: all state
 * stays staged and the dirty mesh list keeps growing until a packet can be sent. */
function flush(h) {
    if (!transport || inflight >= MAX_INFLIGHT) return;
    const S = h.stage;
    const n = h.dirty.size;
    const buf = takeBuf(packetFloats(n) * 4);
    const f = new Float32Array(buf);
    f[PACKET.H_SEQ] = ++h.seq;
    f[PACKET.H_RESX] = S.resX; f[PACKET.H_RESY] = S.resY; f[PACKET.H_SCALE] = S.scale;
    f[PACKET.H_DEFF_COUNT] = S.deffCount; f[PACKET.H_SHADOW_COUNT] = S.shadowCount; f[PACKET.H_SHADOW_RES] = S.shadowRes;
    f[PACKET.H_LIGHTS] = S.lights; f[PACKET.H_SHADOW_ENABLE] = S.shadowEnable;
    let pa = 0, pr = 0;
    for (let i = 0; i < PASS.COUNT; i++) { pa |= S.passActive[i] << i; pr |= S.passActiveOnResize[i] << i; }
    f[PACKET.H_PASS_ACTIVE] = pa; f[PACKET.H_PASS_ACTIVE_RESIZE] = pr;
    f[PACKET.H_ENTRY_COUNT] = n;
    f.set(S.shadowM, PACKET.SHADOW_OFFSET);
    f.set(S.deffM, PACKET.DEFF_OFFSET);
    let k = 0;
    for (const id of h.dirty) {
        const m = h.meshes[id];
        const b = PACKET.ENTRY_OFFSET + k * PACKET.ENTRY_FLOATS;
        f[b] = id;
        f[b + 1] = m ? m.drawable : 0;
        f[b + 2] = m ? m.camrend : -1;
        if (m) f.set(m.lub, b + 3); else f.fill(0, b + 3, b + PACKET.ENTRY_FLOATS);
        k++;
    }
    h.dirty.clear();
    inflight++;
    send({ type: 'frame', eh: h.eh, buf }, [buf]);
}

/* ───────────────────────────── engine lifetime ───────────────────────────── */

/* neweng(canvasid, shadowMapResolution = 1000, debug = 0)   — web form
 * neweng(shadowMapResolution, debug, debug_only_init)        — native form, canvas = config.canvasId        */
export function neweng(...a) {
    let canvasid, shadowRes, debug;
    if (typeof a[0] === 'string') { canvasid = a[0]; shadowRes = a[1] ?? 1000; debug = a[2] ?? 0; }
    else { canvasid = config.canvasId; shadowRes = a[0] ?? 1000; debug = a[1] ?? 0; }
    const canvas = typeof document !== 'undefined' ? document.getElementById(canvasid) : null;
    if (!canvas) throw new Error(`gauss: canvas "${canvasid}" not found`);
    let eh = handles.findIndex((x) => !x);
    if (eh < 0) eh = handles.length;
    if (eh >= MAX_HANDLES) throw new Error('gauss: too many engine handles');
    const h = makeHandle(eh, canvas, shadowRes | 0);
    handles[eh] = h;
    measure(h);
    startTransport();
    sendLazy(() => {
        let c = canvas;
        const transfer = [];
        if (transport.kind === 'worker') { c = canvas.transferControlToOffscreen(); transfer.push(c); }
        return [{ type: 'neweng', eh, canvas: c, shadowMapResolution: shadowRes | 0, debug: debug ? 1 : 0, pacing: config.pacing }, transfer];
    });
    return eh;
}

export function destroy(eh) {
    const h = handles[eh];
    if (!h) return;
    send({ type: 'destroy', eh });
    handles[eh] = undefined;
    if (handles.every((x) => !x)) shutdownTransport();
}

/* Native: process events, input, resolution capture and the creation-queue handshake. Web: frame time, gamepad,
 * resolution capture and the frame packet. Returns 1 (there is no window-close signal). */
export function loopcont(eh) {
    const h = H(eh);
    if (!h) return 0;
    const now = performance.now();
    h.frametime = now - h.lasttime;
    h.lasttime = now;
    pollGamepad();
    measure(h);
    flush(h);
    return 1;
}

export function rn(eh) { loopcont(eh); }

export function renderloop(func) {
    function draw() {
        func();
        requestAnimationFrame(draw);
    }
    draw();
}

/* ───────────────────────────── statistics (milliseconds, like native) ───────────────────────────── */

export function get_frametime(eh) { const h = H(eh); return h ? h.frametime : 0; }
export function get_gpuframetime(eh) { const h = H(eh); return h ? h.stats.gpuframetime * 1000 : 0; }
export function get_gpufps(eh) { const h = H(eh); return h ? h.stats.gpufps : 0; }
export function get_resx(eh) { const h = H(eh); return h ? h.stage.resX : 0; }
export function get_resy(eh) { const h = H(eh); return h ? h.stage.resY : 0; }
export function get_resize_count(eh) { const h = H(eh); return h ? h.stats.resizeCount : 0; }

/* ───────────────────────────── window ───────────────────────────── */

export function setresolution(eh, xs, ys) { /* the canvas follows its CSS size */ }
export function swapFIFO(eh) { /* presentation is paced by the browser */ }
export function swapImediate(eh) { /* presentation is paced by the browser */ }

export function settitle(...a) {
    const title = typeof a[0] === 'string' ? a[0] : a[1];
    if (typeof document !== 'undefined') document.title = String(title);
}

export function seticon(eh, xs, ys, pixels) {
    if (typeof document === 'undefined' || !xs || !ys) return;
    const c = document.createElement('canvas');
    c.width = xs; c.height = ys;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(xs, ys);
    const src = bytesOf(pixels);
    img.data.set(src.subarray(0, Math.min(src.length, xs * ys * 4)));
    ctx.putImageData(img, 0, 0);
    let link = document.querySelector("link[rel~='icon']");
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.href = c.toDataURL('image/png');
}

export function setfullscreen(eh) {
    const h = H(eh);
    if (h && h.canvas.requestFullscreen) h.canvas.requestFullscreen().catch(() => {});
}

export function quitfullscreen(eh) {
    if (typeof document !== 'undefined' && document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

/* ───────────────────────────── input ───────────────────────────── */

/* Same indices as native getKey(): F1..F12 = 0..11, 0..9 = 12..21, A..Z = 22..47, Space 48, Escape 49,
 * Shift 50, Ctrl 51, Up 52, Left 53, Down 54, Right 55, Enter 56, Backspace 57.
 * Physical key positions (event.code) are used, like GLFW, so WASD stays WASD on other layouts. */
const KEY_INDEX = Object.create(null);
const KEY_GROUPS = [];
(function buildKeys() {
    const set = (code, idx) => { KEY_INDEX[code] = idx; (KEY_GROUPS[idx] = KEY_GROUPS[idx] || []).push(code); };
    for (let i = 1; i <= 12; i++) set('F' + i, i - 1);
    for (let i = 0; i <= 9; i++) set('Digit' + i, 12 + i);
    for (let i = 0; i < 26; i++) set('Key' + String.fromCharCode(65 + i), 22 + i);
    set('Space', 48); set('Escape', 49);
    set('ShiftLeft', 50); set('ShiftRight', 50);
    set('ControlLeft', 51); set('ControlRight', 51);
    set('ArrowUp', 52); set('ArrowLeft', 53); set('ArrowDown', 54); set('ArrowRight', 55);
    set('Enter', 56); set('NumpadEnter', 56); set('Backspace', 57);
})();

const pressedk = new Array(100).fill(false);
const downCodes = new Set();
const mpos = new Array(20).fill(0);
const msb = [false, false, false, true];      // left, middle, right, touch control
let jt = true;
let gamepaden = false, gpaxes = [], gpbtns = [];

function initInput() {
    if (typeof document === 'undefined' || typeof addEventListener === 'undefined') return;
    addEventListener('keydown', (e) => {
        const idx = KEY_INDEX[e.code];
        if (idx === undefined) return;
        downCodes.add(e.code);
        pressedk[idx] = true;
    });
    addEventListener('keyup', (e) => {
        const idx = KEY_INDEX[e.code];
        if (idx === undefined) return;
        downCodes.delete(e.code);
        pressedk[idx] = KEY_GROUPS[idx].some((c) => downCodes.has(c));
    });
    addEventListener('blur', () => {
        downCodes.clear();
        pressedk.fill(false);
        msb[0] = msb[1] = msb[2] = false;
    });
    document.addEventListener('mousemove', (e) => {
        if (jt === false) msb[3] = false;
        if (document.pointerLockElement != null) { mpos[0] += e.movementX; mpos[1] += e.movementY; }
        else { mpos[0] = e.clientX; mpos[1] = e.clientY; }
        jt = false;
    });
    document.addEventListener('touchmove', (e) => {
        msb[3] = true;
        for (let i = 0; i < Math.min(e.touches.length, 10); i++) { mpos[i * 2] = e.touches[i].clientX; mpos[i * 2 + 1] = e.touches[i].clientY; }
        jt = true;
    });
    document.addEventListener('mousedown', (e) => { if (e.button >= 0 && e.button <= 2) msb[e.button] = true; });
    document.addEventListener('mouseup', (e) => { if (e.button >= 0 && e.button <= 2) msb[e.button] = false; });
    document.addEventListener('touchstart', (e) => {
        for (let i = 0; i < Math.min(e.touches.length, 10); i++) { mpos[i * 2] = e.touches[i].clientX; mpos[i * 2 + 1] = e.touches[i].clientY; }
        msb[0] = true; msb[3] = true; jt = true;
    });
    document.addEventListener('touchend', () => { msb[0] = false; });
}
initInput();

function pollGamepad() {
    gamepaden = false;
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
        for (const gp of navigator.getGamepads()) {
            if (gp && gp.connected) { gamepaden = true; gpaxes = gp.axes; gpbtns = gp.buttons; break; }
        }
    }
}

/* Native passes (eh, index); the older web form passed just the index. */
export function getKeyPressed(...a) { return !!pressedk[a.length >= 2 ? a[1] : a[0]]; }
export function getmr() { return msb[2]; }
export function getml() { return msb[0]; }
export function getmm() { return msb[1]; }
/* A single argument is the pointer index (touch 0..9), as in the older web form. */
export function get_mouse_posx(...a) { return mpos[(a.length >= 2 ? a[1] : a[0]) * 2 || 0]; }
export function get_mouse_posy(...a) { return mpos[(a.length >= 2 ? a[1] : a[0]) * 2 + 1 || 1]; }
export function get_mouse_stat() { return typeof document !== 'undefined' && document.pointerLockElement != null; }
export function touch_control() { return msb[3]; }
export function req_mouse_lock(eh) {
    const h = handles[eh];
    if (h && !msb[3] && h.canvas.requestPointerLock) h.canvas.requestPointerLock();
}
export function req_mouse_unlock(eh) {
    if (typeof document !== 'undefined') document.exitPointerLock();
}
export function get_axis(eh, n) { return n < gpaxes.length ? gpaxes[n] : 0; }
export function get_button(eh, n) { return n < gpbtns.length ? gpbtns[n].pressed : 0; }
export function gamepad_con() { return gamepaden; }
export function gamepad_axisnm() { return gpaxes.length; }
export function gamepad_buttonnm() { return gpbtns.length; }

/* ───────────────────────────── staged render state ───────────────────────────── */

export function modifyshadowdata(eh, ncnt, nres, lcnt) {
    const h = H(eh); if (!h) return;
    const S = h.stage;
    S.lights = lcnt;
    if (ncnt === 0) { S.shadowEnable = 0; S.shadowCount = 1; S.shadowRes = 1; }
    else { S.shadowEnable = 1; S.shadowCount = ncnt; S.shadowRes = nres; }
}

export function modifydeffereddata(eh, ncnt, nres) {
    const h = H(eh); if (!h) return;
    h.stage.deffCount = ncnt;
    h.stage.scale = nres;
}

export function modifyshadowuniform(eh, pos, value) {
    const h = H(eh);
    if (h && pos < PACKET.SHADOW_FLOATS) h.stage.shadowM[pos] = value;
}

export function modifydeffereduniform(eh, pos, value) {
    const h = H(eh);
    if (h && pos < PACKET.DEFF_FLOATS) h.stage.deffM[pos] = value;
}

export function setrenderpassactive(eh, pass, active) {
    const h = H(eh);
    if (!h || pass >= PASS.COUNT) return 0;
    h.stage.passActive[pass] = active ? 1 : 0;
    return 1;
}

export function setrenderpassactiveonresize(eh, pass, active) {
    const h = H(eh);
    if (!h || pass >= PASS.COUNT) return 0;
    h.stage.passActiveOnResize[pass] = active ? 1 : 0;
    return 1;
}

/* ───────────────────────────── per-mesh state ───────────────────────────── */

/* setrendercamera(eh, eme, val)  — legacy (eme, val)
 * setmeshbuf(eh, eme, i, val)    — legacy (eme, i, val)
 * setdrawable(eh, eme, val)      — legacy (eme, val)                                              */
function meshOf(eh, eme) {
    const h = H(eh);
    return h && h.meshes[eme] ? { h, m: h.meshes[eme] } : null;
}

export function setrendercamera(...a) {
    const [eh, eme, val] = a.length === 2 ? [0, a[0], a[1]] : a;
    const r = meshOf(eh, eme); if (!r) return;
    if (r.m.camrend !== val) { r.m.camrend = val; r.h.dirty.add(eme); }
}

export function setmeshbuf(...a) {
    const [eh, eme, i, val] = a.length === 3 ? [0, a[0], a[1], a[2]] : a;
    const r = meshOf(eh, eme);
    if (!r || i < 0 || i >= MESH_USER_FLOATS) return;
    if (r.m.lub[i] !== val) { r.m.lub[i] = val; r.h.dirty.add(eme); }
}

/* Web-only convenience: set all user uniforms of a mesh in one call (one wasm->JS crossing instead of 56). */
export function setmeshbufs(eh, eme, vals) {
    const r = meshOf(eh, eme);
    if (!r) return;
    const lub = r.m.lub;
    const n = Math.min(vals.length, MESH_USER_FLOATS);
    let changed = false;
    for (let i = 0; i < n; i++) {
        if (lub[i] !== vals[i]) { lub[i] = vals[i]; changed = true; }
    }
    if (changed) r.h.dirty.add(eme);
}

export function setdrawable(...a) {
    const [eh, eme, val] = a.length === 2 ? [0, a[0], a[1]] : a;
    const r = meshOf(eh, eme); if (!r) return;
    if (r.m.drawable !== val) { r.m.drawable = val; r.h.dirty.add(eme); }
}

/* ───────────────────────────── resources ───────────────────────────── */

/* newmaterial(eh, vert, frag, shadow, cullmode, scullmode)
 * newmaterial(eh, vert, frag, shadow, svert, sfrag, sshadow, cullmode, scullmode)   native order, sizes ignored
 * newmaterial(vert, frag, shadow, cullmode, scullmode)                              legacy, handle 0          */
function materialArgs(a, rec) {
    // rec: the id comes right after eh
    let eh = 0, id = null, r = a;
    if (typeof a[0] === 'string') { /* legacy */ }
    else { eh = a[0]; r = a.slice(1); if (rec) { id = r[0]; r = r.slice(1); } }
    if (r.length >= 8) return { eh, id, vert: r[0], frag: r[1], shadow: r[2], cullmode: r[6], scullmode: r[7] };
    return { eh, id, vert: r[0], frag: r[1], shadow: r[2], cullmode: r[3] | 0, scullmode: r[4] | 0 };
}

export function newmaterial(...a) {
    const p = materialArgs(a, false);
    const h = H(p.eh); if (!h) return 0;
    const es = h.ids.material++;
    send({ type: 'newmaterial', eh: p.eh, es, vert: String(p.vert), frag: String(p.frag), shadow: String(p.shadow), cullmode: p.cullmode, scullmode: p.scullmode });
    return es;
}

export function recmaterial(...a) {
    const p = materialArgs(a, true);
    if (!H(p.eh)) return;
    send({ type: 'recmaterial', eh: p.eh, es: p.id, vert: String(p.vert), frag: String(p.frag), shadow: String(p.shadow), cullmode: p.cullmode, scullmode: p.scullmode });
}

/* newmodel(eh, vertices, uv, normals, size)  — legacy (vertices, uv, normals, tan, ctag): tangents are computed
 * by the renderer, as native does, so the last two are ignored. */
function modelArgs(a, rec) {
    let eh = 0, id = null, r = a;
    if (typeof a[0] === 'number') { eh = a[0]; r = a.slice(1); if (rec) { id = r[0]; r = r.slice(1); } }
    const vertices = copyF32(r[0]), uv = copyF32(r[1]), normals = copyF32(r[2]);
    let size = (typeof r[3] === 'number' && !ArrayBuffer.isView(r[3])) ? r[3] : Math.floor(vertices.length / 3);
    size = Math.min(size, Math.floor(vertices.length / 3), Math.floor(normals.length / 3), Math.floor(uv.length / 2));
    return { eh, id, vertices, uv, normals, size };
}

export function newmodel(...a) {
    const p = modelArgs(a, false);
    const h = H(p.eh); if (!h) return 0;
    const em = h.ids.model++;
    send({ type: 'newmodel', eh: p.eh, em, vertices: p.vertices, uv: p.uv, normals: p.normals, size: p.size },
        [p.vertices.buffer, p.uv.buffer, p.normals.buffer]);
    return em;
}

export function recmodel(...a) {
    const p = modelArgs(a, true);
    if (!H(p.eh)) return;
    send({ type: 'recmodel', eh: p.eh, em: p.id, vertices: p.vertices, uv: p.uv, normals: p.normals, size: p.size },
        [p.vertices.buffer, p.uv.buffer, p.normals.buffer]);
}

/* newtexture(eh, xsize, ysize, zsize, byteperpixel, pixels, is3d, imageformat, genmips)
 * newtexture(xsize, ysize, zsize, pixels)   legacy: handle 0, RGBA8, mips on.
 * imageformat is a VkFormat number (37 = R8G8B8A8_UNORM, 97 = R16G16B16A16_SFLOAT, ...). */
function textureArgs(a, rec) {
    if (!rec && a.length === 4) return { eh: 0, id: null, xsize: a[0], ysize: a[1], zsize: a[2], byteperpixel: 4, pixels: copyBytes(a[3]), is3d: 0, imageformat: 37, genmips: 1 };
    const eh = a[0];
    const r = a.slice(rec ? 2 : 1);
    return { eh, id: rec ? a[1] : null, xsize: r[0], ysize: r[1], zsize: r[2], byteperpixel: r[3], pixels: copyBytes(r[4]), is3d: r[5] ? 1 : 0, imageformat: r[6], genmips: r[7] ? 1 : 0 };
}

export function newtexture(...a) {
    const p = textureArgs(a, false);
    const h = H(p.eh); if (!h) return 0;
    const te = h.ids.texture++;
    send({ type: 'newtexture', eh: p.eh, te, xsize: p.xsize, ysize: p.ysize, zsize: p.zsize, byteperpixel: p.byteperpixel, pixels: p.pixels, is3d: p.is3d, imageformat: p.imageformat, genmips: p.genmips }, [p.pixels.buffer]);
    return te;
}

export function rectexture(...a) {
    const p = textureArgs(a, true);
    if (!H(p.eh)) return;
    send({ type: 'rectexture', eh: p.eh, te: p.id, xsize: p.xsize, ysize: p.ysize, zsize: p.zsize, byteperpixel: p.byteperpixel, pixels: p.pixels, is3d: p.is3d, imageformat: p.imageformat, genmips: p.genmips }, [p.pixels.buffer]);
}

/* newmesh(eh, es, em, te, tn, usage)  — te: array of texture ids, tn: how many
 * newmesh(eh, es, em, te, usage)      — legacy: a single texture id                      */
export function newmesh(...a) {
    const eh = a[0];
    const h = H(eh); if (!h) return 0;
    const legacy = a.length === 5;
    const eme = h.ids.mesh++;
    h.meshes[eme] = { drawable: 1, camrend: -1, lub: new Float32Array(MESH_USER_FLOATS) };
    h.dirty.add(eme);
    send({ type: 'newmesh', eh, eme, es: a[1], em: a[2], te: texList(a[3], legacy ? undefined : a[4]), usage: legacy ? a[4] : a[5] });
    return eme;
}

/* recmesh(eh, eme, es, em, te, tn, usage[, reset])   legacy: (eh, eme, es, em, te, usage) */
export function recmesh(...a) {
    const eh = a[0];
    const h = H(eh); if (!h) return;
    const legacy = a.length === 6;
    const eme = a[1];
    const reset = !legacy && !!a[7];
    if (reset && h.meshes[eme]) { h.meshes[eme] = { drawable: 1, camrend: -1, lub: new Float32Array(MESH_USER_FLOATS) }; }
    if (h.meshes[eme]) h.dirty.add(eme);
    send({ type: 'recmesh', eh, eme, es: a[2], em: a[3], te: texList(a[4], legacy ? undefined : a[5]), usage: legacy ? a[5] : a[6], reset });
}

export function destroy_material(eh, es) { if (H(eh)) send({ type: 'destroy_material', eh, id: es }); }
export function destroy_model(eh, em) { if (H(eh)) send({ type: 'destroy_model', eh, id: em }); }
export function destroy_texture(eh, te) { if (H(eh)) send({ type: 'destroy_texture', eh, id: te }); }
export function destroy_mesh(eh, eme) {
    const h = H(eh); if (!h) return;
    h.meshes[eme] = undefined;
    h.dirty.delete(eme);
    send({ type: 'destroy_mesh', eh, id: eme });
}
