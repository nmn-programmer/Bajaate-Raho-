/*
 * Implement tray sleep behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};

use crate::audio_engine::NativeAudioPlayerState;

fn emit_window_state(app: &AppHandle, is_minimized: bool, is_focused: bool) {
    let _ = app.emit(
        "desktop-window-state",
        serde_json::json!({
            "isMinimized": is_minimized,
            "isFocused": is_focused
        }),
    );
}

fn is_audio_playing(app: &AppHandle) -> bool {
    app.try_state::<NativeAudioPlayerState>()
        .is_some_and(|state| state.is_actively_playing())
}

pub fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        emit_window_state(app, false, true);
    }
}

pub fn setup_tray(app: &mut tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Bajaate Raho", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;

    let mut tray = TrayIconBuilder::with_id("bajaate-raho")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("Bajaate Raho")
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_and_focus_main_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show_and_focus_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

pub fn handle_window_event(
    window: &tauri::Window,
    event: &WindowEvent,
    prev_minimized: &AtomicBool,
    prev_focused: &AtomicBool,
) {
    match event {
        WindowEvent::CloseRequested { api, .. }
            if window
                .try_state::<NativeAudioPlayerState>()
                .is_some_and(|state| state.should_close_to_tray()) =>
        {
            api.prevent_close();
            let _ = window.hide();
            prev_minimized.store(true, Ordering::Relaxed);
            prev_focused.store(false, Ordering::Relaxed);
            emit_window_state(window.app_handle(), true, false);
            if !is_audio_playing(window.app_handle()) {
                trim_current_process_working_set();
            }
        }
        WindowEvent::Focused(focused) => {
            let was_focused = prev_focused.swap(*focused, Ordering::Relaxed);
            let minimized = window.is_minimized().unwrap_or(false);
            let was_minimized = prev_minimized.swap(minimized, Ordering::Relaxed);
            if minimized != was_minimized || *focused != was_focused {
                emit_window_state(window.app_handle(), minimized, *focused);
            }
            if minimized && !was_minimized && !is_audio_playing(window.app_handle()) {
                trim_current_process_working_set();
            }
        }
        WindowEvent::Resized(_) => {
            let minimized = window.is_minimized().unwrap_or(false);
            let was_minimized = prev_minimized.swap(minimized, Ordering::Relaxed);
            if minimized != was_minimized {
                let focused = prev_focused.load(Ordering::Relaxed);
                emit_window_state(window.app_handle(), minimized, focused);
                if minimized && !is_audio_playing(window.app_handle()) {
                    trim_current_process_working_set();
                }
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn trim_memory(state: tauri::State<'_, NativeAudioPlayerState>) {
    // Avoid paging out live decoded PCM ring buffers while native playback is active.
    if !state.is_actively_playing() {
        trim_current_process_working_set();
    }
}

fn trim_current_process_working_set() {
    #[cfg(target_os = "windows")]
    unsafe {
        let _ = windows::Win32::System::ProcessStatus::EmptyWorkingSet(
            windows::Win32::System::Threading::GetCurrentProcess(),
        );
    }

    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    unsafe {
        let _ = libc::malloc_trim(0);
    }
}
