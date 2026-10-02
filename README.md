# Media Health + Local Library fix

Copy these 5 files over your project (same paths), then:

    sudo pacman -S --needed gst-plugins-good gst-plugins-bad gst-plugins-ugly gst-libav
    cd src-tauri && cargo check        # first compile pulls lofty + symphonia
    npm run tauri:dev

Then: remove the old folder in the app and run Scan Folder again (old entries keep their old, wrong durations).
If cargo reports a compile error, paste it back - the Rust side could not be compiled in the sandbox (syntax-checked only).
