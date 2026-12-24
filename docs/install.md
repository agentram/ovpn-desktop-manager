# Installation

Download a package or build Desk from source. The packages are not signed with a publisher certificate.

## What is tested

| System | State |
| --- | --- |
| macOS 13+, Apple silicon | Main platform. Used with real servers. |
| macOS 13+, Intel | The package opens on macOS 15 and shows the empty workspace. Not used with a real server yet. |
| Windows x64 | The package opens on Windows Server 2025 and shows the empty workspace. Not used with a real server yet. |
| Linux x64 | The package opens on Ubuntu 24.04 with a virtual screen and shows the empty workspace. Not used with a real server or on a real desktop yet. |

The macOS app has an ad-hoc signature and is not notarized by Apple. The Windows and Linux packages are not signed.

Desk uses the OpenSSH client of your system. macOS and most Linux systems have it; on Windows, turn on the optional feature **OpenSSH Client** if `ssh` is missing.

## Download

The [latest release](https://github.com/agentram/ovpn-desktop-manager/releases/latest) has a package for each system:

| System | Package |
| --- | --- |
| macOS 13+, Apple silicon | `ovpn-desk-macos-arm64.tar.gz` |
| macOS 13+, Intel | `ovpn-desk-macos-amd64.tar.gz` |
| Windows x64 | `ovpn-desk-windows-amd64.zip` |
| Linux x64 | `ovpn-desk-linux-amd64.tar.gz` |

### Check the checksum

Download `SHA256SUMS.txt` to the same folder and run there:

| System | Command | Result |
| --- | --- | --- |
| macOS | `shasum -a 256 --check --ignore-missing SHA256SUMS.txt` | The file name and `OK` |
| Linux | `sha256sum --check --ignore-missing SHA256SUMS.txt` | The file name and `OK` |
| Windows (PowerShell) | `Get-FileHash .\ovpn-desk-windows-amd64.zip` | The same value as in `SHA256SUMS.txt` |

If the checksum differs, delete the package and download it again.

### Open the app

Your system warns you because the packages are not signed or notarized. Continue only if you trust this repository.

- **macOS:** extract the archive, move `OVPN Desk.app` to **Applications** and open it. macOS blocks it: close the message, open **System Settings → Privacy & Security** and select **Open Anyway**.
- **Windows:** extract all files and open `ovpn-desk/ovpn-desk.exe`. If Windows shows **Windows protected your PC**, select **More info → Run anyway**. Microsoft WebView2 Runtime is required.
- **Linux:** extract the archive, install `libgtk-4-1` and `libwebkitgtk-6.0-4` (Ubuntu 24.04), then run `./ovpn-desk/ovpn-desk`.

## Build from source

You need Git, Go (the version in [`.go-version`](../.go-version)), Python 3.12+ and Node.js 26. Also install:

| System | Extra packages |
| --- | --- |
| macOS | Xcode Command Line Tools: `xcode-select --install` |
| Linux (Ubuntu 24.04) | `libgtk-4-dev` and `libwebkitgtk-6.0-dev` |
| Windows | Microsoft WebView2 Runtime |

```sh
git clone https://github.com/agentram/ovpn-desktop-manager.git
cd ovpn-desktop-manager
python3 scripts/prepare_core.py
python3 .build/core/scripts/build_desktop.py
```

`prepare_core.py` downloads the pinned version of [OVPN Core](https://github.com/agentram/ovpn) into `.build/core`. It stops if you have uncommitted changes.

The app is in `.build/core/bin/desktop/`. On a Mac:

```sh
open ".build/core/bin/desktop/darwin/OVPN Desk.app"
```

You can move the app to **Applications**. On Windows and Linux, keep the `ovpn-worker` file next to `ovpn-desk`. Desk cannot work without it.

Build Linux on Linux. The Windows app can also be built on a Mac with `--target windows --arch amd64`.

## Where Desk keeps data

Servers, users and keys are in `~/.ovpn`, the same place that the `ovpn` command uses. **Back up this folder**: without it you cannot manage your servers.

To try Desk without touching this folder, start it with another one:

```sh
".build/core/bin/desktop/darwin/OVPN Desk.app/Contents/MacOS/ovpn-desk" --data-dir /path/to/folder
```

The `OVPN_DESK_DATA_DIR` variable does the same. `--data-dir` wins when both are set.

## Update

Back up `~/.ovpn`, close Desk, then build or download the new version. If you also use the `ovpn` command, keep it on the Core version that Desk contains. The [changelog](../CHANGELOG.md) names it. An older version may not read data that a newer one has changed.
