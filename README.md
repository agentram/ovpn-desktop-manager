<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/hero-light.svg">
    <img src="docs/screenshots/hero-dark.svg" width="100%" alt="XrayKeeper Desk: run your VPN servers from a desktop app">
  </picture>
</h1>

<p align="center">
  <a href="https://github.com/agentram/xraykeeper-desk/stargazers"><img src="https://img.shields.io/github/stars/agentram/xraykeeper-desk?style=flat&logo=github&color=4c7dff" alt="GitHub stars"></a>
  <a href="https://github.com/agentram/xraykeeper-desk/actions/workflows/quality.yml"><img src="https://github.com/agentram/xraykeeper-desk/actions/workflows/quality.yml/badge.svg" alt="Quality"></a>
  <a href="docs/install.md#download"><img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-111a30" alt="macOS, Windows and Linux"></a>
  <a href="https://github.com/agentram/xraykeeper-desk/commits/main"><img src="https://img.shields.io/github/last-commit/agentram/xraykeeper-desk?color=2fd98b" alt="Last commit"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-4c7dff" alt="License: Apache-2.0"></a>
</p>

**Manage your own VPN servers from a desktop app.** Add a Linux server, create access for people, share it as a QR code and see whether it works, without a terminal.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/overview-light.png">
  <img src="docs/screenshots/overview.png" alt="XrayKeeper Desk overview with demo servers and users">
</picture>

*All screenshots show demo data.*

Version **0.17.0**. [Install](#install) · [First steps](#first-steps) · [User guide](docs/desktop.md) · [All documentation](docs/README.md)

## What you need

- A computer with macOS 13 or later, Windows or Linux.
- A clean server with Debian 12+ or Ubuntu 22.04+, and a login as `root` or a user with passwordless `sudo`: a password or an SSH key.
- A domain name that points to the server is optional. Subscriptions and the TLS profile need one.

Desk is for the person who runs the servers. To connect to a VPN, use [XrayKeeper Tunnel](#the-xraykeeper-projects) or another VLESS client.

## Install

Download the package for macOS, Windows or Linux from the [latest release](https://github.com/agentram/xraykeeper-desk/releases/latest). The packages are not signed or notarized, so your system warns you: [installation](docs/install.md#download) explains how to check the checksum and open the app.

Or build the app from source; on a Mac you need Git, Go 1.27.5+, Python 3.12+, Node.js 26 and Xcode Command Line Tools:

```sh
git clone https://github.com/agentram/xraykeeper-desk.git
cd xraykeeper-desk
python3 scripts/prepare_core.py
python3 .build/core/scripts/build_desktop.py
open ".build/core/bin/desktop/darwin/XrayKeeper Desk.app"
```

For Windows and Linux, see [installation](docs/install.md#build-from-source).

## First steps

1. **Add a server.** Open **Servers → Add server**. Enter a name, the address and how you log in, and select **Continue**. A password is used once, to install an SSH key, and is not saved.
2. **Check the server key.** Compare the SSH fingerprint with the one in your provider's console, then select **Trust this key and install**. Desk checks the server, then installs Docker and the VPN.
3. **Create access.** Select **Create access for the first person**, or later **Users → Create and share**. Enter a name, choose a traffic limit and an end date, review and apply.
4. **Share it.** Desk shows a QR code, a link and a ready invitation that you can copy. The person scans the code in a VPN app and connects: see the [client guide](https://github.com/agentram/xraykeeper/blob/main/docs/clients.md).

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/create-and-share-light.gif">
  <img src="docs/screenshots/create-and-share-dark.gif" alt="Create a user, set a limit, watch the progress on each server and get a QR code">
</picture>

*Creating access, from the name to the QR code.*

## What it does

- **Users:** traffic limits, end dates, links, QR codes and one-time setup codes.
- **Subscriptions:** one link that keeps a person's list of servers up to date.
- **Checks:** tests real access to every server while Desk is open.
- **Connection methods:** turn on a spare one for networks that block the first, and compare which works best.
- **Servers:** updates, logs, restart, backup, restore and a move to a new address.
- **Copy of your data:** one encrypted file, made by itself while Desk is open, and restored on a new computer.
- **High availability:** one entry address in front of several servers.
- **Monitoring:** optional Grafana and Telegram alerts on the server.

You see a review with the affected servers before a change is applied, and its progress and result for each server. The interface is in English, Russian and Chinese.

## The XrayKeeper projects

```mermaid
flowchart LR
  you["Your computer<br/>XrayKeeper Desk"] -->|"1. installs over SSH"| server["Your server"]
  you -.->|"2. QR code or link"| phone["Phone or computer<br/>with a VPN app"]
  phone -->|"3. VPN"| server
  server --> net["Internet"]
```

- [XrayKeeper Core](https://github.com/agentram/xraykeeper): the command line and the server software. Desk contains it, and both use the same saved servers and users.
- XrayKeeper Tunnel for Android and iPhone: phone app for your users, [with a demo](https://agentram.github.io/xraykeeper/demo/#phones).

## Help

- [Troubleshooting](docs/troubleshooting.md)
- [Questions](https://github.com/agentram/xraykeeper/discussions) and [bug reports](https://github.com/agentram/xraykeeper-desk/issues). Remove addresses, names, links and QR codes first.
- [Security problems](SECURITY.md): report them privately.
- [Contributing](CONTRIBUTING.md) and [changelog](CHANGELOG.md)

## License

XrayKeeper Desk is licensed under the [Apache License 2.0](LICENSE), the same as XrayKeeper Core. It permits commercial use under its terms. Third-party components keep their own licenses; every package lists them in `third-party/`.
