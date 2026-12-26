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

The [latest release](https://github.com/agentram/xraykeeper-desk/releases/latest) has a package for each system:

| System | Package |
| --- | --- |
| macOS 13+, Apple silicon | `xraykeeper-desk-macos-arm64.tar.gz` |
| macOS 13+, Intel | `xraykeeper-desk-macos-amd64.tar.gz` |
| Windows x64 | `xraykeeper-desk-windows-amd64.zip` |
| Linux x64 | `xraykeeper-desk-linux-amd64.tar.gz` |

### Check the checksum

Download `SHA256SUMS.txt` to the same folder and run there:

| System | Command | Result |
| --- | --- | --- |
| macOS | `shasum -a 256 --check --ignore-missing SHA256SUMS.txt` | The file name and `OK` |
| Linux | `sha256sum --check --ignore-missing SHA256SUMS.txt` | The file name and `OK` |
| Windows (PowerShell) | `Get-FileHash .\xraykeeper-desk-windows-amd64.zip` | The same value as in `SHA256SUMS.txt` |

If the checksum differs, delete the package and download it again.

### Open the app

Your system warns you because the packages are not signed or notarized. Continue only if you trust this repository.

- **macOS:** extract the archive, move `XrayKeeper Desk.app` to **Applications** and open it. macOS blocks it: close the message, open **System Settings → Privacy & Security** and select **Open Anyway**.
- **Windows:** extract all files and open `xraykeeper-desk/xraykeeper-desk.exe`. If Windows shows **Windows protected your PC**, select **More info → Run anyway**. Microsoft WebView2 Runtime is required.
- **Linux:** extract the archive, install `libgtk-4-1` and `libwebkitgtk-6.0-4` (Ubuntu 24.04), then run `./xraykeeper-desk/xraykeeper-desk`.

## Build from source

You need Git, Go (the version in [`.go-version`](../.go-version)), Python 3.12+ and Node.js 26. Also install:

| System | Extra packages |
| --- | --- |
| macOS | Xcode Command Line Tools: `xcode-select --install` |
| Linux (Ubuntu 24.04) | `libgtk-4-dev` and `libwebkitgtk-6.0-dev` |
| Windows | Microsoft WebView2 Runtime |

```sh
git clone https://github.com/agentram/xraykeeper-desk.git
cd xraykeeper-desk
python3 scripts/prepare_core.py
python3 .build/core/scripts/build_desktop.py
```

`prepare_core.py` downloads the pinned version of [XrayKeeper Core](https://github.com/agentram/xraykeeper) into `.build/core`. It stops if you have uncommitted changes.

The app is in `.build/core/bin/desktop/`. On a Mac:

```sh
open ".build/core/bin/desktop/darwin/XrayKeeper Desk.app"
```

You can move the app to **Applications**. On Windows and Linux, keep the `xraykeeper-worker` file next to `xraykeeper-desk`. Desk cannot work without it.

Build Linux on Linux. The Windows app can also be built on a Mac with `--target windows --arch amd64`.

## Where Desk keeps data

Servers, users and keys are in `~/.xraykeeper`, the same place that the `xraykeeper` command uses. **Back up this folder**: without it you cannot manage your servers.

To try Desk without touching this folder, start it with another one:

```sh
".build/core/bin/desktop/darwin/XrayKeeper Desk.app/Contents/MacOS/xraykeeper-desk" --data-dir /path/to/folder
```

The `XRAYKEEPER_DESK_DATA_DIR` variable does the same. `--data-dir` wins when both are set.

## Come from OVPN Desk

Desk 0.15.0 and later open `~/.xraykeeper` and do not read the old folder `~/.ovpn`. Before you start it, [move the workspace and the servers](https://github.com/agentram/xraykeeper/blob/main/docs/upgrades.md) with the script from Core. If you started Desk too early, it created an empty `~/.xraykeeper`: close Desk, check that the folder has no servers of yours, rename it, and run the script.

## Update

Back up `~/.xraykeeper`, close Desk, then build or download the new version. If you also use the `xraykeeper` command, keep it on the Core version that Desk contains. The [changelog](../CHANGELOG.md) names it. An older version may not read data that a newer one has changed.
