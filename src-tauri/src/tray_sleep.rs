/*
 * Implement tray sleep behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WindowEvent};

use crate::audio_engine::NativeAudioPlayerState;

pub fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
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
            trim_current_process_working_set();
        }
        WindowEvent::Focused(focused) => {
            prev_focused.store(*focused, Ordering::Relaxed);
            let minimized = window.is_minimized().unwrap_or(false);
            let was_minimized = prev_minimized.swap(minimized, Ordering::Relaxed);
            if minimized && !was_minimized {
                trim_current_process_working_set();
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn trim_memory() {
    trim_current_process_working_set();
}

fn trim_current_process_working_set() {
    #[cfg(target_os = "windows")]
    unsafe {
        let _ = windows::Win32::System::ProcessStatus::EmptyWorkingSet(
            windows::Win32::System::Threading::GetCurrentProcess(),
        );
    }
}
