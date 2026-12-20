use std::{
    fs::{self, File},
    io::{Read, Seek, SeekFrom, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

use crate::{diagnostics::log, ffmpeg};

const LOCAL_SERVER_PORT: u16 = 64211;
const LOCAL_SERVER_PORT_RANGE: u16 = 16;

pub fn start_local_server(web_root: PathBuf) -> Result<String, String> {
    let root = fs::canonicalize(&web_root)
        .map_err(|error| format!("Dossier web introuvable ({}): {error}", web_root.display()))?;

    for attempt in 0..=LOCAL_SERVER_PORT_RANGE {
        let port = if attempt < LOCAL_SERVER_PORT_RANGE {
            LOCAL_SERVER_PORT + attempt
        } else {
            0
        };
        match TcpListener::bind(("127.0.0.1", port)) {
            Ok(listener) => {
                let actual_port = listener
                    .local_addr()
                    .map_err(|error| format!("Adresse locale illisible: {error}"))?
                    .port();
                let url = format!("http://127.0.0.1:{actual_port}");
                let root_for_thread = root.clone();
                thread::spawn(move || serve(listener, root_for_thread));
                log(&format!("[LocalServer] {} -> {url}", web_root.display()));
                return Ok(url);
            }
            Err(error) => {
                let busy = matches!(
                    error.kind(),
                    std::io::ErrorKind::AddrInUse | std::io::ErrorKind::PermissionDenied
                );
                if attempt >= LOCAL_SERVER_PORT_RANGE || !busy {
                    return Err(format!(
                        "Impossible de démarrer le serveur local sur le port {port}: {error}"
                    ));
                }
                log(&format!(
                    "[LocalServer] port {port} indisponible ({error}), essai suivant"
                ));
            }
        }
    }
    Err("Impossible de démarrer le serveur local".to_string())
}

fn serve(listener: TcpListener, root: PathBuf) {
    for stream in listener.incoming() {
        match stream {
            Ok(stream) => {
                let root = root.clone();
                thread::spawn(move || {
                    if let Err(error) = handle_connection(stream, &root) {
                        log(&format!("[LocalServer] erreur de connexion: {error}"));
                    }
                });
            }
            Err(error) => log(&format!("[LocalServer] erreur d'acceptation: {error}")),
        }
    }
}

fn handle_connection(mut stream: TcpStream, root: &Path) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let mut buffer = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];
    loop {
        if buffer.len() > 32 * 1024 {
            break;
        }
        let read = stream.read(&mut chunk)?;
        if read == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..read]);
        if buffer.windows(4).any(|window| window == b"\r\n\r\n") {
            break;
        }
    }

    let head = String::from_utf8_lossy(&buffer);
    let first_line = head.lines().next().unwrap_or("");
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("/");
    let head_only = method.eq_ignore_ascii_case("HEAD");

    if !method.eq_ignore_ascii_case("GET") && !head_only {
        return send_response(
            &mut stream,
            405,
            "Method Not Allowed",
            "text/plain; charset=utf-8",
            b"Method Not Allowed",
            head_only,
        );
    }

    if target.split(['?', '#']).next().unwrap_or("/") == "/franime/media" {
        return handle_media_request(&mut stream, target, &head, head_only);
    }

    let relative = match safe_relative_path(target) {
        Ok(path) => path,
        Err(status) => {
            let (reason, body) = if status == 400 {
                ("Bad Request", "Bad Request")
            } else {
                ("Forbidden", "Forbidden")
            };
            return send_response(
                &mut stream,
                status,
                reason,
                "text/plain; charset=utf-8",
                body.as_bytes(),
                head_only,
            );
        }
    };

    let mut file_path = if relative.as_os_str().is_empty() {
        root.join("index.html")
    } else {
        root.join(&relative)
    };
    if let Ok(metadata) = fs::metadata(&file_path) {
        if metadata.is_dir() {
            file_path = file_path.join("index.html");
        }
    }

    let canonical = match fs::canonicalize(&file_path) {
        Ok(path) => path,
        Err(_) => {
            return send_response(
                &mut stream,
                404,
                "Not Found",
                "text/plain; charset=utf-8",
                b"Not Found",
                head_only,
            );
        }
    };
    if !canonical.starts_with(root) {
        return send_response(
            &mut stream,
            403,
            "Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            head_only,
        );
    }

    let data = match fs::read(&canonical) {
        Ok(data) => data,
        Err(_) => {
            return send_response(
                &mut stream,
                404,
                "Not Found",
                "text/plain; charset=utf-8",
                b"Not Found",
                head_only,
            );
        }
    };
    send_response(
        &mut stream,
        200,
        "OK",
        mime_type(&canonical),
        &data,
        head_only,
    )
}

fn query_param(target: &str, name: &str) -> Option<String> {
    let query = target.split_once('?')?.1.split('#').next().unwrap_or("");
    for pair in query.split('&') {
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        if key == name {
            return percent_decode(value);
        }
    }
    None
}

fn header_value<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    head.lines().skip(1).find_map(|line| {
        let (key, value) = line.split_once(':')?;
        key.trim()
            .eq_ignore_ascii_case(name)
            .then(|| value.trim())
    })
}

fn parse_range(header: Option<&str>, len: u64) -> Result<Option<(u64, u64)>, ()> {
    let Some(value) = header else {
        return Ok(None);
    };
    let Some(rest) = value.trim().strip_prefix("bytes=") else {
        return Err(());
    };
    if rest.contains(',') || len == 0 {
        return Err(());
    }
    let Some((start_text, end_text)) = rest.split_once('-') else {
        return Err(());
    };
    let start_text = start_text.trim();
    let end_text = end_text.trim();
    if start_text.is_empty() {
        let suffix: u64 = end_text.parse().map_err(|_| ())?;
        if suffix == 0 {
            return Err(());
        }
        return Ok(Some((len.saturating_sub(suffix), len - 1)));
    }
    let start: u64 = start_text.parse().map_err(|_| ())?;
    if start >= len {
        return Err(());
    }
    let end = if end_text.is_empty() {
        len - 1
    } else {
        let end: u64 = end_text.parse().map_err(|_| ())?;
        if end < start {
            return Err(());
        }
        end.min(len - 1)
    };
    Ok(Some((start, end)))
}

fn media_request_allowed(head: &str) -> bool {
    if let Some(site) = header_value(head, "sec-fetch-site") {
        return site.eq_ignore_ascii_case("same-origin");
    }
    let Some(host) = header_value(head, "host") else {
        return false;
    };
    let matches_host = |value: &str| {
        let Some((_, rest)) = value.split_once("://") else {
            return false;
        };
        let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
        !authority.is_empty() && authority.eq_ignore_ascii_case(host)
    };
    header_value(head, "origin")
        .map(matches_host)
        .unwrap_or(false)
        || header_value(head, "referer")
            .map(matches_host)
            .unwrap_or(false)
}

fn handle_media_request(
    stream: &mut TcpStream,
    target: &str,
    head: &str,
    head_only: bool,
) -> std::io::Result<()> {
    handle_media_request_with(stream, target, head, head_only, &|candidate| {
        ffmpeg::is_playable_media(candidate)
    })
}

fn handle_media_request_with(
    stream: &mut TcpStream,
    target: &str,
    head: &str,
    head_only: bool,
    playable: &dyn Fn(&Path) -> bool,
) -> std::io::Result<()> {
    if !media_request_allowed(head) {
        return send_response(
            stream,
            403,
            "Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            head_only,
        );
    }
    let Some(raw_path) = query_param(target, "path") else {
        return send_response(
            stream,
            400,
            "Bad Request",
            "text/plain; charset=utf-8",
            b"Bad Request",
            head_only,
        );
    };
    let candidate = PathBuf::from(&raw_path);
    if !playable(&candidate) {
        return send_response(
            stream,
            403,
            "Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            head_only,
        );
    }
    let Ok(canonical) = fs::canonicalize(&candidate) else {
        return send_response(
            stream,
            404,
            "Not Found",
            "text/plain; charset=utf-8",
            b"Not Found",
            head_only,
        );
    };
    let Ok(mut file) = File::open(&canonical) else {
        return send_response(
            stream,
            404,
            "Not Found",
            "text/plain; charset=utf-8",
            b"Not Found",
            head_only,
        );
    };
    let len = file.metadata().map(|meta| meta.len()).unwrap_or(0);
    let range = match parse_range(header_value(head, "range"), len) {
        Ok(range) => range,
        Err(()) => {
            let headers = format!(
                "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{len}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            );
            return stream.write_all(headers.as_bytes()).and_then(|()| stream.flush());
        }
    };
    let (status, reason, start, end) = match range {
        Some((start, end)) => (206, "Partial Content", start, end),
        None => (200, "OK", 0, len.saturating_sub(1)),
    };
    let content_length = if len == 0 { 0 } else { end - start + 1 };
    let mut headers = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: video/mp4\r\nContent-Length: {content_length}\r\nAccept-Ranges: bytes\r\nCache-Control: no-cache\r\nConnection: close\r\n"
    );
    if status == 206 {
        headers.push_str(&format!("Content-Range: bytes {start}-{end}/{len}\r\n"));
    }
    headers.push_str("\r\n");
    stream.write_all(headers.as_bytes())?;
    if head_only || content_length == 0 {
        return stream.flush();
    }
    if file.seek(SeekFrom::Start(start)).is_err() {
        return Ok(());
    }
    let mut reader = file.take(content_length);
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = match reader.read(&mut buffer) {
            Ok(0) => break,
            Ok(read) => read,
            Err(_) => return Ok(()),
        };
        if stream.write_all(&buffer[..read]).is_err() {
            return Ok(());
        }
    }
    let _ = stream.flush();
    Ok(())
}

fn send_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    content_type: &str,
    body: &[u8],
    head_only: bool,
) -> std::io::Result<()> {
    let header = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nAccess-Control-Allow-Origin: *\r\nService-Worker-Allowed: /\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes())?;
    if !head_only {
        stream.write_all(body)?;
    }
    stream.flush()
}

fn mime_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json",
        "webp" => "image/webp",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ico" => "image/x-icon",
        "wasm" => "application/wasm",
        "mp4" | "m4v" => "video/mp4",
        _ => "application/octet-stream",
    }
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut output = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            if index + 2 >= bytes.len() {
                return None;
            }
            let high = (bytes[index + 1] as char).to_digit(16)?;
            let low = (bytes[index + 2] as char).to_digit(16)?;
            output.push(((high << 4) | low) as u8);
            index += 3;
        } else {
            output.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(output).ok()
}

fn safe_relative_path(target: &str) -> Result<PathBuf, u16> {
    if !target.starts_with('/') {
        return Err(400);
    }
    let raw_path = target.split(['?', '#']).next().unwrap_or("/");
    let decoded = percent_decode(raw_path).ok_or(400u16)?;
    let mut relative = PathBuf::new();
    for segment in decoded.split('/') {
        if segment.is_empty() || segment == "." {
            continue;
        }
        if segment == ".."
            || segment.contains('\\')
            || segment.contains(':')
            || segment.contains('\0')
        {
            return Err(403);
        }
        relative.push(segment);
    }
    Ok(relative)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_percent_sequences() {
        assert_eq!(percent_decode("/a%20b.js").as_deref(), Some("/a b.js"));
        assert_eq!(percent_decode("/bad%2").as_deref(), None);
        assert_eq!(percent_decode("/bad%zz").as_deref(), None);
    }

    #[test]
    fn accepts_normal_paths() {
        assert_eq!(safe_relative_path("/"), Ok(PathBuf::new()));
        assert_eq!(
            safe_relative_path("/assets/app.js?v=1"),
            Ok(PathBuf::from("assets").join("app.js"))
        );
        assert_eq!(
            safe_relative_path("/dossier%20test/index.html"),
            Ok(PathBuf::from("dossier test").join("index.html"))
        );
    }

    #[test]
    fn rejects_traversal_and_invalid_targets() {
        assert_eq!(safe_relative_path("/../secret"), Err(403));
        assert_eq!(safe_relative_path("/%2e%2e/secret"), Err(403));
        assert_eq!(safe_relative_path("/a%5c..%5csecret"), Err(403));
        assert_eq!(safe_relative_path("/C:%5cWindows"), Err(403));
        assert_eq!(safe_relative_path("/bad%zz"), Err(400));
        assert_eq!(safe_relative_path("relative/path"), Err(400));
    }

    #[test]
    fn maps_mime_types() {
        assert_eq!(
            mime_type(Path::new("index.html")),
            "text/html; charset=utf-8"
        );
        assert_eq!(
            mime_type(Path::new("app.js")),
            "application/javascript; charset=utf-8"
        );
        assert_eq!(mime_type(Path::new("icon.webp")), "image/webp");
        assert_eq!(mime_type(Path::new("episode.mp4")), "video/mp4");
        assert_eq!(
            mime_type(Path::new("file.unknown")),
            "application/octet-stream"
        );
    }

    #[test]
    fn extracts_media_query_path_and_headers() {
        assert_eq!(
            query_param(
                "/franime/media?path=D%3A%5CUsers%5Cme%5Cfilm%20%231.mp4",
                "path"
            ),
            Some("D:\\Users\\me\\film #1.mp4".to_string())
        );
        assert_eq!(query_param("/franime/media", "path"), None);
        assert_eq!(query_param("/franime/media?other=1", "path"), None);
        let head = "GET /franime/media?path=x HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=10-19\r\n";
        assert_eq!(header_value(head, "range"), Some("bytes=10-19"));
        assert_eq!(header_value(head, "missing"), None);
    }

    #[test]
    fn parses_byte_ranges() {
        assert_eq!(parse_range(None, 1000), Ok(None));
        assert_eq!(parse_range(Some("bytes=0-99"), 1000), Ok(Some((0, 99))));
        assert_eq!(parse_range(Some("bytes=100-"), 1000), Ok(Some((100, 999))));
        assert_eq!(parse_range(Some("bytes=-100"), 1000), Ok(Some((900, 999))));
        assert_eq!(parse_range(Some("bytes=-5000"), 1000), Ok(Some((0, 999))));
        assert_eq!(parse_range(Some("bytes=0-999999"), 1000), Ok(Some((0, 999))));
        assert!(parse_range(Some("bytes=1000-"), 1000).is_err());
        assert!(parse_range(Some("bytes=50-10"), 1000).is_err());
        assert!(parse_range(Some("bytes=abc"), 1000).is_err());
        assert!(parse_range(Some("bytes=0-1,5-6"), 1000).is_err());
        assert!(parse_range(Some("bytes=-0"), 1000).is_err());
        assert!(parse_range(Some("bytes=0-0"), 0).is_err());
    }

    #[test]
    fn media_requests_require_same_origin() {
        let header = |extra: &str| format!("GET /franime/media HTTP/1.1\r\nHost: 127.0.0.1:64211\r\n{extra}\r\n");
        assert!(media_request_allowed(&header("Sec-Fetch-Site: same-origin\r\n")));
        assert!(!media_request_allowed(&header("Sec-Fetch-Site: cross-site\r\n")));
        assert!(!media_request_allowed(&header("Sec-Fetch-Site: same-site\r\n")));
        assert!(media_request_allowed(&header("Referer: http://127.0.0.1:64211/franime\r\n")));
        assert!(media_request_allowed(&header("Origin: http://127.0.0.1:64211\r\n")));
        assert!(!media_request_allowed(&header("Referer: https://example.test/page\r\n")));
        assert!(!media_request_allowed(&header("Origin: http://127.0.0.1:64211.evil.test\r\n")));
        assert!(!media_request_allowed(&header("")));
        assert!(!media_request_allowed("GET /franime/media HTTP/1.1\r\nReferer: http://127.0.0.1:64211/\r\n\r\n"));
    }

    #[test]
    fn serves_media_with_ranges_and_rejects_bad_requests() {
        let dir = crate::paths::workspace_root()
            .join(".tmp")
            .join(format!("server-media-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let clip = dir.join("clip.mp4");
        fs::write(&clip, b"0123456789abcdefghij").unwrap();
        let encoded = encode_media_path(&clip);
        let target = format!("/franime/media?path={encoded}");
        let allow = |candidate: &Path| candidate == clip.as_path();
        let request = |query: &str, range: &str, fetch_site: &str, playable: &dyn Fn(&Path) -> bool| {
            let head = format!(
                "GET {query} HTTP/1.1\r\nHost: 127.0.0.1:64211\r\nSec-Fetch-Site: {fetch_site}\r\n{range}\r\n"
            );
            media_response(query, &head, playable)
        };
        let response = request(&target, "Range: bytes=5-9\r\n", "same-origin", &allow);
        assert!(response.starts_with("HTTP/1.1 206 Partial Content\r\n"), "{response}");
        assert!(response.contains("Content-Type: video/mp4\r\n"));
        assert!(response.contains("Content-Range: bytes 5-9/20\r\n"));
        assert!(response.contains("Content-Length: 5\r\n"));
        assert!(response.ends_with("\r\n\r\n56789"));
        let response = request(&target, "", "same-origin", &allow);
        assert!(response.starts_with("HTTP/1.1 200 OK\r\n"), "{response}");
        assert!(response.ends_with("\r\n\r\n0123456789abcdefghij"));
        let response = request(&target, "Range: bytes=99-\r\n", "same-origin", &allow);
        assert!(response.starts_with("HTTP/1.1 416 Range Not Satisfiable\r\n"), "{response}");
        assert!(response.contains("Content-Range: bytes */20\r\n"));
        let response = request(&target, "", "cross-site", &allow);
        assert!(response.starts_with("HTTP/1.1 403 Forbidden\r\n"), "{response}");
        let response = request(&target, "", "same-origin", &|_| false);
        assert!(response.starts_with("HTTP/1.1 403 Forbidden\r\n"), "{response}");
        let response = request("/franime/media", "", "same-origin", &allow);
        assert!(response.starts_with("HTTP/1.1 400 Bad Request\r\n"), "{response}");
        let _ = fs::remove_dir_all(&dir);
    }

    fn encode_media_path(path: &Path) -> String {
        let mut out = String::new();
        for byte in path.to_string_lossy().as_bytes() {
            if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
                out.push(*byte as char);
            } else {
                out.push_str(&format!("%{byte:02X}"));
            }
        }
        out
    }

    fn media_response(target: &str, head: &str, playable: &dyn Fn(&Path) -> bool) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let mut client = TcpStream::connect(addr).unwrap();
        let (mut server, _) = listener.accept().unwrap();
        handle_media_request_with(&mut server, target, head, false, playable).unwrap();
        drop(server);
        let mut out = Vec::new();
        client.read_to_end(&mut out).unwrap();
        String::from_utf8_lossy(&out).to_string()
    }
}
