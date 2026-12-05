# Setup

The latest desktop client can be downloaded from the [GitHub Releases](https://github.com/manga-download/haruneko/releases) page.

## Windows (Installation)

TBD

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
`bundles-macos` job has been removed from the release workflow. The DMG images of releases
older than that removal can still be installed the way described below.
:::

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