//! Exact Kotlin ABI, implemented using public JNI crate API; never unwind across C/JNI.
use crate::{render, RenderError};
use jni::objects::{JByteArray, JClass, JObject, JObjectArray, JString, JValue};
use jni::sys::{jint, jobject};
use jni::JNIEnv;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::ptr;

fn jerr(_: jni::errors::Error) -> RenderError { RenderError("JNI request or return allocation failed".into()) }
fn string(env: &mut JNIEnv<'_>, s: &JString<'_>, name: &str) -> Result<String, RenderError> {
    if s.is_null() { return Err(RenderError(format!("{name} is required"))); }
    Ok(env.get_string(s).map_err(jerr)?.into())
}
fn render_inner<'local>(env: &mut JNIEnv<'local>, template: JString<'local>, data: JString<'local>, level: jint, fonts: JObjectArray<'local>, hash: JString<'local>, foot: jint) -> Result<jobject, RenderError> {
    let template = string(env, &template, "template")?;
    let data = string(env, &data, "resolved CV")?;
    let hash = string(env, &hash, "template hash")?;
    if fonts.is_null() || env.get_array_length(&fonts).map_err(jerr)? != 5 { return Err(RenderError("exact five locked PDF fonts required".into())); }
    let mut bytes = Vec::with_capacity(5);
    for i in 0..5 {
        let obj = env.get_object_array_element(&fonts, i).map_err(jerr)?;
        if obj.is_null() { return Err(RenderError("null PDF font".into())); }
        let arr = JByteArray::from(obj);
        let n = env.get_array_length(&arr).map_err(jerr)?;
        if n < 1 || n > 886_628 { return Err(RenderError("unexpected PDF font size".into())); }
        bytes.push(env.convert_byte_array(&arr).map_err(jerr)?);
    }
    let out = render(&template, &data, level, bytes, &hash, foot)?;
    let pdf = JObject::from(env.byte_array_from_slice(&out.pdf).map_err(jerr)?);
    let obj = env.new_object("com/cvapp/pdf/RenderOut", "([BI)V", &[JValue::Object(&pdf), JValue::Int(out.page_count as jint)]).map_err(jerr)?;
    Ok(obj.into_raw())
}
fn entry<'local>(mut env: JNIEnv<'local>, template: JString<'local>, data: JString<'local>, level: jint, fonts: JObjectArray<'local>, hash: JString<'local>, foot: jint) -> jobject {
    let result = catch_unwind(AssertUnwindSafe(|| render_inner(&mut env, template, data, level, fonts, hash, foot)));
    match result {
        Ok(Ok(obj)) => obj,
        failed => {
            // Preserve any exception already pending (e.g. Java allocation failure); don't throw over it.
            if let Ok(false) = env.exception_check() {
                let message = match failed { Ok(Err(e)) => e.to_string(), _ => "native renderer panicked; no PDF produced".to_owned() };
                let _ = env.throw_new("com/cvapp/pdf/TypstRenderException", message);
            }
            ptr::null_mut()
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_cvapp_pdf_TypstNative_renderLevel<'local>(env: JNIEnv<'local>, _class: JClass<'local>, template: JString<'local>, data: JString<'local>, level: jint, fonts: JObjectArray<'local>, hash: JString<'local>) -> jobject {
    entry(env, template, data, level, fonts, hash, 0)
}

#[no_mangle]
pub extern "system" fn Java_com_cvapp_pdf_TypstNative_renderLevelFoot<'local>(env: JNIEnv<'local>, _class: JClass<'local>, template: JString<'local>, data: JString<'local>, level: jint, fonts: JObjectArray<'local>, hash: JString<'local>, foot: jint) -> jobject {
    entry(env, template, data, level, fonts, hash, foot)
}
