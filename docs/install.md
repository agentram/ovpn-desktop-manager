# Installation

Build Desk from source or use a package from GitHub Actions. The packages are not signed with a publisher certificate.

## What is tested

| System | State |
| --- | --- |
| macOS 13+, Apple silicon | Main platform. Used with real servers. |
| macOS 13+, Intel | A package can be built. No manual test is recorded. |
| Windows x64 | The package is built and its files are checked. The app has not been tested by hand. |
| Linux x64 | The package is built and its files are checked. The app has not been tested by hand. |

The macOS app has an ad-hoc signature and is not notarized by Apple. The Windows and Linux packages are not signed.

Desk uses the OpenSSH client of your system. macOS and most Linux systems have it; on Windows, turn on the optional feature **OpenSSH Client** if `ssh` is missing.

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

## Development packages

GitHub Actions builds packages on demand. You need a GitHub account to download them, and they are deleted after 30 days.

1. Open a recent successful run of [Desk packages](https://github.com/agentram/ovpn-desktop-manager/actions) and download the artifact for your system. If there is none, build from source.
2. Extract the artifact, then the archive inside it. `SHA256SUMS.txt` holds its checksum.
3. Start the app:
   - **macOS:** open `OVPN Desk.app`. macOS blocks it because it is not notarized. If you trust the package, open **System Settings → Privacy & Security** and select **Open Anyway**.
   - **Windows:** open `ovpn-desk/ovpn-desk.exe`.
   - **Linux:** install `libgtk-4-1` and `libwebkitgtk-6.0-4` (Ubuntu 24.04), then run `./ovpn-desk/ovpn-desk`.

## Where Desk keeps data

Servers, users and keys are in `~/.ovpn`, the same place that the `ovpn` command uses. **Back up this folder**: without it you cannot manage your servers.

To try Desk without touching this folder, start it with another one:

```sh
".build/core/bin/desktop/darwin/OVPN Desk.app/Contents/MacOS/ovpn-desk" --data-dir /path/to/folder
```

The `OVPN_DESK_DATA_DIR` variable does the same. `--data-dir` wins when both are set.

## Update

Back up `~/.ovpn`, close Desk, then build or download the new version. If you also use the `ovpn` command, keep it on the Core version that Desk contains. The [changelog](../CHANGELOG.md) names it. An older version may not read data that a newer one has changed.
