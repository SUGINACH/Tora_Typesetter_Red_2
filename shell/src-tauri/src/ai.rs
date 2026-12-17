//! Gemini. המפתח נשמר במנהל האישורים של Windows; הממשק יודע רק אם יש מפתח.
use crate::{err, Res};
use serde_json::{json, Value};
use std::{sync::{Arc, Mutex}, thread::sleep, time::{Duration, Instant}};

const SERVICE: &str = "Imudify";
const USER: &str = "gemini-api-key";
/// הרווח בין פנייה לפנייה, כמו ב-TorahTypeset
const GAP: Duration = Duration::from_millis(1200);

fn entry(user: &str) -> Res<keyring::Entry> { keyring::Entry::new(SERVICE, user).map_err(err) }

fn stored(user: &str) -> Res<Option<String>> {
    match entry(user)?.get_password() {
        Ok(k) => Ok(Some(k)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(err(e)),
    }
}

fn store(user: &str, key: &str) -> Res<()> {
    let key = key.trim();
    if key.is_empty() || key.len() > 500 || !key.chars().all(|c| c.is_ascii_graphic()) {
        return Err("המפתח אינו תקין: יש להדביק אותו בשלמותו, בלי רווחים".into());
    }
    entry(user)?.set_password(key).map_err(err)
}

fn clear(user: &str) -> Res<()> {
    match entry(user)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(err(e)),
    }
}

#[tauri::command]
pub async fn ai_key_status() -> Res<bool> { Ok(stored(USER)?.is_some()) }
#[tauri::command]
pub async fn ai_key_set(key: String) -> Res<()> { store(USER, &key) }
#[tauri::command]
pub async fn ai_key_clear() -> Res<()> { clear(USER) }

/// הפנייה חוסמת, ולכן היא רצה בחוט נפרד. המודלים נוסים לפי הסדר.
#[tauri::command]
pub async fn ai_generate(prompt: String, models: Vec<String>) -> Res<String> {
    tauri::async_runtime::spawn_blocking(move || generate(&prompt, &models)).await.map_err(err)?
}

fn explain(status: u16) -> String {
    match status {
        400 => "השירות דחה את הבקשה (400). ייתכן שהמפתח שגוי".into(),
        401 | 403 => format!("המפתח נדחה ({status}). יש לבדוק אותו ב-Google AI Studio"),
        404 => "המודל אינו זמין (404)".into(),
        429 => "נגמרה המכסה של המפתח (429). אפשר לנסות שוב מאוחר יותר".into(),
        s if s >= 500 => format!("השירות אינו זמין כרגע ({s})"),
        s => format!("השירות החזיר שגיאה {s}"),
    }
}

fn wait_for_turn() {
    static LAST: Mutex<Option<Instant>> = Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(rest) = last.and_then(|t| GAP.checked_sub(t.elapsed())) { sleep(rest); }
    *last = Some(Instant::now());
}

fn generate(prompt: &str, models: &[String]) -> Res<String> {
    let key = stored(USER)?.ok_or("לא נשמר מפתח Gemini")?;
    let agent = ureq::AgentBuilder::new()
        .tls_connector(Arc::new(native_tls::TlsConnector::new().map_err(err)?))
        .timeout(Duration::from_secs(90))
        .build();
    let request = json!({
        "contents": [{ "parts": [{ "text": prompt }] }],
        "generationConfig": { "responseMimeType": "application/json" }
    });
    let mut last = "לא נבחר מודל".to_string();
    for model in models.iter().filter(|m| m.chars().all(|c| c.is_ascii_alphanumeric() || "-.".contains(c))) {
        let url = format!("https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent");
        for attempt in 0..2 {
            wait_for_turn();
            match agent.post(&url).set("x-goog-api-key", &key).send_json(&request) {
                Ok(r) => {
                    let v: Value = r.into_json().map_err(err)?;
                    if let Some(t) = v.pointer("/candidates/0/content/parts/0/text").and_then(Value::as_str) {
                        return Ok(t.to_string());
                    }
                    last = "התקבלה תשובה ריקה".into();
                    break;
                }
                Err(ureq::Error::Status(code, _)) => {
                    last = explain(code);
                    match code {
                        401 | 403 => return Err(last),
                        429 | 503 if attempt == 0 => sleep(Duration::from_secs(5)),
                        _ => break,
                    }
                }
                Err(ureq::Error::Transport(t)) => {
                    last = format!("אין חיבור לשירות ({})", t.kind());
                    if attempt == 1 { return Err(last); }
                    sleep(Duration::from_secs(3));
                }
            }
        }
    }
    Err(last)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn key_lives_in_the_credential_manager() {
        let user = "gemini-api-key-test";
        assert!(store(user, "has space").is_err());
        store(user, "  test-value  ").unwrap();
        assert_eq!(stored(user).unwrap().as_deref(), Some("test-value"));
        clear(user).unwrap();
        clear(user).unwrap();
        assert_eq!(stored(user).unwrap(), None);
    }
}
