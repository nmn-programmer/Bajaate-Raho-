/*
 * Persist startup preferences and register the app with Windows or Linux sign-in.
 * Called by System Settings and the Tauri startup lifecycle.
 */

use std::{fs, path::PathBuf};

#[cfg(target_os = "windows")]
use std::process::Command;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

const STARTUP_FILE: &str = "startup.json";
#[cfg(target_os = "linux")]
const APP_NAME: &str = "Bajaate Raho";
const STARTUP_VALUE: &str = "BajaateRaho";
const WINDOWS_RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct StartupOptions {
    launch_on_startup: bool,
    start_hidden_in_tray: bool,
}

fn options_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|path| path.join(STARTUP_FILE))
        .map_err(|error| format!("Could not locate the startup settings folder: {error}"))
}

fn read_options(path: &PathBuf) -> Result<StartupOptions, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|error| format!("Could not read startup settings: {error}")),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(StartupOptions::default()),
        Err(error) => Err(format!("Could not read startup settings: {error}")),
    }
}

fn persist_options(path: &PathBuf, options: StartupOptions) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Startup settings path has no parent folder".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create startup settings folder: {error}"))?;

    let temp_path = path.with_extension("json.tmp");
    let bytes = serde_json::to_vec(&options)
        .map_err(|error| format!("Could not encode startup settings: {error}"))?;
    fs::write(&temp_path, bytes)
        .map_err(|error| format!("Could not write startup settings: {error}"))?;
    if path.exists() {
        fs::remove_file(path)
            .map_err(|error| format!("Could not replace startup settings: {error}"))?;
    }
    fs::rename(&temp_path, path)
        .map_err(|error| format!("Could not save startup settings: {error}"))
}

#[cfg(target_os = "windows")]
fn update_os_startup(enabled: bool, was_enabled: bool, executable: &str) -> Result<(), String> {
    if !enabled && !was_enabled {
        return Ok(());
    }
    let mut command = Command::new("reg.exe");
    if enabled {
        command.args([
            "add",
            WINDOWS_RUN_KEY,
            "/v",
            STARTUP_VALUE,
            "/t",
            "REG_SZ",
            "/d",
        ]);
        command.arg(format!("\"{executable}\""));
        command.arg("/f");
    } else {
        command.args(["delete", WINDOWS_RUN_KEY, "/v", STARTUP_VALUE, "/f"]);
    }
    let output = command
        .output()
        .map_err(|error| format!("Could not update Windows startup registration: {error}"))?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(format!(
            "Could not update Windows startup registration{}",
            if detail.is_empty() {
                ".".to_string()
            } else {
                format!(": {detail}")
            }
        ));
    }
    Ok(())
}

#[cfg(target_os = "linux")]
fn desktop_exec_escape(value: &str) -> String {
    value
        .replace('%', "%%")
        .replace('\\', "\\\\")
        .replace(' ', "\\s")
        .replace('\t', "\\t")
        .replace('"', "\\\"")
        .replace('`', "\\`")
}

#[cfg(target_os = "linux")]
fn update_os_startup(enabled: bool, _was_enabled: bool, executable: &str) -> Result<(), String> {
    let config_dir = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))
        .ok_or_else(|| "Could not locate the Linux user configuration folder".to_string())?;
    let autostart_dir = config_dir.join("autostart");
    let entry_path = autostart_dir.join("bajaate-raho.desktop");

    if !enabled {
        if entry_path.exists() {
            fs::remove_file(&entry_path)
                .map_err(|error| format!("Could not remove Linux startup entry: {error}"))?;
        }
        return Ok(());
    }

    fs::create_dir_all(&autostart_dir)
        .map_err(|error| format!("Could not create Linux startup folder: {error}"))?;
    let entry = format!(
        "[Desktop Entry]\nType=Application\nName={APP_NAME}\nExec={}\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
        desktop_exec_escape(executable)
    );
    fs::write(entry_path, entry)
        .map_err(|error| format!("Could not register Linux startup entry: {error}"))
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn update_os_startup(_enabled: bool, _was_enabled: bool, _executable: &str) -> Result<(), String> {
    Err("Launch on startup is supported on Windows and Linux only".to_string())
}

#[tauri::command]
pub fn set_startup_options(
    app: AppHandle,
    launch_on_startup: bool,
    start_hidden_in_tray: bool,
) -> Result<(), String> {
    let path = options_path(&app)?;
    let previous = read_options(&path)?;
    let next = StartupOptions {
        launch_on_startup,
        start_hidden_in_tray,
    };
    let executable = std::env::current_exe()
        .map_err(|error| format!("Could not locate the application executable: {error}"))?;
    let executable = executable.to_string_lossy();

    update_os_startup(launch_on_startup, previous.launch_on_startup, &executable)?;
    if let Err(error) = persist_options(&path, next) {
        if let Err(rollback_error) =
            update_os_startup(previous.launch_on_startup, launch_on_startup, &executable)
        {
            return Err(format!("{error}; rollback failed: {rollback_error}"));
        }
        return Err(error);
    }
    Ok(())
}

pub fn should_start_hidden(app: &AppHandle) -> Result<bool, String> {
    Ok(read_options(&options_path(app)?)?.start_hidden_in_tray)
}

#[cfg(test)]
mod tests {
    #[test]
    #[cfg(target_os = "linux")]
    fn desktop_entry_escapes_exec_field_characters() {
        assert_eq!(
            super::desktop_exec_escape("/home/Music Player/100%\\app"),
            "/home/Music\\sPlayer/100%%\\\\app"
        );
    }

    #[test]
    fn startup_preferences_default_to_disabled() {
        let options = super::StartupOptions::default();
        assert!(!options.launch_on_startup);
        assert!(!options.start_hidden_in_tray);
    }

    #[test]
    fn startup_preferences_round_trip_through_json() {
        let expected = super::StartupOptions {
            launch_on_startup: true,
            start_hidden_in_tray: true,
        };
        let bytes = serde_json::to_vec(&expected).expect("serialize startup options");
        let restored: super::StartupOptions =
            serde_json::from_slice(&bytes).expect("deserialize startup options");
        assert_eq!(restored.launch_on_startup, expected.launch_on_startup);
        assert_eq!(restored.start_hidden_in_tray, expected.start_hidden_in_tray);
    }
}
