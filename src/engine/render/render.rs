#![allow(dead_code)]
#![allow(unused_variables)]

//! Web (wasm32 + WebGPU) twin of the native `render.rs`.
//!
//! The public API follows the native wrapper: `Render::new(debug)`, `continue_loop()`, resources with
//! `destroy()` / `init()` (recreate), textures with formats / 3D / mips, meshes with several textures,
//! render-pass flags. Web-only additions are marked "web:".
//!
//! Frame structure (the browser cannot block in `while ren.continue_loop() { .. }`, so the loop body is a closure
//! driven by requestAnimationFrame):
//!
//! ```ignore
//! let ren = Rc::new(RefCell::new(Render::new(RenderDebug::None)));
//! render_loop(Closure::wrap(Box::new(move || {
//!     let mut r = ren.borrow_mut();
//!     if !r.continue_loop() { return; }
//!     // ... game logic, mesh.exec(*r) ...
//! }) as Box<dyn FnMut()>));
//! ```
//!
//! Deployment: `gauss.js` is imported through `#[wasm_bindgen(module = ...)]`, which copies only that one file.
//! `gauss-render.js` (the render worker) must be served as a normal static file; call `WebOptions { worker_url:
//! Some("/gauss-render.js".into()), ..Default::default() }.apply()` before `Render::new`.

use js_sys::{Object, Promise, Reflect};
use wasm_bindgen::prelude::{wasm_bindgen, Closure};
use wasm_bindgen::JsValue;

#[wasm_bindgen(module = "/src/engine/render/gauss.js")]
unsafe extern "C" {
    fn gauss_configure(opts: &JsValue);
    fn gauss_ready() -> Promise;
    fn get_frametime(eh: u32) -> f64;
    fn get_gpuframetime(eh: u32) -> f64;
    fn get_gpufps(eh: u32) -> u32;
    fn get_resx(eh: u32) -> u32;
    fn get_resy(eh: u32) -> u32;
    fn get_resize_count(eh: u32) -> u32;
    fn setresolution(eh: u32, xs: u32, ys: u32);
    fn seticon(eh: u32, xs: u32, ys: u32, pixels: &[u8]);
    fn settitle(eh: u32, title: &str);
    fn swapFIFO(eh: u32);
    fn swapImediate(eh: u32);
    fn setfullscreen(eh: u32);
    fn quitfullscreen(eh: u32);
    fn getKeyPressed(eh: u32, index: u32) -> bool;
    fn getmr(eh: u32) -> bool;
    fn getml(eh: u32) -> bool;
    fn getmm(eh: u32) -> bool;
    fn get_axis(eh: u32, n: u32) -> f32;
    fn get_button(eh: u32, n: u32) -> f32;
    fn touch_control() -> bool;
    fn get_mouse_posx(i: u32) -> f32;
    fn get_mouse_posy(i: u32) -> f32;
    fn get_mouse_stat() -> bool;
    fn req_mouse_lock(eh: u32);
    fn req_mouse_unlock(eh: u32);
    fn gamepad_con(eh: u32) -> bool;
    fn gamepad_axisnm(eh: u32) -> u8;
    fn gamepad_buttonnm(eh: u32) -> u8;
    fn modifyshadowdata(eh: u32, ncnt: u32, nres: u32, lcnt: u32);
    fn modifydeffereddata(eh: u32, ncnt: u32, nres: f32);
    fn modifyshadowuniform(eh: u32, pos: u32, value: f32);
    fn modifydeffereduniform(eh: u32, pos: u32, value: f32);
    fn setrenderpassactive(eh: u32, pass: u8, active: u8) -> u8;
    fn setrenderpassactiveonresize(eh: u32, pass: u8, active: u8) -> u8;
    fn neweng(canvasid: &str, shadow_map_resolution: u32, debug: u8) -> u32;
    fn destroy(eh: u32);
    fn newmaterial(eh: u32, vert: &str, frag: &str, shadow: &str, cullmode: u32, scullmode: u32) -> u32;
    fn recmaterial(eh: u32, es: u32, vert: &str, frag: &str, shadow: &str, cullmode: u32, scullmode: u32);
    fn destroy_material(eh: u32, es: u32);
    fn newmodel(eh: u32, vert: &[f32], uv: &[f32], normals: &[f32], size: u32) -> u32;
    fn recmodel(eh: u32, em: u32, vert: &[f32], uv: &[f32], normals: &[f32], size: u32);
    fn destroy_model(eh: u32, em: u32);
    fn newtexture(
        eh: u32,
        xsize: u32,
        ysize: u32,
        zsize: u32,
        byteperpixel: u32,
        pixels: &[u8],
        is3d: bool,
        imageformat: u32,
        genmips: bool,
    ) -> u32;
    fn rectexture(
        eh: u32,
        te: u32,
        xsize: u32,
        ysize: u32,
        zsize: u32,
        byteperpixel: u32,
        pixels: &[u8],
        is3d: bool,
        imageformat: u32,
        genmips: bool,
    );
    fn destroy_texture(eh: u32, te: u32);
    fn newmesh(eh: u32, es: u32, em: u32, te: &[u32], tn: u32, usage: u32) -> u32;
    fn recmesh(eh: u32, eme: u32, es: u32, em: u32, te: &[u32], tn: u32, usage: u32);
    fn destroy_mesh(eh: u32, eme: u32);
    fn setrendercamera(eh: u32, eme: u32, val: i8);
    fn setmeshbuf(eh: u32, eme: u32, i: u32, val: f32);
    fn setmeshbufs(eh: u32, eme: u32, vals: &[f32]);
    fn setdrawable(eh: u32, eme: u32, val: u8);
    fn loopcont(eh: u32) -> u32;
    fn renderloop(fun: &Closure<dyn FnMut()>);
}

/// web: drives the frame closure from requestAnimationFrame.
pub fn render_loop(fun: Closure<dyn FnMut()>) {
    renderloop(&fun);
    fun.forget();
}

/// web: resolves when the GPU device is ready. Optional; work issued earlier is queued by gauss.js.
pub fn ready_promise() -> Promise {
    gauss_ready()
}

/// web: transport / deployment options. Call `apply()` before the first `Render::new`.
#[derive(Clone, Default)]
pub struct WebOptions {
    /// Where `gauss-render.js` is served, e.g. "/gauss-render.js" (default: next to gauss.js).
    pub worker_url: Option<String>,
    /// "auto" (default), "worker" or "main".
    pub transport: Option<String>,
    /// Renderer pacing: "auto" (default), "raf" or "tick".
    pub pacing: Option<String>,
    /// Canvas pixels per CSS pixel (default 1.0, like the old web build).
    pub dpr: Option<f64>,
    /// Use window.devicePixelRatio instead of `dpr`.
    pub dpr_device: bool,
    /// Canvas element id used by `Render::new` (default "render").
    pub canvas_id: Option<String>,
}

impl WebOptions {
    pub async fn apply(&self) {
        let o = Object::new();
        let set = |k: &str, v: JsValue| {
            let _ = Reflect::set(&o, &JsValue::from_str(k), &v);
        };
        if let Some(v) = &self.worker_url {
            set("workerUrl", JsValue::from_str(v));
        }
        if let Some(v) = &self.transport {
            set("transport", JsValue::from_str(v));
        }
        if let Some(v) = &self.pacing {
            set("pacing", JsValue::from_str(v));
        }
        if self.dpr_device {
            set("dpr", JsValue::from_str("device"));
        } else if let Some(v) = self.dpr {
            set("dpr", JsValue::from_f64(v));
        }
        if let Some(v) = &self.canvas_id {
            set("canvasId", JsValue::from_str(v));
        }
        let v: JsValue = o.into();
        gauss_configure(&v);
    }
}

pub const DEFAULT_CANVAS_ID: &str = "render";

#[derive(Copy, Clone)]
pub struct Render {
    pub euclid: u32,
    pub shadow_map_resolution: u32,
    pub shadow_map_count: u32,
    pub camera_count: u32,
    pub resolution_scale: f32,
    pub resolution_x: u32,
    pub resolution_y: u32,
    pub resize_count: u32,
    pub fullscreen: bool,
    pub cpu_frametime: f64,
    pub gpu_frametime: f64,
    pub gpu_fps: u32,
    pub lights_count: u32,
    pub active_renderpasses: [bool; 4],
    pub active_renderpasses_on_resize: [bool; 4],
    /// Kept for API parity; the browser paces presentation itself.
    pub vsync: bool,
    old_vsync: bool,
    fullscreeno: bool,
}

#[derive(Copy, Clone, PartialEq)]
pub enum RenderDebug {
    OnlyInit,
    Complete,
    None,
}

impl Render {
    pub const RENDER_PASS_SHADOW: u8 = 0;
    pub const RENDER_PASS_DEFFERED: u8 = 1;
    pub const RENDER_PASS_LIGHTING: u8 = 2;
    pub const RENDER_PASS_MAIN: u8 = 3;

    /// Uses the canvas with id `DEFAULT_CANVAS_ID` ("render"), or `WebOptions::canvas_id`.
    pub fn new(debug: RenderDebug) -> Render {
        Render::new_with_canvas(DEFAULT_CANVAS_ID, debug)
    }

    /// web: explicit canvas element id. The canvas must be sized with CSS and must not have a context yet.
    pub fn new_with_canvas(canvasid: &str, debug: RenderDebug) -> Render {
        Render {
            euclid: neweng(canvasid, 1000, if debug != RenderDebug::None { 1 } else { 0 }),
            shadow_map_count: 1,
            shadow_map_resolution: 1000,
            camera_count: 1,
            resolution_scale: 1f32,
            resolution_x: 800,
            resolution_y: 600,
            resize_count: 0,
            fullscreen: false,
            fullscreeno: false,
            cpu_frametime: 0.0,
            gpu_frametime: 0.0,
            gpu_fps: 0,
            active_renderpasses: [true, true, true, true],
            active_renderpasses_on_resize: [true, true, true, true],
            lights_count: 1,
            vsync: true,
            old_vsync: true,
        }
    }

    /// Call once at the start of every logic frame (it publishes the previous frame's state to the renderer).
    /// Always returns true on the web; there is no window-close signal.
    pub fn continue_loop(&mut self) -> bool {
        self.resolution_x = get_resx(self.euclid);
        self.resolution_y = get_resy(self.euclid);
        if self.fullscreen != self.fullscreeno {
            match self.fullscreen {
                true => setfullscreen(self.euclid),
                false => quitfullscreen(self.euclid),
            }
            self.fullscreeno = self.fullscreen;
        }
        modifyshadowdata(
            self.euclid,
            self.shadow_map_count,
            self.shadow_map_resolution,
            self.lights_count,
        );
        modifydeffereddata(self.euclid, self.camera_count, self.resolution_scale);
        self.cpu_frametime = get_frametime(self.euclid);
        self.gpu_frametime = get_gpuframetime(self.euclid);
        self.gpu_fps = get_gpufps(self.euclid);
        for i in 0..4u8 {
            setrenderpassactive(self.euclid, i, u8::from(self.active_renderpasses[i as usize]));
            setrenderpassactiveonresize(
                self.euclid,
                i,
                u8::from(self.active_renderpasses_on_resize[i as usize]),
            );
        }
        if self.old_vsync != self.vsync {
            match self.vsync {
                true => swapFIFO(self.euclid),
                false => swapImediate(self.euclid),
            }
            self.old_vsync = self.vsync;
        }
        let should_continue = loopcont(self.euclid) == 1;
        self.resize_count = get_resize_count(self.euclid);
        should_continue
    }
    pub fn set_shadow_uniform_data(&self, i: u32, value: f32) {
        modifyshadowuniform(self.euclid, i, value);
    }
    pub fn set_deffered_uniform_data(&self, i: u32, value: f32) {
        modifydeffereduniform(self.euclid, i, value);
    }
    /// No effect on the web: the canvas follows its CSS size.
    pub fn set_new_resolution(&self, resx: u32, resy: u32) {
        setresolution(self.euclid, resx, resy);
    }
    pub fn set_icon(&mut self, resx: u32, resy: u32, data: Vec<u8>) {
        seticon(self.euclid, resx, resy, &data);
    }
    pub fn set_title(&self, title: &str) {
        settitle(self.euclid, title);
    }
    pub fn destroy(&self) {
        destroy(self.euclid);
    }
}

/// Input. Same as the previous web `Control` (pointer arrays + touch flag), extended with the native gamepad
/// connection state.
#[derive(Copy, Clone)]
pub struct Control {
    euclid: u32,
    pub xpos: [f32; 10],
    pub ypos: [f32; 10],
    pub mouse_lock: bool,
    old_mouse_lock: bool,
    pub mousebtn: [bool; 3],
    pub touch: bool,
    pub gamepad_connected: bool,
    pub gamepad_axis_count: u8,
    pub gamepad_button_count: u8,
}

impl Control {
    pub fn new(render: Render) -> Control {
        Control {
            euclid: render.euclid,
            xpos: [0.0f32; 10],
            ypos: [0.0f32; 10],
            mouse_lock: false,
            old_mouse_lock: false,
            mousebtn: [false, false, false],
            touch: false,
            gamepad_connected: false,
            gamepad_axis_count: 0,
            gamepad_button_count: 0,
        }
    }
    pub fn get_key_state(&self, keyindex: u32) -> bool {
        getKeyPressed(self.euclid, keyindex)
    }
    pub fn get_gamepad_button_state(&self, button_index: u8) -> bool {
        get_button(self.euclid, button_index as u32) != 0.0
    }
    /// web: analog value of a button (0.0 / 1.0 for digital buttons).
    pub fn get_gamepad_button_state_float(&self, button_index: u8) -> f32 {
        get_button(self.euclid, button_index as u32)
    }
    pub fn get_gamepad_axis_state(&self, axis_index: u8) -> f32 {
        get_axis(self.euclid, axis_index as u32)
    }
    pub fn get_mouse_pos(&mut self) {
        self.touch = touch_control();
        self.gamepad_connected = gamepad_con(self.euclid);
        self.gamepad_axis_count = gamepad_axisnm(self.euclid);
        self.gamepad_button_count = gamepad_buttonnm(self.euclid);
        if self.mouse_lock != self.old_mouse_lock {
            match self.mouse_lock {
                true => req_mouse_lock(self.euclid),
                false => req_mouse_unlock(self.euclid),
            }
        } else {
            self.mouse_lock = get_mouse_stat();
        }
        self.old_mouse_lock = self.mouse_lock;
        for i in 0..10 {
            self.xpos[i] = get_mouse_posx(i as u32);
            self.ypos[i] = get_mouse_posy(i as u32);
        }
        self.mousebtn = [getmr(self.euclid), getmm(self.euclid), getml(self.euclid)];
    }
}

#[derive(Copy, Clone)]
pub enum CullMode {
    CullModeNone = 0,
    CullModeFrontBit = 0x00000001,
    CullModeBackBit = 0x00000002,
    CullModeFrontAndBack = 0x00000003,
}

#[derive(Copy, Clone)]
pub struct MaterialShaders {
    pub materialid: u32,
    pub destroyed: bool,
}

impl MaterialShaders {
    /// web: `vert`, `frag` and `shadow` hold WGSL source text (UTF-8), not SPIR-V.
    pub fn new(
        ren: Render,
        vert: Vec<u8>,
        frag: Vec<u8>,
        shadow: Vec<u8>,
        cullmode: CullMode,
        shadow_cullmode: CullMode,
    ) -> MaterialShaders {
        let v = String::from_utf8_lossy(&vert);
        let f = String::from_utf8_lossy(&frag);
        let s = String::from_utf8_lossy(&shadow);
        MaterialShaders {
            materialid: newmaterial(ren.euclid, &v, &f, &s, cullmode as u32, shadow_cullmode as u32),
            destroyed: false,
        }
    }
    pub fn destroy(&mut self, ren: Render) {
        if !self.destroyed {
            destroy_material(ren.euclid, self.materialid);
            self.destroyed = true;
        }
    }
    pub fn init(
        &mut self,
        ren: Render,
        vert: Vec<u8>,
        frag: Vec<u8>,
        shadow: Vec<u8>,
        cullmode: CullMode,
        shadow_cullmode: CullMode,
    ) {
        if self.destroyed {
            let v = String::from_utf8_lossy(&vert);
            let f = String::from_utf8_lossy(&frag);
            let s = String::from_utf8_lossy(&shadow);
            recmaterial(
                ren.euclid,
                self.materialid,
                &v,
                &f,
                &s,
                cullmode as u32,
                shadow_cullmode as u32,
            );
            self.destroyed = false;
        }
    }
}

/// Splits interleaved `[positions(3) | uv(2) | normals(3)]`-per-block data into its three streams.
/// Tangents and cotangents are computed by the renderer (as in native).
fn split_vertices(vertices: &[f32]) -> (&[f32], &[f32], &[f32], u32) {
    let size = vertices.len() / 8;
    (
        &vertices[0..size * 3],
        &vertices[size * 3..size * 5],
        &vertices[size * 5..size * 8],
        size as u32,
    )
}

#[derive(Copy, Clone)]
pub struct Vertexes {
    pub modelid: u32,
    pub destroyed: bool,
}

impl Vertexes {
    pub fn new(ren: Render, vertices: Vec<f32>) -> Vertexes {
        let (v, u, n, size) = split_vertices(&vertices);
        Vertexes {
            modelid: newmodel(ren.euclid, v, u, n, size),
            destroyed: false,
        }
    }
    pub fn destroy(&mut self, ren: Render) {
        if !self.destroyed {
            destroy_model(ren.euclid, self.modelid);
            self.destroyed = true;
        }
    }
    pub fn init(&mut self, ren: Render, vertices: Vec<f32>) {
        if self.destroyed {
            let (v, u, n, size) = split_vertices(&vertices);
            recmodel(ren.euclid, self.modelid, v, u, n, size);
            self.destroyed = false;
        }
    }
}

pub enum TextureFormat {
    R8g8b8a8Unorm = 37,
    R16g16b16a16Sfloat = 97,
    R8 = 13,
}

impl TextureFormat {
    fn byte_per_pixel(&self) -> u32 {
        match self {
            TextureFormat::R8g8b8a8Unorm => 4,
            TextureFormat::R16g16b16a16Sfloat => 8,
            TextureFormat::R8 => 1,
        }
    }
}

#[derive(Copy, Clone)]
pub struct Texture {
    pub texid: u32,
    pub destroyed: bool,
}

impl Texture {
    pub fn new(
        render: Render,
        xs: u32,
        ys: u32,
        zs: u32,
        data: Vec<u8>,
        is3d: bool,
        format: TextureFormat,
        gen_mipmaps: bool,
    ) -> Texture {
        let byteperpixel = format.byte_per_pixel();
        Texture {
            texid: newtexture(
                render.euclid,
                xs,
                ys,
                zs,
                byteperpixel,
                &data,
                is3d,
                format as u32,
                gen_mipmaps,
            ),
            destroyed: false,
        }
    }
    pub fn destroy(&mut self, ren: Render) {
        if !self.destroyed {
            destroy_texture(ren.euclid, self.texid);
            self.destroyed = true;
        }
    }
    pub fn init(
        &mut self,
        render: Render,
        xs: u32,
        ys: u32,
        zs: u32,
        data: Vec<u8>,
        is3d: bool,
        format: TextureFormat,
        gen_mipmaps: bool,
    ) {
        if self.destroyed {
            let byteperpixel = format.byte_per_pixel();
            rectexture(
                render.euclid,
                self.texid,
                xs,
                ys,
                zs,
                byteperpixel,
                &data,
                is3d,
                format as u32,
                gen_mipmaps,
            );
            self.destroyed = false;
        }
    }
}

#[derive(Copy, Clone, PartialEq)]
pub enum MeshUsage {
    PostPass = 0,
    DefferedPass = 1,
    ShadowPass = 2,
    ShadowAndDefferedPass = 3,
    LightingPass = 4,
}

#[derive(Copy, Clone)]
pub struct Mesh {
    pub meshid: u32,
    pub ubo: [f32; 56],
    pub draw: bool,
    pub draw_shadow: bool,
    pub keep_shadow: bool,
    pub render_all_cameras: bool,
    pub exclude_selected_camera: bool,
    pub camera_number: i8,
    pub destroyed: bool,
}

impl Mesh {
    pub fn new(
        ren: Render,
        model: Vertexes,
        material: MaterialShaders,
        textures: Vec<Texture>,
        usage: MeshUsage,
    ) -> Mesh {
        let idv: Vec<u32> = textures.iter().map(|t| t.texid).collect();
        Mesh {
            meshid: newmesh(
                ren.euclid,
                material.materialid,
                model.modelid,
                &idv,
                idv.len() as u32,
                usage as u32,
            ),
            ubo: [0.0; 56],
            draw: true,
            draw_shadow: true,
            keep_shadow: true,
            render_all_cameras: true,
            exclude_selected_camera: false,
            camera_number: 0,
            destroyed: false,
        }
    }
    pub fn init(
        &mut self,
        ren: Render,
        model: Vertexes,
        material: MaterialShaders,
        textures: Vec<Texture>,
        usage: MeshUsage,
    ) {
        if self.destroyed {
            let idv: Vec<u32> = textures.iter().map(|t| t.texid).collect();
            recmesh(
                ren.euclid,
                self.meshid,
                material.materialid,
                model.modelid,
                &idv,
                idv.len() as u32,
                usage as u32,
            );
            self.ubo = [1.0; 56];
            self.draw = true;
            self.draw_shadow = true;
            self.keep_shadow = true;
            self.render_all_cameras = true;
            self.exclude_selected_camera = false;
            self.camera_number = 0;
            self.destroyed = false;
        }
    }
    pub fn exec(&self, ren: Render) {
        // web: one call for all 56 user uniforms instead of 56 wasm->JS crossings.
        setmeshbufs(ren.euclid, self.meshid, &self.ubo);
        setdrawable(
            ren.euclid,
            self.meshid,
            match self.draw {
                true => match self.draw_shadow {
                    true => 1,
                    false => 3,
                },
                false => match self.keep_shadow {
                    true => 2,
                    false => 0,
                },
            },
        );
        setrendercamera(
            ren.euclid,
            self.meshid,
            match self.render_all_cameras {
                true => -1,
                false => {
                    if self.exclude_selected_camera {
                        self.camera_number + 10
                    } else {
                        self.camera_number
                    }
                }
            },
        );
    }
    pub fn destroy(&mut self, ren: Render) {
        if !self.destroyed {
            destroy_mesh(ren.euclid, self.meshid);
            self.ubo = [0.0; 56];
            self.draw = true;
            self.draw_shadow = true;
            self.keep_shadow = true;
            self.render_all_cameras = true;
            self.exclude_selected_camera = false;
            self.camera_number = 0;
            self.destroyed = true;
        }
    }
}
