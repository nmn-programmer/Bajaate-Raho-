/*
 * Start the native Tauri desktop application.
 * Register Rust commands and initialize desktop plugins and services.
 * Connects native modules to the JavaScript bridge in `lib/native/`.
 */

// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use tauri::{Emitter, Manager};

mod audio_engine;
mod audio_payload;
mod buffered_source;
mod dsp_engine;
mod duplicate_archiver;
mod folder_watcher;
mod library_scanner;
mod local_paths;
mod media_controls;
mod native_decoder;
mod remote_bridge;
mod sidecars;
mod startup;
mod tag_writer;
mod tray_sleep;

use audio_engine::{
    list_audio_output_devices, native_audio_analyze_lufs, native_audio_get_status,
    native_audio_get_visualizer_frame, native_audio_pause, native_audio_play,
    native_audio_preload_next, native_audio_resume, native_audio_seek,
    native_audio_set_visualizer_active, native_audio_set_volume, native_audio_stop,
    native_audio_update_dsp, set_audio_output_device, set_playback_behavior_config,
    NativeAudioPlayerState,
};
use duplicate_archiver::{
    archive_identical_duplicates, list_archived_duplicates, restore_archived_duplicate,
};
use folder_watcher::{watch_local_folders, FolderWatcherState};
use library_scanner::{
    diagnose_audio_with_ffprobe, probe_audio_file, repair_audio_with_ffmpeg, resolve_audio_path,
    reveal_file, scan_local_folder, scan_local_folder_progress,
};
use media_controls::{attach_os_media_controls, native_media_update_state, OsMediaControlsState};
use remote_bridge::{
    fetch_remote_drive_audio, remote_drive_sync, tauri_fetch_image_data_url, tauri_http_request,
    tauri_transcode_audio_bytes,
};
use startup::{set_startup_options, should_start_hidden};
use tag_writer::{export_audio_with_tags, rewrite_and_archive_track, write_audio_tags};
use tray_sleep::{
    handle_window_event, native_tray_update_state, setup_tray, show_and_focus_main_window,
    trim_memory,
};

fn main() {
    #[cfg(target_os = "windows")]
    {
        if std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_err() {
            std::env::set_var(
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                "--disable-service-workers --disable-background-networking --disable-features=TranslateUI --enable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling --renderer-process-limit=1 --disable-breakpad --disable-component-update",
            );
        }
    }

    #[cfg(target_os = "linux")]
    {
        // Smooth WebKitGTK rendering under Wayland and X11 on Arch Linux & CachyOS (Intel/AMD/Nvidia)
        if std::env::var("GDK_BACKEND").is_err() {
            std::env::set_var("GDK_BACKEND", "wayland,x11");
        }
        if std::env::var("WEBKIT_FORCE_COMPOSITING_MODE").is_err() {
            std::env::set_var("WEBKIT_FORCE_COMPOSITING_MODE", "1");
        }
        if std::env::var("WEBKIT_DISABLE_COMPOSITING_MODE").is_err() {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "0");
        }
        if std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").is_err() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "0");
        }
        if std::env::var("WEBKIT_USE_POLICY_CACHE").is_err() {
            std::env::set_var("WEBKIT_USE_POLICY_CACHE", "1");
        }
        if std::env::var("LIBVA_DRIVER_NAME").is_err() {
            std::env::set_var("LIBVA_DRIVER_NAME", "iHD");
        }
    }

    let audio_player_state = NativeAudioPlayerState::new();
    let os_media_state = OsMediaControlsState::empty();
    let folder_watcher_state = FolderWatcherState::empty();
    let prev_minimized = Arc::new(AtomicBool::new(false));
    let prev_focused = Arc::new(AtomicBool::new(true));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            show_and_focus_main_window(app);
            let _ = app.emit(
                "single-instance",
                serde_json::json!({
                    "args": args,
                    "cwd": cwd
                }),
            );
        }))
        .manage(audio_player_state)
        .manage(os_media_state)
        .manage(folder_watcher_state)
        .setup(|app| {
            app.state::<NativeAudioPlayerState>()
                .attach_app_handle(app.handle().clone());
            attach_os_media_controls(app);
            setup_tray(app)?;
            let start_hidden = should_start_hidden(app.handle()).map_err(std::io::Error::other)?;
            if !start_hidden {
                if let Some(window) = app.get_webview_window("main") {
                    window.show()?;
                }
            }
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .on_window_event(move |window, event| {
            handle_window_event(window, event, &prev_minimized, &prev_focused);
        })
        .invoke_handler(tauri::generate_handler![
            scan_local_folder,
            scan_local_folder_progress,
            probe_audio_file,
            diagnose_audio_with_ffprobe,
            repair_audio_with_ffmpeg,
            write_audio_tags,
            rewrite_and_archive_track,
            export_audio_with_tags,
            archive_identical_duplicates,
            list_archived_duplicates,
            restore_archived_duplicate,
            reveal_file,
            trim_memory,
            resolve_audio_path,
            watch_local_folders,
            native_audio_play,
            native_audio_preload_next,
            native_audio_pause,
            native_audio_resume,
            native_audio_seek,
            native_audio_set_volume,
            native_audio_stop,
            native_audio_get_status,
            native_audio_update_dsp,
            native_audio_analyze_lufs,
            native_audio_set_visualizer_active,
            native_audio_get_visualizer_frame,
            list_audio_output_devices,
            set_audio_output_device,
            set_playback_behavior_config,
            native_media_update_state,
            native_tray_update_state,
            set_startup_options,
            remote_drive_sync,
            fetch_remote_drive_audio,
            tauri_fetch_image_data_url,
            tauri_transcode_audio_bytes,
            tauri_http_request
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bajaate Raho desktop application");
}
