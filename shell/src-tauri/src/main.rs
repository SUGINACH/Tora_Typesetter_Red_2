// בלי חלון מסוף נוסף ב-Windows
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() { imudify_lib::run() }
