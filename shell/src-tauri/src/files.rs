//! קבצים: תיקיית הנתונים של התוכנה, ושמירה בשם בחלון של Windows. אין גישה למקום אחר.
use crate::{err, Res};
use std::{borrow::Cow, fs, io::Write, path::{Component, Path, PathBuf}, sync::Mutex};
use tauri::{ipc::{InvokeBody, Request, Response}, Manager, State};
use tauri_plugin_dialog::DialogExt;

pub struct DataDir(pub PathBuf);
/// הקובץ האחרון שנשמר בחלון «שמירה בשם» — רק אותו אפשר להראות בתיקייה
#[derive(Default)]
pub struct LastSaved(Mutex<Option<PathBuf>>);

/// נתיב יחסי בתוך תיקיית הנתונים בלבד.
fn resolve(dir: &Path, rel: &str) -> Res<PathBuf> {
    let p = Path::new(rel);
    if rel.is_empty() || rel.contains(':') || !p.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(format!("invalid path: {rel}"));
    }
    Ok(dir.join(p))
}

/// קובץ זמני ואז החלפה: הפסקת חשמל באמצע שמירה אינה משחיתה את הקובץ הקודם.
fn write_atomic(path: &Path, bytes: &[u8]) -> Res<()> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    let done = fs::File::create(&tmp)
        .and_then(|mut f| { f.write_all(bytes)?; f.sync_all() })
        .and_then(|_| fs::rename(&tmp, path));
    done.map_err(|e| {
        let _ = fs::remove_file(&tmp);
        match e.raw_os_error() {
            Some(5) | Some(32) => format!("הקובץ «{}» פתוח בתוכנה אחרת, או שאין הרשאה לכתוב לתיקייה", path.display()),
            _ => err(e),
        }
    })
}

fn header(r: &Request<'_>, name: &str) -> Res<String> {
    let h = r.headers().get(name).ok_or_else(|| format!("missing {name}"))?.to_str().map_err(err)?;
    Ok(percent_encoding::percent_decode_str(h).decode_utf8().map_err(err)?.into_owned())
}

fn body<'a>(r: &'a Request<'_>) -> Res<Cow<'a, [u8]>> {
    Ok(match r.body() {
        InvokeBody::Raw(b) => Cow::Borrowed(b.as_slice()),
        InvokeBody::Json(v) => Cow::Owned(serde_json::from_value(v.clone()).map_err(err)?),
    })
}

/// תוכן ריק = אין קובץ כזה.
#[tauri::command]
pub async fn data_read(d: State<'_, DataDir>, path: String) -> Res<Response> {
    match fs::read(resolve(&d.0, &path)?) {
        Ok(b) => Ok(Response::new(b)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Response::new(Vec::new())),
        Err(e) => Err(err(e)),
    }
}

#[tauri::command]
pub async fn data_write(d: State<'_, DataDir>, request: Request<'_>) -> Res<()> {
    write_atomic(&resolve(&d.0, &header(&request, "path")?)?, &body(&request)?)
}

#[tauri::command]
pub async fn data_remove(d: State<'_, DataDir>, path: String) -> Res<()> {
    match fs::remove_file(resolve(&d.0, &path)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(err(e)),
        _ => Ok(()),
    }
}

/// מחזיר את הנתיב שנבחר, או כלום אם המשתמש ביטל.
#[tauri::command]
pub async fn save_as(app: tauri::AppHandle, last: State<'_, LastSaved>, request: Request<'_>) -> Res<Option<String>> {
    let name = header(&request, "name")?;
    let mut dialog = app.dialog().file().set_file_name(&name);
    if let Some(w) = app.get_webview_window("main") { dialog = dialog.set_parent(&w); }
    if let Some(ext) = Path::new(&name).extension().and_then(|e| e.to_str()) {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext]);
    }
    let Some(chosen) = dialog.blocking_save_file() else { return Ok(None) };
    let path = chosen.into_path().map_err(err)?;
    write_atomic(&path, &body(&request)?)?;
    let shown = path.display().to_string();
    *last.0.lock().map_err(err)? = Some(path);
    Ok(Some(shown))
}

#[tauri::command]
pub async fn reveal_saved(last: State<'_, LastSaved>) -> Res<()> {
    let path = last.0.lock().map_err(err)?.clone().ok_or("עדיין לא נשמר קובץ")?;
    let mut cmd = std::process::Command::new("explorer");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.raw_arg(format!("/select,\"{}\"", path.display()));
    }
    #[cfg(not(windows))]
    cmd.arg(&path);
    cmd.spawn().map(|_| ()).map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_inside_the_data_dir() {
        let d = Path::new("C:\\data");
        assert_eq!(resolve(d, "recovery.zip").unwrap(), d.join("recovery.zip"));
        for bad in ["", "..", "../x", "a/../../x", "/x", "\\x", "C:x", "C:\\x", "x:stream", "\\\\server\\x"] {
            assert!(resolve(d, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn replaces_the_old_file() {
        let p = std::env::temp_dir().join("imudify-שמירה.txt");
        write_atomic(&p, b"one").unwrap();
        write_atomic(&p, b"two").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"two");
        assert!(!p.with_extension("txt.tmp").exists());
        fs::remove_file(p).unwrap();
    }
}
