#![allow(dead_code)]

use std::fs;

use js_sys::Uint8Array;
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

#[wasm_bindgen(module = "/src/engine/loader/loader.js")]
unsafe extern "C"{
    async fn openfs(path: &str) -> JsValue;
}

pub async fn readfs(path: &str) -> Vec<u8> {
    return Uint8Array::from(openfs(path).await).to_vec();
}

pub fn checkfs(path: &str) -> bool {
    true
    //fs::exists(path).unwrap()
}

pub fn mkdirfs(path: &str) {
    //let _ = fs::create_dir_all(path);
}

pub fn writefs(path: &str, content: Vec<u8>) {
    //let _ = fs::write(path, content);
}
