use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{
    webview::NewWindowResponse, window::Color, AppHandle, Manager, Theme, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_window_state::{StateFlags, WindowExt};

use crate::bridge::build_init_bridge_script;
use crate::config::{APP_DISPLAY_NAME, DesktopConfig, MAIN_WINDOW_LABEL};
use crate::download::handle_webview_download;
use crate::navigation::{decide_navigation, open_url_in_system, NavigationDecision};

#[derive(Default)]
pub struct AppExitState {
    exiting: AtomicBool,
}

impl AppExitState {
    pub fn mark_exiting(&self) {
        self.exiting.store(true, Ordering::SeqCst);
    }

    pub fn is_exiting(&self) -> bool {
        self.exiting.load(Ordering::SeqCst)
    }
}

pub fn create_main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let config = app.state::<DesktopConfig>();
    let init_script = build_init_bridge_script(&config.target_origin(), config.dev_mode);
    let dev_mode = config.dev_mode;

    let app_for_nav = app.clone();
    let app_for_new_window = app.clone();
    let app_for_download = app.clone();

    let title = if dev_mode {
        format!("{APP_DISPLAY_NAME} (Dev)")
    } else {
        APP_DISPLAY_NAME.to_string()
    };

    let window = WebviewWindowBuilder::new(
        app,
        MAIN_WINDOW_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title(title)
    .inner_size(1280.0, 840.0)
    .min_inner_size(960.0, 640.0)
    .center()
    .visible(false)
    .background_color(Color(11, 13, 18, 255))
    .devtools(dev_mode)
    .zoom_hotkeys_enabled(true)
    .initialization_script(&init_script)
    .on_navigation(move |url| {
        let cfg = app_for_nav.state::<DesktopConfig>();
        let active_target = cfg.active_target_url();
        match decide_navigation(url, &active_target, cfg.oauth_hosts()) {
            NavigationDecision::Allow => true,
            NavigationDecision::OpenExternal(external_url) => {
                let _ = open_url_in_system(&app_for_nav, &external_url);
                false
            }
            NavigationDecision::Block => false,
        }
    })
    .on_new_window(move |url, _features| {
        let cfg = app_for_new_window.state::<DesktopConfig>();
        let active_target = cfg.active_target_url();
        match decide_navigation(&url, &active_target, cfg.oauth_hosts()) {
            NavigationDecision::Allow => {
                if let Some(main_window) = app_for_new_window.get_webview_window(MAIN_WINDOW_LABEL)
                {
                    let _ = main_window.navigate(url);
                }
                NewWindowResponse::Deny
            }
            NavigationDecision::OpenExternal(external_url) => {
                let _ = open_url_in_system(&app_for_new_window, &external_url);
                NewWindowResponse::Deny
            }
            NavigationDecision::Block => NewWindowResponse::Deny,
        }
    })
    .on_download(move |_webview, event| handle_webview_download(&app_for_download, event))
    .build()?;

    let app_for_close = app.clone();
    let window_for_close = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            let exit_state = app_for_close.state::<AppExitState>();
            if !exit_state.is_exiting() {
                api.prevent_close();
                let _ = window_for_close.hide();
            }
        }
    });

    let _ = window.restore_state(StateFlags::all() - StateFlags::VISIBLE);
    let _ = window.show();
    let _ = window.set_focus();

    Ok(window)
}

pub fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn exit_application(app: &AppHandle) {
    let exit_state = app.state::<AppExitState>();
    exit_state.mark_exiting();
    app.exit(0);
}

pub fn apply_window_theme(window: &WebviewWindow, theme: &str) -> Result<(), String> {
    let (next_theme, next_bg) = match theme {
        "dark" => (Some(Theme::Dark), Color(11, 13, 18, 255)),
        "light" => (Some(Theme::Light), Color(248, 250, 252, 255)),
        _ => (None, Color(11, 13, 18, 255)),
    };
    let _ = window.set_background_color(Some(next_bg));
    window
        .set_theme(next_theme)
        .map_err(|err| format!("同步窗口主题失败：{err}"))
}
