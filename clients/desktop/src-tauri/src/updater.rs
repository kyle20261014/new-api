use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

use crate::config::APP_DISPLAY_NAME;

#[derive(Default)]
pub struct UpdaterAvailability {
    enabled: AtomicBool,
}

impl UpdaterAvailability {
    pub fn set_enabled(&self, value: bool) {
        self.enabled.store(value, Ordering::SeqCst);
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::SeqCst)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub supported: bool,
    pub available: bool,
    pub version: Option<String>,
    pub message: String,
}

pub fn has_valid_updater_config(raw: Option<&Value>) -> bool {
    let Some(obj) = raw.and_then(Value::as_object) else {
        return false;
    };

    let pubkey = obj
        .get("pubkey")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default();
    if pubkey.is_empty() || pubkey.starts_with("REPLACE_WITH_") {
        return false;
    }

    obj.get("endpoints")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .any(|item| item.starts_with("https://") || item.starts_with("http://"))
        })
        .unwrap_or(false)
}

pub fn register_updater_if_configured(app: &AppHandle) -> tauri::Result<bool> {
    let configured = has_valid_updater_config(app.config().plugins.0.get("updater"));
    if !configured {
        app.state::<UpdaterAvailability>().set_enabled(false);
        return Ok(false);
    }

    app.plugin(tauri_plugin_updater::Builder::new().build())?;
    app.state::<UpdaterAvailability>().set_enabled(true);
    Ok(true)
}

/// Performs a single quiet startup update check after a short delay.
/// Only prompts the user if an update is actually available.
pub fn schedule_startup_update_check(app: AppHandle) {
    if !app.state::<UpdaterAvailability>().is_enabled() {
        return;
    }

    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(5));
        let app_handle = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = check_for_updates_internal(app_handle, false, true).await;
        });
    });
}

pub async fn check_for_updates(app: AppHandle, interactive: bool) -> UpdateCheckResult {
    check_for_updates_internal(app, interactive, interactive).await
}

async fn check_for_updates_internal(
    app: AppHandle,
    notify_when_no_update: bool,
    prompt_when_available: bool,
) -> UpdateCheckResult {
    if !app.state::<UpdaterAvailability>().is_enabled() {
        return unsupported_result(&app, notify_when_no_update);
    }

    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(_) => return unsupported_result(&app, notify_when_no_update),
    };

    match updater.check().await {
        Ok(Some(update)) => {
            let next_version = update.version.clone();
            let message = format!("发现新版本 v{next_version}，是否立即下载并更新？");
            if prompt_when_available {
                let app_handle = app.clone();
                let confirm_message = message.clone();
                app.dialog()
                    .message(confirm_message)
                    .title(APP_DISPLAY_NAME)
                    .kind(MessageDialogKind::Info)
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        "立即更新".to_string(),
                        "稍后再说".to_string(),
                    ))
                    .show(move |confirmed| {
                        if confirmed {
                            let app_for_install = app_handle.clone();
                            tauri::async_runtime::spawn(async move {
                                match update.download_and_install(|_, _| {}, || {}).await {
                                    Ok(_) => {
                                        app_for_install.restart();
                                    }
                                    Err(err) => {
                                        app_for_install
                                            .dialog()
                                            .message(format!("下载或安装更新失败：{err}"))
                                            .title(APP_DISPLAY_NAME)
                                            .kind(MessageDialogKind::Error)
                                            .show(|_| {});
                                    }
                                }
                            });
                        }
                    });
            }

            UpdateCheckResult {
                supported: true,
                available: true,
                version: Some(next_version),
                message,
            }
        }
        Ok(None) => {
            let result = UpdateCheckResult {
                supported: true,
                available: false,
                version: None,
                message: format!("当前已是最新版本（v{}）。", app.package_info().version),
            };
            if notify_when_no_update {
                app.dialog()
                    .message(&result.message)
                    .title(APP_DISPLAY_NAME)
                    .kind(MessageDialogKind::Info)
                    .show(|_| {});
            }
            result
        }
        Err(err) => {
            let result = UpdateCheckResult {
                supported: true,
                available: false,
                version: None,
                message: format!("检查更新失败：{err}"),
            };
            if notify_when_no_update {
                app.dialog()
                    .message(&result.message)
                    .title(APP_DISPLAY_NAME)
                    .kind(MessageDialogKind::Warning)
                    .show(|_| {});
            }
            result
        }
    }
}

fn unsupported_result(app: &AppHandle, interactive: bool) -> UpdateCheckResult {
    let result = UpdateCheckResult {
        supported: false,
        available: false,
        version: None,
        message: "当前构建尚未配置在线更新源，请从官方发布页下载新版。".to_string(),
    };
    if interactive {
        app.dialog()
            .message(&result.message)
            .title(APP_DISPLAY_NAME)
            .kind(MessageDialogKind::Info)
            .show(|_| {});
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn rejects_missing_or_incomplete_updater_configs() {
        assert!(!has_valid_updater_config(None));
        assert!(!has_valid_updater_config(Some(&Value::Null)));
        assert!(!has_valid_updater_config(Some(&json!({}))));
        assert!(!has_valid_updater_config(Some(&json!({
            "pubkey": "",
            "endpoints": ["https://example.com/latest.json"]
        }))));
        assert!(!has_valid_updater_config(Some(&json!({
            "pubkey": "REPLACE_WITH_TAURI_SIGNER_PUBLIC_KEY",
            "endpoints": ["https://example.com/latest.json"]
        }))));
        assert!(!has_valid_updater_config(Some(&json!({
            "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWdu",
            "endpoints": []
        }))));
    }

    #[test]
    fn accepts_valid_updater_config_and_default_conf_disables_updater() {
        assert!(has_valid_updater_config(Some(&json!({
            "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWdu",
            "endpoints": ["https://github.com/kyle20261014/new-api/releases/latest/download/latest.json"]
        }))));

        let default_conf: Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let updater_value = default_conf
            .get("plugins")
            .and_then(|plugins| plugins.get("updater"));
        assert!(!has_valid_updater_config(updater_value));
    }
}
