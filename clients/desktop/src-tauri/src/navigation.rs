use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use url::Url;

use crate::config::{
    is_allowed_external_scheme, is_allowed_oauth_url, is_app_origin, is_local_shell_url,
    parse_deep_link_path, sanitize_internal_path, DesktopConfig, MAIN_WINDOW_LABEL,
};
use crate::window::show_and_focus_main_window;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NavigationDecision {
    Allow,
    OpenExternal(String),
    Block,
}

pub fn decide_navigation(
    url: &Url,
    target: &Url,
    oauth_hosts: &[String],
) -> NavigationDecision {
    if is_local_shell_url(url)
        || matches!(url.scheme(), "about" | "blob" | "data")
        || is_app_origin(url, target)
        || is_allowed_oauth_url(url, oauth_hosts)
    {
        return NavigationDecision::Allow;
    }

    if is_allowed_external_scheme(url.scheme()) {
        return NavigationDecision::OpenExternal(url.as_str().to_string());
    }

    NavigationDecision::Block
}

pub fn open_url_in_system(app: &AppHandle, raw_url: &str) -> Result<(), String> {
    let parsed = Url::parse(raw_url.trim()).map_err(|err| format!("无效链接：{err}"))?;
    if !is_allowed_external_scheme(parsed.scheme()) {
        return Err(format!("已阻止打开不安全协议：{}", parsed.scheme()));
    }
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|err| format!("无法通过系统浏览器打开链接：{err}"))
}

pub fn navigate_main_to_path(app: &AppHandle, raw_path: &str) -> Result<(), String> {
    let safe_path = sanitize_internal_path(raw_path)
        .ok_or_else(|| "仅允许跳转到合法的站内相对路径".to_string())?;
    let config = app.state::<DesktopConfig>();
    let target_url = config
        .url_for_path(&safe_path)
        .ok_or_else(|| "无法构建站内目标地址".to_string())?;
    let active_target = config.active_target_url();

    show_and_focus_main_window(app);

    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return Err("主窗口尚未初始化".to_string());
    };

    let current_is_app = window
        .url()
        .map(|current| is_app_origin(&current, &active_target))
        .unwrap_or(false);

    if current_is_app {
        let encoded_path =
            serde_json::to_string(&safe_path).map_err(|err| format!("路径序列化失败：{err}"))?;
        let script = format!(
            r#"(function () {{
              const nextPath = {encoded_path};
              if (window.__MOWAN_BRIDGE_ROUTER_BOUND__) {{
                window.dispatchEvent(new CustomEvent('mowan:native-navigate', {{ detail: {{ path: nextPath }} }}));
              }} else {{
                window.location.assign(nextPath);
              }}
            }})();"#,
        );
        window
            .eval(&script)
            .map_err(|err| format!("站内路由跳转失败：{err}"))
    } else {
        window
            .navigate(target_url)
            .map_err(|err| format!("页面导航失败：{err}"))
    }
}

pub fn open_launcher_or_offline(app: &AppHandle, offline_reason: Option<&str>) -> Result<(), String> {
    show_and_focus_main_window(app);
    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return Err("主窗口尚未初始化".to_string());
    };

    let base_shell = if cfg!(target_os = "windows") {
        "http://tauri.localhost/index.html"
    } else {
        "tauri://localhost/index.html"
    };

    let mut url = Url::parse(base_shell).map_err(|err| format!("内部页面地址无效：{err}"))?;
    if let Some(reason) = offline_reason {
        let config = app.state::<DesktopConfig>();
        url.query_pairs_mut()
            .append_pair("mode", "offline")
            .append_pair("target", config.active_target_url().as_str())
            .append_pair("reason", reason);
    }

    window
        .navigate(url)
        .map_err(|err| format!("切换启动页失败：{err}"))
}

pub fn reload_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = window.eval("window.location.reload()");
    }
}

pub fn handle_deep_link(app: &AppHandle, raw_url: &str) {
    if let Some(path) = parse_deep_link_path(raw_url) {
        let _ = navigate_main_to_path(app, &path);
    } else {
        show_and_focus_main_window(app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::resolve_oauth_hosts;

    #[test]
    fn routes_navigation_decisions_correctly() {
        let target = Url::parse("https://mw.vistalineglobal.com").unwrap();
        let oauth_hosts = resolve_oauth_hosts(None);

        assert_eq!(
            decide_navigation(
                &Url::parse("https://mw.vistalineglobal.com/wallet").unwrap(),
                &target,
                &oauth_hosts
            ),
            NavigationDecision::Allow
        );
        assert_eq!(
            decide_navigation(
                &Url::parse("https://github.com/login/oauth/authorize?client_id=abc").unwrap(),
                &target,
                &oauth_hosts
            ),
            NavigationDecision::Allow
        );
        assert_eq!(
            decide_navigation(
                &Url::parse("https://connect.linux.do/oauth2/authorize").unwrap(),
                &target,
                &oauth_hosts
            ),
            NavigationDecision::Allow
        );
        assert_eq!(
            decide_navigation(
                &Url::parse("http://tauri.localhost/index.html").unwrap(),
                &target,
                &oauth_hosts
            ),
            NavigationDecision::Allow
        );
        assert_eq!(
            decide_navigation(
                &Url::parse("https://docs.example.com/guide").unwrap(),
                &target,
                &oauth_hosts
            ),
            NavigationDecision::OpenExternal("https://docs.example.com/guide".to_string())
        );
        assert_eq!(
            decide_navigation(
                &Url::parse("alipays://platformapi/startapp").unwrap(),
                &target,
                &oauth_hosts
            ),
            NavigationDecision::OpenExternal("alipays://platformapi/startapp".to_string())
        );
        assert_eq!(
            decide_navigation(
                &Url::parse("file:///C:/Windows/System32/cmd.exe").unwrap(),
                &target,
                &oauth_hosts
            ),
            NavigationDecision::Block
        );
    }
}
