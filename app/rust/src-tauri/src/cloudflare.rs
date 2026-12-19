use tauri::{
    webview::{
        cookie::{time::Duration, SameSite},
        Cookie,
    },
    AppHandle, Manager, Url,
};

use crate::{diagnostics::log, windows::main_window};

pub fn normalize_host(host: &str) -> String {
    let trimmed = host.trim().to_ascii_lowercase();
    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(&trimmed);
    without_scheme.split('/').next().unwrap_or("").to_string()
}

pub fn clean_clearance_value(value: &str) -> String {
    let trimmed = value.trim();
    let cleaned = if trimmed.to_ascii_lowercase().starts_with("cf_clearance") {
        trimmed
            .split_once(|character| character == '=' || character == ':')
            .map(|(_, rest)| rest.trim())
            .unwrap_or(trimmed)
    } else {
        trimmed
    };
    let first = cleaned.split(';').next().unwrap_or("").trim();
    first
        .trim_matches(|character| character == '"' || character == '\'')
        .trim()
        .to_string()
}

pub fn set_clearance(app: &AppHandle, host: &str, value: &str) -> Result<String, String> {
    let domain = normalize_host(host);
    let cookie_value = clean_clearance_value(value);
    if domain.is_empty() || cookie_value.is_empty() {
        return Ok("Invalid host or cookie value.".to_string());
    }
    let main = main_window(app)?;
    let cookie = Cookie::build(("cf_clearance", cookie_value))
        .domain(format!(".{domain}"))
        .path("/")
        .secure(true)
        .http_only(true)
        .same_site(SameSite::None)
        .max_age(Duration::days(30))
        .build();
    main.set_cookie(cookie.clone())
        .map_err(|error| format!("Impossible d'injecter cf_clearance: {error}"))?;
    for (label, window) in app.webview_windows() {
        if !label.starts_with("remote-") && !label.starts_with("website-") {
            continue;
        }
        if let Err(error) = window.set_cookie(cookie.clone()) {
            log(&format!(
                "[CloudFlare] injection cf_clearance {label} impossible: {error}"
            ));
        }
    }
    Ok(format!("cf_clearance injected for {domain}."))
}

pub async fn test_clearance(app: &AppHandle, host: &str) -> Result<String, String> {
    let domain = normalize_host(host);
    if domain.is_empty() {
        return Ok("Invalid host.".to_string());
    }
    let main = main_window(app)?;
    let url = Url::parse(&format!("https://{domain}/")).map_err(|error| error.to_string())?;
    match main.cookies_for_url(url) {
        Ok(cookies) => {
            if cookies
                .iter()
                .any(|cookie| cookie.name() == "cf_clearance" && !cookie.value().is_empty())
            {
                Ok(format!(
                    "cf_clearance present pour {domain}. Le test HTTP reel n'est pas encore branche dans le prototype Rust."
                ))
            } else {
                Ok(format!(
                    "No cf_clearance cookie for {domain} yet - import it or inject a value first."
                ))
            }
        }
        Err(error) => Ok(format!("Test failed: {error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_hosts() {
        assert_eq!(normalize_host(" https://Example.COM/path "), "example.com");
        assert_eq!(
            normalize_host("http://example.com:8080/a"),
            "example.com:8080"
        );
        assert_eq!(normalize_host("example.com"), "example.com");
    }

    #[test]
    fn cleans_clearance_values() {
        assert_eq!(
            clean_clearance_value(" cf_clearance=abc123; Path=/ "),
            "abc123"
        );
        assert_eq!(clean_clearance_value("CF_CLEARANCE: \"xyz\" ;"), "xyz");
        assert_eq!(clean_clearance_value("'valeur'"), "valeur");
        assert_eq!(clean_clearance_value("abc=def; Path=/"), "abc=def");
    }
}
