// JARVIS Tauri main entrypoint
use base64::Engine as _;
use serde::Serialize;
use tauri::{Manager, Emitter};
use tauri::tray::{TrayIconBuilder, MouseButton, MouseButtonState};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(Serialize)]
struct CaptureResult {
    width: u32,
    height: u32,
    base64: String,
}

#[tauri::command]
fn toggle_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        let visible = w.is_visible().unwrap_or(false);
        if visible {
            w.hide().map_err(|e| e.to_string())?;
        } else {
            w.show().map_err(|e| e.to_string())?;
            w.set_focus().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Capture the primary monitor and return base64 PNG.
/// No permission popup, no user picker — instant.
#[tauri::command]
fn capture_primary_screen() -> Result<String, String> {
    use screenshots::Screen;
    let screens = Screen::all().map_err(|e| e.to_string())?;
    let screen = screens.into_iter().next().ok_or("no screen found")?;
    let img = screen.capture().map_err(|e| e.to_string())?;
    // image::ImageBuffer<Rgba<u8>, _> -> PNG bytes
    let mut buf: Vec<u8> = Vec::new();
    img.write_to(&mut std::io::Cursor::new(&mut buf), image::ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::STANDARD.encode(buf))
}

/// Stub: starts a wake-word listener.
/// Replace this with Picovoice Porcupine in production:
///   - Add `pv_porcupine = "..."` and `pv_recorder = "..."` to Cargo.toml
///   - Spawn a thread that reads frames and emits "jarvis://wake" via app.emit()
#[tauri::command]
fn start_wake_listener(_keyword: String, _access_key: String) -> Result<(), String> {
    // Intentionally a no-op until you wire Porcupine. The browser SpeechRecognition
    // wake word still works inside the WebView even without this.
    Ok(())
}

#[tauri::command]
fn stop_wake_listener() -> Result<(), String> {
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        let _ = toggle_window(app.clone());
                    }
                })
                .build(),
        )
        .setup(|app| {
            // System tray
            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("JARVIS")
                .on_tray_icon_event(|tray, ev| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        let app = tray.app_handle();
                        let _ = toggle_window(app.clone());
                    }
                })
                .build(app)?;

            // Global hotkey: Ctrl+Space toggles the window
            let gs = app.global_shortcut();
            let _ = gs.register("CommandOrControl+Space");

            // Emit a startup event the WebView can react to
            let _ = app.emit("jarvis://ready", ());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            toggle_window,
            capture_primary_screen,
            start_wake_listener,
            stop_wake_listener
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
