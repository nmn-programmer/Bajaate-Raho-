/*
 * Implement audio engine behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use rodio::cpal::traits::{DeviceTrait, HostTrait};
use rodio::{OutputStream, OutputStreamBuilder, Sink, Source};
use serde::{Deserialize, Serialize};
use std::f32::consts::FRAC_PI_2;
use std::fs::File;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::Emitter;

use crate::buffered_source::BufferedDspSource;
use crate::dsp_engine::{
    compute_file_lufs, DspConfigPayload, DspSharedState, DspSource, PlaybackProgressTracker,
    VisualizerFrame,
};
use crate::library_scanner::{read_audio_meta, resolve_audio_file_path};
use crate::native_decoder::{
    open_instrumented_decoder_with_capacity, DecoderTelemetry, InstrumentedDecoder,
};
use crate::tag_writer::set_global_backup_before_write;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeAudioStatus {
    #[serde(rename = "isActive")]
    pub is_active: bool,
    #[serde(rename = "isPlaying")]
    pub is_playing: bool,
    #[serde(rename = "isPaused")]
    pub is_paused: bool,
    #[serde(rename = "isEnded")]
    pub is_ended: bool,
    #[serde(rename = "positionSecs")]
    pub position_secs: f64,
    #[serde(rename = "durationSecs")]
    pub duration_secs: Option<f64>,
    #[serde(rename = "currentFile")]
    pub current_file: Option<String>,
    pub volume: f32,
    #[serde(rename = "decodeStalledPrematurely")]
    pub decode_stalled_prematurely: bool,
    #[serde(rename = "lastDecodeError")]
    pub last_decode_error: Option<String>,
    #[serde(rename = "activeDeviceName")]
    pub active_device_name: Option<String>,
    #[serde(rename = "sampleRate")]
    pub sample_rate: Option<u32>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AudioOutputDeviceInfo {
    pub id: String,
    pub name: String,
    #[serde(rename = "isDefault")]
    pub is_default: bool,
    #[serde(rename = "isActive")]
    pub is_active: bool,
    #[serde(rename = "sampleRate")]
    pub sample_rate: Option<u32>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeAudioEndedPayload {
    #[serde(rename = "filePath")]
    pub file_path: Option<String>,
    #[serde(rename = "positionSecs")]
    pub position_secs: f64,
    #[serde(rename = "durationSecs")]
    pub duration_secs: Option<f64>,
    #[serde(rename = "decodeStalledPrematurely")]
    pub decode_stalled_prematurely: bool,
    #[serde(rename = "lastDecodeError")]
    pub last_decode_error: Option<String>,
    #[serde(rename = "wasPremature")]
    pub was_premature: bool,
}

#[derive(Debug, Deserialize)]
pub struct PlaybackBehaviorConfig {
    #[serde(rename = "closeToTray")]
    pub close_to_tray: Option<bool>,
    #[serde(rename = "pauseOnOutputDisconnect")]
    pub pause_on_output_disconnect: Option<bool>,
    #[serde(rename = "audioOutputDeviceId")]
    pub audio_output_device_id: Option<String>,
    #[serde(rename = "backupBeforeTagWrite")]
    pub backup_before_tag_write: Option<bool>,
    #[serde(rename = "crossfadeDurationSecs")]
    pub crossfade_duration_secs: Option<f32>,
    #[serde(rename = "gaplessPlayback")]
    pub gapless_playback: Option<bool>,
}

pub enum AudioCommand {
    Play {
        file_path: String,
        start_secs: f64,
        volume: f32,
        crossfade_secs: f32,
        pre_buffer_secs: f32,
        measured_lufs: Option<f32>,
        reply: std::sync::mpsc::Sender<Result<(), String>>,
    },
    PreloadNext {
        file_path: String,
        measured_lufs: Option<f32>,
        pre_buffer_secs: f32,
    },
    Pause,
    Resume,
    Seek {
        pos_secs: f64,
        reply: std::sync::mpsc::Sender<Result<(), String>>,
    },
    SetVolume {
        volume: f32,
    },
    SetOutputDevice {
        device_id: String,
        reply: std::sync::mpsc::Sender<Result<(), String>>,
    },
    Stop,
}

struct PreloadedTrack {
    file_path: String,
    pre_buffer_secs: f32,
    source: InstrumentedDecoder,
    telemetry: Arc<DecoderTelemetry>,
    duration_secs: Option<f64>,
    measured_lufs: Option<f32>,
}

const MAX_AUDIO_READ_AHEAD_BYTES: usize = 32 * 1024 * 1024;
const FALLBACK_AUDIO_BITRATE_BYTES_PER_SECOND: f64 = 64.0 * 1024.0;
const OUTPUT_DISCONNECT_GRACE: Duration = Duration::from_millis(1_800);

fn audio_read_ahead_capacity(path: &Path, file: &File, seconds: f32) -> usize {
    let seconds = if seconds.is_finite() && seconds > 0.0 {
        seconds.clamp(3.0, 60.0) as f64
    } else {
        return 8 * 1024;
    };
    let file_size = file
        .metadata()
        .ok()
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let duration = read_audio_meta(path)
        .ok()
        .and_then(|metadata| metadata.duration)
        .map(|duration| duration as f64)
        .filter(|duration| duration.is_finite() && *duration > 0.0);

    let estimated_bytes = duration
        .map(|duration| (file_size as f64 * seconds / duration).ceil() as usize)
        .unwrap_or_else(|| (seconds * FALLBACK_AUDIO_BITRATE_BYTES_PER_SECOND).ceil() as usize);

    let file_bound = (file_size as usize).clamp(8 * 1024, MAX_AUDIO_READ_AHEAD_BYTES);
    estimated_bytes.clamp(8 * 1024, file_bound)
}

fn default_cpal_output_name(host: &rodio::cpal::Host) -> Option<String> {
    host.default_output_device().and_then(|d| d.name().ok())
}

pub fn enumerate_cpal_output_devices(active_name: Option<&str>) -> Vec<AudioOutputDeviceInfo> {
    let host = rodio::cpal::default_host();
    let default_name = default_cpal_output_name(&host);
    let mut devices = Vec::new();
    if let Ok(iter) = host.output_devices() {
        for dev in iter {
            let Ok(name) = dev.name() else { continue };
            let sample_rate = dev.default_output_config().ok().map(|c| c.sample_rate().0);
            let is_default = default_name.as_deref() == Some(name.as_str());
            let is_active = active_name
                .map(|a| a == name.as_str())
                .unwrap_or(is_default);
            devices.push(AudioOutputDeviceInfo {
                id: name.clone(),
                name,
                is_default,
                is_active,
                sample_rate,
            });
        }
    }
    devices
}

type OpenedOutputStream = (OutputStream, Option<String>, Option<u32>, Option<String>);
type PreparedPlaybackTrack = (
    DspSource,
    Arc<DecoderTelemetry>,
    Arc<PlaybackProgressTracker>,
    Option<f64>,
);

fn open_output_stream_for(device_id: &str) -> Result<OpenedOutputStream, String> {
    let host = rodio::cpal::default_host();
    let default_name = default_cpal_output_name(&host);
    let target_device = if device_id.is_empty() || device_id == "system-default" {
        host.default_output_device()
    } else {
        host.output_devices()
            .ok()
            .and_then(|mut devs| devs.find(|d| d.name().ok().as_deref() == Some(device_id)))
            .or_else(|| host.default_output_device())
    };

    let Some(device) = target_device else {
        return Err("No audio output device available".to_string());
    };
    let dev_name = device.name().ok();
    let sample_rate = device
        .default_output_config()
        .ok()
        .map(|c| c.sample_rate().0);
    let builder = OutputStreamBuilder::from_device(device)
        .map_err(|e| format!("Failed to prepare audio device: {e}"))?;
    let stream = builder
        .open_stream_or_fallback()
        .map_err(|e| format!("Failed to open audio output stream: {e}"))?;
    Ok((stream, dev_name, sample_rate, default_name))
}

fn emit_device_changed(
    app_handle: &Arc<Mutex<Option<tauri::AppHandle>>>,
    device_id: &str,
    device_name: Option<&str>,
    sample_rate: Option<u32>,
    reconnected: bool,
) {
    if let Ok(guard) = app_handle.lock() {
        if let Some(ref app) = *guard {
            let _ = app.emit(
                "native-audio-device-changed",
                serde_json::json!({
                    "deviceId": device_id,
                    "deviceName": device_name,
                    "sampleRate": sample_rate,
                    "reconnected": reconnected
                }),
            );
        }
    }
}

fn emit_device_disconnected(app_handle: &Arc<Mutex<Option<tauri::AppHandle>>>) {
    if let Ok(guard) = app_handle.lock() {
        if let Some(ref app) = *guard {
            let _ = app.emit("native-audio-device-disconnected", ());
        }
    }
}

fn emit_native_ended(
    app_handle: &Arc<Mutex<Option<tauri::AppHandle>>>,
    payload: NativeAudioEndedPayload,
) {
    if let Ok(guard) = app_handle.lock() {
        if let Some(ref app) = *guard {
            let _ = app.emit("native-audio-ended", payload);
        }
    }
}

fn emit_crossfade_trigger(
    app_handle: &Arc<Mutex<Option<tauri::AppHandle>>>,
    file_path: Option<&str>,
    remaining_secs: f64,
    crossfade_secs: f32,
) {
    if let Ok(guard) = app_handle.lock() {
        if let Some(ref app) = *guard {
            let _ = app.emit(
                "native-audio-crossfade-trigger",
                serde_json::json!({
                    "filePath": file_path,
                    "remainingSecs": remaining_secs,
                    "crossfadeDurationSecs": crossfade_secs
                }),
            );
        }
    }
}

pub struct NativeAudioPlayerState {
    sender: Mutex<std::sync::mpsc::Sender<AudioCommand>>,
    status: Arc<Mutex<NativeAudioStatus>>,
    dsp_shared: Arc<DspSharedState>,
    app_handle: Arc<Mutex<Option<tauri::AppHandle>>>,
    close_to_tray: Arc<AtomicBool>,
    pause_on_output_disconnect: Arc<AtomicBool>,
    crossfade_duration_bits: Arc<AtomicU32>,
    gapless_playback: Arc<AtomicBool>,
    is_playing_flag: Arc<AtomicBool>,
}

impl NativeAudioPlayerState {
    pub fn attach_app_handle(&self, handle: tauri::AppHandle) {
        if let Ok(mut guard) = self.app_handle.lock() {
            *guard = Some(handle);
        }
    }

    pub fn should_close_to_tray(&self) -> bool {
        self.close_to_tray.load(Ordering::Relaxed)
    }

    pub fn set_close_to_tray(&self, enabled: bool) {
        self.close_to_tray.store(enabled, Ordering::Relaxed);
    }

    pub fn set_pause_on_output_disconnect(&self, enabled: bool) {
        self.pause_on_output_disconnect
            .store(enabled, Ordering::Relaxed);
    }

    pub fn set_crossfade_duration(&self, secs: f32) {
        let clamped = if secs.is_finite() {
            secs.clamp(0.0, 12.0)
        } else {
            0.0
        };
        self.crossfade_duration_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn set_gapless_playback(&self, enabled: bool) {
        self.gapless_playback.store(enabled, Ordering::Relaxed);
    }

    pub fn is_actively_playing(&self) -> bool {
        self.is_playing_flag.load(Ordering::Relaxed)
    }

    pub fn new() -> Self {
        let (tx, rx) = std::sync::mpsc::channel::<AudioCommand>();
        let initial_status = NativeAudioStatus {
            is_active: false,
            is_playing: false,
            is_paused: false,
            is_ended: false,
            position_secs: 0.0,
            duration_secs: None,
            current_file: None,
            volume: 1.0,
            decode_stalled_prematurely: false,
            last_decode_error: None,
            active_device_name: None,
            sample_rate: None,
        };
        let status = Arc::new(Mutex::new(initial_status));
        let thread_status = Arc::clone(&status);
        let dsp_shared = Arc::new(DspSharedState::new());
        let thread_dsp = Arc::clone(&dsp_shared);
        let app_handle = Arc::new(Mutex::new(None::<tauri::AppHandle>));
        let thread_app_handle = Arc::clone(&app_handle);
        let close_to_tray = Arc::new(AtomicBool::new(true));
        let pause_on_output_disconnect = Arc::new(AtomicBool::new(true));
        let thread_pause_on_disconnect = Arc::clone(&pause_on_output_disconnect);
        let crossfade_duration_bits = Arc::new(AtomicU32::new(1.0f32.to_bits()));
        let thread_crossfade_bits = Arc::clone(&crossfade_duration_bits);
        let gapless_playback = Arc::new(AtomicBool::new(true));
        let is_playing_flag = Arc::new(AtomicBool::new(false));
        let thread_is_playing_flag = Arc::clone(&is_playing_flag);

        let _ = std::thread::Builder::new()
            .name("bajaate-native-audio".to_string())
            .spawn(move || {
                let mut selected_device_id = "system-default".to_string();
                let mut active_device_name: Option<String> = None;
                let mut active_sample_rate: Option<u32> = None;
                let mut last_default_device_name: Option<String> = None;

                let mut stream: Option<OutputStream> =
                    match open_output_stream_for(&selected_device_id) {
                        Ok((s, dev_name, sr, def_name)) => {
                            active_device_name = dev_name;
                            active_sample_rate = sr;
                            last_default_device_name = def_name;
                            Some(s)
                        }
                        Err(e) => {
                            eprintln!(
                                "[NativeAudio] Failed to open default audio output stream: {}",
                                e
                            );
                            None
                        }
                    };

                let mut sink: Option<Sink> = None;
                let mut fading_sink: Option<(Sink, f32, Instant, Duration)> = None;
                let mut fade_in_state: Option<(Instant, Duration)> = None;
                let mut preloaded: Option<PreloadedTrack> = None;

                let mut current_file: Option<String> = None;
                let mut current_pre_buffer_secs = 0.0f32;
                let mut current_volume: f32 = 1.0;
                let mut current_duration_secs: Option<f64> = None;
                let mut current_telemetry: Option<Arc<DecoderTelemetry>> = None;
                let mut current_progress: Option<Arc<PlaybackProgressTracker>> = None;
                let mut was_playing = false;
                let mut crossfade_triggered = false;
                let mut decode_stalled_prematurely = false;
                let mut last_decode_error: Option<String> = None;
                let mut last_samples_seen: u64 = 0;
                let mut last_pos_seen: f64 = 0.0;
                let mut last_progress_instant = Instant::now();
                let mut last_topology_check = Instant::now();
                let mut stall_recovery_attempts: u8 = 0;
                let mut pending_default_disconnect: Option<Instant> = None;
                let mut default_disconnect_reported = false;

                let hotswap_stream_and_sink =
                    |target_id: &str,
                     stream_ref: &mut Option<OutputStream>,
                     sink_ref: &mut Option<Sink>,
                     fading_ref: &mut Option<(Sink, f32, Instant, Duration)>,
                     fade_in_ref: &mut Option<(Instant, Duration)>,
                     cur_file: &Option<String>,
                     cur_vol: f32,
                     pre_buffer_secs: f32,
                     telemetry_ref: &mut Option<Arc<DecoderTelemetry>>,
                     progress_ref: &mut Option<Arc<PlaybackProgressTracker>>,
                     dur_ref: &mut Option<f64>,
                     dev_name_ref: &mut Option<String>,
                     sr_ref: &mut Option<u32>,
                     def_name_ref: &mut Option<String>,
                     progress_instant_ref: &mut Instant|
                     -> Result<(), String> {
                        let (resume_pos, was_paused, had_sink) = if let Some(ref s) = sink_ref {
                            let p = progress_ref
                                .as_ref()
                                .map(|pr| pr.position_secs())
                                .unwrap_or_else(|| s.get_pos().as_secs_f64());
                            (p, s.is_paused(), !s.empty())
                        } else {
                            (0.0, true, false)
                        };

                        // Open the replacement output before dropping the current one. A short
                        // Windows endpoint reset must not leave playback without a recoverable sink.
                        let (new_stream, dev_name, sr, def_name) =
                            open_output_stream_for(target_id)?;

                        let mut prepared_track: Option<PreparedPlaybackTrack> = None;
                        if had_sink {
                            if let Some(ref file_path) = cur_file {
                                let path = Path::new(file_path);
                                let file = File::open(path).map_err(|e| {
                                    format!("Cannot reopen audio file {}: {e}", path.display())
                                })?;
                                let telemetry = Arc::new(DecoderTelemetry::new());
                                let buffer_capacity =
                                    audio_read_ahead_capacity(path, &file, pre_buffer_secs);
                                let decoder = open_instrumented_decoder_with_capacity(
                                    file,
                                    Arc::clone(&telemetry),
                                    buffer_capacity,
                                )
                                .map_err(|e| format!("Could not restore audio decoder: {e}"))?;
                                let duration = decoder.total_duration().map(|d| d.as_secs_f64());
                                let ch = decoder.channels();
                                let dec_sr = decoder.sample_rate();
                                let prog =
                                    Arc::new(PlaybackProgressTracker::new(ch, dec_sr, resume_pos));
                                let mut dsp_source = DspSource::new(
                                    decoder,
                                    Arc::clone(&thread_dsp),
                                    Arc::clone(&prog),
                                );
                                if resume_pos.is_finite() && resume_pos > 0.05 {
                                    let _ =
                                        dsp_source.try_seek(Duration::from_secs_f64(resume_pos));
                                }
                                prepared_track = Some((dsp_source, telemetry, prog, duration));
                            }
                        }

                        if let Some((fs, _, _, _)) = fading_ref.take() {
                            fs.stop();
                        }
                        *fade_in_ref = None;
                        if let Some(s) = sink_ref.take() {
                            s.stop();
                        }
                        *stream_ref = None;

                        *dev_name_ref = dev_name;
                        *sr_ref = sr;
                        if def_name.is_some() {
                            *def_name_ref = def_name;
                        }

                        if let Some((dsp_source, telemetry, prog, duration)) = prepared_track {
                            if dur_ref.is_none() {
                                *dur_ref = duration;
                            }
                            let new_sink = Sink::connect_new(new_stream.mixer());
                            new_sink.set_volume(cur_vol);
                            new_sink.append(BufferedDspSource::new(dsp_source));
                            if was_paused {
                                new_sink.pause();
                            } else {
                                new_sink.play();
                            }
                            *telemetry_ref = Some(telemetry);
                            *progress_ref = Some(prog);
                            *sink_ref = Some(new_sink);
                            *progress_instant_ref = Instant::now();
                        }

                        *stream_ref = Some(new_stream);
                        Ok(())
                    };

                loop {
                    let poll_interval = if fading_sink.is_some() || fade_in_state.is_some() {
                        Duration::from_millis(20)
                    } else {
                        Duration::from_millis(50)
                    };

                    match rx.recv_timeout(poll_interval) {
                        Ok(cmd) => match cmd {
                            AudioCommand::Play {
                                file_path,
                                start_secs,
                                volume,
                                crossfade_secs,
                                pre_buffer_secs,
                                measured_lufs,
                                reply,
                            } => {
                                was_playing = false;
                                crossfade_triggered = false;
                                decode_stalled_prematurely = false;
                                last_decode_error = None;
                                stall_recovery_attempts = 0;
                                let outcome: Result<(), String> = 'play: {
                                    let path = Path::new(&file_path);
                                    if !path.is_file() {
                                        break 'play Err(format!(
                                            "File not found: {}",
                                            path.display()
                                        ));
                                    }

                                    if stream.is_none() {
                                        if let Ok((new_s, dev_name, sr, def_name)) =
                                            open_output_stream_for(&selected_device_id)
                                        {
                                            active_device_name = dev_name;
                                            active_sample_rate = sr;
                                            last_default_device_name = def_name;
                                            stream = Some(new_s);
                                        }
                                    }
                                    let output = match stream.as_ref() {
                                        Some(output) => output,
                                        None => {
                                            break 'play Err(
                                                "No audio output device available".to_string()
                                            )
                                        }
                                    };

                                    // Drop any already-finished fading sink
                                    if let Some((old_fading, _, _, _)) = fading_sink.take() {
                                        old_fading.stop();
                                    }

                                    // Decide whether we execute a dual-sink crossfade or clean replacement
                                    let effective_cf = if crossfade_secs.is_finite() {
                                        crossfade_secs.clamp(0.0, 12.0)
                                    } else {
                                        0.0
                                    };
                                    let can_crossfade = effective_cf >= 0.25
                                        && sink
                                            .as_ref()
                                            .map(|s| !s.is_paused() && !s.empty())
                                            .unwrap_or(false);

                                    if let Some(prev_sink) = sink.take() {
                                        if can_crossfade {
                                            fading_sink = Some((
                                                prev_sink,
                                                current_volume,
                                                Instant::now(),
                                                Duration::from_secs_f32(effective_cf),
                                            ));
                                        } else {
                                            prev_sink.stop();
                                        }
                                    }

                                    // Consume preloaded decoder when it matches file_path & starts from beginning
                                    let taken_preload = preloaded.take().filter(|p| {
                                        p.file_path == file_path
                                            && start_secs <= 0.05
                                            && (p.pre_buffer_secs - pre_buffer_secs).abs() < 0.5
                                    });

                                    let (mut decoder, telemetry, probed_dur, track_lufs) =
                                        if let Some(pre) = taken_preload {
                                            (
                                                pre.source,
                                                pre.telemetry,
                                                pre.duration_secs,
                                                measured_lufs.or(pre.measured_lufs),
                                            )
                                        } else {
                                            let file = match File::open(path) {
                                                Ok(f) => f,
                                                Err(e) => {
                                                    break 'play Err(format!(
                                                        "Cannot open {}: {}",
                                                        path.display(),
                                                        e
                                                    ))
                                                }
                                            };
                                            let telemetry = Arc::new(DecoderTelemetry::new());
                                            let buffer_capacity = audio_read_ahead_capacity(
                                                path,
                                                &file,
                                                pre_buffer_secs,
                                            );
                                            let source =
                                                match open_instrumented_decoder_with_capacity(
                                                    file,
                                                    Arc::clone(&telemetry),
                                                    buffer_capacity,
                                                ) {
                                                    Ok(s) => s,
                                                    Err(e) => {
                                                        eprintln!(
                                                        "[NativeAudio] Decoder error for {}: {}",
                                                        path.display(),
                                                        e
                                                    );
                                                        last_decode_error = Some(e.clone());
                                                        break 'play Err(format!(
                                                            "Decoder error: {}",
                                                            e
                                                        ));
                                                    }
                                                };
                                            let dur = source
                                                .total_duration()
                                                .map(|d| d.as_secs_f64())
                                                .or_else(|| {
                                                    read_audio_meta(path)
                                                        .ok()
                                                        .and_then(|m| m.duration)
                                                        .map(|d| d as f64)
                                                });
                                            (source, telemetry, dur, measured_lufs)
                                        };

                                    if let Some(lufs) = track_lufs {
                                        thread_dsp.set_measured_lufs(lufs);
                                    } else {
                                        thread_dsp.set_measured_lufs(-14.0);
                                    }

                                    let ch = decoder.channels();
                                    let dec_sr = decoder.sample_rate();
                                    let seek_start = if start_secs.is_finite() && start_secs > 0.05
                                    {
                                        let _ =
                                            decoder.try_seek(Duration::from_secs_f64(start_secs));
                                        start_secs
                                    } else {
                                        0.0
                                    };
                                    let prog = Arc::new(PlaybackProgressTracker::new(
                                        ch, dec_sr, seek_start,
                                    ));
                                    let dsp_source = DspSource::new(
                                        decoder,
                                        Arc::clone(&thread_dsp),
                                        Arc::clone(&prog),
                                    );

                                    current_duration_secs = probed_dur;
                                    current_volume = volume.clamp(0.0, 1.0);

                                    let new_sink = Sink::connect_new(output.mixer());
                                    if can_crossfade {
                                        new_sink.set_volume(0.0);
                                        fade_in_state = Some((
                                            Instant::now(),
                                            Duration::from_secs_f32(effective_cf),
                                        ));
                                    } else {
                                        new_sink.set_volume(current_volume);
                                        fade_in_state = None;
                                    }
                                    new_sink.append(BufferedDspSource::new(dsp_source));
                                    new_sink.play();

                                    sink = Some(new_sink);
                                    current_file = Some(file_path.clone());
                                    current_pre_buffer_secs = pre_buffer_secs;
                                    current_telemetry = Some(telemetry);
                                    current_progress = Some(prog);
                                    last_samples_seen = 0;
                                    last_pos_seen = seek_start;
                                    last_progress_instant = Instant::now();
                                    Ok(())
                                };
                                let _ = reply.send(outcome);
                            }
                            AudioCommand::PreloadNext {
                                file_path,
                                measured_lufs,
                                pre_buffer_secs,
                            } => {
                                let path = Path::new(&file_path);
                                if path.is_file() {
                                    let already_loaded = preloaded
                                        .as_ref()
                                        .map(|p| p.file_path == file_path)
                                        .unwrap_or(false);
                                    if !already_loaded {
                                        if let Ok(file) = File::open(path) {
                                            let telemetry = Arc::new(DecoderTelemetry::new());
                                            let buffer_capacity = audio_read_ahead_capacity(
                                                path,
                                                &file,
                                                pre_buffer_secs,
                                            );
                                            if let Ok(source) =
                                                open_instrumented_decoder_with_capacity(
                                                    file,
                                                    Arc::clone(&telemetry),
                                                    buffer_capacity,
                                                )
                                            {
                                                let dur = source
                                                    .total_duration()
                                                    .map(|d| d.as_secs_f64())
                                                    .or_else(|| {
                                                        read_audio_meta(path)
                                                            .ok()
                                                            .and_then(|m| m.duration)
                                                            .map(|d| d as f64)
                                                    });
                                                preloaded = Some(PreloadedTrack {
                                                    file_path,
                                                    pre_buffer_secs,
                                                    source,
                                                    telemetry,
                                                    duration_secs: dur,
                                                    measured_lufs,
                                                });
                                            }
                                        }
                                    }
                                }
                            }
                            AudioCommand::Pause => {
                                if let Some(ref s) = sink {
                                    s.pause();
                                }
                                if let Some((ref fs, _, _, _)) = fading_sink {
                                    fs.pause();
                                }
                            }
                            AudioCommand::Resume => {
                                if stream.is_none() {
                                    let _ = hotswap_stream_and_sink(
                                        &selected_device_id,
                                        &mut stream,
                                        &mut sink,
                                        &mut fading_sink,
                                        &mut fade_in_state,
                                        &current_file,
                                        current_volume,
                                        current_pre_buffer_secs,
                                        &mut current_telemetry,
                                        &mut current_progress,
                                        &mut current_duration_secs,
                                        &mut active_device_name,
                                        &mut active_sample_rate,
                                        &mut last_default_device_name,
                                        &mut last_progress_instant,
                                    );
                                }
                                if let Some((ref fs, _, _, _)) = fading_sink {
                                    fs.play();
                                }
                                if let Some(ref s) = sink {
                                    s.play();
                                    last_progress_instant = Instant::now();
                                }
                            }
                            AudioCommand::Seek { pos_secs, reply } => {
                                // Acknowledge only after the decoder accepts the seek. The UI can
                                // then recover cleanly instead of believing an ignored seek worked.
                                let result = if !pos_secs.is_finite() || pos_secs < 0.0 {
                                    Err("Seek position must be a finite, non-negative time"
                                        .to_string())
                                } else if let Some(ref active_sink) = sink {
                                    match Duration::try_from_secs_f64(pos_secs) {
                                        Ok(position) => {
                                            active_sink.try_seek(position).map_err(|error| {
                                                format!("Audio seek failed: {error:?}")
                                            })
                                        }
                                        Err(error) => {
                                            Err(format!("Seek position is out of range: {error}"))
                                        }
                                    }
                                } else {
                                    Err("There is no active audio track to seek".to_string())
                                };

                                if result.is_ok() {
                                    if let Some(ref progress) = current_progress {
                                        progress.set_position_secs(pos_secs);
                                    }
                                    crossfade_triggered = false;
                                    last_pos_seen = pos_secs;
                                    last_progress_instant = Instant::now();
                                }
                                let _ = reply.send(result);
                            }
                            AudioCommand::SetVolume { volume } => {
                                current_volume = volume.clamp(0.0, 1.0);
                                if fade_in_state.is_none() {
                                    if let Some(ref s) = sink {
                                        s.set_volume(current_volume);
                                    }
                                }
                            }
                            AudioCommand::SetOutputDevice { device_id, reply } => {
                                let normalized = if device_id.trim().is_empty() {
                                    "system-default".to_string()
                                } else {
                                    device_id
                                };
                                selected_device_id = normalized.clone();
                                let res = hotswap_stream_and_sink(
                                    &selected_device_id,
                                    &mut stream,
                                    &mut sink,
                                    &mut fading_sink,
                                    &mut fade_in_state,
                                    &current_file,
                                    current_volume,
                                    current_pre_buffer_secs,
                                    &mut current_telemetry,
                                    &mut current_progress,
                                    &mut current_duration_secs,
                                    &mut active_device_name,
                                    &mut active_sample_rate,
                                    &mut last_default_device_name,
                                    &mut last_progress_instant,
                                );
                                if res.is_ok() {
                                    emit_device_changed(
                                        &thread_app_handle,
                                        &selected_device_id,
                                        active_device_name.as_deref(),
                                        active_sample_rate,
                                        false,
                                    );
                                }
                                let _ = reply.send(res);
                            }
                            AudioCommand::Stop => {
                                was_playing = false;
                                crossfade_triggered = false;
                                decode_stalled_prematurely = false;
                                last_decode_error = None;
                                if let Some((fs, _, _, _)) = fading_sink.take() {
                                    fs.stop();
                                }
                                fade_in_state = None;
                                preloaded = None;
                                if let Some(s) = sink.take() {
                                    s.stop();
                                }
                                current_file = None;
                                current_duration_secs = None;
                                current_telemetry = None;
                                current_progress = None;
                            }
                        },
                        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                            if let Some((fs, _, _, _)) = fading_sink.take() {
                                fs.stop();
                            }
                            if let Some(s) = sink.take() {
                                s.stop();
                            }
                            break;
                        }
                    }

                    // Advance dual-sink equal-power crossfade ramps
                    if let Some((fs, base_out, start, dur)) = fading_sink.take() {
                        let frac = if dur.as_secs_f32() > 0.0 {
                            (start.elapsed().as_secs_f32() / dur.as_secs_f32()).clamp(0.0, 1.0)
                        } else {
                            1.0
                        };
                        if frac >= 1.0 || fs.empty() {
                            fs.stop();
                        } else {
                            let gain_out = (frac * FRAC_PI_2).cos();
                            fs.set_volume(base_out * gain_out);
                            fading_sink = Some((fs, base_out, start, dur));
                        }
                    }
                    if let Some((start, dur)) = fade_in_state {
                        let frac = if dur.as_secs_f32() > 0.0 {
                            (start.elapsed().as_secs_f32() / dur.as_secs_f32()).clamp(0.0, 1.0)
                        } else {
                            1.0
                        };
                        let gain_in = if frac >= 1.0 {
                            1.0
                        } else {
                            (frac * FRAC_PI_2).sin()
                        };
                        if let Some(ref s) = sink {
                            s.set_volume(current_volume * gain_in);
                        }
                        if frac >= 1.0 {
                            fade_in_state = None;
                        }
                    }

                    // Periodic OS audio topology check (~2.5s steady-state, 750ms while recovering)
                    // Avoids hammering Windows WASAPI COM enumeration on the audio command thread.
                    let topology_interval = if pending_default_disconnect.is_some() {
                        Duration::from_millis(750)
                    } else {
                        Duration::from_millis(2500)
                    };
                    if last_topology_check.elapsed() >= topology_interval {
                        last_topology_check = Instant::now();
                        let host = rodio::cpal::default_host();
                        let new_default = default_cpal_output_name(&host);
                        let pause_on_disconnect =
                            thread_pause_on_disconnect.load(Ordering::Relaxed);

                        if selected_device_id == "system-default" {
                            if new_default.is_none() && last_default_device_name.is_some() {
                                last_default_device_name = None;
                                // Brief Windows endpoint resets are common during power-profile
                                // changes. Wait briefly before treating one as a real disconnect.
                                pending_default_disconnect = Some(Instant::now());
                                default_disconnect_reported = false;
                            } else if new_default.is_some()
                                && (new_default != last_default_device_name
                                    || pending_default_disconnect.is_some()
                                    // A missing sink is normal while no track is loaded. Only
                                    // retry a lost stream when there is an active track to resume.
                                    || (stream.is_none() && current_file.is_some()))
                            {
                                // Startup discovery is not a reconnect notification. Announce
                                // only a real change while playing or a confirmed disconnect return.
                                let should_announce_reconnect =
                                    was_playing || pending_default_disconnect.is_some();
                                pending_default_disconnect = None;
                                default_disconnect_reported = false;
                                if hotswap_stream_and_sink(
                                    &selected_device_id,
                                    &mut stream,
                                    &mut sink,
                                    &mut fading_sink,
                                    &mut fade_in_state,
                                    &current_file,
                                    current_volume,
                                    current_pre_buffer_secs,
                                    &mut current_telemetry,
                                    &mut current_progress,
                                    &mut current_duration_secs,
                                    &mut active_device_name,
                                    &mut active_sample_rate,
                                    &mut last_default_device_name,
                                    &mut last_progress_instant,
                                )
                                .is_ok()
                                {
                                    emit_device_changed(
                                        &thread_app_handle,
                                        "system-default",
                                        active_device_name.as_deref(),
                                        active_sample_rate,
                                        should_announce_reconnect,
                                    );
                                }
                            }

                            if !default_disconnect_reported
                                && pending_default_disconnect
                                    .map(|since| since.elapsed() >= OUTPUT_DISCONNECT_GRACE)
                                    .unwrap_or(false)
                            {
                                if pause_on_disconnect {
                                    if let Some(ref s) = sink {
                                        s.pause();
                                    }
                                    was_playing = false;
                                }
                                emit_device_disconnected(&thread_app_handle);
                                default_disconnect_reported = true;
                            }
                        } else if let Some(ref active_name) = active_device_name.clone() {
                            let still_present = host
                                .output_devices()
                                .ok()
                                .map(|mut devs| {
                                    devs.any(|d| {
                                        d.name().ok().as_deref() == Some(active_name.as_str())
                                    })
                                })
                                .unwrap_or(true);
                            if !still_present {
                                if pause_on_disconnect {
                                    if let Some(ref s) = sink {
                                        s.pause();
                                    }
                                    stream = None;
                                    active_device_name = None;
                                    was_playing = false;
                                    emit_device_disconnected(&thread_app_handle);
                                } else {
                                    selected_device_id = "system-default".to_string();
                                    if hotswap_stream_and_sink(
                                        &selected_device_id,
                                        &mut stream,
                                        &mut sink,
                                        &mut fading_sink,
                                        &mut fade_in_state,
                                        &current_file,
                                        current_volume,
                                        current_pre_buffer_secs,
                                        &mut current_telemetry,
                                        &mut current_progress,
                                        &mut current_duration_secs,
                                        &mut active_device_name,
                                        &mut active_sample_rate,
                                        &mut last_default_device_name,
                                        &mut last_progress_instant,
                                    )
                                    .is_ok()
                                    {
                                        emit_device_changed(
                                            &thread_app_handle,
                                            "system-default",
                                            active_device_name.as_deref(),
                                            active_sample_rate,
                                            true,
                                        );
                                    }
                                }
                            }
                        }
                    }

                    // Update shared thread-safe status snapshot + early crossfade trigger + premature stop watchdog
                    let (mut is_playing, is_paused, pos_secs, mut is_ended) =
                        if let Some(ref s) = sink {
                            let paused = s.is_paused();
                            let empty = s.empty();
                            let playing = !paused && !empty;
                            let pos = current_progress
                                .as_ref()
                                .map(|p| p.position_secs())
                                .unwrap_or_else(|| s.get_pos().as_secs_f64());
                            (playing, paused, pos, !paused && empty)
                        } else {
                            (false, false, 0.0, false)
                        };

                    if is_playing {
                        was_playing = true;

                        // Check early crossfade transition point
                        let configured_cf =
                            f32::from_bits(thread_crossfade_bits.load(Ordering::Relaxed));
                        if configured_cf >= 0.25 && !crossfade_triggered {
                            if let Some(dur) = current_duration_secs {
                                if dur > configured_cf as f64 + 1.5 {
                                    let speed = f32::from_bits(
                                        thread_dsp.playback_speed_bits.load(Ordering::Relaxed),
                                    )
                                    .max(0.5)
                                        as f64;
                                    let remaining_real_secs = (dur - pos_secs) / speed;
                                    if remaining_real_secs > 0.05
                                        && remaining_real_secs <= configured_cf as f64
                                    {
                                        crossfade_triggered = true;
                                        emit_crossfade_trigger(
                                            &thread_app_handle,
                                            current_file.as_deref(),
                                            remaining_real_secs,
                                            configured_cf,
                                        );
                                    }
                                }
                            }
                        }

                        let cur_samples =
                            current_telemetry.as_ref().map(|t| t.samples()).unwrap_or(0);
                        if cur_samples != last_samples_seen
                            || (pos_secs - last_pos_seen).abs() > 0.02
                        {
                            last_samples_seen = cur_samples;
                            last_pos_seen = pos_secs;
                            last_progress_instant = Instant::now();
                            stall_recovery_attempts = 0;
                        } else if last_progress_instant.elapsed() >= Duration::from_millis(2600) {
                            // Windows can silently invalidate a WASAPI stream during a power
                            // profile or endpoint change. Reopen the output and resume the same
                            // file before treating a short interruption as a broken track.
                            if stall_recovery_attempts < 2 {
                                stall_recovery_attempts += 1;
                                let recovered = hotswap_stream_and_sink(
                                    &selected_device_id,
                                    &mut stream,
                                    &mut sink,
                                    &mut fading_sink,
                                    &mut fade_in_state,
                                    &current_file,
                                    current_volume,
                                    current_pre_buffer_secs,
                                    &mut current_telemetry,
                                    &mut current_progress,
                                    &mut current_duration_secs,
                                    &mut active_device_name,
                                    &mut active_sample_rate,
                                    &mut last_default_device_name,
                                    &mut last_progress_instant,
                                );
                                last_samples_seen = 0;
                                last_pos_seen = pos_secs;
                                last_progress_instant = Instant::now();
                                if recovered.is_ok() {
                                    was_playing = true;
                                }
                                continue;
                            }

                            decode_stalled_prematurely = true;
                            last_decode_error =
                                Some("Native audio decoder stalled mid-stream".to_string());
                            was_playing = false;
                            is_playing = false;
                            is_ended = true;
                            if let Some(s) = sink.take() {
                                s.stop();
                            }
                            emit_native_ended(
                                &thread_app_handle,
                                NativeAudioEndedPayload {
                                    file_path: current_file.clone(),
                                    position_secs: pos_secs,
                                    duration_secs: current_duration_secs,
                                    decode_stalled_prematurely: true,
                                    last_decode_error: last_decode_error.clone(),
                                    was_premature: true,
                                },
                            );
                        }
                    } else if is_ended && was_playing {
                        was_playing = false;
                        let eof_reached = current_telemetry
                            .as_ref()
                            .map(|t| t.is_eof())
                            .unwrap_or(true);
                        let early_by_duration = current_duration_secs
                            .map(|d| d > 5.0 && pos_secs > 0.25 && pos_secs < d - 2.5)
                            .unwrap_or(false);
                        let was_premature =
                            decode_stalled_prematurely || !eof_reached || early_by_duration;
                        if was_premature && last_decode_error.is_none() {
                            last_decode_error =
                                Some("Native audio stream stopped before track end".to_string());
                        }
                        emit_native_ended(
                            &thread_app_handle,
                            NativeAudioEndedPayload {
                                file_path: current_file.clone(),
                                position_secs: pos_secs,
                                duration_secs: current_duration_secs,
                                decode_stalled_prematurely,
                                last_decode_error: last_decode_error.clone(),
                                was_premature,
                            },
                        );
                    }

                    thread_is_playing_flag.store(is_playing, Ordering::Relaxed);

                    if let Ok(mut st) = thread_status.lock() {
                        st.is_active = sink.is_some();
                        st.is_playing = is_playing;
                        st.is_paused = is_paused;
                        st.is_ended = is_ended;
                        st.position_secs = pos_secs;
                        st.duration_secs = current_duration_secs;
                        st.current_file = current_file.clone();
                        st.volume = current_volume;
                        st.decode_stalled_prematurely = decode_stalled_prematurely;
                        st.last_decode_error = last_decode_error.clone();
                        st.active_device_name = active_device_name.clone();
                        st.sample_rate = active_sample_rate;
                    }
                }
            });

        Self {
            sender: Mutex::new(tx),
            status,
            dsp_shared,
            app_handle,
            close_to_tray,
            pause_on_output_disconnect,
            crossfade_duration_bits,
            gapless_playback,
            is_playing_flag,
        }
    }

    pub fn send_cmd(&self, cmd: AudioCommand) -> Result<(), String> {
        let sender = self
            .sender
            .lock()
            .map_err(|_| "Failed to lock audio command sender".to_string())?;
        sender
            .send(cmd)
            .map_err(|e| format!("Failed to send audio command: {}", e))
    }

    pub fn get_status(&self) -> NativeAudioStatus {
        if let Ok(st) = self.status.lock() {
            st.clone()
        } else {
            NativeAudioStatus {
                is_active: false,
                is_playing: false,
                is_paused: false,
                is_ended: false,
                position_secs: 0.0,
                duration_secs: None,
                current_file: None,
                volume: 1.0,
                decode_stalled_prematurely: false,
                last_decode_error: None,
                active_device_name: None,
                sample_rate: None,
            }
        }
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn native_audio_play(
    state: tauri::State<'_, NativeAudioPlayerState>,
    file_path: String,
    start_secs: Option<f64>,
    volume: Option<f32>,
    crossfade_secs: Option<f32>,
    smart_pre_buffer_enabled: Option<bool>,
    smart_pre_buffer_seconds: Option<f32>,
    measured_lufs: Option<f32>,
) -> Result<(), String> {
    let resolved = resolve_audio_file_path(&file_path).ok_or_else(|| {
        format!(
            "Audio file not found on disk or mounted partition: {}",
            file_path
        )
    })?;

    let resolved_str = resolved.to_string_lossy().to_string();
    let ext = resolved
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    if ext == "wma" {
        return Err(format!(
            "Format .{} will be rendered via WebKit hardware engine",
            ext
        ));
    }

    let (reply_tx, reply_rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let pre_buffer_secs = if smart_pre_buffer_enabled.unwrap_or(true) {
        smart_pre_buffer_seconds.unwrap_or(10.0)
    } else {
        0.0
    };
    state.send_cmd(AudioCommand::Play {
        file_path: resolved_str,
        start_secs: start_secs.unwrap_or(0.0),
        volume: volume.unwrap_or(1.0),
        crossfade_secs: crossfade_secs.unwrap_or(0.0),
        pre_buffer_secs,
        measured_lufs,
        reply: reply_tx,
    })?;

    match reply_rx.recv_timeout(Duration::from_secs(8)) {
        Ok(result) => result,
        Err(_) => Err("Native audio engine did not respond in time".to_string()),
    }
}

#[tauri::command]
pub fn native_audio_preload_next(
    state: tauri::State<NativeAudioPlayerState>,
    file_path: String,
    measured_lufs: Option<f32>,
    smart_pre_buffer_enabled: Option<bool>,
    smart_pre_buffer_seconds: Option<f32>,
) -> Result<(), String> {
    let Some(resolved) = resolve_audio_file_path(&file_path) else {
        return Ok(());
    };
    let ext = resolved
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if ext == "wma" {
        return Ok(());
    }
    state.send_cmd(AudioCommand::PreloadNext {
        file_path: resolved.to_string_lossy().into_owned(),
        measured_lufs,
        pre_buffer_secs: if smart_pre_buffer_enabled.unwrap_or(true) {
            smart_pre_buffer_seconds.unwrap_or(10.0)
        } else {
            0.0
        },
    })
}

#[tauri::command]
pub fn native_audio_update_dsp(
    state: tauri::State<NativeAudioPlayerState>,
    config: DspConfigPayload,
) -> Result<(), String> {
    state.dsp_shared.update_config(&config);
    Ok(())
}

#[tauri::command]
pub async fn native_audio_analyze_lufs(file_path: String) -> Result<f32, String> {
    let resolved = resolve_audio_file_path(&file_path)
        .ok_or_else(|| format!("Audio file not found for LUFS scan: {}", file_path))?;
    tauri::async_runtime::spawn_blocking(move || compute_file_lufs(&resolved))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn native_audio_set_visualizer_active(
    state: tauri::State<NativeAudioPlayerState>,
    active: bool,
) -> Result<(), String> {
    state.dsp_shared.set_visualizer_active(active);
    Ok(())
}

#[tauri::command]
pub fn native_audio_get_visualizer_frame(
    state: tauri::State<NativeAudioPlayerState>,
) -> Result<VisualizerFrame, String> {
    Ok(state.dsp_shared.compute_visualizer_frame())
}

#[tauri::command]
pub fn native_audio_pause(state: tauri::State<NativeAudioPlayerState>) -> Result<(), String> {
    state.send_cmd(AudioCommand::Pause)
}

#[tauri::command]
pub fn native_audio_resume(state: tauri::State<NativeAudioPlayerState>) -> Result<(), String> {
    state.send_cmd(AudioCommand::Resume)
}

#[tauri::command]
pub async fn native_audio_seek(
    state: tauri::State<'_, NativeAudioPlayerState>,
    position_secs: f64,
) -> Result<(), String> {
    if !position_secs.is_finite() || position_secs < 0.0 {
        return Err("Seek position must be a finite, non-negative time".to_string());
    }

    let (reply_tx, reply_rx) = std::sync::mpsc::channel::<Result<(), String>>();
    state.send_cmd(AudioCommand::Seek {
        pos_secs: position_secs,
        reply: reply_tx,
    })?;

    match reply_rx.recv_timeout(Duration::from_secs(5)) {
        Ok(result) => result,
        Err(_) => Err("Timed out waiting for the audio engine to seek".to_string()),
    }
}

#[tauri::command]
pub fn native_audio_set_volume(
    state: tauri::State<NativeAudioPlayerState>,
    volume: f32,
) -> Result<(), String> {
    state.send_cmd(AudioCommand::SetVolume { volume })
}

#[tauri::command]
pub fn native_audio_stop(state: tauri::State<NativeAudioPlayerState>) -> Result<(), String> {
    state.send_cmd(AudioCommand::Stop)
}

#[tauri::command]
pub fn native_audio_get_status(
    state: tauri::State<NativeAudioPlayerState>,
) -> Result<NativeAudioStatus, String> {
    Ok(state.get_status())
}

#[tauri::command]
pub fn list_audio_output_devices(
    state: tauri::State<NativeAudioPlayerState>,
) -> Result<Vec<AudioOutputDeviceInfo>, String> {
    let active_name = state.get_status().active_device_name;
    Ok(enumerate_cpal_output_devices(active_name.as_deref()))
}

#[tauri::command]
pub async fn set_audio_output_device(
    state: tauri::State<'_, NativeAudioPlayerState>,
    device_id: String,
) -> Result<(), String> {
    let (reply_tx, reply_rx) = std::sync::mpsc::channel::<Result<(), String>>();
    state.send_cmd(AudioCommand::SetOutputDevice {
        device_id,
        reply: reply_tx,
    })?;
    match reply_rx.recv_timeout(Duration::from_secs(6)) {
        Ok(result) => result,
        Err(_) => Err("Timed out switching audio output device".to_string()),
    }
}

#[tauri::command]
pub fn set_playback_behavior_config(
    state: tauri::State<NativeAudioPlayerState>,
    config: PlaybackBehaviorConfig,
) -> Result<(), String> {
    if let Some(close_to_tray) = config.close_to_tray {
        state.set_close_to_tray(close_to_tray);
    }
    if let Some(pause_on_disconnect) = config.pause_on_output_disconnect {
        state.set_pause_on_output_disconnect(pause_on_disconnect);
    }
    if let Some(backup) = config.backup_before_tag_write {
        set_global_backup_before_write(backup);
    }
    if let Some(cf) = config.crossfade_duration_secs {
        state.set_crossfade_duration(cf);
    }
    if let Some(gapless) = config.gapless_playback {
        state.set_gapless_playback(gapless);
    }
    if let Some(device_id) = config.audio_output_device_id {
        let (reply_tx, _) = std::sync::mpsc::channel::<Result<(), String>>();
        let _ = state.send_cmd(AudioCommand::SetOutputDevice {
            device_id,
            reply: reply_tx,
        });
    }
    Ok(())
}
