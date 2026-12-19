param(
    [switch]$BuildOnly,
    [switch]$Release,
    [switch]$Test,
    [switch]$Portable,
    [int]$RemoteDebuggingPort = 0
)

$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$tmp = Join-Path $root ".tmp"
$cargoHome = Join-Path $tmp "cargo-home"
$targetDir = Join-Path $tmp "rust-target"
if ($env:CHAINSMOKERNEKO_RUST_PROFILE -and -not (Test-Path -LiteralPath $env:CHAINSMOKERNEKO_RUST_PROFILE -PathType Container)) {
    throw "Profil Rust introuvable: $env:CHAINSMOKERNEKO_RUST_PROFILE"
}
$profile = if ($env:CHAINSMOKERNEKO_RUST_PROFILE) { $env:CHAINSMOKERNEKO_RUST_PROFILE } else { Join-Path $tmp "rust-profile" }
$webRoot = if ($env:CHAINSMOKERNEKO_WEB_ROOT) { $env:CHAINSMOKERNEKO_WEB_ROOT } else { Join-Path $root "web\build" }
$localAppData = Join-Path $tmp "rust-env\LocalAppData"
$appData = Join-Path $tmp "rust-env\Roaming"

foreach ($dir in @($tmp, $cargoHome, $targetDir, $profile, $localAppData, $appData, (Join-Path $profile "webview2"), (Join-Path $profile "webview2-sites"))) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
}

# Toutes les ecritures de Cargo, Rust et WebView2 restent dans le dossier de travail.
$env:CARGO_HOME = $cargoHome
$env:CARGO_TARGET_DIR = $targetDir
$env:TMP = Join-Path $tmp "tmp"
$env:TEMP = $env:TMP
$env:CHAINSMOKERNEKO_RUST_PROFILE = $profile
$env:CHAINSMOKERNEKO_WEB_ROOT = $webRoot
# Les dossiers WebView2 sont passes explicitement par fenetre (principal et auxiliaire) :
# WEBVIEW2_USER_DATA_FOLDER forcerait tous les environnements dans le meme dossier.
Remove-Item Env:WEBVIEW2_USER_DATA_FOLDER -ErrorAction SilentlyContinue
$env:LOCALAPPDATA = $localAppData
$env:APPDATA = $appData
New-Item -ItemType Directory -Force -Path $env:TMP | Out-Null

Remove-Item Env:CHAINSMOKERNEKO_REMOTE_DEBUGGING_PORT -ErrorAction SilentlyContinue
if ($RemoteDebuggingPort -gt 0) {
    $env:CHAINSMOKERNEKO_REMOTE_DEBUGGING_PORT = "$RemoteDebuggingPort"
}

$manifest = Join-Path $PSScriptRoot "src-tauri\Cargo.toml"
$cargoArgs = @("--manifest-path", $manifest)
if ($Release) {
    $cargoArgs += "--release"
}
if ($Portable) {
    $cargoArgs += "--features"
    $cargoArgs += "portable"
}

if ($Test) {
    cargo test @cargoArgs
} elseif ($BuildOnly) {
    cargo build @cargoArgs
} else {
    cargo run @cargoArgs
}
