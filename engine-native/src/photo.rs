//! Strict bounded raster-photo seam. No filesystem access, no SVG/external resources.
//! Payload is not decoded here; Typst's existing locked raster decoder performs that
//! final validation before producing a PDF. Reject oversized headers before decoding.
use crate::{RenderError, err};

pub const PHOTO_LIMIT: usize = 512 * 1024;
const MAX_SIDE: u32 = 4096;
const MAX_PIXELS: u64 = 4_000_000;

pub(crate) struct Photo {
    pub bytes: Vec<u8>,
    pub size_mm: f64,
    pub shape: String,
}

impl Photo {
    pub fn new(bytes: Vec<u8>, size_mm: f64, shape: &str) -> Result<Self, RenderError> {
        if bytes.is_empty() || bytes.len() > PHOTO_LIMIT { return Err(err("photo size outside supported bounds")); }
        if !size_mm.is_finite() || !(14.0..=40.0).contains(&size_mm) { return Err(err("photo box must be 14..40 mm")); }
        // The schema's legacy 'round' is passed verbatim, just as the reference web engine.
        // Changing its rendering would change historical saved looks.
        if !matches!(shape, "default" | "square" | "round" | "circle" | "rounded") {
            return Err(err("unsupported photo shape"));
        }
        let (width, height) = dimensions(&bytes).ok_or_else(|| err("photo must be a non-animated PNG, JPEG or WebP raster"))?;
        if width == 0 || height == 0 || width > MAX_SIDE || height > MAX_SIDE ||
            u64::from(width) * u64::from(height) > MAX_PIXELS {
            return Err(err("photo pixel dimensions outside supported bounds"));
        }
        Ok(Self { bytes, size_mm, shape: shape.to_owned() })
    }
}

fn be32(b: &[u8]) -> Option<u32> { Some(u32::from_be_bytes(b.try_into().ok()?)) }
fn le32(b: &[u8]) -> Option<u32> { Some(u32::from_le_bytes(b.try_into().ok()?)) }
fn be16(b: &[u8]) -> Option<u16> { Some(u16::from_be_bytes(b.try_into().ok()?)) }
fn le16(b: &[u8]) -> Option<u16> { Some(u16::from_le_bytes(b.try_into().ok()?)) }
fn le24(b: &[u8]) -> Option<u32> {
    if b.len() != 3 { return None; }
    Some(u32::from(b[0]) | (u32::from(b[1]) << 8) | (u32::from(b[2]) << 16))
}

fn dimensions(b: &[u8]) -> Option<(u32, u32)> {
    if b.starts_with(b"\x89PNG\r\n\x1a\n") { png(b) }
    else if b.starts_with(&[0xff, 0xd8]) { jpeg(b) }
    else if b.starts_with(b"RIFF") && b.get(8..12)? == b"WEBP" { webp(b) }
    else { None }
}

fn png(b: &[u8]) -> Option<(u32, u32)> {
    let mut p = 8usize;
    let mut size = None;
    let mut has_data = false;
    while p.checked_add(12)? <= b.len() {
        let n = usize::try_from(be32(b.get(p..p+4)?)?).ok()?;
        let end = p.checked_add(12)?.checked_add(n)?;
        if end > b.len() { return None; }
        let tag = b.get(p+4..p+8)?;
        let data = b.get(p+8..end-4)?;
        match tag {
            b"IHDR" if p == 8 && n == 13 => {
                size = Some((be32(data.get(0..4)?)?, be32(data.get(4..8)?)?));
            }
            b"IHDR" | b"acTL" | b"fcTL" | b"fdAT" => return None,
            b"IDAT" if size.is_some() && n > 0 => has_data = true,
            b"IEND" if n == 0 && has_data && end == b.len() => return size,
            _ if size.is_none() => return None,
            _ => {}
        }
        p = end;
    }
    None
}

fn jpeg(b: &[u8]) -> Option<(u32,u32)> {
    if !b.ends_with(&[0xff, 0xd9]) { return None; }
    let mut p = 2usize;
    let mut size = None;
    while p < b.len() {
        if *b.get(p)? != 0xff { return None; }
        while b.get(p) == Some(&0xff) { p += 1; }
        let marker = *b.get(p)?;
        p += 1;
        if matches!(marker, 0x00 | 0xd8 | 0xd9 | 0xd0..=0xd7) { return None; }
        let n = usize::from(be16(b.get(p..p+2)?)?);
        if n < 2 { return None; }
        let end = p.checked_add(n)?;
        let block = b.get(p+2..end)?;
        // SOF markers (except DHT/JPG/DAC); only one frame before scan.
        if matches!(marker, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
            if size.is_some() || block.len() < 6 { return None; }
            size = Some((u32::from(be16(block.get(3..5)?)?), u32::from(be16(block.get(1..3)?)?)));
        }
        if marker == 0xda { return if end < b.len()-2 { size } else { None }; }
        p = end;
    }
    None
}

fn webp(b: &[u8]) -> Option<(u32,u32)> {
    if usize::try_from(le32(b.get(4..8)?)?).ok()?.checked_add(8)? != b.len() { return None; }
    let mut p = 12usize;
    let mut canvas = None;
    let mut frame = None;
    while p.checked_add(8)? <= b.len() {
        let tag = b.get(p..p+4)?;
        let n = usize::try_from(le32(b.get(p+4..p+8)?)?).ok()?;
        let data_end = p.checked_add(8)?.checked_add(n)?;
        let end = data_end.checked_add(n % 2)?;
        if end > b.len() { return None; }
        let data = b.get(p+8..data_end)?;
        match tag {
            b"VP8X" if p == 12 && n == 10 => {
                if data[0] & 0x02 != 0 { return None; } // animation flag
                canvas = Some((le24(data.get(4..7)?)? + 1, le24(data.get(7..10)?)? + 1));
            }
            b"VP8X" | b"ANIM" | b"ANMF" => return None,
            b"VP8 " => {
                if frame.is_some() || data.get(3..6)? != [0x9d, 0x01, 0x2a] || data[0] & 1 != 0 { return None; }
                frame = Some((u32::from(le16(data.get(6..8)?)? & 0x3fff), u32::from(le16(data.get(8..10)?)? & 0x3fff)));
            }
            b"VP8L" => {
                if frame.is_some() || data.first() != Some(&0x2f) { return None; }
                let bits = le32(data.get(1..5)?)?;
                if bits >> 29 != 0 { return None; }
                frame = Some(((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1));
            }
            _ => {}
        }
        p = end;
    }
    if p != b.len() || (canvas.is_some() && canvas != frame) { return None; }
    frame
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn bad_bytes_and_parameters_are_refused() {
        let png = include_bytes!("../tests/fixtures/synthetic-photo.png").to_vec();
        assert!(Photo::new(png.clone(), 22.5, "round").is_ok());
        assert!(Photo::new(png.clone(), f64::NAN, "square").is_err());
        assert!(Photo::new(png.clone(), 13.9, "square").is_err());
        assert!(Photo::new(png.clone(), 40.1, "square").is_err());
        assert!(Photo::new(png.clone(), 22., "not-a-shape").is_err());
        assert!(Photo::new(vec![0;PHOTO_LIMIT+1], 22., "square").is_err());
        assert!(Photo::new(b"<svg/>".to_vec(), 22., "square").is_err());
        let mut bogus = png.clone();
        bogus[16..20].copy_from_slice(&5000u32.to_be_bytes());
        assert!(Photo::new(bogus, 22., "square").is_err());
        assert!(Photo::new(png[..png.len()-10].to_vec(),22.,"square").is_err());
    }
    #[test] fn three_real_rasters_are_accepted() {
        for b in [
            &include_bytes!("../tests/fixtures/synthetic-photo.png")[..],
            &include_bytes!("../tests/fixtures/synthetic-photo.jpg")[..],
            &include_bytes!("../tests/fixtures/synthetic-photo.webp")[..],
        ] {
            assert_eq!(dimensions(b), Some((48,32)));
            assert!(Photo::new(b.to_vec(), 22., "square").is_ok());
        }
    }
}
