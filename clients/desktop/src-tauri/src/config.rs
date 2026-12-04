use std::sync::RwLock;

use url::Url;

pub const MAIN_WINDOW_LABEL: &str = "main";
pub const APP_DISPLAY_NAME: &str = "魔丸AI";
pub const DEFAULT_PROD_URLS: &[&str] = &["https://mw.vistalineglobal.com"];
pub const DEFAULT_DEV_URL: &str = "http://127.0.0.1:5173";
pub const DEEP_LINK_SCHEME: &str = "mowan";
pub const MAX_BASE64_SAVE_BYTES: usize = 50 * 1024 * 1024;

/// Built-in OAuth provider hosts allowed to complete login inside the desktop webview
/// so session cookies remain in the desktop WebView2/WKWebView container.
pub const DEFAULT_OAUTH_HOSTS: &[&str] = &[
    "github.com",
    "discord.com",
    "connect.linux.do",
    "open.weixin.qq.com",
    "graph.qq.com",
    "passport.feishu.cn",
    "open.feishu.cn",
    "login.microsoftonline.com",
    "login.live.com",
    "gitlab.com",
];

#[derive(Debug)]
pub struct DesktopConfig {
    candidate_urls: Vec<Url>,
    active_target_url: RwLock<Url>,
    oauth_hosts: Vec<String>,
    pub dev_mode: bool,
}

impl DesktopConfig {
    pub fn from_env() -> Self {
        let dev_mode = cfg!(debug_assertions);
        let candidate_urls = resolve_candidate_urls(
            dev_mode,
            std::env::var("MOWAN_DESKTOP_URL").ok().as_deref(),
            std::env::var("MOWAN_DESKTOP_URLS").ok().as_deref(),
        );
        let initial_url = candidate_urls[0].clone();
        let oauth_hosts = resolve_oauth_hosts(std::env::var("MOWAN_OAUTH_HOSTS").ok().as_deref());

        Self {
            candidate_urls,
            active_target_url: RwLock::new(initial_url),
            oauth_hosts,
            dev_mode,
        }
    }

    pub fn candidate_urls(&self) -> &[Url] {
        &self.candidate_urls
    }

    pub fn oauth_hosts(&self) -> &[String] {
        &self.oauth_hosts
    }

    pub fn active_target_url(&self) -> Url {
        self.active_target_url
            .read()
            .map(|guard| guard.clone())
            .unwrap_or_else(|_| self.candidate_urls[0].clone())
    }

    pub fn set_active_target_url(&self, next: Url) -> bool {
        if !self.is_candidate_origin(&next) {
            return false;
        }
        if let Ok(mut guard) = self.active_target_url.write() {
            *guard = next;
            return true;
        }
        false
    }

    pub fn is_candidate_origin(&self, url: &Url) -> bool {
        self.candidate_urls
            .iter()
            .any(|candidate| is_app_origin(url, candidate))
    }

    pub fn target_origin(&self) -> String {
        let mut origin_url = self.active_target_url();
        origin_url.set_path("");
        origin_url.set_query(None);
        origin_url.set_fragment(None);
        origin_url.as_str().trim_end_matches('/').to_string()
    }

    pub fn url_for_path(&self, internal_path: &str) -> Option<Url> {
        let safe_path = sanitize_internal_path(internal_path)?;
        let full = format!("{}{}", self.target_origin(), safe_path);
        Url::parse(&full).ok()
    }
}

pub fn resolve_candidate_urls(
    dev_mode: bool,
    single_override: Option<&str>,
    list_override: Option<&str>,
) -> Vec<Url> {
    let mut urls = Vec::new();

    if let Some(raw_single) = single_override.and_then(parse_http_url) {
        push_unique_url(&mut urls, raw_single);
    }

    if let Some(raw_list) = list_override {
        for item in raw_list.split([',', ';']) {
            if let Some(parsed) = parse_http_url(item) {
                push_unique_url(&mut urls, parsed);
            }
        }
    }

    if urls.is_empty() {
        if dev_mode {
            push_unique_url(
                &mut urls,
                Url::parse(DEFAULT_DEV_URL).expect("default dev url must be valid"),
            );
        } else {
            for raw in DEFAULT_PROD_URLS {
                push_unique_url(
                    &mut urls,
                    Url::parse(raw).expect("default prod url must be valid"),
                );
            }
        }
    }

    urls
}

fn push_unique_url(urls: &mut Vec<Url>, candidate: Url) {
    if !urls.iter().any(|existing| existing == &candidate) {
        urls.push(candidate);
    }
}

pub fn resolve_oauth_hosts(extra_hosts: Option<&str>) -> Vec<String> {
    let mut hosts: Vec<String> = DEFAULT_OAUTH_HOSTS
        .iter()
        .map(|host| host.to_ascii_lowercase())
        .collect();

    if let Some(raw) = extra_hosts {
        for item in raw.split([',', ';']) {
            let cleaned = item.trim().trim_start_matches('.').to_ascii_lowercase();
            if !cleaned.is_empty()
                && !cleaned.contains('/')
                && !hosts.iter().any(|existing| existing == &cleaned)
            {
                hosts.push(cleaned);
            }
        }
    }

    hosts
}

pub fn parse_http_url(raw: &str) -> Option<Url> {
    let parsed = Url::parse(raw.trim()).ok()?;
    match parsed.scheme() {
        "http" | "https" if parsed.host_str().is_some() => Some(parsed),
        _ => None,
    }
}

pub fn is_local_shell_url(url: &Url) -> bool {
    if url.scheme() == "tauri" {
        return true;
    }
    matches!(url.scheme(), "http" | "https")
        && matches!(url.host_str(), Some("tauri.localhost"))
}

pub fn is_app_origin(candidate: &Url, target: &Url) -> bool {
    candidate.scheme() == target.scheme()
        && candidate.host_str() == target.host_str()
        && candidate.port_or_known_default() == target.port_or_known_default()
}

pub fn is_trusted_bridge_caller(caller: &Url, target: &Url) -> bool {
    is_local_shell_url(caller) || is_app_origin(caller, target)
}

pub fn is_allowed_oauth_url(url: &Url, oauth_hosts: &[String]) -> bool {
    if url.scheme() != "https" {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let lower_host = host.to_ascii_lowercase();
    oauth_hosts.iter().any(|allowed| {
        lower_host == *allowed || lower_host.ends_with(&format!(".{allowed}"))
    })
}

pub fn is_allowed_external_scheme(scheme: &str) -> bool {
    matches!(
        scheme.to_ascii_lowercase().as_str(),
        "http" | "https" | "mailto" | "alipays" | "weixin" | "wxpay"
    )
}

pub fn sanitize_internal_path(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || !trimmed.starts_with('/')
        || trimmed.starts_with("//")
        || trimmed.contains('\r')
        || trimmed.contains('\n')
        || trimmed.contains('\\')
    {
        return None;
    }
    Some(trimmed.to_string())
}

pub fn parse_deep_link_path(raw: &str) -> Option<String> {
    let parsed = Url::parse(raw.trim()).ok()?;
    if !parsed.scheme().eq_ignore_ascii_case(DEEP_LINK_SCHEME) {
        return None;
    }

    let host = parsed.host_str().unwrap_or_default();
    if host.eq_ignore_ascii_case("open") {
        for (key, value) in parsed.query_pairs() {
            if key == "path" {
                return sanitize_internal_path(&value);
            }
        }
        return Some("/".to_string());
    }

    let mut path = String::new();
    if !host.is_empty() {
        path.push('/');
        path.push_str(host);
    }
    if !parsed.path().is_empty() && parsed.path() != "/" {
        if !parsed.path().starts_with('/') {
            path.push('/');
        }
        path.push_str(parsed.path());
    }
    if path.is_empty() {
        path.push('/');
    }
    if let Some(query) = parsed.query() {
        path.push('?');
        path.push_str(query);
    }
    if let Some(fragment) = parsed.fragment() {
        path.push('#');
        path.push_str(fragment);
    }

    sanitize_internal_path(&path)
}

pub fn sanitize_filename(raw: &str) -> String {
    let leaf = raw.rsplit(['/', '\\']).next().unwrap_or_default().trim();

    let cleaned: String = leaf
        .chars()
        .map(|ch| {
            if ch.is_control()
                || matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
            {
                '_'
            } else {
                ch
            }
        })
        .collect();

    let trimmed = cleaned.trim_matches(['.', ' ']);
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        "mowan-download".to_string()
    } else {
        trimmed.chars().take(180).collect()
    }
}

pub fn current_os_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else {
        "unknown"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_same_origin_correctly() {
        let target = Url::parse("https://mw.vistalineglobal.com").unwrap();
        let inside = Url::parse("https://mw.vistalineglobal.com/workspace?tab=chat").unwrap();
        let outside = Url::parse("https://github.com/login/oauth/authorize").unwrap();
        let diff_scheme = Url::parse("http://mw.vistalineglobal.com/workspace").unwrap();

        assert!(is_app_origin(&inside, &target));
        assert!(!is_app_origin(&outside, &target));
        assert!(!is_app_origin(&diff_scheme, &target));
    }

    #[test]
    fn resolves_multi_candidate_urls_with_dedup() {
        let urls = resolve_candidate_urls(
            false,
            Some("https://primary.mowan.example"),
            Some("https://primary.mowan.example, https://backup.mowan.example, invalid-url"),
        );
        assert_eq!(urls.len(), 2);
        assert_eq!(urls[0].as_str(), "https://primary.mowan.example/");
        assert_eq!(urls[1].as_str(), "https://backup.mowan.example/");
    }

    #[test]
    fn validates_oauth_whitelist_strictly() {
        let hosts = resolve_oauth_hosts(Some("sso.company.example"));
        assert!(is_allowed_oauth_url(
            &Url::parse("https://github.com/login/oauth/authorize?client_id=1").unwrap(),
            &hosts
        ));
        assert!(is_allowed_oauth_url(
            &Url::parse("https://auth.sso.company.example/authorize").unwrap(),
            &hosts
        ));
        assert!(!is_allowed_oauth_url(
            &Url::parse("http://github.com/login").unwrap(),
            &hosts
        ));
        assert!(!is_allowed_oauth_url(
            &Url::parse("https://evilgithub.com/login").unwrap(),
            &hosts
        ));
    }

    #[test]
    fn recognizes_local_shell_urls() {
        assert!(is_local_shell_url(
            &Url::parse("http://tauri.localhost/index.html").unwrap()
        ));
        assert!(is_local_shell_url(
            &Url::parse("https://tauri.localhost/index.html").unwrap()
        ));
        assert!(is_local_shell_url(
            &Url::parse("tauri://localhost/index.html").unwrap()
        ));
        assert!(!is_local_shell_url(
            &Url::parse("https://example.com").unwrap()
        ));
    }

    #[test]
    fn validates_external_schemes_safely() {
        assert!(is_allowed_external_scheme("https"));
        assert!(is_allowed_external_scheme("http"));
        assert!(is_allowed_external_scheme("alipays"));
        assert!(is_allowed_external_scheme("weixin"));
        assert!(is_allowed_external_scheme("wxpay"));
        assert!(is_allowed_external_scheme("mailto"));
        assert!(!is_allowed_external_scheme("file"));
        assert!(!is_allowed_external_scheme("javascript"));
        assert!(!is_allowed_external_scheme("cmd"));
    }

    #[test]
    fn parses_deep_links_and_blocks_unsafe_paths() {
        assert_eq!(
            parse_deep_link_path("mowan://open?path=%2Fworkspace"),
            Some("/workspace".to_string())
        );
        assert_eq!(
            parse_deep_link_path("mowan://oauth/github?code=123&state=abc"),
            Some("/oauth/github?code=123&state=abc".to_string())
        );
        assert_eq!(
            parse_deep_link_path("mowan://workspace"),
            Some("/workspace".to_string())
        );
        assert_eq!(
            parse_deep_link_path("mowan://open?path=//evil.com/phish"),
            None
        );
        assert_eq!(parse_deep_link_path("https://mw.vistalineglobal.com"), None);
    }

    #[test]
    fn sanitizes_filenames_against_traversal() {
        assert_eq!(sanitize_filename("../../evil:name?.md"), "evil_name_.md");
        assert_eq!(sanitize_filename(".."), "mowan-download");
        assert_eq!(sanitize_filename("conversation-1.json"), "conversation-1.json");
    }
}
