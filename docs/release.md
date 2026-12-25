# Build, checks and release

For maintainers and contributors. To build the app for yourself, see [installation](install.md#build-from-source).

## Versions

`VERSION` is the application version. Keep it aligned with the first numbered
changelog entry and the README. The pinned XrayKeeper core has its own version.
Pin a published Core release before you distribute a build, and repeat the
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
go build -o bin/xraykeeper-worker ./cmd/xraykeeper
go build -o bin/xraykeeper-fixture ./tests/e2e/fixture
version="$(cat APP_VERSION)"
XRAYKEEPER_E2E_WORKER="$PWD/bin/xraykeeper-worker" XRAYKEEPER_E2E_FIXTURE="$PWD/bin/xraykeeper-fixture" \
  XRAYKEEPER_DESK_EXPECTED_VERSION="$version" go -C apps/desktop test \
  -ldflags "-X xraykeeper/desktop.deskVersion=$version" -run '^TestDeskBrowserJourneys$' -count=1
```

The package matrix checks the native host and artifact layout on macOS,
Windows, and Linux. Manual native UI acceptance is a separate release step.

## Publish a release

Packages have no publisher signature and are not notarized; there is no
certificate for them. The release notes say so and explain how to check and
open the files.

1. Merge the version into `main` and run the **Release** workflow there. It
   builds the four packages, runs the operator journeys, compares every
   package with the commit and leaves a draft release with `SHA256SUMS.txt`.
   A new run replaces the draft.
2. Read the notes of the draft. Download the package of your system, check its
   checksum and open it with a separate `--data-dir`.
3. Publish the draft. This creates the tag, and the files cannot be changed
   afterwards. For a correction, release a new version.

The file names have no version, so links to `releases/latest/download/` always
lead to the newest package.

## Local checks

On a Mac, run the checks of the Quality workflow, the macOS package build and
verification, and the operator journeys from a clean commit:

```sh
scripts/check_local.sh
```

The script prepares the pinned core, runs the same steps as the macOS package
and operator journey jobs for the host architecture and ends with
`Desk checks passed`.

## GitHub Actions

Run the local checks before pushing. Scan the staged changes with
`gitleaks git --staged --redact=100 --no-banner` before committing.
**Repository Quality** and **Desk worker operations** run on ready PRs into
`main`. The worker job creates users with a one-time code and with a link
through the pinned worker, against fake nodes and a local HTTPS delivery
origin. It runs on Linux because the worker trusts that origin's test
certificate through `SSL_CERT_FILE`, which Go ignores on macOS. **Desk packages** runs
on demand. Add the `ci:full` label to a ready PR to build and verify the
Linux and Windows packages. Run the workflow manually with `linux`,
`windows`, `macos-arm64`, `macos-amd64`, `operator` or `all` for other
platforms or downloadable archives. Download the versioned archives from the
run summaries and keep the bundled worker with the app.
The Linux and Windows jobs also run on `main` when a Go or npm cache key input
changes, and monthly, so PRs restore warm caches; those runs upload nothing.

### Pull request flow

1. Open the PR as a draft. Draft PRs run no jobs.
2. Push, then run `scripts/check_local.sh --post-status` on the PR head. When
   every check passes on a clean tree, it posts a `local/desk-macos` commit status on
   that commit; a failed run posts nothing. Without the flag, it writes
   nothing to GitHub.
3. Mark the PR ready right before merge so CI runs once. Add `ci:full` when
   the change affects Linux or Windows packaging or native hosts.
