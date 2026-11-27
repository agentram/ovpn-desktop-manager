# Release and validation

`VERSION` is the application version. Keep it aligned with the first numbered
changelog entry and the README. The pinned OVPN core has its own version.
Development PRs can use a core PR commit. Before distribution, update
`OVPN_CORE_COMMIT` to the matching published core release SHA and repeat
packaging and workspace upgrade tests.

## Checks

```sh
python3 -B scripts/check_release_metadata.py
git diff --check HEAD
actionlint
```

From the repository root after preparing and building:

```sh
python3 -B .build/core/scripts/test_package_desktop.py
npm --prefix .build/core/apps/desktop/frontend test
go -C .build/core/apps/desktop test ./...
```

To package a native build, select its target and architecture. For example, on
an Apple Silicon Mac:

```sh
python3 .build/core/scripts/package_desktop.py --target darwin --arch arm64
```

The **Desk operator journeys** job uses Chromium with the real worker and a
synthetic workspace. It exercises user and server operations, HA topology, and
localized UI. From the prepared core tree, use the same journey locally:

```sh
cd .build/core
(cd apps/desktop/frontend && npx --no-install playwright install chromium)
go build -o bin/ovpn-worker ./cmd/ovpn
go build -o bin/ovpn-fixture ./tests/e2e/fixture
version="$(cat APP_VERSION)"
OVPN_E2E_WORKER="$PWD/bin/ovpn-worker" OVPN_E2E_FIXTURE="$PWD/bin/ovpn-fixture" \
  OVPN_DESK_EXPECTED_VERSION="$version" go -C apps/desktop test \
  -ldflags "-X ovpn/desktop.deskVersion=$version" -run '^TestDeskBrowserJourneys$' -count=1
```

The package matrix checks the native host and artifact layout on macOS,
Windows, and Linux. Manual native UI acceptance and public installer signing
are separate release steps.

## GitHub Actions

Run the local checks before pushing. Scan the staged changes with
`gitleaks git --staged --redact=100 --no-banner` before committing.
**Repository Quality** is available on demand. To enable the lightweight
checks automatically for ready-for-review PRs into `main`, set the
repository Actions variable `OVPN_ENABLE_PR_QUALITY=true`.

**Desk packages** runs manually. Select `linux`, `windows`, `macos-arm64` or
`macos-amd64` for one native package, `operator` for the Chromium journeys, or
`all` for the four native packages. Run platform checks for the targets you
intend to distribute. Merges do not repeat these runs. Download
the artifacts from the run that built them.
