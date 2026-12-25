//! Host parity CLI. One explicit level/footer pass, same core as JNI.
use cvtypst::{render, RenderError, FONT_LOCK};
use std::{collections::BTreeMap, env, fs, io, path::{Path, PathBuf}, process};

const USAGE: &str = "cvrender --template FILE --data FILE --level 0..3 --fonts DIR --tplhash SHA256_PREFIX_OR_FULL --out FILE [--foot 0|1]";
fn input_err(message: impl Into<String>) -> RenderError { RenderError(message.into()) }
fn bounded_read(path: &Path, max: u64) -> Result<Vec<u8>, RenderError> {
    let meta = fs::metadata(path).map_err(|_| input_err("cannot read input file"))?;
    if !meta.is_file() || meta.len() > max { return Err(input_err("input file size/type outside supported bounds")); }
    let bytes = fs::read(path).map_err(|_| input_err("cannot read input file"))?;
    if bytes.len() as u64 > max { return Err(input_err("input file grew beyond supported bounds")); }
    Ok(bytes)
}
fn read_text(path: &Path, max: u64) -> Result<String, RenderError> {
    String::from_utf8(bounded_read(path,max)?).map_err(|_| input_err("input must be UTF-8"))
}
fn fonts(dir: &Path) -> Result<Vec<Vec<u8>>, RenderError> {
    let mut found = Vec::new();
    for item in fs::read_dir(dir).map_err(|_| input_err("cannot read font directory"))? {
        let item = item.map_err(|_| input_err("cannot read font directory"))?;
        let path = item.path();
        let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
        // Existing wrappers give the five fonts arbitrary f0.ttf names; verify their content in the core.
        if matches!(ext.as_str(), "ttf" | "otf" | "ttc") {
            if found.len() >= FONT_LOCK.len() { return Err(input_err("unexpected extra PDF font")); }
            found.push(bounded_read(&path, FONT_LOCK.iter().map(|f| f.2).max().unwrap() as u64)?);
        }
    }
    Ok(found)
}
fn run() -> Result<(), RenderError> {
    let mut args = env::args().skip(1);
    let mut values = BTreeMap::new();
    while let Some(key) = args.next() {
        if key == "--help" { println!("{USAGE}"); return Ok(()); }
        if !matches!(key.as_str(), "--template" | "--data" | "--level" | "--fonts" | "--tplhash" | "--out" | "--foot") { return Err(input_err("unknown CLI option")); }
        let value = args.next().ok_or_else(|| input_err("option value missing"))?;
        if values.insert(key, value).is_some() { return Err(input_err("duplicate CLI option")); }
    }
    let get = |key: &str| -> Result<&str, RenderError> { values.get(key).map(String::as_str).ok_or_else(|| input_err(format!("missing CLI option {key}"))) };
    let template = read_text(Path::new(get("--template")?), 1024 * 1024)?;
    let data = read_text(Path::new(get("--data")?), 16 * 1024 * 1024)?;
    let level: i32 = get("--level")?.parse().map_err(|_| input_err("invalid fit level"))?;
    let foot: i32 = values.get("--foot").map(String::as_str).unwrap_or("0").parse().map_err(|_| input_err("invalid footer flag"))?;
    let bytes = fonts(Path::new(get("--fonts")?))?;
    let out = PathBuf::from(get("--out")?);
    let result = render(&template, &data, level, bytes, get("--tplhash")?, foot)?;
    // Refuse a partial file: write in the output directory to a uniquely-created sibling, then rename.
    let mut tmp = out.clone();
    let suffix = format!("cvrender-{}.tmp", process::id());
    tmp.set_extension(suffix);
    let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&tmp).map_err(|_| input_err("cannot create temporary PDF"))?;
    let write_result = (|| -> io::Result<()> { use std::io::Write; file.write_all(&result.pdf)?; file.sync_all()?; drop(file); fs::rename(&tmp, &out)?; Ok(()) })();
    if write_result.is_err() { let _ = fs::remove_file(&tmp); return Err(input_err("cannot complete PDF output")); }
    println!("{}", serde_json::json!({"pageCount":result.page_count}));
    Ok(())
}
fn main() {
    if let Err(e) = run() { eprintln!("cvrender: {e}\n{USAGE}"); process::exit(1); }
}
