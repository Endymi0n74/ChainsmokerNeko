use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, LazyLock, Mutex, RwLock,
    },
    time::Duration,
};

use serde_json::Value;
use tauri::{webview::PlatformWebview, AppHandle, Manager, Url, WebviewWindow};
use webview2_com::{
    take_pwstr, CallDevToolsProtocolMethodCompletedHandler, GetCookiesCompletedHandler,
    WebResourceRequestedEventHandler,
};
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use windows::core::{Interface, HSTRING, PWSTR};

use crate::diagnostics::log;

const NO_SESSION_COOKIES: &str = "__hkn_no_session_cookies__";
const DEFAULT_PREFIX: &str = "x-fetchapi-";

static FETCH_PREFIX: LazyLock<RwLock<String>> =
    LazyLock::new(|| RwLock::new(DEFAULT_PREFIX.to_string()));
static MAIN_INSTALLED: AtomicBool = AtomicBool::new(false);
static PENDING_LOADS: LazyLock<Mutex<HashMap<u64, PendingLoad>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Clone)]
struct PendingLoad {
    url: String,
    headers: Vec<(String, String)>,
}

pub fn set_prefix(prefix: &str) {
    let normalized = prefix.trim().to_ascii_lowercase();
    if !normalized.is_empty() {
        *FETCH_PREFIX.write().unwrap() = normalized;
    }
}

fn current_prefix() -> String {
    FETCH_PREFIX.read().unwrap().clone()
}

pub fn initialize_main(app: &AppHandle) -> Result<(), String> {
    if MAIN_INSTALLED.load(Ordering::SeqCst) {
        return Ok(());
    }
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Fenetre principale introuvable".to_string())?;
    install_on_window(&window, true, None)?;
    MAIN_INSTALLED.store(true, Ordering::SeqCst);
    Ok(())
}

pub fn install_remote(window: &WebviewWindow, id: u64) -> Result<(), String> {
    install_on_window(window, false, Some(id))
}

pub fn clear_pending_load(id: u64) {
    PENDING_LOADS.lock().unwrap().remove(&id);
}

pub fn set_pending_load(id: u64, url: &str, options_json: &str) {
    let headers = parse_load_options(options_json);
    PENDING_LOADS
        .lock()
        .unwrap()
        .insert(id, PendingLoad { url: url.to_string(), headers });
}

fn normalize_url(url: &str) -> &str {
    url.split('#').next().unwrap_or(url)
}

fn take_pending_load(id: u64, url: &str) -> Option<PendingLoad> {
    let mut pending = PENDING_LOADS.lock().unwrap();
    let target = normalize_url(url);
    let matches = pending
        .get(&id)
        .map(|load| normalize_url(&load.url) == target)
        .unwrap_or(false);
    if matches {
        pending.remove(&id)
    } else {
        None
    }
}

fn parse_load_options(options_json: &str) -> Vec<(String, String)> {
    let options: Value = serde_json::from_str(options_json).unwrap_or(Value::Null);
    let mut headers = Vec::new();
    if let Some(user_agent) = options.get("userAgent").and_then(Value::as_str) {
        if !user_agent.is_empty() {
            headers.push(("user-agent".to_string(), user_agent.to_string()));
        }
    }
    if let Some(referrer) = options.get("httpReferrer").and_then(Value::as_str) {
        if !referrer.is_empty() {
            headers.push(("referer".to_string(), referrer.to_string()));
        }
    }
    if let Some(extra) = options.get("extraHeaders").and_then(Value::as_str) {
        for line in extra.split(['\n', '\r']) {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            if let Some((name, value)) = line.split_once(':') {
                let name = name.trim();
                if !name.is_empty() {
                    headers.push((name.to_string(), value.trim().to_string()));
                }
            }
        }
    }
    headers
}

fn install_on_window(
    window: &WebviewWindow,
    is_main: bool,
    remote_id: Option<u64>,
) -> Result<(), String> {
    let (sender, receiver) = mpsc::channel::<Result<(), String>>();
    window
        .with_webview(move |platform| {
            let result = install_handler(platform, is_main, remote_id);
            let _ = sender.send(result);
        })
        .map_err(|error| error.to_string())?;
    receiver
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| "Installation du gestionnaire de requetes: delai depasse".to_string())?
}

fn install_handler(
    platform: PlatformWebview,
    is_main: bool,
    remote_id: Option<u64>,
) -> Result<(), String> {
    let core = unsafe { platform.controller().CoreWebView2() }
        .map_err(|error| format!("CoreWebView2 indisponible: {error}"))?;
    unsafe {
        let filter = HSTRING::from("*");
        if let Ok(core22) = core.cast::<ICoreWebView2_22>() {
            let _ = core22.AddWebResourceRequestedFilterWithRequestSourceKinds(
                &filter,
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
            );
        } else {
            core.AddWebResourceRequestedFilter(&filter, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)
                .map_err(|error| format!("Filtre WebResourceRequested: {error}"))?;
        }

        let handler_core = core.clone();
        let mut token = 0i64;
        core.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
                if let Some(args) = args {
                    handle_request(&handler_core, args, is_main, remote_id);
                }
                Ok(())
            })),
            &mut token,
        )
        .map_err(|error| format!("Gestionnaire WebResourceRequested: {error}"))?;
    }
    Ok(())
}

fn read_headers(request: &ICoreWebView2WebResourceRequest) -> Vec<(String, String)> {
    let mut headers = Vec::new();
    let Ok(headers_com) = (unsafe { request.Headers() }) else {
        return headers;
    };
    let Ok(iterator) = (unsafe { headers_com.GetIterator() }) else {
        return headers;
    };
    let mut has_current = windows::core::BOOL::default();
    if unsafe { iterator.HasCurrentHeader(&mut has_current) }.is_err() {
        return headers;
    }
    while has_current.as_bool() {
        let mut name = PWSTR::null();
        let mut value = PWSTR::null();
        if unsafe { iterator.GetCurrentHeader(&mut name, &mut value) }.is_ok() {
            let name = take_pwstr(name);
            let value = take_pwstr(value);
            if !name.is_empty() {
                headers.push((name, value));
            }
        }
        if unsafe { iterator.MoveNext(&mut has_current) }.is_err() {
            break;
        }
    }
    headers
}

fn host_of(uri: &str) -> Option<String> {
    Url::parse(uri)
        .ok()
        .and_then(|url| url.host_str().map(|host| host.to_ascii_lowercase()))
}

fn is_local_host(uri: &str) -> bool {
    host_of(uri)
        .map(|host| host == "127.0.0.1" || host == "localhost" || host == "::1")
        .unwrap_or(false)
}

fn handle_request(
    core: &ICoreWebView2,
    args: ICoreWebView2WebResourceRequestedEventArgs,
    is_main: bool,
    remote_id: Option<u64>,
) {
    let Ok(request) = (unsafe { args.Request() }) else {
        return;
    };
    let mut uri_ptr = PWSTR::null();
    if unsafe { request.Uri(&mut uri_ptr) }.is_err() {
        return;
    }
    let uri = take_pwstr(uri_ptr);
    if !uri.starts_with("http://") && !uri.starts_with("https://") {
        return;
    }
    let Ok(headers) = (unsafe { request.Headers() }) else {
        return;
    };

    let original = read_headers(&request);
    let pending = remote_id.and_then(|id| take_pending_load(id, &uri));
    let had_pending = pending.is_some();
    let pending_headers: Vec<(String, String)> = pending
        .map(|load| load.headers)
        .unwrap_or_default();
    if had_pending {
        log(&format!(
            "[FetchProvider] LoadURL options appliquees url={uri} headers={}",
            pending_headers.len()
        ));
    }

    let prefix = current_prefix();
    let has_prefixed = original
        .iter()
        .chain(pending_headers.iter())
        .any(|(name, _)| name.to_ascii_lowercase().starts_with(&prefix));
    let sentinel = original
        .iter()
        .chain(pending_headers.iter())
        .any(|(name, value)| {
            name.eq_ignore_ascii_case(&format!("{prefix}cookie"))
                && value == NO_SESSION_COOKIES
        });

    if sentinel {
        apply_headers(
            &headers,
            &uri,
            &original,
            &pending_headers,
            &[],
            is_main,
            true,
        );
        return;
    }

    if !is_main {
        if had_pending || has_prefixed {
            apply_headers(
                &headers,
                &uri,
                &original,
                &pending_headers,
                &[],
                false,
                false,
            );
        }
        return;
    }

    if is_local_host(&uri) {
        if has_prefixed {
            apply_headers(
                &headers,
                &uri,
                &original,
                &pending_headers,
                &[],
                true,
                false,
            );
        }
        return;
    }

    let Ok(deferral) = (unsafe { args.GetDeferral() }) else {
        apply_headers(
            &headers,
            &uri,
            &original,
            &pending_headers,
            &[],
            true,
            false,
        );
        return;
    };
    let manager = core
        .cast::<ICoreWebView2_2>()
        .and_then(|webview| unsafe { webview.CookieManager() });
    let Ok(manager) = manager else {
        let _ = unsafe { deferral.Complete() };
        apply_headers(
            &headers,
            &uri,
            &original,
            &pending_headers,
            &[],
            true,
            false,
        );
        return;
    };

    let headers_for_callback = headers.clone();
    let deferral_for_callback = deferral.clone();
    let uri_for_callback = uri.clone();
    let original_for_callback = original.clone();
    let pending_for_callback = pending_headers.clone();
    let uri_hstring = HSTRING::from(uri.as_str());
    let cookie_handler = GetCookiesCompletedHandler::create(Box::new(move |error_code, cookies| {
        let mut jar = Vec::new();
        if error_code.is_ok() {
            if let Some(cookies) = cookies {
                let mut count = 0u32;
                if unsafe { cookies.Count(&mut count) }.is_ok() {
                    for index in 0..count {
                        if let Ok(cookie) = unsafe { cookies.GetValueAtIndex(index) } {
                            let mut name = PWSTR::null();
                            let mut value = PWSTR::null();
                            if unsafe { cookie.Name(&mut name) }.is_ok()
                                && unsafe { cookie.Value(&mut value) }.is_ok()
                            {
                                let name = take_pwstr(name);
                                let value = take_pwstr(value);
                                if !name.is_empty() {
                                    jar.push((name, value));
                                }
                            }
                        }
                    }
                }
            }
        }
        apply_headers(
            &headers_for_callback,
            &uri_for_callback,
            &original_for_callback,
            &pending_for_callback,
            &jar,
            true,
            false,
        );
        let _ = unsafe { deferral_for_callback.Complete() };
        Ok(())
    }));

    if unsafe { manager.GetCookies(&uri_hstring, &cookie_handler) }.is_err() {
        let _ = unsafe { deferral.Complete() };
        apply_headers(
            &headers,
            &uri,
            &original,
            &pending_headers,
            &[],
            true,
            false,
        );
    }
}

fn build_updated_headers(
    prefix: &str,
    uri: &str,
    original: &[(String, String)],
    pending: &[(String, String)],
    browser_cookies: &[(String, String)],
    is_main: bool,
    sentinel: bool,
) -> Vec<(String, String)> {
    let prefixed_cookie_name = format!("{prefix}cookie");
    let find_prefixed_cookie = |headers: &[(String, String)]| {
        headers
            .iter()
            .find(|(name, _)| name.eq_ignore_ascii_case(&prefixed_cookie_name))
            .map(|(_, value)| value.clone())
    };
    let raw_cookie_header = find_prefixed_cookie(pending).or_else(|| find_prefixed_cookie(original));
    let no_cookies = sentinel || raw_cookie_header.as_deref() == Some(NO_SESSION_COOKIES);

    let mut updated: Vec<(String, String)> = Vec::new();
    let mut native_cookie: Option<String> = None;
    let set_header = |updated: &mut Vec<(String, String)>, name: String, value: String, overwrite: bool| {
        if let Some(existing) = updated.iter_mut().find(|(key, _)| key == &name) {
            if overwrite {
                existing.1 = value;
            }
        } else {
            updated.push((name, value));
        }
    };

    let mut apply = |headers: &[(String, String)], overwrite: bool| {
        for (name, value) in headers {
            let lower = name.to_ascii_lowercase();
            if lower == prefixed_cookie_name {
                continue;
            }
            if lower == "cookie" {
                if is_main || no_cookies {
                    native_cookie = Some(value.clone());
                    continue;
                }
                set_header(&mut updated, lower, value.clone(), overwrite);
                continue;
            }
            if lower.starts_with(prefix) {
                let revealed = &lower[prefix.len()..];
                if revealed.is_empty() {
                    continue;
                }
                set_header(&mut updated, revealed.to_string(), value.clone(), true);
            } else {
                set_header(&mut updated, lower, value.clone(), overwrite);
            }
        }
    };

    apply(original, false);
    apply(pending, true);

    if is_main {
        if no_cookies {
            updated.retain(|(name, _)| name != "cookie");
        } else {
            let mut credentials: Vec<String> = raw_cookie_header
                .as_deref()
                .unwrap_or("")
                .split(';')
                .map(str::trim)
                .filter(|cookie| cookie.contains('='))
                .map(str::to_string)
                .collect();
            for (name, value) in browser_cookies {
                if !credentials
                    .iter()
                    .any(|cookie| cookie.starts_with(&format!("{name}=")))
                {
                    credentials.push(format!("{name}={value}"));
                }
            }
            if !credentials.is_empty() {
                set_header(&mut updated, "cookie".to_string(), credentials.join("; "), true);
            } else if let Some(cookie) = native_cookie {
                set_header(&mut updated, "cookie".to_string(), cookie, true);
            }
        }
    } else if no_cookies {
        updated.retain(|(name, _)| name != "cookie");
    } else if let Some(cookie) = raw_cookie_header {
        set_header(&mut updated, "cookie".to_string(), cookie, true);
    }

    let target_origin = Url::parse(uri)
        .ok()
        .map(|url| url.origin().ascii_serialization())
        .unwrap_or_default();
    for (name, value) in updated.iter_mut() {
        if name == "origin" || name == "referer" {
            if let Ok(parsed) = Url::parse(value) {
                if let Some(host) = parsed.host_str() {
                    let host = host.to_ascii_lowercase();
                    if host == "127.0.0.1" || host == "localhost" || host == "::1" {
                        *value = target_origin.clone();
                    }
                }
            }
        }
    }

    updated
}

fn apply_headers(
    headers: &ICoreWebView2HttpRequestHeaders,
    uri: &str,
    original: &[(String, String)],
    pending: &[(String, String)],
    browser_cookies: &[(String, String)],
    is_main: bool,
    sentinel: bool,
) {
    let prefix = current_prefix();
    let updated = build_updated_headers(
        &prefix,
        uri,
        original,
        pending,
        browser_cookies,
        is_main,
        sentinel,
    );

    let original_map: HashMap<String, String> = original
        .iter()
        .map(|(name, value)| (name.to_ascii_lowercase(), value.clone()))
        .collect();
    let updated_map: HashMap<String, String> = updated.iter().cloned().collect();

    for (name, value) in &updated {
        if original_map.get(name) == Some(value) {
            continue;
        }
        let header_name = HSTRING::from(name.as_str());
        let header_value = HSTRING::from(value.as_str());
        let _ = unsafe { headers.SetHeader(&header_name, &header_value) };
    }
    for name in original_map.keys() {
        if !updated_map.contains_key(name) {
            let header_name = HSTRING::from(name.as_str());
            let _ = unsafe { headers.RemoveHeader(&header_name) };
        }
    }
}

pub async fn send_debug_command(
    window: &WebviewWindow,
    method: String,
    parameters: Option<Value>,
) -> Result<Value, String> {
    let params_json = parameters
        .as_ref()
        .map(|value| value.to_string())
        .unwrap_or_else(|| "{}".to_string());
    let (sender, receiver) = mpsc::channel::<Result<String, String>>();
    let method_for_call = method.clone();
    let method_for_callback = method.clone();
    window
        .with_webview(move |platform| {
            let result = (|| -> Result<(), String> {
                let core = unsafe { platform.controller().CoreWebView2() }
                    .map_err(|error| format!("CoreWebView2 indisponible: {error}"))?;
                let callback_sender = sender.clone();
                let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(
                    move |error_code, response| {
                        let outcome = match error_code {
                            Ok(()) => Ok(response),
                            Err(error) => {
                                Err(format!("CDP {method_for_callback}: {error} ({response})"))
                            }
                        };
                        let _ = callback_sender.send(outcome);
                        Ok(())
                    },
                ));
                let method_hstring = HSTRING::from(method_for_call.as_str());
                let params_hstring = HSTRING::from(params_json.as_str());
                unsafe {
                    core.CallDevToolsProtocolMethod(&method_hstring, &params_hstring, &handler)
                }
                .map_err(|error| format!("CDP {method_for_call}: {error}"))?;
                Ok(())
            })();
            if let Err(error) = result {
                let _ = sender.send(Err(error));
            }
        })
        .map_err(|error| error.to_string())?;

    // Runtime.evaluate attend la fin des scripts distants, dont les budgets
    // vont jusqu'a 300 s (extraction JapScan) ; les autres commandes CDP
    // doivent rester rapides.
    let timeout = if method == "Runtime.evaluate" {
        Duration::from_secs(330)
    } else {
        Duration::from_secs(30)
    };
    let outcome = tauri::async_runtime::spawn_blocking(move || {
        receiver.recv_timeout(timeout)
    })
    .await
    .map_err(|error| format!("Erreur interne CDP: {error}"))?
    .map_err(|_| format!("Delai depasse pour CDP {method}"))??;

    let trimmed = outcome.trim();
    if trimmed.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(trimmed)
        .map_err(|error| format!("Reponse CDP invalide pour {method}: {error}"))
}

#[cfg(test)]
mod tests {
    use super::{build_updated_headers, parse_load_options, NO_SESSION_COOKIES};
    use serde_json::json;

    fn pair(name: &str, value: &str) -> (String, String) {
        (name.to_string(), value.to_string())
    }

    #[test]
    fn parses_load_url_headers() {
        let options = json!({
            "userAgent": "Agent Test",
            "httpReferrer": "https://example.org/page",
            "extraHeaders": "X-FetchAPI-Cookie: a=1\nX-FetchAPI-Referer: https://example.org/r\n\nX-Custom: value"
        })
        .to_string();
        let headers = parse_load_options(&options);
        assert!(headers.contains(&("user-agent".to_string(), "Agent Test".to_string())));
        assert!(headers.contains(&("referer".to_string(), "https://example.org/page".to_string())));
        assert!(headers.contains(&("X-FetchAPI-Cookie".to_string(), "a=1".to_string())));
        assert!(headers.contains(&("X-Custom".to_string(), "value".to_string())));
    }

    #[test]
    fn pending_load_headers_override_request_headers() {
        let original = vec![pair("user-agent", "WebView2"), pair("accept", "*/*")];
        let pending = vec![
            pair("user-agent", "AuditUA/1.0"),
            pair("referer", "https://audit.example/ref"),
            pair("x-audit", "yes"),
        ];
        let updated = build_updated_headers(
            "x-fetchapi-",
            "https://example.org/page",
            &original,
            &pending,
            &[],
            false,
            false,
        );
        assert!(updated.contains(&pair("user-agent", "AuditUA/1.0")));
        assert!(updated.contains(&pair("referer", "https://audit.example/ref")));
        assert!(updated.contains(&pair("x-audit", "yes")));
        assert!(updated.contains(&pair("accept", "*/*")));
    }

    #[test]
    fn reveals_prefixed_headers_and_cookie_for_remote_window() {
        let original = vec![
            pair("X-FetchAPI-User-Agent", "UA"),
            pair("X-FetchAPI-Referer", "https://site.example/"),
            pair("X-FetchAPI-Cookie", "a=1"),
            pair("cookie", "native=1"),
        ];
        let updated = build_updated_headers(
            "x-fetchapi-",
            "https://site.example/page",
            &original,
            &[],
            &[],
            false,
            false,
        );
        assert!(updated.contains(&pair("user-agent", "UA")));
        assert!(updated.contains(&pair("referer", "https://site.example/")));
        assert!(updated.contains(&pair("cookie", "a=1")));
        assert!(!updated.iter().any(|(name, _)| name.starts_with("x-fetchapi-")));
    }

    #[test]
    fn merges_session_cookies_only_for_main_window() {
        let original = vec![pair("X-FetchAPI-Cookie", "a=1"), pair("cookie", "native=1")];
        let browser = vec![pair("a", "2"), pair("cf_clearance", "xyz")];
        let updated = build_updated_headers(
            "x-fetchapi-",
            "https://api.example/chapter",
            &original,
            &[],
            &browser,
            true,
            false,
        );
        assert!(updated.contains(&pair("cookie", "a=1; cf_clearance=xyz")));
    }

    #[test]
    fn sentinel_removes_all_cookies() {
        let original = vec![
            pair("X-FetchAPI-Cookie", NO_SESSION_COOKIES),
            pair("cookie", "native=1"),
        ];
        let updated = build_updated_headers(
            "x-fetchapi-",
            "https://api.example/chapter",
            &original,
            &[],
            &[pair("cf_clearance", "xyz")],
            true,
            true,
        );
        assert!(!updated.iter().any(|(name, _)| name == "cookie"));
    }

    #[test]
    fn replaces_local_origin_and_referer_with_target_origin() {
        let original = vec![
            pair("origin", "http://127.0.0.1:64211"),
            pair("referer", "http://127.0.0.1:64211/"),
        ];
        let updated = build_updated_headers(
            "x-fetchapi-",
            "https://api.example/chapter",
            &original,
            &[],
            &[],
            true,
            false,
        );
        assert!(updated.contains(&pair("origin", "https://api.example")));
        assert!(updated.contains(&pair("referer", "https://api.example")));
    }
}
