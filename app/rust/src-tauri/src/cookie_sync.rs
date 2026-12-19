use std::{
    collections::{HashMap, HashSet},
    sync::{mpsc, Arc, Mutex, MutexGuard, OnceLock},
    thread,
    time::Duration,
};

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Url, WebviewWindow};

use crate::{diagnostics::log, fetch_provider};

#[derive(Clone, Debug)]
struct StoredCookie {
    name: String,
    value: String,
    domain: String,
    path: String,
    secure: bool,
    http_only: bool,
    same_site: Option<String>,
    expires: Option<f64>,
    session: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct CookieKey {
    name: String,
    domain: String,
    path: String,
}

fn normalize_domain(domain: &str) -> String {
    domain.trim().trim_start_matches('.').to_ascii_lowercase()
}

fn raw_domain(cookie: &StoredCookie) -> String {
    cookie.domain.trim().to_ascii_lowercase()
}

fn cookie_key(cookie: &StoredCookie) -> CookieKey {
    CookieKey {
        name: cookie.name.clone(),
        domain: normalize_domain(&cookie.domain),
        path: if cookie.path.is_empty() {
            "/".to_string()
        } else {
            cookie.path.clone()
        },
    }
}

fn cookie_value(cookie: &StoredCookie) -> String {
    format!(
        "{}|secure={}|http={}|same_site={:?}|session={}|expires={:?}",
        cookie.value,
        cookie.secure,
        cookie.http_only,
        cookie.same_site,
        cookie.session,
        cookie.expires
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SyncAction {
    Skip,
    Insert,
    Update,
}

/// Politique unique de synchronisation fenetre auxiliaire -> fenetre principale.
/// - Cle absente du bocal principal : `Insert`.
/// - Valeur de la fenetre identique au principal : `Skip`.
/// - Cle deja presente dans le principal : `Update` seulement si la valeur de la fenetre a
///   change depuis la valeur connue ET si le cookie principal est encore cette meme valeur
///   connue. Si le principal a change independamment, ou sans baseline connue, on ne remplace
///   jamais le cookie principal.
fn sync_action(
    existing: Option<&StoredCookie>,
    incoming: &StoredCookie,
    known_value: Option<&str>,
) -> SyncAction {
    match existing {
        None => SyncAction::Insert,
        Some(existing) => {
            let existing_value = cookie_value(existing);
            let incoming_value = cookie_value(incoming);
            if existing_value == incoming_value {
                return SyncAction::Skip;
            }
            match known_value {
                Some(previous) if previous == existing_value && previous != incoming_value => {
                    SyncAction::Update
                }
                _ => SyncAction::Skip,
            }
        }
    }
}

fn preserve_cookie_identity(
    existing: &StoredCookie,
    incoming: &StoredCookie,
) -> StoredCookie {
    let mut updated = incoming.clone();
    updated.domain = existing.domain.clone();
    if !existing.path.is_empty() {
        updated.path = existing.path.clone();
    }
    updated
}

fn group_cookies_by_key(cookies: Vec<StoredCookie>) -> HashMap<CookieKey, Vec<StoredCookie>> {
    let mut grouped: HashMap<CookieKey, Vec<StoredCookie>> = HashMap::new();
    for cookie in cookies {
        grouped.entry(cookie_key(&cookie)).or_default().push(cookie);
    }
    grouped
}

/// Choisit un seul cookie canonique parmi les variantes de domaine d'une meme cle
/// (`site.org` et `.site.org`). Les autres variantes sont renvoyees pour suppression.
/// - Si la fenetre principale possede deja la cle, une valeur differente de celle-ci est
///   prioritaire (mise a jour faite par le site), puis on prefere le domaine propre au site
///   (different de celui de la fenetre principale) pour ne pas recopier sa variante.
/// - Sans cookie principal, on prefere la variante host-only, celle que le site ecrit lui-meme.
fn choose_window_cookie(
    variants: Vec<StoredCookie>,
    main: Option<&StoredCookie>,
) -> Option<(StoredCookie, Vec<StoredCookie>)> {
    if variants.is_empty() {
        return None;
    }
    let chosen_index = if let Some(main_cookie) = main {
        let main_value = cookie_value(main_cookie);
        let main_domain = raw_domain(main_cookie);
        let changed_site_domain = variants.iter().position(|cookie| {
            cookie_value(cookie) != main_value && raw_domain(cookie) != main_domain
        });
        let changed = variants
            .iter()
            .position(|cookie| cookie_value(cookie) != main_value);
        let site_domain = variants
            .iter()
            .position(|cookie| raw_domain(cookie) != main_domain);
        changed_site_domain.or(changed).or(site_domain).unwrap_or(0)
    } else {
        variants
            .iter()
            .position(|cookie| !raw_domain(cookie).starts_with('.'))
            .unwrap_or(0)
    };
    let chosen = variants[chosen_index].clone();
    let duplicates = variants
        .into_iter()
        .enumerate()
        .filter_map(|(index, cookie)| (index != chosen_index).then_some(cookie))
        .collect();
    Some((chosen, duplicates))
}

fn deduplicate_cookies(cookies: Vec<StoredCookie>) -> Vec<StoredCookie> {
    group_cookies_by_key(cookies)
        .into_values()
        .filter_map(|variants| choose_window_cookie(variants, None).map(|(chosen, _)| chosen))
        .collect()
}

/// Operation decidee par la politique commune, prete a etre envoyee a la fenetre principale.
#[derive(Debug, Clone)]
struct PlannedCookieSync {
    key: CookieKey,
    cookie: StoredCookie,
    window_value: String,
}

/// Planifie la synchronisation fenetre -> principale a partir de la politique `sync_action`.
/// Les cookies inchanges ou non prouves modifies ne sont pas planifies.
fn plan_window_cookie_sync(
    window_cookies: Vec<StoredCookie>,
    main_cookies: &[StoredCookie],
    known: &HashMap<CookieKey, String>,
) -> Vec<PlannedCookieSync> {
    let main_by_key: HashMap<CookieKey, &StoredCookie> = main_cookies
        .iter()
        .map(|cookie| (cookie_key(cookie), cookie))
        .collect();
    let mut planned = Vec::new();
    for (key, variants) in group_cookies_by_key(window_cookies) {
        let existing = main_by_key.get(&key).copied();
        let Some((chosen, _duplicates)) = choose_window_cookie(variants, existing) else {
            continue;
        };
        let window_value = cookie_value(&chosen);
        let action = sync_action(existing, &chosen, known.get(&key).map(String::as_str));
        match action {
            SyncAction::Skip => {}
            SyncAction::Insert => planned.push(PlannedCookieSync {
                key,
                cookie: chosen,
                window_value,
            }),
            SyncAction::Update => {
                let Some(existing_cookie) = existing else {
                    continue;
                };
                let cookie = preserve_cookie_identity(existing_cookie, &chosen);
                planned.push(PlannedCookieSync {
                    key,
                    cookie,
                    window_value,
                });
            }
        }
    }
    planned
}

fn cookie_from_json(value: &Value) -> Option<StoredCookie> {
    let name = value.get("name")?.as_str()?.to_string();
    let cookie_value = value.get("value")?.as_str()?.to_string();
    let domain = value.get("domain")?.as_str()?.to_string();
    let path = value
        .get("path")
        .and_then(Value::as_str)
        .unwrap_or("/")
        .to_string();
    let secure = value
        .get("secure")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let http_only = value
        .get("httpOnly")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let same_site = value
        .get("sameSite")
        .and_then(Value::as_str)
        .filter(|kind| matches!(*kind, "Strict" | "Lax" | "None"))
        .map(str::to_string);
    let session = value
        .get("session")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let expires = value
        .get("expires")
        .and_then(Value::as_f64)
        .filter(|expires| *expires >= 0.0 && !session);
    Some(StoredCookie {
        name,
        value: cookie_value,
        domain,
        path,
        secure,
        http_only,
        same_site,
        expires,
        session,
    })
}

fn parse_cookie_list(response: &Value) -> Vec<StoredCookie> {
    response
        .get("cookies")
        .and_then(Value::as_array)
        .map(|cookies| cookies.iter().filter_map(cookie_from_json).collect())
        .unwrap_or_default()
}

async fn send_cdp(window: &WebviewWindow, method: &str, params: Value) -> Result<Value, String> {
    fetch_provider::send_debug_command(window, method.to_string(), Some(params)).await
}

async fn fetch_cookies_for(
    window: &WebviewWindow,
    url: &Url,
) -> Result<Vec<StoredCookie>, String> {
    if url.scheme() != "http" && url.scheme() != "https" {
        return Ok(Vec::new());
    }
    let response = send_cdp(
        window,
        "Network.getCookies",
        json!({ "urls": [url.as_str()] }),
    )
    .await?;
    Ok(parse_cookie_list(&response))
}

async fn fetch_all_cookies(window: &WebviewWindow) -> Result<Vec<StoredCookie>, String> {
    let response = send_cdp(window, "Network.getAllCookies", json!({})).await?;
    Ok(parse_cookie_list(&response))
}

async fn set_stored_cookie(window: &WebviewWindow, cookie: &StoredCookie) -> Result<(), String> {
    let mut params = json!({
        "name": cookie.name,
        "value": cookie.value,
        "domain": cookie.domain,
        "path": cookie.path,
        "secure": cookie.secure,
        "httpOnly": cookie.http_only,
    });
    if let Some(same_site) = &cookie.same_site {
        params["sameSite"] = json!(same_site);
    }
    if !cookie.session {
        if let Some(expires) = cookie.expires {
            params["expires"] = json!(expires);
        }
    }
    let response = send_cdp(window, "Network.setCookie", params).await?;
    if response.get("success").and_then(Value::as_bool) == Some(false) {
        return Err(format!("cookie refuse par WebView2: {response}"));
    }
    Ok(())
}

async fn delete_stored_cookie(window: &WebviewWindow, cookie: &StoredCookie) -> Result<(), String> {
    send_cdp(
        window,
        "Network.deleteCookies",
        json!({
            "name": cookie.name,
            "domain": cookie.domain,
            "path": cookie.path,
        }),
    )
    .await
    .map(|_| ())
}

async fn deduplicate_window_cookies_async(
    window: &WebviewWindow,
    main_cookies: &[StoredCookie],
) -> Result<Vec<String>, String> {
    let cookies = fetch_all_cookies(window).await?;
    let main_by_key: HashMap<CookieKey, StoredCookie> = main_cookies
        .iter()
        .cloned()
        .map(|cookie| (cookie_key(&cookie), cookie))
        .collect();
    let mut removed = Vec::new();
    for (key, variants) in group_cookies_by_key(cookies) {
        let Some((_chosen, duplicates)) = choose_window_cookie(variants, main_by_key.get(&key))
        else {
            continue;
        };
        for duplicate in duplicates {
            let duplicate_domain = raw_domain(&duplicate);
            match delete_stored_cookie(window, &duplicate).await {
                Ok(()) => removed.push(format!("{}@{}", key.name, duplicate_domain)),
                Err(error) => log(&format!(
                    "[CookieSync] {} doublon non supprime {} domaine={}: {error}",
                    window.label(),
                    key.name,
                    duplicate_domain
                )),
            }
        }
    }
    removed.sort();
    removed.dedup();
    Ok(removed)
}

fn cookies_for(window: &WebviewWindow, url: &Url) -> Result<Vec<StoredCookie>, String> {
    tauri::async_runtime::block_on(fetch_cookies_for(window, url))
}

fn all_cookies(window: &WebviewWindow) -> Result<Vec<StoredCookie>, String> {
    tauri::async_runtime::block_on(fetch_all_cookies(window))
}

fn baseline_known(window: &WebviewWindow, url: Option<&Url>) -> Result<HashMap<CookieKey, String>, String> {
    let cookies = match url {
        Some(url) => cookies_for(window, url)?,
        None => all_cookies(window)?,
    };
    let mut known = HashMap::new();
    for cookie in cookies {
        known.insert(cookie_key(&cookie), cookie_value(&cookie));
    }
    Ok(known)
}

/// Etat partage par la fenetre entre le thread de synchronisation et la fermeture
/// (`CloseWindow`) : derniere valeur connue de chaque cookie de la fenetre, et signatures des
/// echecs deja journalisees pour ne pas inonder le journal a chaque tour.
#[derive(Default)]
struct WindowSyncState {
    known: HashMap<CookieKey, String>,
    failed_syncs: HashSet<(CookieKey, String, String)>,
    closing: bool,
}

fn window_sync_locks() -> &'static Mutex<HashMap<String, Arc<Mutex<()>>>> {
    static LOCKS: OnceLock<Mutex<HashMap<String, Arc<Mutex<()>>>>> = OnceLock::new();
    LOCKS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn window_sync_lock(label: &str) -> Arc<Mutex<()>> {
    let mut locks = window_sync_locks()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    locks
        .entry(label.to_string())
        .or_insert_with(|| Arc::new(Mutex::new(())))
        .clone()
}

fn window_sync_states() -> &'static Mutex<HashMap<String, WindowSyncState>> {
    static STATES: OnceLock<Mutex<HashMap<String, WindowSyncState>>> = OnceLock::new();
    STATES.get_or_init(|| Mutex::new(HashMap::new()))
}

fn lock_states() -> MutexGuard<'static, HashMap<String, WindowSyncState>> {
    window_sync_states()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn seed_window_sync_state(label: &str, known: HashMap<CookieKey, String>) {
    let mut states = lock_states();
    let closing = states.get(label).map(|state| state.closing).unwrap_or(false);
    states.insert(
        label.to_string(),
        WindowSyncState {
            known,
            failed_syncs: HashSet::new(),
            closing,
        },
    );
}

/// Marque la fenetre comme en cours de fermeture : le thread de synchronisation periodique
/// s'arrete avant son prochain tour et laisse la synchronisation finale de `CloseWindow` operer.
pub fn mark_window_closing(label: &str) {
    lock_states()
        .entry(label.to_string())
        .or_default()
        .closing = true;
}

fn is_window_closing(label: &str) -> bool {
    lock_states()
        .get(label)
        .map(|state| state.closing)
        .unwrap_or(false)
}

fn merge_window_sync_baseline(label: &str, cookies: &[StoredCookie]) {
    let mut states = lock_states();
    let state = states.entry(label.to_string()).or_default();
    for cookie in cookies {
        state
            .known
            .insert(cookie_key(cookie), cookie_value(cookie));
    }
}

fn snapshot_known(label: &str) -> HashMap<CookieKey, String> {
    lock_states()
        .get(label)
        .map(|state| state.known.clone())
        .unwrap_or_default()
}

fn record_synced(label: &str, key: &CookieKey, value: &str) {
    let mut states = lock_states();
    let state = states.entry(label.to_string()).or_default();
    state.known.insert(key.clone(), value.to_string());
    state
        .failed_syncs
        .retain(|(failed_key, _, _)| failed_key != key);
}

fn should_log_sync_failure(label: &str, key: &CookieKey, value: &str, error: &str) -> bool {
    let mut states = lock_states();
    let state = states.entry(label.to_string()).or_default();
    state
        .failed_syncs
        .insert((key.clone(), value.to_string(), error.to_string()))
}

fn forget_window_sync_state(label: &str) {
    lock_states().remove(label);
}

/// Copie vers une fenetre auxiliaire les cookies de la fenetre principale absents de celle-ci.
/// Les cookies deja presents dans la fenetre auxiliaire sont conserves pour ne pas ecraser un
/// defi resolu dans son propre environnement. Les domaines sont poses via le protocole DevTools
/// pour conserver exactement le point initial (`.site.org` ou `site.org`).
pub async fn copy_main_cookies_to_window_async(
    app: &AppHandle,
    target: &WebviewWindow,
    url: &Url,
) -> Result<usize, String> {
    if url.scheme() != "http" && url.scheme() != "https" {
        return Ok(0);
    }
    let main = app
        .get_webview_window("main")
        .ok_or_else(|| "Fenetre principale introuvable".to_string())?;
    let main_cookies = deduplicate_cookies(fetch_cookies_for(&main, url).await?);
    if main_cookies.is_empty() {
        return Ok(0);
    }
    let label = target.label().to_string();
    let mut existing: HashSet<CookieKey> = HashSet::new();
    match fetch_all_cookies(target).await {
        Ok(cookies) => existing.extend(cookies.iter().map(cookie_key)),
        Err(error) => log(&format!(
            "[CookieSync] main -> {label} lecture cookies impossible: {error}"
        )),
    }
    match fetch_cookies_for(target, url).await {
        Ok(cookies) => existing.extend(cookies.iter().map(cookie_key)),
        Err(error) => log(&format!(
            "[CookieSync] main -> {label} lecture cookies url impossible: {error}"
        )),
    }
    let mut copied = Vec::new();
    for cookie in &main_cookies {
        let key = cookie_key(cookie);
        if existing.contains(&key) {
            continue;
        }
        let name = key.name.clone();
        match set_stored_cookie(target, cookie).await {
            Ok(()) => copied.push(name),
            Err(error) => {
                log(&format!("[CookieSync] main -> {label} echec {name}: {error}"));
            }
        }
    }
    if !copied.is_empty() {
        copied.sort();
        copied.dedup();
        log(&format!(
            "[CookieSync] main -> {label} url={url} cookies={} noms={}",
            copied.len(),
            copied.join(",")
        ));
    }
    match deduplicate_window_cookies_async(target, &main_cookies).await {
        Ok(removed) if !removed.is_empty() => log(&format!(
            "[CookieSync] {label} doublons de domaine supprimes noms={}",
            removed.join(",")
        )),
        Ok(_) => {}
        Err(error) => log(&format!(
            "[CookieSync] {label} dedoublonnage impossible: {error}"
        )),
    }
    match fetch_all_cookies(target).await {
        Ok(cookies) => merge_window_sync_baseline(&label, &cookies),
        Err(error) => log(&format!(
            "[CookieSync] {label} baseline apres copie impossible: {error}"
        )),
    }
    Ok(copied.len())
}

pub fn copy_main_cookies_to_window(
    app: &AppHandle,
    target: &WebviewWindow,
    url: &Url,
) -> Result<usize, String> {
    tauri::async_runtime::block_on(copy_main_cookies_to_window_async(app, target, url))
}

/// Synchronise les cookies d'une fenetre auxiliaire vers la fenetre principale. Politique unique
/// partagee par le thread de synchronisation et par `CloseWindow` (voir `sync_action`) : seuls
/// les cookies absents du bocal principal sont ajoutes, et un cookie existant n'est remplace que
/// si la valeur de la fenetre auxiliaire a change depuis sa valeur amorcee. Un echec d'ecriture
/// est journalise pour le cookie concerne et n'interrompt pas les autres.
pub async fn sync_window_cookies_to_main_async(
    app: &AppHandle,
    window: &WebviewWindow,
) -> Result<usize, String> {
    let label = window.label().to_string();
    let url = window
        .url()
        .map_err(|error| format!("URL de {label} illisible: {error}"))?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Ok(0);
    }
    let Some(main) = app.get_webview_window("main") else {
        return Ok(0);
    };
    let window_cookies = fetch_cookies_for(window, &url)
        .await
        .map_err(|error| format!("lecture cookies de {label}: {error}"))?;
    if window_cookies.is_empty() {
        return Ok(0);
    }
    let main_cookies = fetch_cookies_for(&main, &url)
        .await
        .map_err(|error| format!("lecture cookies de main: {error}"))?;
    let known = snapshot_known(&label);
    let planned = plan_window_cookie_sync(window_cookies, &main_cookies, &known);
    let mut changed = Vec::new();
    for item in planned {
        let name = item.key.name.clone();
        match set_stored_cookie(&main, &item.cookie).await {
            Ok(()) => {
                record_synced(&label, &item.key, &item.window_value);
                changed.push(name);
            }
            Err(error) => {
                if should_log_sync_failure(&label, &item.key, &item.window_value, &error) {
                    log(&format!("[CookieSync] {label} -> main echec {name}: {error}"));
                }
            }
        }
    }
    if !changed.is_empty() {
        changed.sort();
        changed.dedup();
        log(&format!(
            "[CookieSync] {label} -> main cookies={} noms={}",
            changed.len(),
            changed.join(",")
        ));
    }
    Ok(changed.len())
}

/// Synchronisation bloquante serialisee par fenetre (thread periodique uniquement).
pub fn sync_window_cookies_to_main(
    app: &AppHandle,
    window: &WebviewWindow,
) -> Result<usize, String> {
    let lock = window_sync_lock(window.label());
    let _guard = lock
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    tauri::async_runtime::block_on(sync_window_cookies_to_main_async(app, window))
}

/// Synchronisation finale de `CloseWindow` : meme fonction et meme verrou par fenetre, mais avec
/// un budget global court pour que la fermeture de la fenetre ne soit jamais bloquee par un
/// protocole DevTools muet.
pub fn sync_window_cookies_to_main_with_timeout(
    app: AppHandle,
    window: WebviewWindow,
    timeout: Duration,
) -> Result<usize, String> {
    let label = window.label().to_string();
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        let result = sync_window_cookies_to_main(&app, &window);
        let _ = sender.send(result);
    });
    receiver.recv_timeout(timeout).unwrap_or_else(|_| {
        Err(format!(
            "delai de synchronisation depasse ({timeout:?}) pour {label}"
        ))
    })
}

/// Surveille les cookies de la page d'une fenetre auxiliaire et les reporte vers la fenetre
/// principale via la politique commune `sync_window_cookies_to_main_async`. Le thread appelle le
/// protocole DevTools hors du thread principal (WebView2 se bloque sur le thread principal).
/// Avec `seed`, les cookies principaux sont copies puis la navigation est lancee apres la capture
/// du baseline.
pub fn start_window_cookie_sync(app: AppHandle, label: String, seed: Option<Url>) {
    thread::spawn(move || {
        let Some(window) = app.get_webview_window(&label) else {
            return;
        };
        if let Some(url) = seed.as_ref() {
            if let Err(error) = copy_main_cookies_to_window(&app, &window, url) {
                log(&format!("[CookieSync] main -> {label} echec: {error}"));
            }
        }
        match baseline_known(&window, seed.as_ref()) {
            Ok(known) => seed_window_sync_state(&label, known),
            Err(error) => log(&format!(
                "[CookieSync] {label} baseline cookies impossible: {error}"
            )),
        }
        if let Some(url) = seed.as_ref() {
            if let Err(error) = window.navigate(url.clone()) {
                log(&format!(
                    "[WebsiteWindow] {label} navigation impossible vers {url}: {error}"
                ));
            }
        }
        let mut failed_reads: HashSet<String> = HashSet::new();
        loop {
            thread::sleep(Duration::from_millis(450));
            if is_window_closing(&label) {
                break;
            }
            let Some(window) = app.get_webview_window(&label) else {
                break;
            };
            let Some(main) = app.get_webview_window("main") else {
                break;
            };
            let Ok(url) = window.url() else {
                continue;
            };
            if url.scheme() != "http" && url.scheme() != "https" {
                continue;
            }
            match sync_window_cookies_to_main(&app, &window) {
                Ok(_) => {
                    failed_reads.clear();
                }
                Err(error) => {
                    if failed_reads.insert(error.clone()) {
                        log(&format!(
                            "[CookieSync] {label} -> main echec lecture: {error}"
                        ));
                    }
                }
            }
            let main_cookies = match cookies_for(&main, &url) {
                Ok(cookies) => cookies,
                Err(error) => {
                    let message = format!("lecture cookies de main: {error}");
                    if failed_reads.insert(message.clone()) {
                        log(&format!(
                            "[CookieSync] {label} doublons de domaine: {message}"
                        ));
                    }
                    continue;
                }
            };
            match tauri::async_runtime::block_on(deduplicate_window_cookies_async(
                &window,
                &main_cookies,
            )) {
                Ok(removed) if !removed.is_empty() => log(&format!(
                    "[CookieSync] {label} doublons de domaine supprimes noms={}",
                    removed.join(",")
                )),
                Ok(_) => {}
                Err(error) => {
                    let message = format!("dedoublonnage impossible: {error}");
                    if failed_reads.insert(message.clone()) {
                        log(&format!("[CookieSync] {label} {message}"));
                    }
                }
            }
        }
        forget_window_sync_state(&label);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cookie(name: &str, value: &str, domain: &str, path: &str) -> StoredCookie {
        StoredCookie {
            name: name.to_string(),
            value: value.to_string(),
            domain: domain.to_string(),
            path: path.to_string(),
            secure: false,
            http_only: false,
            same_site: None,
            expires: None,
            session: true,
        }
    }

    fn known_value(cookie: &StoredCookie) -> String {
        cookie_value(cookie)
    }

    #[test]
    fn normalizes_cookie_domain_for_sync_keys() {
        let dotted = cookie("cf_clearance", "v1", ".MangaMoins.COM", "/");
        let plain = cookie("cf_clearance", "v1", "mangamoins.com", "/");
        assert_eq!(cookie_key(&dotted), cookie_key(&plain));
        assert_eq!(cookie_key(&dotted).domain, "mangamoins.com");
        assert_eq!(raw_domain(&dotted), ".mangamoins.com");
        assert_eq!(raw_domain(&plain), "mangamoins.com");
    }

    #[test]
    fn cookie_sync_policy_skips_equal_inserts_new_and_updates_changed() {
        let existing = cookie("session", "same", "example.com", "/");
        let same = cookie("session", "same", ".example.com", "/");
        let changed = cookie("session", "new", "example.com", "/");
        let other = cookie("theme", "dark", "example.com", "/");
        let seeded = known_value(&existing);
        assert_eq!(
            sync_action(Some(&existing), &same, Some(&seeded)),
            SyncAction::Skip
        );
        assert_eq!(
            sync_action(Some(&existing), &changed, Some(&seeded)),
            SyncAction::Update
        );
        assert_eq!(sync_action(None, &other, None), SyncAction::Insert);
    }

    #[test]
    fn cookie_sync_policy_never_overwrites_main_with_stale_aux_value() {
        let seeded = cookie("cf_clearance", "old", ".fanfox.net", "/");
        let main_newer = cookie("cf_clearance", "newer", ".fanfox.net", "/");
        let aux_unchanged = cookie("cf_clearance", "old", ".fanfox.net", "/");
        let mut known = HashMap::new();
        known.insert(cookie_key(&seeded), known_value(&seeded));
        let planned = plan_window_cookie_sync(vec![aux_unchanged], &[main_newer], &known);
        assert!(planned.is_empty());
    }

    #[test]
    fn cookie_sync_policy_skips_existing_cookie_without_seed_baseline() {
        let main_newer = cookie("cf_clearance", "newer", ".fanfox.net", "/");
        let aux_value = cookie("cf_clearance", "old", ".fanfox.net", "/");
        let planned = plan_window_cookie_sync(vec![aux_value], &[main_newer], &HashMap::new());
        assert!(planned.is_empty());
    }

    #[test]
    fn cookie_sync_policy_updates_cookie_changed_since_seed() {
        let seeded = cookie("cf_clearance", "old", ".fanfox.net", "/");
        let main_cookie = cookie("cf_clearance", "old", ".fanfox.net", "/");
        let aux_rotated = cookie("cf_clearance", "fresh", "fanfox.net", "/");
        let mut known = HashMap::new();
        known.insert(cookie_key(&seeded), known_value(&seeded));
        let planned = plan_window_cookie_sync(vec![aux_rotated], &[main_cookie], &known);
        assert_eq!(planned.len(), 1);
        assert_eq!(planned[0].cookie.value, "fresh");
        assert_eq!(planned[0].cookie.domain, ".fanfox.net");
        assert_eq!(planned[0].window_value, known_value(&planned[0].cookie));
    }

    #[test]
    fn cookie_sync_policy_does_not_overwrite_main_changed_independently() {
        let seeded = cookie("cf_clearance", "old", ".fanfox.net", "/");
        let main_newer = cookie("cf_clearance", "main-newer", ".fanfox.net", "/");
        let aux_rotated = cookie("cf_clearance", "fresh", "fanfox.net", "/");
        let mut known = HashMap::new();
        known.insert(cookie_key(&seeded), known_value(&seeded));
        let planned = plan_window_cookie_sync(vec![aux_rotated], &[main_newer], &known);
        assert!(planned.is_empty());
    }

    #[test]
    fn cookie_sync_policy_inserts_missing_cookie_and_skips_unchanged_duplicates() {
        let main_cookie = cookie("cf_clearance", "same", ".fanfox.net", "/");
        let seeded = cookie("cf_clearance", "same", ".fanfox.net", "/");
        let is_adult = cookie("isAdult", "1", "fanfox.net", "/");
        let mut known = HashMap::new();
        known.insert(cookie_key(&seeded), known_value(&seeded));
        let planned = plan_window_cookie_sync(
            vec![
                cookie("cf_clearance", "same", ".fanfox.net", "/"),
                is_adult.clone(),
                cookie("isAdult", "1", ".fanfox.net", "/"),
            ],
            &[main_cookie],
            &known,
        );
        assert_eq!(planned.len(), 1);
        assert_eq!(planned[0].key.name, "isAdult");
        assert_eq!(planned[0].cookie.domain, "fanfox.net");
    }

    #[test]
    fn cookie_update_keeps_main_domain_and_path() {
        let existing = cookie("session", "old", "example.com", "/");
        let incoming = cookie("session", "new", ".example.com", "/");
        let updated = preserve_cookie_identity(&existing, &incoming);
        assert_eq!(updated.value, "new");
        assert_eq!(updated.domain, "example.com");
        assert_eq!(updated.path, "/");
    }

    #[test]
    fn cookie_update_preserves_dotted_main_domain() {
        let existing = cookie("_ga", "old", ".mangadex.org", "/");
        let incoming = cookie("_ga", "new", "mangadex.org", "/");
        let updated = preserve_cookie_identity(&existing, &incoming);
        assert_eq!(updated.value, "new");
        assert_eq!(updated.domain, ".mangadex.org");
    }

    #[test]
    fn duplicate_domains_collapse_to_single_key_and_choose_changed_site_cookie() {
        let main = cookie("_ga", "old", ".mangadex.org", "/");
        let variants = vec![
            cookie("_ga", "old", ".mangadex.org", "/"),
            cookie("_ga", "new", "mangadex.org", "/"),
        ];
        let (chosen, duplicates) = choose_window_cookie(variants, Some(&main)).unwrap();
        assert_eq!(chosen.value, "new");
        assert_eq!(chosen.domain, "mangadex.org");
        assert_eq!(duplicates.len(), 1);
        assert_eq!(duplicates[0].domain, ".mangadex.org");
    }

    #[test]
    fn duplicate_domains_keep_one_cookie_when_values_match() {
        let main = cookie("_ga", "same", ".mangadex.org", "/");
        let variants = vec![
            cookie("_ga", "same", ".mangadex.org", "/"),
            cookie("_ga", "same", "mangadex.org", "/"),
        ];
        let (chosen, duplicates) = choose_window_cookie(variants, Some(&main)).unwrap();
        assert_eq!(chosen.domain, "mangadex.org");
        assert_eq!(duplicates.len(), 1);
        assert_eq!(duplicates[0].domain, ".mangadex.org");
        assert_eq!(
            group_cookies_by_key(vec![chosen.clone(), duplicates[0].clone()]).len(),
            1
        );
    }

    #[test]
    fn duplicate_domains_without_main_cookie_choose_host_only_variant() {
        let variants = vec![
            cookie("_ga", "v1", ".mangadex.org", "/"),
            cookie("_ga", "v1", "mangadex.org", "/"),
        ];
        let (chosen, duplicates) = choose_window_cookie(variants, None).unwrap();
        assert_eq!(chosen.domain, "mangadex.org");
        assert_eq!(duplicates.len(), 1);
        assert_eq!(duplicates[0].domain, ".mangadex.org");
    }

    #[test]
    fn deduplicate_cookies_returns_one_cookie_per_key() {
        let cookies = vec![
            cookie("session", "v1", ".example.com", "/"),
            cookie("session", "v1", "example.com", "/"),
            cookie("theme", "dark", "example.com", "/"),
        ];
        let unique = deduplicate_cookies(cookies);
        assert_eq!(unique.len(), 2);
        assert!(unique.iter().any(|cookie| cookie.name == "session"));
        assert!(unique.iter().any(|cookie| cookie.name == "theme"));
    }
}
