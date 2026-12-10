# OVPN Desk

Version **0.10.3**. Manage existing OVPN installations, users, access, server health, and high availability from a desktop app.

## Get the app

Run the relevant package workflow in GitHub Actions and download its artifact.
A versioned archive for macOS, Windows, or Linux. Extract the archive and keep the included worker beside the app.

## Build from source

Install Go, Python 3.12+, Node.js 26, and the native platform dependencies in [the Desk guide](docs/desktop.md).

```sh
python3 scripts/prepare_core.py
python3 .build/core/scripts/build_desktop.py
```

Build from a clean commit. The preparation script checks out the public
[OVPN core](https://github.com/agentram/ovpn) revision in `OVPN_CORE_COMMIT`
and adds this repository’s tracked application source under `.build/core`.
Update the core pin in a reviewed PR. This repository defines the app
version in `VERSION` and lists changes in [CHANGELOG.md](CHANGELOG.md).

## Screenshots

![OVPN Desk overview with a synthetic workspace](docs/screenshots/overview.png)

[High-availability topology with a synthetic backend pool](docs/screenshots/ha-topology.png)

## Documentation

- [Setup and usage](docs/desktop.md)
- [Architecture](docs/architecture.md)
- [Testing, artifacts, and release settings](docs/release.md)
- [Contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md)
