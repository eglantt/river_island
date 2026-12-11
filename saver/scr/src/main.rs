// OstrovNaReke.scr — the file Windows runs as the screensaver. WebView2 needs WebView2Loader.dll next to the program
// that uses it, so the program (ostrov-app.exe, with the game inside) and the dll travel inside this file: on the
// first start they are unpacked to %LOCALAPPDATA%\OstrovNaReke\<version>\ and then simply run with the same
// arguments (/s, /c, /p <window>). This file waits for it and exits with it.
#![windows_subsystem = "windows"]
use std::{fs, path::PathBuf, process::Command};

static APP: &[u8] = include_bytes!(env!("OSTROV_APP"));
static DLL: &[u8] = include_bytes!(env!("OSTROV_DLL"));

fn put(path: &PathBuf, data: &[u8]) -> std::io::Result<()> {
  if fs::metadata(path).map(|m| m.len() == data.len() as u64).unwrap_or(false) { return Ok(()); }
  // write next to it and rename: two copies started at once (the preview and the settings) do not get a half file
  let tmp = path.with_extension(format!("tmp{}", std::process::id()));
  fs::write(&tmp, data)?;
  if fs::rename(&tmp, path).is_err() { let _ = fs::remove_file(&tmp); }
  Ok(())
}

fn message(text: &str) {
  let w: Vec<u16> = text.encode_utf16().chain(Some(0)).collect(); let t: Vec<u16> = "Остров на реке".encode_utf16().chain(Some(0)).collect();
  unsafe { windows_sys::Win32::UI::WindowsAndMessaging::MessageBoxW(std::ptr::null_mut(), w.as_ptr(), t.as_ptr(), 0x10); }
}

fn main() {
  let base = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_else(|_| std::env::temp_dir().to_string_lossy().into()))
    .join("OstrovNaReke").join(env!("CARGO_PKG_VERSION"));
  let app = base.join("ostrov-app.exe");
  let ok = fs::create_dir_all(&base).and_then(|_| put(&base.join("WebView2Loader.dll"), DLL)).and_then(|_| put(&app, APP));
  if let Err(e) = ok { message(&format!("Не удалось распаковать заставку в папку\n{}\n\n{}", base.display(), e)); return; }
  let code = Command::new(&app).args(std::env::args().skip(1)).status().map(|s| s.code().unwrap_or(0)).unwrap_or_else(|e| { message(&format!("Не удалось запустить заставку:\n{}", e)); 1 });
  std::process::exit(code);
}
