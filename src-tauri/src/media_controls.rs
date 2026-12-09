/*
 * Implement media controls behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use std::ffi::c_void;
use std::sync::Mutex;
use std::time::Duration;

use serde::Deserialize;
use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig,
};
use tauri::{Emitter, Manager, State};

#[derive(Default)]
pub struct OsMediaControlsState {
    controls: Mutex<Option<MediaControls>>,
}

impl OsMediaControlsState {
    pub fn empty() -> Self {
        Self::default()
    }

    fn install(&self, controls: MediaControls) {
        if let Ok(mut slot) = self.controls.lock() {
            *slot = Some(controls);
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsMediaStatePayload {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub cover_url: Option<String>,
    pub duration_secs: Option<f64>,
    pub position_secs: Option<f64>,
    pub playback_state: String,
}

fn seconds(value: Option<f64>) -> Option<Duration> {
    value
        .filter(|seconds| seconds.is_finite() && *seconds >= 0.0)
        .map(Duration::from_secs_f64)
}

pub fn attach_os_media_controls(app: &mut tauri::App) {
    let hwnd = {
        #[cfg(target_os = "windows")]
        {
            let Some(window) = app.get_webview_window("main") else {
                return;
            };
            let Ok(hwnd) = window.hwnd() else {
                return;
            };
            Some(hwnd.0 as *mut c_void)
        }
        #[cfg(not(target_os = "windows"))]
        {
            None
        }
    };

    let config = PlatformConfig {
        dbus_name: "com.bajaateraho.desktop",
        display_name: "Bajaate Raho",
        hwnd,
    };
    let Ok(mut controls) = MediaControls::new(config) else {
        return;
    };

    let app_handle = app.handle().clone();
    if controls
        .attach(move |event| {
            let action = match event {
                // Keep explicit play and pause requests distinct. Headset buttons
                // may send either one, while the OS play/pause button sends Toggle.
                MediaControlEvent::Play => Some("play"),
                MediaControlEvent::Pause => Some("pause"),
                MediaControlEvent::Toggle => Some("toggle"),
                MediaControlEvent::Next => Some("next"),
                MediaControlEvent::Previous => Some("prev"),
                MediaControlEvent::Stop => Some("stop"),
                _ => None,
            };
            if let Some(action) = action {
                let _ = app_handle.emit(
                    "native-media-action",
                    serde_json::json!({ "action": action }),
                );
            }
        })
        .is_ok()
    {
        app.state::<OsMediaControlsState>().install(controls);
    }
}

#[tauri::command]
pub fn native_media_update_state(
    state: State<'_, OsMediaControlsState>,
    payload: OsMediaStatePayload,
) {
    let Ok(mut controls) = state.controls.lock() else {
        return;
    };
    let Some(controls) = controls.as_mut() else {
        return;
    };

    let position = seconds(payload.position_secs).map(MediaPosition);
    let playback = match payload.playback_state.as_str() {
        "playing" => MediaPlayback::Playing { progress: position },
        "paused" => MediaPlayback::Paused { progress: position },
        _ => MediaPlayback::Stopped,
    };
    let _ = controls.set_playback(playback);
    let _ = controls.set_metadata(MediaMetadata {
        title: payload.title.as_deref(),
        artist: payload.artist.as_deref(),
        album: payload.album.as_deref(),
        cover_url: payload.cover_url.as_deref(),
        duration: seconds(payload.duration_secs),
    });
}
