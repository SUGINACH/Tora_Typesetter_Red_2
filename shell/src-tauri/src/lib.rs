//! המעטפת: קבצים, גופני Windows ו-Gemini. העימוד כולו רץ ב-webview.
mod ai;
mod files;
mod fonts;

use tauri::Manager;

pub(crate) type Res<T> = Result<T, String>;
pub(crate) fn err<E: std::fmt::Display>(e: E) -> String { e.to_string() }

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = match std::env::var_os("IMUDIFY_DATA_DIR") {
                Some(p) => p.into(),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&dir)?;
            app.manage(files::DataDir(dir));
            app.manage(files::LastSaved::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            fonts::system_fonts, fonts::font_bytes,
            files::data_read, files::data_write, files::data_remove, files::save_as, files::reveal_saved,
            ai::ai_key_status, ai::ai_key_set, ai::ai_key_clear, ai::ai_generate
        ])
        .run(tauri::generate_context!())
        .expect("error while running Imudify");
}
