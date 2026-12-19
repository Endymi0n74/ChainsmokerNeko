use std::{
    fs,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

use crate::diagnostics::log;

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
        assert_eq!(
            mime_type(Path::new("file.unknown")),
            "application/octet-stream"
        );
    }
}
