# Setup

The latest desktop client can be downloaded from the [GitHub Releases](https://github.com/manga-download/haruneko/releases) page.

## Windows (Installation)

TBD

## Local data after a port change

Since version 3.0.53, ChainsmokerNeko automatically migrates bookmarks, settings, media lists,
reading flags and reading positions from the former local origins `http://127.0.0.1:64210` (up to
3.0.51) and `http://127.0.0.1:39876` (3.0.52) to the current local origin on the first start. Data
already present on the current origin wins; for missing data, the newest origin wins. The previous
data is kept in the Chromium profile (`%APPDATA%\ChainsmokerNeko\IndexedDB\http_127.0.0.1_64210.indexeddb.leveldb`
and `http_127.0.0.1_39876.indexeddb.leveldb` on Windows). The download folder must be selected again
once, because its file-system permission is tied to the old origin. If the automatic migration
fails, the reason is written to `diagnostics.log` in the profile folder; an older build using port
64210 can still open the original data and export bookmarks from the application.

## Windows (Portable)

1. Download the latest portable ZIP archive matching your architecture (if unsure get the _Windows 64-Bit Portable_)
2. Extract the files to a directory with read/write access for the current windows user account
3. Open the extracted directory and start the _hakuneko-app.exe_ binary

::: warning IMPORTANT
In case the binary file is missing, ensure that it was not removed by your anti-virus program such as Windows Defender.
:::

## MacOS

::: warning IMPORTANT
No macOS bundle is published anymore: the x64 and arm64 DMG images are no longer built, the
`bundles-macos` job has been removed from the release workflow.
:::

### Older releases

The DMG images of releases older than that removal can still be installed:

1. Download a DMG image matching your architecture (from an older release)
2. Mount and open the DMG image with Finder
3. Copy the _HakuNeko.app_ application to your local _Applications_ folder
4. Open Launchpad and start _HakuNeko_

::: warning IMPORTANT
When MacOS complains that the application is damaged, launch a terminal and remove the extended attributes.

```zsh
xattr -r -c /Applications/HakuNeko.app
```

When MacOS complains that the application can't be opened, launch a terminal and add the executable permission.

```zsh
chmod -R +X /Applications/HakuNeko.app
```

:::

::: warning IMPORTANT
Confirm MacOS dialogs about verifying the application or an unknown developer with the _Done_ button. Afterwards make sure to unblock HakuNeko in _Settings » Privacy & Security_ with the _Open Anyway_ button.
:::

## Linux

TBD