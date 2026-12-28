#![allow(dead_code)]

use js_sys::Uint8Array;
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

#[wasm_bindgen(module = "/src/engine/loader/loader.js")]
unsafe extern "C"{
    async fn checkurl(path: &str) -> JsValue;
    async fn openfs(path: &str) -> JsValue;
    fn set_val(str: &str, val: &str);
}

pub async fn readfs(path: &str) -> Vec<u8> {
    return Uint8Array::from(openfs(path).await).to_vec();
}

pub async fn checkfs(path: &str) -> bool {
    checkurl(path).await == JsValue::TRUE
    //true
    //fs::exists(path).unwrap()
}

pub fn mkdirfs(_path: &str) {}

pub fn writefs(path: &str, content: Vec<u8>) {
    set_val(path, &String::from_utf8(content).unwrap());
    //set_val(path, &String::from_utf8(content).unwrap());
    //let _ = fs::write(path, content);
}
