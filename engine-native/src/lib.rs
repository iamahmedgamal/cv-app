//! Newly written, memory-only adapter to official upstream Typst 0.14.2.
//! It accepts an already resolved CV without resolving, projecting, or changing its stored look.
use chrono::{DateTime, Datelike, TimeDelta, Timelike, Utc};
use regex::bytes::Regex;
use serde_json::Value as JsonValue;
use sha2::{Digest, Sha256};
use std::fmt;
use std::sync::LazyLock;
use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime, Dict, Str, Value};
use typst::layout::PagedDocument;
use typst::syntax::{FileId, Source, VirtualPath};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};

mod jni_bridge;
mod photo;
use photo::Photo;
pub use photo::PHOTO_LIMIT;

// Exact PDF-only font set checked against contracts/fonts.lock.json and Android's FontPack.
// Accept byte arrays in any order (the wrapper's temp CLI filenames are f0.ttf etc.), but build
// the font book in this one canonical order. No system fonts, embedded default fonts or packages.
pub const FONT_LOCK: [(&str, &str, usize); 5] = [
    ("NotoSans-Regular.ttf", "89c3c497f618fdaa0b2d1e98fef93582f28c71debd2c4a8cdf41f190ced2909d", 512_672),
    ("NotoSans-Bold.ttf", "e83493c945848ecd4a9ad0f6d19164541a0d3e23a9c952304a00a46e00272ac5", 515_752),
    ("NotoNaskhArabic-Regular.ttf", "8c67eaa2f0086872628fc3f7f760386f83c8be5c5e9a1ba3a38891237b2ac7cb", 175_792),
    ("NotoNaskhArabic-Bold.ttf", "b5cbcb561b4b540ff11d7b6934577dbbbbb9e1d152d47f6f31f19176d58ff39c", 181_192),
    ("NotoEmoji-Regular.ttf", "e98c8e797d581c3018179f7e376877008bda1cbfbae672f6dc2657341a280f1a", 886_628),
];
const TEMPLATE_LIMIT: usize = 1024 * 1024;
const DATA_LIMIT: usize = 16 * 1024 * 1024;
static BASE_FONT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"/BaseFont\s*/(?:[A-Z]{6}\+)?([A-Za-z0-9\-]+)").expect("constant BaseFont pattern")
});

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderError(pub String);
impl fmt::Display for RenderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result { f.write_str(&self.0) }
}
impl std::error::Error for RenderError {}
fn err(message: impl Into<String>) -> RenderError { RenderError(message.into()) }

#[derive(Debug)]
pub struct Rendered { pub pdf: Vec<u8>, pub page_count: u32 }

pub fn sha256(bytes: &[u8]) -> String { format!("{:x}", Sha256::digest(bytes)) }
fn valid_hash(expected: &str, actual: &str) -> bool {
    matches!(expected.len(), 12 | 64)
        && expected.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        && actual.starts_with(expected)
}

// Do not silently repaint a saved render block under a different template. The owner must
// route old snapshots to their historical locked template before calling this renderer.
fn validate_input(template: &str, data: &str, level: i32, foot: i32, expected: &str) -> Result<String, RenderError> {
    if !(0..=3).contains(&level) { return Err(err("fit level must be 0..3")); }
    if !(0..=1).contains(&foot) { return Err(err("footer flag must be 0 or 1")); }
    if template.is_empty() || template.len() > TEMPLATE_LIMIT { return Err(err("template size outside supported bounds")); }
    if data.is_empty() || data.len() > DATA_LIMIT { return Err(err("resolved CV size outside supported bounds")); }
    let actual = sha256(template.as_bytes());
    if !valid_hash(expected, &actual) { return Err(err("template hash mismatch or missing valid 12/64-character lowercase SHA-256")); }
    let doc: JsonValue = serde_json::from_str(data).map_err(|_| err("resolved CV is not valid JSON"))?;
    let obj = doc.as_object().ok_or_else(|| err("resolved CV must be a JSON object"))?;
    if let Some(block) = obj.get("render").filter(|v| !v.is_null()) {
        let block = block.as_object().ok_or_else(|| err("render block must be an object"))?;
        let snapshot_hash = block.get("templateHash").and_then(JsonValue::as_str).ok_or_else(|| err("render block template hash missing"))?;
        if !valid_hash(snapshot_hash, &actual) { return Err(err("saved render block belongs to a different template; use its original locked template")); }
        if block.get("templateId").and_then(JsonValue::as_str) != obj.get("templateId").and_then(JsonValue::as_str) || block.get("templateId").and_then(JsonValue::as_str).is_none() {
            return Err(err("saved render block belongs to a different look"));
        }
    }
    Ok(actual)
}

fn verified_fonts(font_bytes: Vec<Vec<u8>>) -> Result<Vec<Font>, RenderError> {
    if font_bytes.len() != FONT_LOCK.len() { return Err(err("exact five locked PDF fonts required")); }
    let mut ordered: [Option<Vec<u8>>; FONT_LOCK.len()] = std::array::from_fn(|_| None);
    for bytes in font_bytes {
        // Check sizes before hashing potentially malicious JNI input.
        if bytes.len() > FONT_LOCK.iter().map(|f| f.2).max().unwrap() { return Err(err("unexpected PDF font size")); }
        let hash = sha256(&bytes);
        let index = FONT_LOCK.iter().position(|f| f.1 == hash && f.2 == bytes.len()).ok_or_else(|| err("PDF font not in the locked set (SHA-256 mismatch)"))?;
        if ordered[index].replace(bytes).is_some() { return Err(err("duplicate locked PDF font")); }
    }
    FONT_LOCK.iter().enumerate().map(|(i, (name, _, _))| {
        let bytes = ordered[i].take().ok_or_else(|| err(format!("missing locked font {name}")))?;
        Font::new(Bytes::new(bytes), 0).ok_or_else(|| err(format!("locked font cannot be parsed: {name}")))
    }).collect()
}

struct MemoryWorld {
    library: LazyHash<Library>,
    book: LazyHash<FontBook>,
    source: Source,
    raw: Bytes,
    photo: Option<Bytes>,
    fonts: Vec<Font>,
    now: DateTime<Utc>,
}
impl MemoryWorld {
    fn new(template: &str, data: &str, hash: &str, level: i32, foot: i32, fonts: Vec<Font>, now: DateTime<Utc>, photo: Option<Photo>) -> Self {
        let mut inputs = Dict::new();
        for (key, value) in [("data", data.to_owned()), ("level", level.to_string()), ("foot", foot.to_string()), ("tplhash", hash[..12].to_owned())] {
            inputs.insert(Str::from(key), Value::Str(Str::from(value)));
        }
        let photo = photo.map(|p| {
            for (key, value) in [("photo", "1".to_owned()), ("psize", p.size_mm.to_string()), ("pshape", p.shape)] {
                inputs.insert(Str::from(key), Value::Str(Str::from(value)));
            }
            Bytes::new(p.bytes)
        });
        let library = LazyHash::new(Library::builder().with_inputs(inputs).build());
        let book = LazyHash::new(FontBook::from_fonts(fonts.iter()));
        let id = FileId::new(None, VirtualPath::new("/template.typ"));
        Self { library, book, source: Source::new(id, template.to_owned()), raw: Bytes::new(template.as_bytes().to_vec()), photo, fonts, now }
    }
}
impl World for MemoryWorld {
    fn library(&self) -> &LazyHash<Library> { &self.library }
    fn book(&self) -> &LazyHash<FontBook> { &self.book }
    fn main(&self) -> FileId { self.source.id() }
    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.main() { Ok(self.source.clone()) } else { Err(FileError::AccessDenied) }
    }
    fn file(&self, id: FileId) -> FileResult<Bytes> {
        if id == self.main() { Ok(self.raw.clone()) }
        else if id == FileId::new(None, VirtualPath::new("/photo.img")) {
            self.photo.clone().ok_or(FileError::AccessDenied)
        } else { Err(FileError::AccessDenied) }
    }
    fn font(&self, index: usize) -> Option<Font> { self.fonts.get(index).cloned() }
    fn today(&self, offset: Option<i64>) -> Option<Datetime> {
        // One captured UTC instant per render, with checked optional UTC hour offset.
        // Known CV templates do not depend on today's date for any CV field.
        let n = self.now.checked_add_signed(TimeDelta::try_hours(offset.unwrap_or(0))?)?;
        Datetime::from_ymd(n.year(), n.month() as u8, n.day() as u8)
    }
}

fn check_pdf(pdf: &[u8], template_hash: &str) -> Result<(), RenderError> {
    if !pdf.starts_with(b"%PDF-") { return Err(err("Typst did not produce a PDF")); }
    let keyword = format!("/Keywords (tpl-{})", &template_hash[..12]);
    if !pdf.windows(keyword.len()).any(|w| w == keyword.as_bytes()) { return Err(err("PDF is missing the locked template provenance tag")); }
    // Same export-level rejection as the reference web checker, in addition to the in-memory font isolation.
    for found in BASE_FONT.captures_iter(pdf) {
        let name = &found[1];
        if !FONT_LOCK.iter().any(|f| f.0.strip_suffix(".ttf").unwrap().as_bytes() == name) {
            return Err(err("PDF contains a font outside the locked bundle"));
        }
    }
    Ok(())
}

/// One explicit render, exactly the existing JNI/CLI seam. Caller owns the two-pass footer rule
/// and fit probes; no data mutation, no implicit variant/template selection, no silent fallback.
/// `foot=0` is the old JNI behavior. `foot=1` reserves the footer strip through the actual input.
/// Returns raw upstream PDF: existing Kotlin NativePost patches /Suspects and verifies sanity.
pub fn render(template: &str, data: &str, level: i32, font_bytes: Vec<Vec<u8>>, tpl_hash: &str, foot: i32) -> Result<Rendered, RenderError> {
    render_with_photo(template, data, level, font_bytes, tpl_hash, foot, None)
}

/// One photo candidate at an explicit fit level and footer flag. The caller owns
/// the no-extra-page policy: first render without photo, then shrink/drop as needed.
/// No photo data is kept on disk or retained across calls.
pub fn render_level_photo(template: &str, data: &str, level: i32, font_bytes: Vec<Vec<u8>>, tpl_hash: &str, foot: i32,
                          photo_bytes: Vec<u8>, photo_size_mm: f64, photo_shape: &str) -> Result<Rendered, RenderError> {
    let photo = Photo::new(photo_bytes, photo_size_mm, photo_shape)?;
    render_with_photo(template, data, level, font_bytes, tpl_hash, foot, Some(photo))
}

fn render_with_photo(template: &str, data: &str, level: i32, font_bytes: Vec<Vec<u8>>, tpl_hash: &str, foot: i32, photo: Option<Photo>) -> Result<Rendered, RenderError> {
    let actual = validate_input(template, data, level, foot, tpl_hash)?;
    if photo.is_some() {
        // The resolver decides visibility. Never mount a photo for a hidden/missing ref.
        let doc: JsonValue = serde_json::from_str(data).map_err(|_| err("resolved CV is not valid JSON"))?;
        if doc.get("header").and_then(|h| h.get("photo")).and_then(JsonValue::as_str).is_none_or(|r| r.trim().is_empty()) {
            return Err(err("visible photo reference required"));
        }
    }
    let fonts = verified_fonts(font_bytes)?;
    let now = Utc::now();
    let world = MemoryWorld::new(template, data, &actual, level, foot, fonts, now, photo);
    let result = typst::compile::<PagedDocument>(&world);
    // Do not log diagnostics that might contain user-entered names/content. The error remains explicit.
    let document = result.output.map_err(|d| err(format!("Typst compile failed ({} diagnostics)", d.len())))?;
    let count = u32::try_from(document.pages.len()).map_err(|_| err("PDF page count exceeds supported range"))?;
    if count == 0 || count > i32::MAX as u32 { return Err(err("invalid PDF page count")); }
    let t = Datetime::from_ymd_hms(now.year(), now.month() as u8, now.day() as u8, now.hour() as u8, now.minute() as u8, now.second() as u8).ok_or_else(|| err("invalid PDF timestamp"))?;
    let options = typst_pdf::PdfOptions { timestamp: Some(typst_pdf::Timestamp::new_utc(t)), ..Default::default() };
    let pdf = typst_pdf::pdf(&document, &options).map_err(|d| err(format!("Typst PDF export failed ({} diagnostics)", d.len())))?;
    check_pdf(&pdf, &actual)?;
    Ok(Rendered { pdf, page_count: count })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sha_and_snapshot_guards_are_fail_closed() {
        let tpl = "template"; let h = sha256(tpl.as_bytes());
        assert!(validate_input(tpl,"{}",0,0,&h[..12]).is_ok());
        assert!(validate_input(tpl,"{}",3,1,&h).is_ok());
        assert!(validate_input(tpl,"{}",4,0,&h).is_err());
        assert!(validate_input(tpl,"{}",0,2,&h).is_err());
        assert!(validate_input(tpl,"[]",0,0,&h).is_err());
        assert!(validate_input(tpl,"{}",0,0,"").is_err());
        assert!(validate_input("changed","{}",0,0,&h).is_err());
        assert!(validate_input(tpl,"{\"render\":{}}",0,0,&h).is_err());
        let matched = serde_json::json!({"templateId":"clean-1","render":{"templateId":"clean-1","templateHash":&h[..12]}}).to_string();
        assert!(validate_input(tpl,&matched,0,0,&h).is_ok());
        let mismatch = serde_json::json!({"templateId":"clean-1","render":{"templateId":"clean-1","templateHash":"b6ae604db388"}}).to_string();
        assert!(validate_input(tpl,&mismatch,0,0,&h).is_err());
        let wrong_look = serde_json::json!({"templateId":"clean-1","render":{"templateId":"classic-1","templateHash":&h[..12]}}).to_string();
        assert!(validate_input(tpl,&wrong_look,0,0,&h).is_err());
    }
    #[test] fn missing_or_forged_fonts_are_refused() {
        assert!(verified_fonts(vec![]).is_err());
        assert!(verified_fonts(vec![vec![0];5]).is_err());
    }
}
