/* @ts-self-types="./schnellwerke.d.ts" */
import { cend, mozartsetvolume, newsound, soundplay, soundsetloop, soundsetpos, soundstop } from './snippets/schnellwerke-30ed2f676ded1e7a/src/engine/audio/audio.js';
import { checkurl, openfs, set_val } from './snippets/schnellwerke-30ed2f676ded1e7a/src/engine/loader/loader.js';
import { gamepad_axisnm, gamepad_buttonnm, gamepad_con, getKeyPressed, get_axis, get_button, get_frametime, get_gpufps, get_gpuframetime, get_mouse_posx, get_mouse_posy, get_resize_count, get_resx, get_resy, getml, getmm, getmr, loopcont, modifydeffereddata, modifydeffereduniform, modifyshadowdata, modifyshadowuniform, neweng, newmaterial, newmesh, newmodel, newtexture, quitfullscreen, req_mouse_lock, req_mouse_unlock, setdrawable, setfullscreen, setmeshbufs, setrendercamera, setrenderpassactive, setrenderpassactiveonresize, setresolution, settitle, swapFIFO, swapImediate } from './snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js';
import * as import1 from "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js"
import * as import2 from "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js"
import * as import3 from "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/audio/audio.js"
import * as import4 from "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js"
import * as import5 from "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js"


/**
 * Chroma subsampling format
 * @enum {0 | 1 | 2 | 3}
 */
export const ChromaSampling = Object.freeze({
    /**
     * Both vertically and horizontally subsampled.
     */
    Cs420: 0, "0": "Cs420",
    /**
     * Horizontally subsampled.
     */
    Cs422: 1, "1": "Cs422",
    /**
     * Not subsampled.
     */
    Cs444: 2, "2": "Cs444",
    /**
     * Monochrome.
     */
    Cs400: 3, "3": "Cs400",
});

/**
 * @returns {Promise<void>}
 */
export function maina() {
    const ret = wasm.maina();
    return ret;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_debug_string_8a447059637473e2: function(arg0, arg1) {
            const ret = debugString(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_is_function_acc5528be2b923f2: function(arg0) {
            const ret = typeof(arg0) === 'function';
            return ret;
        },
        __wbg___wbindgen_is_undefined_721f8decd50c87a3: function(arg0) {
            const ret = arg0 === undefined;
            return ret;
        },
        __wbg___wbindgen_jsval_eq_4e8c38722cb8ff51: function(arg0, arg1) {
            const ret = arg0 === arg1;
            return ret;
        },
        __wbg___wbindgen_throw_ea4887a5f8f9a9db: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg__wbg_cb_unref_33c39e13d73b25f6: function(arg0) {
            arg0._wbg_cb_unref();
        },
        __wbg_call_5575218572ead796: function() { return handleError(function (arg0, arg1, arg2) {
            const ret = arg0.call(arg1, arg2);
            return ret;
        }, arguments); },
        __wbg_cend_73da46e2da7fc397: function(arg0) {
            const ret = cend(arg0 >>> 0);
            return ret;
        },
        __wbg_checkurl_866fdf67c9dbc274: function(arg0, arg1) {
            const ret = checkurl(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_gamepad_axisnm_a839315269a1c241: function(arg0) {
            const ret = gamepad_axisnm(arg0 >>> 0);
            return ret;
        },
        __wbg_gamepad_buttonnm_a3a2106eb6cf0169: function(arg0) {
            const ret = gamepad_buttonnm(arg0 >>> 0);
            return ret;
        },
        __wbg_gamepad_con_c04a883edd2b6563: function(arg0) {
            const ret = gamepad_con(arg0 >>> 0);
            return ret;
        },
        __wbg_getKeyPressed_2b4f05b7e52c75cd: function(arg0, arg1) {
            const ret = getKeyPressed(arg0 >>> 0, arg1 >>> 0);
            return ret;
        },
        __wbg_get_axis_3de7c8209bffab26: function(arg0, arg1) {
            const ret = get_axis(arg0 >>> 0, arg1 >>> 0);
            return ret;
        },
        __wbg_get_button_8fa328cf3a29c0bb: function(arg0, arg1) {
            const ret = get_button(arg0 >>> 0, arg1 >>> 0);
            return ret;
        },
        __wbg_get_frametime_2b89275916188699: function(arg0) {
            const ret = get_frametime(arg0 >>> 0);
            return ret;
        },
        __wbg_get_gpufps_ea2ad0f77be8df5b: function(arg0) {
            const ret = get_gpufps(arg0 >>> 0);
            return ret;
        },
        __wbg_get_gpuframetime_8c662cc004f2fa48: function(arg0) {
            const ret = get_gpuframetime(arg0 >>> 0);
            return ret;
        },
        __wbg_get_mouse_posx_bb5671eb50d3cd95: function(arg0) {
            const ret = get_mouse_posx(arg0 >>> 0);
            return ret;
        },
        __wbg_get_mouse_posy_9a1e8ef7bebc9329: function(arg0) {
            const ret = get_mouse_posy(arg0 >>> 0);
            return ret;
        },
        __wbg_get_resize_count_6b54e2b6f7aea1b1: function(arg0) {
            const ret = get_resize_count(arg0 >>> 0);
            return ret;
        },
        __wbg_get_resx_0388b3a77a6b41c7: function(arg0) {
            const ret = get_resx(arg0 >>> 0);
            return ret;
        },
        __wbg_get_resy_b85e676d62790ba1: function(arg0) {
            const ret = get_resy(arg0 >>> 0);
            return ret;
        },
        __wbg_getml_da614db8ee01e2db: function(arg0) {
            const ret = getml(arg0 >>> 0);
            return ret;
        },
        __wbg_getmm_3650084730f87703: function(arg0) {
            const ret = getmm(arg0 >>> 0);
            return ret;
        },
        __wbg_getmr_61fe12d91b8d5fd4: function(arg0) {
            const ret = getmr(arg0 >>> 0);
            return ret;
        },
        __wbg_length_589238bdcf171f0e: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_log_7969bf8351d8aa28: function(arg0, arg1) {
            console.log(getStringFromWasm0(arg0, arg1));
        },
        __wbg_loopcont_e6ce6158337b13d9: function(arg0) {
            const ret = loopcont(arg0 >>> 0);
            return ret;
        },
        __wbg_modifydeffereddata_a1b180d9d73eb1e3: function(arg0, arg1, arg2) {
            modifydeffereddata(arg0 >>> 0, arg1 >>> 0, arg2);
        },
        __wbg_modifydeffereduniform_e67c6196de18ddcc: function(arg0, arg1, arg2) {
            modifydeffereduniform(arg0 >>> 0, arg1 >>> 0, arg2);
        },
        __wbg_modifyshadowdata_9fa6f2b5fbed3c31: function(arg0, arg1, arg2, arg3) {
            modifyshadowdata(arg0 >>> 0, arg1 >>> 0, arg2 >>> 0, arg3 >>> 0);
        },
        __wbg_modifyshadowuniform_54297261a8343a9e: function(arg0, arg1, arg2) {
            modifyshadowuniform(arg0 >>> 0, arg1 >>> 0, arg2);
        },
        __wbg_mozartsetvolume_b1f8bb66c2d2dc70: function(arg0, arg1) {
            mozartsetvolume(arg0 >>> 0, arg1);
        },
        __wbg_new_2e117a478906f062: function() {
            const ret = new Object();
            return ret;
        },
        __wbg_new_typed_00a409eb4ec4f2d9: function(arg0, arg1) {
            try {
                var state0 = {a: arg0, b: arg1};
                var cb0 = (arg0, arg1) => {
                    const a = state0.a;
                    state0.a = 0;
                    try {
                        return wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke___js_sys_7a274723ddc88baa___Function_fn_wasm_bindgen_146a1ee69a2865f6___JsValue_____wasm_bindgen_146a1ee69a2865f6___sys__Undefined___js_sys_7a274723ddc88baa___Function_fn_wasm_bindgen_146a1ee69a2865f6___JsValue_____wasm_bindgen_146a1ee69a2865f6___sys__Undefined_______true_(a, state0.b, arg0, arg1);
                    } finally {
                        state0.a = a;
                    }
                };
                const ret = new Promise(cb0);
                return ret;
            } finally {
                state0.a = 0;
            }
        },
        __wbg_neweng_0f5872cccabfca37: function(arg0, arg1, arg2, arg3) {
            const ret = neweng(getStringFromWasm0(arg0, arg1), arg2 >>> 0, arg3);
            return ret;
        },
        __wbg_newmaterial_b52d96c798981ffa: function(arg0, arg1, arg2, arg3, arg4, arg5, arg6, arg7, arg8) {
            const ret = newmaterial(arg0 >>> 0, getStringFromWasm0(arg1, arg2), getStringFromWasm0(arg3, arg4), getStringFromWasm0(arg5, arg6), arg7 >>> 0, arg8 >>> 0);
            return ret;
        },
        __wbg_newmesh_5b1a67c018e030ab: function(arg0, arg1, arg2, arg3, arg4, arg5, arg6) {
            const ret = newmesh(arg0 >>> 0, arg1 >>> 0, arg2 >>> 0, getArrayU32FromWasm0(arg3, arg4), arg5 >>> 0, arg6 >>> 0);
            return ret;
        },
        __wbg_newmodel_201f0a5b4e2e9937: function(arg0, arg1, arg2, arg3, arg4, arg5, arg6, arg7) {
            const ret = newmodel(arg0 >>> 0, getArrayF32FromWasm0(arg1, arg2), getArrayF32FromWasm0(arg3, arg4), getArrayF32FromWasm0(arg5, arg6), arg7 >>> 0);
            return ret;
        },
        __wbg_newsound_6c94340c9fe0ddda: function(arg0, arg1, arg2) {
            const ret = newsound(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
            return ret;
        },
        __wbg_newtexture_16f44205e14a16ed: function(arg0, arg1, arg2, arg3, arg4, arg5, arg6, arg7, arg8, arg9) {
            const ret = newtexture(arg0 >>> 0, arg1 >>> 0, arg2 >>> 0, arg3 >>> 0, arg4 >>> 0, getArrayU8FromWasm0(arg5, arg6), arg7 !== 0, arg8 >>> 0, arg9 !== 0);
            return ret;
        },
        __wbg_openfs_69d414451c003993: function(arg0, arg1) {
            const ret = openfs(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_prototypesetcall_d721637c7ca66eb8: function(arg0, arg1, arg2) {
            Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), arg2);
        },
        __wbg_queueMicrotask_1c9b3800e321a967: function(arg0) {
            const ret = arg0.queueMicrotask;
            return ret;
        },
        __wbg_queueMicrotask_311744e534a929a3: function(arg0) {
            queueMicrotask(arg0);
        },
        __wbg_quitfullscreen_fcc0fa817ebb271f: function(arg0) {
            quitfullscreen(arg0 >>> 0);
        },
        __wbg_req_mouse_lock_85aace2893a80226: function(arg0) {
            req_mouse_lock(arg0 >>> 0);
        },
        __wbg_req_mouse_unlock_1c16941f9f30dbb1: function(arg0) {
            req_mouse_unlock(arg0 >>> 0);
        },
        __wbg_resolve_d82363d90af6928a: function(arg0) {
            const ret = Promise.resolve(arg0);
            return ret;
        },
        __wbg_set_4564f7dc44fcb0c9: function() { return handleError(function (arg0, arg1, arg2) {
            const ret = Reflect.set(arg0, arg1, arg2);
            return ret;
        }, arguments); },
        __wbg_set_val_5346c05c1b70b564: function(arg0, arg1, arg2, arg3) {
            set_val(getStringFromWasm0(arg0, arg1), getStringFromWasm0(arg2, arg3));
        },
        __wbg_setdrawable_0d35bb1fc5ccad65: function(arg0, arg1, arg2) {
            setdrawable(arg0 >>> 0, arg1 >>> 0, arg2);
        },
        __wbg_setfullscreen_348762ae3c491158: function(arg0) {
            setfullscreen(arg0 >>> 0);
        },
        __wbg_setmeshbufs_ac26c3e2c1497248: function(arg0, arg1, arg2, arg3) {
            setmeshbufs(arg0 >>> 0, arg1 >>> 0, getArrayF32FromWasm0(arg2, arg3));
        },
        __wbg_setrendercamera_22517eb096f3d486: function(arg0, arg1, arg2) {
            setrendercamera(arg0 >>> 0, arg1 >>> 0, arg2);
        },
        __wbg_setrenderpassactive_3fcdc610f62c020f: function(arg0, arg1, arg2) {
            const ret = setrenderpassactive(arg0 >>> 0, arg1, arg2);
            return ret;
        },
        __wbg_setrenderpassactiveonresize_1e418580d5f4e974: function(arg0, arg1, arg2) {
            const ret = setrenderpassactiveonresize(arg0 >>> 0, arg1, arg2);
            return ret;
        },
        __wbg_setresolution_aecccbdd2a7db9c0: function(arg0, arg1, arg2) {
            setresolution(arg0 >>> 0, arg1 >>> 0, arg2 >>> 0);
        },
        __wbg_settitle_97b5e00c802d17bf: function(arg0, arg1, arg2) {
            settitle(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
        },
        __wbg_soundplay_181cd1e07a377d66: function(arg0, arg1, arg2) {
            soundplay(arg0 >>> 0, arg1, arg2);
        },
        __wbg_soundsetloop_ebb69f055de190f0: function(arg0, arg1) {
            soundsetloop(arg0 >>> 0, arg1 !== 0);
        },
        __wbg_soundsetpos_8cef18065b47ee78: function(arg0, arg1) {
            soundsetpos(arg0 >>> 0, arg1);
        },
        __wbg_soundstop_9b3d033781aa35f8: function(arg0) {
            soundstop(arg0 >>> 0);
        },
        __wbg_static_accessor_GLOBAL_THIS_2fee5048bcca5938: function() {
            const ret = typeof globalThis === 'undefined' ? null : globalThis;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_static_accessor_GLOBAL_ce44e66a4935da8c: function() {
            const ret = typeof global === 'undefined' ? null : global;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_static_accessor_SELF_44f6e0cb5e67cdad: function() {
            const ret = typeof self === 'undefined' ? null : self;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_static_accessor_WINDOW_168f178805d978fe: function() {
            const ret = typeof window === 'undefined' ? null : window;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_swapFIFO_fd933beb219c8c1f: function(arg0) {
            swapFIFO(arg0 >>> 0);
        },
        __wbg_swapImediate_e6ef41db465d5663: function(arg0) {
            swapImediate(arg0 >>> 0);
        },
        __wbg_then_05edfc8a4fea5106: function(arg0, arg1, arg2) {
            const ret = arg0.then(arg1, arg2);
            return ret;
        },
        __wbg_then_591b6b3a75ee817a: function(arg0, arg1) {
            const ret = arg0.then(arg1);
            return ret;
        },
        __wbindgen_cast_0000000000000001: function(arg0, arg1) {
            // Cast intrinsic for `Closure(Closure { owned: true, function: Function { arguments: [Externref], shim_idx: 392, ret: Result(Unit), inner_ret: Some(Result(Unit)) }, mutable: true }) -> Externref`.
            const ret = makeMutClosure(arg0, arg1, wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke___wasm_bindgen_146a1ee69a2865f6___JsValue__core_37adf5fa73ae8b92___result__Result_____wasm_bindgen_146a1ee69a2865f6___JsError___true_);
            return ret;
        },
        __wbindgen_cast_0000000000000002: function(arg0, arg1) {
            // Cast intrinsic for `Closure(Closure { owned: true, function: Function { arguments: [], shim_idx: 37, ret: Unit, inner_ret: Some(Unit) }, mutable: true }) -> Externref`.
            const ret = makeMutClosure(arg0, arg1, wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke_______true_);
            return ret;
        },
        __wbindgen_cast_0000000000000003: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_cast_0000000000000004: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            const offset = table.grow(4);
            table.set(0, undefined);
            table.set(offset + 0, undefined);
            table.set(offset + 1, null);
            table.set(offset + 2, true);
            table.set(offset + 3, false);
        },
    };
    return {
        __proto__: null,
        "./schnellwerke_bg.js": import0,
        "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js": import1,
        "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js": import2,
        "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/audio/audio.js": import3,
        "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js": import4,
        "./snippets/schnellwerke-30ed2f676ded1e7a/src/engine/render/gauss.js": import5,
    };
}

function wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke_______true_(arg0, arg1) {
    wasm.wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke_______true_(arg0, arg1);
}

function wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke___wasm_bindgen_146a1ee69a2865f6___JsValue__core_37adf5fa73ae8b92___result__Result_____wasm_bindgen_146a1ee69a2865f6___JsError___true_(arg0, arg1, arg2) {
    const ret = wasm.wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke___wasm_bindgen_146a1ee69a2865f6___JsValue__core_37adf5fa73ae8b92___result__Result_____wasm_bindgen_146a1ee69a2865f6___JsError___true_(arg0, arg1, arg2);
    if (ret[1]) {
        throw takeFromExternrefTable0(ret[0]);
    }
}

function wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke___js_sys_7a274723ddc88baa___Function_fn_wasm_bindgen_146a1ee69a2865f6___JsValue_____wasm_bindgen_146a1ee69a2865f6___sys__Undefined___js_sys_7a274723ddc88baa___Function_fn_wasm_bindgen_146a1ee69a2865f6___JsValue_____wasm_bindgen_146a1ee69a2865f6___sys__Undefined_______true_(arg0, arg1, arg2, arg3) {
    wasm.wasm_bindgen_146a1ee69a2865f6___convert__closures_____invoke___js_sys_7a274723ddc88baa___Function_fn_wasm_bindgen_146a1ee69a2865f6___JsValue_____wasm_bindgen_146a1ee69a2865f6___sys__Undefined___js_sys_7a274723ddc88baa___Function_fn_wasm_bindgen_146a1ee69a2865f6___JsValue_____wasm_bindgen_146a1ee69a2865f6___sys__Undefined_______true_(arg0, arg1, arg2, arg3);
}

function addToExternrefTable0(obj) {
    const idx = wasm.__externref_table_alloc();
    wasm.__wbindgen_externrefs.set(idx, obj);
    return idx;
}

const CLOSURE_DTORS = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(state => wasm.__wbindgen_destroy_closure(state.a, state.b));

function debugString(val) {
    // primitive types
    const type = typeof val;
    if (type == 'number' || type == 'boolean' || val == null) {
        return  `${val}`;
    }
    if (type == 'string') {
        return `"${val}"`;
    }
    if (type == 'symbol') {
        const description = val.description;
        if (description == null) {
            return 'Symbol';
        } else {
            return `Symbol(${description})`;
        }
    }
    if (type == 'function') {
        const name = val.name;
        if (typeof name == 'string' && name.length > 0) {
            return `Function(${name})`;
        } else {
            return 'Function';
        }
    }
    // objects
    if (Array.isArray(val)) {
        const length = val.length;
        let debug = '[';
        if (length > 0) {
            debug += debugString(val[0]);
        }
        for(let i = 1; i < length; i++) {
            debug += ', ' + debugString(val[i]);
        }
        debug += ']';
        return debug;
    }
    // Test for built-in
    const builtInMatches = /\[object ([^\]]+)\]/.exec(toString.call(val));
    let className;
    if (builtInMatches && builtInMatches.length > 1) {
        className = builtInMatches[1];
    } else {
        // Failed to match the standard '[object ClassName]'
        return toString.call(val);
    }
    if (className == 'Object') {
        // we're a user defined class or Object
        // JSON.stringify avoids problems with cycles, and is generally much
        // easier than looping through ownProperties of `val`.
        try {
            return 'Object(' + JSON.stringify(val) + ')';
        } catch (_) {
            return 'Object';
        }
    }
    // errors
    if (val instanceof Error) {
        return `${val.name}: ${val.message}\n${val.stack}`;
    }
    // TODO we could test for more things here, like `Set`s and `Map`s.
    return className;
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    return decodeText(ptr >>> 0, len);
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        const idx = addToExternrefTable0(e);
        wasm.__wbindgen_exn_store(idx);
    }
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function makeMutClosure(arg0, arg1, f) {
    const state = { a: arg0, b: arg1, cnt: 1 };
    const real = (...args) => {

        // First up with a closure we increment the internal reference
        // count. This ensures that the Rust closure environment won't
        // be deallocated while we're invoking it.
        state.cnt++;
        const a = state.a;
        state.a = 0;
        try {
            return f(a, state.b, ...args);
        } finally {
            state.a = a;
            real._wbg_cb_unref();
        }
    };
    real._wbg_cb_unref = () => {
        if (--state.cnt === 0) {
            wasm.__wbindgen_destroy_closure(state.a, state.b);
            state.a = 0;
            CLOSURE_DTORS.unregister(state);
        }
    };
    CLOSURE_DTORS.register(real, state, state);
    return real;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = module.ok && expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('schnellwerke_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
