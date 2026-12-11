// «Остров на реке» as a Windows screensaver: the WebView2 shell (started by OstrovNaReke.scr, see ../scr).
//   /s        the screensaver: a borderless window with the scene on every monitor, closed by any input
//   /c[:h]    the settings window («Параметры» in the Windows screensaver settings); no arguments — the same
//   /p <h>    the small preview inside the Windows settings window: a still picture of the island
#![windows_subsystem = "windows"]
use std::{borrow::Cow, fs, path::PathBuf};
use tao::{
  dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
  event::{Event, WindowEvent},
  event_loop::{ControlFlow, EventLoopBuilder},
  platform::windows::WindowBuilderExtWindows,
  window::{Fullscreen, WindowBuilder},
};
use wry::{http::Response, WebContext, WebViewBuilder, WebViewBuilderExtWindows};

static GAME: &[u8] = include_bytes!("../../../index.html");
static SETTINGS_HTML: &str = include_str!("settings.html");
static PREVIEW_JPG: &[u8] = include_bytes!("preview.jpg");

#[derive(Clone)]
struct Settings { snd: bool, vol: f64, cycle: u32, wx: String, cap: String }
impl Default for Settings {
  fn default() -> Self { Settings { snd: false, vol: 0.7, cycle: 25, wx: "auto".into(), cap: "auto".into() } }
}
// the settings file is tiny and written only by us: a flat JSON object read with a few string searches
fn field<'a>(s: &'a str, k: &str) -> Option<&'a str> {
  let i = s.find(&format!("\"{}\"", k))? + k.len() + 2; let r = s[i..].trim_start().strip_prefix(':')?.trim_start();
  let end = if r.starts_with('"') { 1 + r[1..].find('"')? + 1 } else { r.find(|c| c == ',' || c == '}').unwrap_or(r.len()) };
  Some(r[..end].trim().trim_matches('"'))
}
fn settings_path() -> PathBuf {
  PathBuf::from(std::env::var("APPDATA").unwrap_or_else(|_| ".".into())).join("OstrovNaReke").join("settings.json")
}
fn load_settings() -> Settings {
  let mut s = Settings::default();
  if let Ok(t) = fs::read_to_string(settings_path()) {
    if let Some(v) = field(&t, "snd") { s.snd = v == "true"; }
    if let Some(v) = field(&t, "vol").and_then(|v| v.parse().ok()) { s.vol = f64::clamp(v, 0.0, 1.0); }
    if let Some(v) = field(&t, "cycle").and_then(|v| v.parse().ok()) { s.cycle = v; }
    if let Some(v) = field(&t, "wx") { if ["auto", "clear", "partly", "overcast", "fog", "rain", "storm"].contains(&v) { s.wx = v.into(); } }
    if let Some(v) = field(&t, "cap") { if ["auto", "60", "30"].contains(&v) { s.cap = v.into(); } }
  }
  s
}
fn settings_json(s: &Settings) -> String {
  format!("{{\"snd\":{},\"vol\":{},\"cycle\":{},\"wx\":\"{}\",\"cap\":\"{}\"}}", s.snd, s.vol, s.cycle, s.wx, s.cap)
}
fn data_dir() -> PathBuf {
  PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".into())).join("OstrovNaReke").join("WebView2")
}
fn message(text: &str) {
  let w: Vec<u16> = text.encode_utf16().chain(Some(0)).collect(); let t: Vec<u16> = "Остров на реке".encode_utf16().chain(Some(0)).collect();
  unsafe { windows_sys::Win32::UI::WindowsAndMessaging::MessageBoxW(std::ptr::null_mut(), w.as_ptr(), t.as_ptr(), 0x10); }
}
const NO_WEBVIEW: &str = "Не удалось запустить WebView2 — компонент Windows, в котором работает заставка.\n\nУстановите «Microsoft Edge WebView2 Runtime» с сайта Microsoft и запустите заставку снова.";

enum Mode { Saver, Config, Preview(isize), Nothing }
fn mode() -> Mode {
  let a: Vec<String> = std::env::args().skip(1).collect();
  let Some(first) = a.first() else { return Mode::Config };
  let f = first.to_lowercase(); let f = f.trim_start_matches(|c| c == '/' || c == '-');
  match f.chars().next() {
    Some('s') => Mode::Saver,
    Some('p') => {
      let rest = f[1..].trim_start_matches(':').trim();
      let h = rest.parse::<isize>().ok().or_else(|| a.get(1).and_then(|s| s.trim().parse().ok()));
      h.map(Mode::Preview).unwrap_or(Mode::Nothing)
    }
    _ => Mode::Config,
  }
}

enum Ev { Quit, Saved }

fn main() {
  match mode() {
    Mode::Saver => saver(),
    Mode::Config => config(),
    Mode::Preview(h) => preview(h),
    Mode::Nothing => {}
  }
}

fn browser_args() -> String {
  // wry's own defaults, the sound allowed to start by itself, and no slowing down of the windows that are not focused
  // (with several monitors only one window has the focus)
  "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required \
   --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows".into()
}

fn saver() {
  let st = load_settings();
  let el = EventLoopBuilder::<Ev>::with_user_event().build();
  let proxy = el.create_proxy();
  let mons: Vec<_> = el.available_monitors().collect();
  let primary = el.primary_monitor();
  let cap = match st.cap.as_str() { "30" => 30, "60" => 0, _ => if mons.len() > 1 { 30 } else { 0 } };
  let mut ctx = WebContext::new(Some(data_dir()));
  let mut keep = Vec::new();
  for (i, m) in mons.iter().enumerate() {
    let is_primary = primary.as_ref().map(|p| p.position() == m.position()).unwrap_or(i == 0);
    let w = WindowBuilder::new()
      .with_title("Остров на реке")
      .with_decorations(false)
      .with_position(m.position())
      .with_inner_size(m.size())
      .with_fullscreen(Some(Fullscreen::Borderless(Some(m.clone()))))
      .with_always_on_top(true)
      .with_skip_taskbar(true)
      .build(&el)
      .expect("window");
    w.set_cursor_visible(false);
    let url = format!(
      "http://ostrov.localhost/index.html?saver=1&snd={}&vol={}&cycle={}&wx={}&cap={}&mon={}",
      if st.snd && is_primary { 1 } else { 0 }, st.vol, st.cycle, st.wx, cap, i
    );
    let p = proxy.clone();
    let wv = WebViewBuilder::with_web_context(&mut ctx)
      .with_additional_browser_args(browser_args())
      .with_autoplay(true)
      .with_devtools(false)
      .with_browser_accelerator_keys(false)
      .with_background_color((0, 0, 0, 255))
      .with_custom_protocol("ostrov".into(), |_id, req| {
        let path = req.uri().path();
        if path == "/" || path.ends_with("index.html") {
          Response::builder().header("Content-Type", "text/html; charset=utf-8").body(Cow::Borrowed(GAME)).unwrap()
        } else {
          Response::builder().status(404).body(Cow::Borrowed(&b""[..])).unwrap()
        }
      })
      .with_ipc_handler(move |r| { if r.body() == "quit" { let _ = p.send_event(Ev::Quit); } })
      .with_url(url)
      .build(&w);
    match wv { Ok(wv) => keep.push((w, wv)), Err(_) => { message(NO_WEBVIEW); return; } }
  }
  el.run(move |e, _, cf| {
    *cf = ControlFlow::Wait;
    match e {
      Event::UserEvent(Ev::Quit) => *cf = ControlFlow::Exit,
      Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => *cf = ControlFlow::Exit,
      Event::WindowEvent { event: WindowEvent::KeyboardInput { .. }, .. } => *cf = ControlFlow::Exit,
      Event::LoopDestroyed => { keep.clear(); }
      _ => {}
    }
  });
}

fn config() {
  let st = load_settings();
  let el = EventLoopBuilder::<Ev>::with_user_event().build();
  let proxy = el.create_proxy();
  let w = WindowBuilder::new()
    .with_title("Остров на реке — параметры заставки")
    .with_inner_size(LogicalSize::new(460.0, 560.0))
    .with_resizable(false)
    .with_maximizable(false)
    .with_minimizable(false)
    .build(&el)
    .expect("window");
  let html = SETTINGS_HTML.replace("/*SETTINGS*/", &settings_json(&st)).replace("/*VERSION*/", env!("CARGO_PKG_VERSION"));
  let mut ctx = WebContext::new(Some(data_dir()));
  let wv = WebViewBuilder::with_web_context(&mut ctx)
    .with_devtools(false)
    .with_html(html)
    .with_ipc_handler(move |r| {
      let b = r.body();
      if let Some(j) = b.strip_prefix("save:") {
        let mut s = Settings::default();
        if let Some(v) = field(j, "snd") { s.snd = v == "true"; }
        if let Some(v) = field(j, "vol").and_then(|v| v.parse().ok()) { s.vol = f64::clamp(v, 0.0, 1.0); }
        if let Some(v) = field(j, "cycle").and_then(|v| v.parse().ok()) { s.cycle = v; }
        if let Some(v) = field(j, "wx") { s.wx = v.into(); }
        if let Some(v) = field(j, "cap") { s.cap = v.into(); }
        let p = settings_path(); if let Some(d) = p.parent() { let _ = fs::create_dir_all(d); }
        let _ = fs::write(p, settings_json(&s));
        let _ = proxy.send_event(Ev::Saved);
      } else if b == "cancel" { let _ = proxy.send_event(Ev::Quit); }
    })
    .build(&w);
  let wv = match wv { Ok(v) => v, Err(_) => { message(NO_WEBVIEW); return; } };
  let mut keep = Some((w, wv));
  el.run(move |e, _, cf| {
    *cf = ControlFlow::Wait;
    match e {
      Event::UserEvent(_) | Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => { keep = None; *cf = ControlFlow::Exit; }
      _ => {}
    }
  });
}

fn preview(parent: isize) {
  use windows_sys::Win32::{Foundation::RECT, UI::WindowsAndMessaging::{GetClientRect, IsWindow}};
  let mut rc = RECT { left: 0, top: 0, right: 152, bottom: 112 };
  unsafe { GetClientRect(parent as _, &mut rc); }
  let el = EventLoopBuilder::<Ev>::with_user_event().build();
  let w = WindowBuilder::new()
    .with_decorations(false)
    .with_parent_window(parent)
    .with_position(PhysicalPosition::new(0, 0))
    .with_inner_size(PhysicalSize::new((rc.right - rc.left).max(1) as u32, (rc.bottom - rc.top).max(1) as u32))
    .build(&el)
    .expect("window");
  let mut ctx = WebContext::new(Some(data_dir()));
  let html: &'static str = "<!doctype html><html><body style=\"margin:0;background:#000;overflow:hidden\"><img src=\"http://ostrov.localhost/preview.jpg\" style=\"width:100vw;height:100vh;object-fit:cover;display:block\"></body></html>";
  let wv = WebViewBuilder::with_web_context(&mut ctx)
    .with_devtools(false)
    .with_background_color((0, 0, 0, 255))
    .with_custom_protocol("ostrov".into(), move |_id, req| {
      if req.uri().path().ends_with(".jpg") { Response::builder().header("Content-Type", "image/jpeg").body(Cow::Borrowed(PREVIEW_JPG)).unwrap() }
      else { Response::builder().header("Content-Type", "text/html; charset=utf-8").body(Cow::Borrowed(html.as_bytes())).unwrap() }
    })
    .with_url("http://ostrov.localhost/")
    .build(&w);
  let Ok(wv) = wv else { return };
  let mut keep = Some((w, wv));
  el.run(move |e, _, cf| {
    // the settings window closes the preview by destroying its parent: check now and then that it is still there
    *cf = ControlFlow::WaitUntil(std::time::Instant::now() + std::time::Duration::from_millis(500));
    let gone = unsafe { IsWindow(parent as _) } == 0;
    if gone || matches!(e, Event::WindowEvent { event: WindowEvent::Destroyed, .. }) { keep = None; *cf = ControlFlow::Exit; }
  });
}
