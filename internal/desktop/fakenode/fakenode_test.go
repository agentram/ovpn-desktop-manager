package fakenode

import (
	"os"
	"strings"
	"testing"
	"time"
)

func TestDelayIsTakenUntilReset(t *testing.T) {
	nodes := &Nodes{state: t.TempDir()}
	pause(nodes.state) // no delay chosen: at once
	if err := nodes.SetDelay(60 * time.Millisecond); err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	pause(nodes.state)
	if waited := time.Since(start); waited < 60*time.Millisecond {
		t.Fatalf("paused %v, want at least 60ms", waited)
	}
	if err := nodes.SetDelay(0); err != nil {
		t.Fatal(err)
	}
	start = time.Now()
	pause(nodes.state)
	if waited := time.Since(start); waited > 30*time.Millisecond {
		t.Fatalf("paused %v after reset", waited)
	}
}

// Core 1.20 installs a config in one session: the config arrives on the input and the
// command checks and renames it. It shares one connection per server and ends it with
// `-O exit`. The fake node accepts both and logs nothing as unknown.
func TestCore120ConfigInstallAndSharedConnection(t *testing.T) {
	nodes := &Nodes{state: t.TempDir()}
	t.Setenv(stateVariable, nodes.state)
	input, err := os.CreateTemp(t.TempDir(), "config")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := input.WriteString(`{"inbounds":[]}`); err != nil {
		t.Fatal(err)
	}
	if _, err := input.Seek(0, 0); err != nil {
		t.Fatal(err)
	}
	stdin := os.Stdin
	os.Stdin = input
	t.Cleanup(func() { os.Stdin = stdin })
	mux := []string{"-o", "ControlMaster=auto", "-o", "ControlPath=/tmp/xraykeeper-mux/abc", "-o", "ControlPersist=60"}
	install := `set -e; mkdir -p '/opt/xraykeeper/xray'; tmp=$(mktemp '/opt/xraykeeper/xray'/.config.json.XXXXXX); ` +
		`trap 'rm -f "$tmp"' EXIT; trap 'exit 1' HUP INT TERM; cat > "$tmp"; ` +
		`printf '%s  %s\n' 00ff "$tmp" | sha256sum -c - >/dev/null; sudo -n chown 0:995 "$tmp"; ` +
		`sudo -n chmod 640 "$tmp"; mv -f "$tmp" '/opt/xraykeeper/xray'/config.json; trap - EXIT`
	if code := run("ssh", append(append([]string{}, mux...), User+"@198.51.100.10", install)); code != 0 {
		t.Fatalf("config install exited %d", code)
	}
	if rest, _ := input.Seek(0, 1); rest != int64(len(`{"inbounds":[]}`)) {
		t.Fatalf("config input read to %d, want all of it", rest)
	}
	if code := run("ssh", []string{"-p", "22", "-o", "ControlPath=/tmp/xraykeeper-mux/abc", "-O", "exit", User + "@198.51.100.10"}); code != 0 {
		t.Fatalf("-O exit exited %d", code)
	}
	if log := nodes.Log(); strings.TrimSpace(log) != "" {
		t.Fatalf("unknown commands: %s", log)
	}
}
