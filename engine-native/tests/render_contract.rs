//! Actual upstream Typst renders, no mock PDF. Synthetic repo fixtures only, no network.
use cvtypst::{render, sha256, FONT_LOCK};
use std::{fs, path::{Path, PathBuf}};
fn root() -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf() }
fn fonts() -> Vec<Vec<u8>> {
    FONT_LOCK.iter().map(|f| fs::read(root().join("contracts/fonts-pdf").join(f.0)).unwrap()).collect()
}
fn data(file: &str) -> String {
    let mut d: serde_json::Value = serde_json::from_slice(&fs::read(root().join("contracts/corpus/expected").join(file)).unwrap()).unwrap();
    // The three engine seam tests are explicitly block-free, not a snapshot migration.
    let obj = d.as_object_mut().unwrap(); obj.remove("render");
    obj.entry("footer").or_insert_with(|| serde_json::json!({"page":"Page","of":"of","digitChars":"0123456789"}));
    d.to_string()
}
#[test]
fn historical_template_renders_english_and_arabic_and_rejects_tampering() {
    let t = fs::read_to_string(root().join("android/app/src/main/assets/pdf/template.typ")).unwrap();
    let h = sha256(t.as_bytes());
    assert_eq!(&h[..12],"b6ae604db388");
    for file in ["02-en-experienced.resolved.json","01-ar-experienced.resolved.json"] {
        let r = render(&t,&data(file),0,fonts(),&h,0).unwrap();
        assert!(r.page_count>=1 && r.pdf.starts_with(b"%PDF-"));
    }
    let mut reversed = fonts(); reversed.reverse();
    assert!(render(&t,&data("02-en-experienced.resolved.json"),0,reversed,&h,0).is_ok());
    let mut corrupt = fonts(); corrupt[0][1000] ^= 1;
    assert!(render(&t,&data("02-en-experienced.resolved.json"),0,corrupt,&h,0).is_err());
    assert!(render(&t,&data("02-en-experienced.resolved.json"),0,fonts(),"000000000000",0).is_err());
}
#[test]
fn footer_input_renders_real_historical_multipage() {
    let t = fs::read_to_string(root().join("android/app/src/main/assets/pdf/template.typ")).unwrap();
    let h = sha256(t.as_bytes()); let d = data("06-ar-multi-page.resolved.json");
    let plain = render(&t,&d,0,fonts(),&h,0).unwrap();
    let reserved = render(&t,&d,0,fonts(),&h,1).unwrap();
    assert!(plain.page_count>=2 && reserved.page_count>=2);
    // The actual reference comparison script tests per-page text, rasters and both footer positions;
    // these seam tests prove both independent low-level calls make real PDFs, not byte equality.
    assert!(plain.pdf.starts_with(b"%PDF-") && reserved.pdf.starts_with(b"%PDF-"));
}
#[test]
fn world_denies_non_template_files() {
    let t = "#set document(keywords: (\"tpl-\" + sys.inputs.at(\"tplhash\"),))\n#read(\"host-access-sentinel.txt\")";
    assert!(render(t,"{}",0,fonts(),&sha256(t.as_bytes()),0).is_err());
}
