use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle,
};

use crate::config::APP_DISPLAY_NAME;
use crate::navigation::{navigate_main_to_path, open_launcher_or_offline, reload_main_window};
use crate::updater::check_for_updates;
use crate::window::{exit_application, show_and_focus_main_window};

const TRAY_ID: &str = "mowan-main-tray";
const MENU_SHOW: &str = "tray-show";
const MENU_HOME: &str = "tray-home";
const MENU_WORKSPACE: &str = "tray-workspace";
const MENU_RELOAD: &str = "tray-reload";
const MENU_RECONNECT: &str = "tray-reconnect";
const MENU_CHECK_UPDATE: &str = "tray-check-update";
const MENU_QUIT: &str = "tray-quit";

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, MENU_SHOW, "显示主窗口", true, None::<&str>)?;
    let home_item = MenuItem::with_id(app, MENU_HOME, "回到首页", true, None::<&str>)?;
    let workspace_item =
        MenuItem::with_id(app, MENU_WORKSPACE, "魔丸工作台", true, None::<&str>)?;
    let reload_item = MenuItem::with_id(app, MENU_RELOAD, "刷新页面", true, None::<&str>)?;
    let reconnect_item =
        MenuItem::with_id(app, MENU_RECONNECT, "重新连接服务", true, None::<&str>)?;
    let sep_1 = PredefinedMenuItem::separator(app)?;
    let update_item = MenuItem::with_id(app, MENU_CHECK_UPDATE, "检查更新", true, None::<&str>)?;
    let sep_2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "退出魔丸AI", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &home_item,
            &workspace_item,
            &reload_item,
            &reconnect_item,
            &sep_1,
            &update_item,
            &sep_2,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(APP_DISPLAY_NAME)
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id.as_ref() {
            MENU_SHOW => show_and_focus_main_window(app),
            MENU_HOME => {
                let _ = navigate_main_to_path(app, "/");
            }
            MENU_WORKSPACE => {
                let _ = navigate_main_to_path(app, "/workspace");
            }
            MENU_RELOAD => {
                show_and_focus_main_window(app);
                reload_main_window(app);
            }
            MENU_RECONNECT => {
                let _ = open_launcher_or_offline(app, None);
            }
            MENU_CHECK_UPDATE => {
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = check_for_updates(app_handle, true).await;
                });
            }
            MENU_QUIT => exit_application(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if !cfg!(target_os = "macos") {
                    show_and_focus_main_window(tray.app_handle());
                }
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}
