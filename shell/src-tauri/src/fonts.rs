//! גופני Windows: סריקה אחת בעלייה (כותרות הקבצים בלבד), והבתים של גופן כשצריך אותו.
use crate::{err, Res};
use serde::Serialize;
use std::{fs::File, io::{Read, Seek, SeekFrom}, path::{Path, PathBuf}, sync::OnceLock};

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Face {
    pub family: String,
    pub bold: bool,
    pub italic: bool,
    /// הרשאת ההטמעה שבקובץ הגופן (OS/2 fsType)
    pub fs_type: u16,
    #[serde(skip)]
    pub path: PathBuf,
}

fn read_at(f: &mut File, pos: u64, len: usize) -> Option<Vec<u8>> {
    f.seek(SeekFrom::Start(pos)).ok()?;
    let mut b = vec![0; len];
    f.read_exact(&mut b).ok()?;
    Some(b)
}
fn u16_at(b: &[u8], i: usize) -> Option<u16> { Some(u16::from_be_bytes(b.get(i..i + 2)?.try_into().ok()?)) }
fn u32_at(b: &[u8], i: usize) -> Option<u32> { Some(u32::from_be_bytes(b.get(i..i + 4)?.try_into().ok()?)) }

/// רק TrueType יחיד עם קווי מתאר (glyf): זה מה שהמנוע יודע למדוד ולהטמיע ב-PDF.
fn read_face(path: &Path) -> Option<Face> {
    let mut f = File::open(path).ok()?;
    let head = read_at(&mut f, 0, 12)?;
    if !matches!(u32_at(&head, 0)?, 0x0001_0000 | 0x7472_7565) { return None; }
    let dir = read_at(&mut f, 12, u16_at(&head, 4)? as usize * 16)?;
    let table = |tag: &[u8; 4]| -> Option<(u64, usize)> {
        let r = dir.chunks_exact(16).find(|r| r[..4] == tag[..])?;
        Some((u32_at(r, 8)? as u64, u32_at(r, 12)? as usize))
    };
    table(b"glyf")?;
    let (pos, len) = table(b"name")?;
    let name = read_at(&mut f, pos, len.min(1 << 20))?;
    let strings = u16_at(&name, 4)? as usize;
    let family = (0..u16_at(&name, 2)? as usize).find_map(|i| {
        let r = name.get(6 + i * 12..18 + i * 12)?;
        // Windows, שם המשפחה (1) — אותו שם שקורא ui/precise/local-fonts.js
        if u16_at(r, 0)? != 3 || u16_at(r, 6)? != 1 { return None; }
        let from = strings + u16_at(r, 10)? as usize;
        let units: Vec<u16> = name.get(from..from + u16_at(r, 8)? as usize)?
            .chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect();
        let s = String::from_utf16_lossy(&units).trim_matches(|c: char| c == '\0' || c.is_whitespace()).to_string();
        (!s.is_empty()).then_some(s)
    })?;
    let os2 = match table(b"OS/2") {
        Some((p, l)) => read_at(&mut f, p, l.min(64)).unwrap_or_default(),
        None => Vec::new(),
    };
    let style = u16_at(&os2, 62).unwrap_or(0);
    Some(Face {
        family,
        bold: style & 0x20 != 0,
        italic: style & 0x01 != 0,
        fs_type: u16_at(&os2, 8).unwrap_or(0),
        path: path.to_path_buf(),
    })
}

fn font_dirs() -> Vec<PathBuf> {
    let win = std::env::var_os("WINDIR").unwrap_or_else(|| "C:\\Windows".into());
    let mut dirs = vec![PathBuf::from(win).join("Fonts")];
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("Microsoft\\Windows\\Fonts"));
    }
    dirs
}

fn faces() -> &'static [Face] {
    static FACES: OnceLock<Vec<Face>> = OnceLock::new();
    FACES.get_or_init(|| {
        let mut files: Vec<PathBuf> = font_dirs().iter()
            .filter_map(|d| std::fs::read_dir(d).ok())
            .flat_map(|d| d.flatten().map(|e| e.path()))
            .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("ttf")))
            .collect();
        files.sort();
        files.iter().filter_map(|p| read_face(p)).collect()
    })
}

/// המשקל המבוקש; אין כזה — הרגיל; אין גם אותו — כל פנים של המשפחה.
fn pick<'a>(faces: &'a [Face], family: &str, bold: bool) -> Option<&'a Face> {
    let of = |b: Option<bool>, i: Option<bool>| faces.iter()
        .find(|f| f.family == family && b.map_or(true, |b| f.bold == b) && i.map_or(true, |i| f.italic == i));
    of(Some(bold), Some(false)).or_else(|| of(Some(false), Some(false))).or_else(|| of(None, None))
}

#[derive(Serialize)]
pub struct SystemFonts { fonts: &'static [Face], table: serde_json::Value }

#[tauri::command]
pub async fn system_fonts() -> Res<SystemFonts> {
    let table = serde_json::from_str(include_str!("../../font-replacements.json")).map_err(err)?;
    Ok(SystemFonts { fonts: faces(), table })
}

#[tauri::command]
pub async fn font_bytes(family: String, bold: bool) -> Res<tauri::ipc::Response> {
    let f = pick(faces(), &family, bold).ok_or_else(|| format!("הגופן «{family}» אינו מותקן"))?;
    Ok(tauri::ipc::Response::new(std::fs::read(&f.path).map_err(err)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_fonts_are_found() {
        let arial = pick(faces(), "Arial", false).expect("Arial");
        assert!(!arial.bold && !arial.italic);
        assert!(pick(faces(), "Arial", true).unwrap().bold);
        assert!(pick(faces(), "אין גופן כזה", false).is_none());
    }

    #[test]
    fn not_a_font() {
        let p = std::env::temp_dir().join("imudify-not-a-font.ttf");
        std::fs::write(&p, b"<!DOCTYPE html>").unwrap();
        assert!(read_face(&p).is_none());
        std::fs::remove_file(p).unwrap();
    }
}
