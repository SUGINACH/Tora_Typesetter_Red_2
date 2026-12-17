// desktop-tauri/src-tauri/src/lib.rs — Tauri shell: font scanning + IPC (M6, 13.12)
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Default)]
struct FontState {
    /// family → first file path (for font_bytes)
    paths: Mutex<HashMap<String, String>>,
}

#[derive(Serialize, Clone)]
struct FontMeta {
    family: String,
    subfamily: String,
}

#[derive(Serialize, Clone)]
struct Replacement {
    family: String,
    source: String,
}

#[derive(Serialize)]
struct SystemFonts {
    fonts: Vec<FontMeta>,
    replacements: HashMap<String, Replacement>,
    missing: Vec<String>,
}

const FONT_TABLE: &str = include_str!("../../../desktop/font-replacements.json");

fn font_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(windir) = std::env::var("WINDIR") {
        dirs.push(PathBuf::from(windir).join("Fonts"));
    } else if let Ok(root) = std::env::var("SystemRoot") {
        dirs.push(PathBuf::from(root).join("Fonts"));
    } else {
        dirs.push(PathBuf::from("C:\\Windows\\Fonts"));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("Microsoft").join("Windows").join("Fonts"));
    }
    dirs
}

fn scan(state: &FontState) -> Vec<FontMeta> {
    let mut out = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut map = state.paths.lock().unwrap();
    map.clear();
    for dir in font_dirs() {
        let rd = match std::fs::read_dir(&dir) {
            Ok(r) => r,
            Err(_) => continue,
        };
        for ent in rd.flatten() {
            let p = ent.path();
            let ext = p
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if !matches!(ext.as_str(), "ttf" | "otf" | "ttc") {
                continue;
            }
            let data = match std::fs::read(&p) {
                Ok(d) => d,
                Err(_) => continue,
            };
            let faces = ttf_parser::fonts_in_collection(&data).unwrap_or(1);
            for i in 0..faces {
                if let Ok(face) = ttf_parser::Face::parse(&data, i) {
                    let mut family: Option<String> = None;
                    let mut sub: Option<String> = None;
                    for name in face.names() {
                        match name.name_id {
                            ttf_parser::name_id::TYPOGRAPHIC_FAMILY => {
                                family = name.to_string()
                            }
                            ttf_parser::name_id::FAMILY => {
                                if family.is_none() {
                                    family = name.to_string()
                                }
                            }
                            ttf_parser::name_id::TYPOGRAPHIC_SUBFAMILY => {
                                sub = name.to_string()
                            }
                            ttf_parser::name_id::SUBFAMILY => {
                                if sub.is_none() {
                                    sub = name.to_string()
                                }
                            }
                            _ => {}
                        }
                    }
                    if let Some(f) = family {
                        let s = sub.unwrap_or_else(|| "Regular".to_string());
                        let key = format!("{}|{}", f, s);
                        if seen.insert(key) {
                            map.entry(f.clone())
                                .or_insert_with(|| p.to_string_lossy().to_string());
                            out.push(FontMeta { family: f, subfamily: s });
                        }
                    }
                }
            }
        }
    }
    out
}

#[tauri::command]
fn system_fonts(state: tauri::State<'_, FontState>) -> SystemFonts {
    let fonts = scan(&state);
    let table: serde_json::Value =
        serde_json::from_str(FONT_TABLE).unwrap_or_else(|_| serde_json::Value::Null);
    let installed: HashSet<String> = fonts.iter().map(|f| f.family.clone()).collect();
    let mut replacements = HashMap::new();
    let mut missing = Vec::new();
    if let Some(obj) = table.get("repoFamilies").and_then(|v| v.as_object()) {
        for (repo, cands) in obj {
            let mut hit: Option<Replacement> = None;
            if let Some(arr) = cands.as_array() {
                for c in arr {
                    if let Some(fam) = c.get("family").and_then(|v| v.as_str()) {
                        if installed.contains(fam) {
                            hit = Some(Replacement {
                                family: fam.to_string(),
                                source: c
                                    .get("source")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("windows")
                                    .to_string(),
                            });
                            break;
                        }
                    }
                }
            }
            match hit {
                Some(r) => {
                    replacements.insert(repo.clone(), r);
                }
                None => missing.push(repo.clone()),
            }
        }
    }
    SystemFonts { fonts, replacements, missing }
}

#[tauri::command]
fn font_bytes(family: String, state: tauri::State<'_, FontState>) -> Vec<u8> {
    let _ = scan(&state);
    let map = state.paths.lock().unwrap();
    match map.get(&family) {
        Some(p) => std::fs::read(p).unwrap_or_default(),
        None => Vec::new(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(FontState::default())
        .invoke_handler(tauri::generate_handler![system_fonts, font_bytes])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
