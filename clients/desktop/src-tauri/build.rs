fn main() {
    let app_manifest = tauri_build::AppManifest::new().commands(&[
        "get_desktop_runtime",
        "probe_endpoint",
        "probe_and_select_endpoint",
        "open_external_url",
        "sync_window_theme",
        "read_clipboard_text",
        "write_clipboard_text",
        "save_base64_file",
        "reveal_downloaded_file",
        "open_downloaded_file",
        "check_desktop_update",
        "navigate_internal_path",
        "open_offline_page",
    ]);

    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(app_manifest))
        .expect("failed to run tauri build script");
}
