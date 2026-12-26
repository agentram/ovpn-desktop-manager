#!/usr/bin/env bash
# Run the Quality checks, the macOS package build and the operator journeys on
# this Mac. These match the Quality workflow and the on-demand macOS jobs of
# the Desk packages workflow. Requires Go, Python 3.12+, Node.js 26,
# actionlint and gitleaks.
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  echo "Run this script on macOS." >&2
  exit 1
fi

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
arch="$(uname -m)"
[[ "$arch" == x86_64 ]] && arch=amd64
core="$root/.build/core"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/xraykeeper-desk-check.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT

step() { printf '\n==> %s\n' "$*"; }

post_status=0
for arg in "$@"; do
  case "$arg" in
    --post-status) post_status=1 ;;
    *) echo "Usage: $0 [--post-status]" >&2; exit 2 ;;
  esac
done

# With --post-status, a passing run posts a commit status on the tested pull
# request head. A failed run posts nothing.
require_pr_head() {
  if [[ -n "$(git status --porcelain)" ]]; then
    echo "Commit or remove local changes before posting a status." >&2
    exit 1
  fi
  head="$(git rev-parse HEAD)"
  if [[ "$(gh pr view --json state,headRefOid -q '.state + " " + .headRefOid' 2>/dev/null || true)" != "OPEN $head" ]]; then
    echo "HEAD is not the pushed head of an open pull request; no status posted." >&2
    exit 1
  fi
}
if (( post_status )); then
  require_pr_head
  tested="$head"
fi

step "Repository quality"
# Require a version increase only for commits that are not yet on main and
# not from Dependabot, as the Quality workflow does.
base="$(scripts/release_base_version.sh)"
python3 -B scripts/check_release_metadata.py ${base:+--base-version "$base"}
python3 -B scripts/test_release_base_version.py
python3 -B scripts/test_release_files.py
python3 -B scripts/test_third_party_notices.py
python3 -B scripts/check_doc_links.py
actionlint
mkdir "$tmp/source"
git archive HEAD | tar -xf - -C "$tmp/source"
gitleaks dir "$tmp/source" --redact=100 --no-banner

step "Prepare the pinned XrayKeeper source"
python3 scripts/prepare_core.py

step "Packaging regression tests"
python3 -B "$core/scripts/test_package_desktop.py"

step "Audit frontend dependencies"
(cd apps/desktop/frontend && npm audit --audit-level=high)

step "Frontend checks"
(cd "$core/apps/desktop/frontend" && npm ci --ignore-scripts --no-fund --no-audit && npm test && npm run build)

step "Build worker and native application (darwin/$arch)"
python3 "$core/scripts/build_desktop.py" --target darwin --arch "$arch" --skip-frontend

step "Desktop host checks"
go -C "$core/apps/desktop" vet ./...
go -C "$core/apps/desktop" test ./...
# The create-and-share check in this package needs Linux; the Quality workflow runs it.
go -C "$core" test ./internal/desktop/...
go -C "$core" test -run '^(TestWorkspacePathRoundTrip|TestObservationPathRoundTrip|TestVersionDoesNotOpenWorkspace)$' \
  ./internal/store/local ./internal/observation ./internal/cli

step "Vet the Windows code"
(
  export GOOS=windows GOARCH=amd64 CGO_ENABLED=0
  go -C "$core/apps/desktop" vet ./...
  go -C "$core" vet ./internal/store/local ./internal/observation ./internal/cli
)

step "Scan desktop dependencies"
(cd "$core/apps/desktop" && GOTOOLCHAIN=local go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...)

step "Package and verify distribution"
python3 "$core/scripts/package_desktop.py" --target darwin --arch "$arch"

step "Operator journeys"
(cd "$core/apps/desktop/frontend" && npx --no-install playwright install chromium)
version="$(cat "$core/APP_VERSION")"
go -C "$core" build -o "$tmp/xraykeeper-worker" ./cmd/xraykeeper
go -C "$core" build -o "$tmp/xraykeeper-fixture" ./tests/e2e/fixture
XRAYKEEPER_E2E_WORKER="$tmp/xraykeeper-worker" XRAYKEEPER_E2E_FIXTURE="$tmp/xraykeeper-fixture" \
  XRAYKEEPER_DESK_EXPECTED_VERSION="$version" go -C "$core/apps/desktop" test \
  -ldflags "-X xraykeeper/desktop.deskVersion=$version" -run '^(TestDeskBrowserJourneys|TestRestoreStopsAndStartsTheWorker|TestHostKeepsHeldSubscriptions)$' -count=1

step "Browser demo"
(cd "$core/apps/desktop/frontend" && npm run build:demo && npm run e2e:demo)

step "Desk checks passed for $version (darwin/$arch)"

if (( post_status )); then
  require_pr_head
  if [[ "$head" != "$tested" ]]; then
    echo "HEAD changed during the checks; no status posted." >&2
    exit 1
  fi
  repo="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
  gh api "repos/$repo/statuses/$tested" -f state=success -f context=local/desk-macos \
    -f description="Desk checks passed for $version (darwin/$arch)" >/dev/null
  echo "Posted local/desk-macos success on $tested"
fi
