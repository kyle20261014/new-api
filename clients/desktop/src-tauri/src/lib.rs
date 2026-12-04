mod bridge;
mod config;
mod download;
mod navigation;
mod tray;
mod updater;
mod window;

use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_window_state::StateFlags;

use crate::config::{DesktopConfig, DEEP_LINK_SCHEME};
use crate::download::RecentDownloadsState;
use crate::navigation::handle_deep_link;
use crate::tray::setup_tray;
use crate::updater::{
    register_updater_if_configured, schedule_startup_update_check, UpdaterAvailability,
};
use crate::window::{create_main_window, show_and_focus_main_window, AppExitState};

fn extract_deep_link_arg(args: &[String]) -> Option<&str> {
    let prefix = format!("{DEEP_LINK_SCHEME}://");
    args.iter()
        .skip(1)
        .find(|arg| {
            arg.len() >= prefix.len()
                && arg[..prefix.len()].eq_ignore_ascii_case(&prefix)
        })
        .map(String::as_str)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let config = DesktopConfig::from_env();

    tauri::Builder::default()
        .manage(config)
        .manage(AppExitState::default())
        .manage(UpdaterAvailability::default())
        .manage(RecentDownloadsState::default())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(deep_link) = extract_deep_link_arg(&args) {
                handle_deep_link(app, deep_link);
            } else {
                show_and_focus_main_window(app);
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            bridge::get_desktop_runtime,
            bridge::probe_endpoint,
            bridge::probe_and_select_endpoint,
            bridge::open_external_url,
            bridge::sync_window_theme,
            bridge::read_clipboard_text,
            bridge::write_clipboard_text,
            bridge::save_base64_file,
            bridge::reveal_downloaded_file,
            bridge::open_downloaded_file,
            bridge::check_desktop_update,
            bridge::navigate_internal_path,
            bridge::open_offline_page,
        ])
        .setup(|app| {
            let app_handle = app.handle();
            let updater_enabled = register_updater_if_configured(app_handle)?;
            setup_tray(app_handle)?;
            create_main_window(app_handle)?;

            if updater_enabled {
                schedule_startup_update_check(app_handle.clone());
            }

            let deep_link_handle = app_handle.clone();
            app.deep_link().on_open_url(move |event| {
                if let Some(first_url) = event.urls().first() {
                    handle_deep_link(&deep_link_handle, first_url.as_str());
                }
            });

            if let Ok(Some(startup_urls)) = app.deep_link().get_current() {
                if let Some(first_url) = startup_urls.first() {
                    handle_deep_link(app_handle, first_url.as_str());
                }
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Mowan AI Desktop");
}
