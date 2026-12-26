package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"testing"
	"time"

	"xraykeeper/internal/app"
	"xraykeeper/internal/model"
	"xraykeeper/internal/probe"
	"xraykeeper/internal/store/local"
)

const answersFile = "../../apps/desktop/frontend/src/desk/testdata/core-answers.json"

// TestAnswersOfCoreAreTheOnesThatThePageReads compares real answers of Core with the file that the
// tests of the page use. After a change of Core run it with XRAYKEEPER_UPDATE_TESTDATA=1, and then the
// tests of the page.
func TestAnswersOfCoreAreTheOnesThatThePageReads(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	answersWorkspace(t, ctx, dir)
	page, err := app.ReadService{DataDir: dir}.Servers(ctx, "", 50)
	if err != nil {
		t.Fatal(err)
	}
	var out strings.Builder
	out.WriteString("{\n  \"servers\": [\n")
	for i, server := range page.Items {
		if server.LastDeployAt != "" {
			server.LastDeployAt = "2026-01-01T00:00:00Z"
		}
		for _, option := range server.ProfileOptions {
			for _, reasons := range [][]model.ProfileReason{option.Enable, option.Disable, option.MakeDefault} {
				for j := range reasons {
					if reasons[j].Text == "" {
						t.Errorf("%s has no text", reasons[j].Code)
					}
					reasons[j].Text, reasons[j].Next = "words of Core", ""
				}
			}
		}
		out.WriteString("    " + line(t, server) + comma(i, len(page.Items)))
	}
	out.WriteString("  ],\n  \"probe\": {\"server\": \"web\", \"profiles\": [\n")
	// Without a server no method works, and the one that Core does not check itself needs a public address.
	checks := append(probeAnswer(t, dir), app.ProfileCheck{
		Profile: model.TransportProfileVLESSEncXHTTP, Label: "Encrypted XHTTP", Port: 13180, Network: "tcp",
	}, app.ProfileCheck{
		Profile: model.TransportProfileHysteria2, Label: "Hysteria2", Port: 443, Network: "udp", Checked: true, SpeedMbps: 85.2,
		Result: probe.Result{Success: true, StatusCode: 200, DurationMS: 300, TTFBMS: 80, Bytes: 1256},
	})
	for i, check := range checks {
		out.WriteString("    " + line(t, check) + comma(i, len(checks)))
	}
	out.WriteString("  ]}\n}\n")

	if os.Getenv("XRAYKEEPER_UPDATE_TESTDATA") != "" {
		if err := os.WriteFile(answersFile, []byte(out.String()), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(answersFile)
	if err != nil {
		t.Fatal(err)
	}
	if out.String() != string(want) {
		t.Errorf("Core answers\n%s\nthe page is tested with\n%s", out.String(), want)
	}
	source, err := os.ReadFile("../model/profile_rules.go")
	if err != nil {
		t.Fatal(err)
	}
	codes := regexp.MustCompile(`(?m)^\s*Reason\w+\s*=\s*"([A-Z_]+)"`).FindAllStringSubmatch(string(source), -1)
	if len(codes) == 0 {
		t.Error("no reasons found in Core")
	}
	for _, code := range codes {
		if !strings.Contains(string(want), `"code":"`+code[1]+`"`) {
			t.Errorf("no answer has the reason %s", code[1])
		}
	}
}

// answersWorkspace has servers that together give every reason against a change.
func answersWorkspace(t *testing.T, ctx context.Context, dir string) {
	t.Helper()
	store, err := local.Open(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	add := func(name, role, domain, xray, primary string, more ...string) *model.Server {
		server := &model.Server{
			Name: name, Role: role, Enabled: true, Host: "198.51.100.20", Domain: domain, SSHUser: "fixture", SSHPort: 22,
			XrayVersion: xray, RealityPrivateKey: "fixture-private-marker", RealityPublicKey: strings.Repeat("A", 43),
			RealityShortIDs: "abcd", RealityServerName: "fixture.invalid", RealityTarget: "fixture.invalid:443",
			PrimaryProfile: primary, EnabledProfiles: strings.Join(append([]string{primary}, more...), ","),
		}
		if role == model.ServerRoleProxy {
			server.ProxyPreset = model.ProxyPresetCN
		}
		check(store.AddServer(ctx, server))
		return server
	}
	web := add("web", model.ServerRoleVPN, "fixture.invalid", "26.12.22", model.TransportProfileTLSSelfSNIWeb,
		model.TransportProfileXHTTPTLS, model.TransportProfilePlainXHTTP)
	old := add("old", model.ServerRoleVPN, "198.51.100.20", "26.1.1", model.TransportProfileRealityTCPVision)
	entry := add("entry", model.ServerRoleProxy, "198.51.100.20", "26.12.22", model.TransportProfileRealityTCPVision)
	plain := add("plain", model.ServerRoleVPN, "fixture.invalid", "26.12.22", model.TransportProfileRealityTCPVision)
	check(store.AddProxyBackend(ctx, &model.ProxyBackend{ProxyServerID: entry.ID, BackendServerID: old.ID, Enabled: true, Priority: 1}))
	check(store.SetSubscriptionDelivery(ctx, web.ID, true))
	check(store.AddUser(ctx, &model.User{ServerID: web.ID, Username: "bob", Email: "bob@example.test", UUID: "11111111-1111-4111-8111-111111111111", Enabled: true}))
	// web has a change that waits, a deploy of old failed without a return, and plain runs what is saved.
	for _, server := range []*model.Server{web, old, plain} {
		hash := "earlier settings"
		if server == plain {
			hash, err = store.DeploySettingsHash(ctx, *server)
			check(err)
		}
		check(store.RecordDeploy(ctx, server.ID, hash))
		check(store.AddDeployRevision(ctx, &model.DeployRevision{ServerID: server.ID, Revision: "fixture", Status: "ok",
			Description: "default=" + server.PrimaryProfile + " profiles=" + server.PrimaryProfile}))
	}
	check(store.ClearDeploySettings(ctx, old.ID))
}

// probeAnswer runs the check of all profiles as the worker does. Nothing answers on this address.
func probeAnswer(t *testing.T, dir string) []app.ProfileCheck {
	t.Helper()
	binary, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, binary, "--data-dir", dir, "user", "probe", "--server", "web", "--username", "bob",
		"--all-profiles", "--speed-url", "", "--timeout", "2s", "--json")
	cmd.Env = append(os.Environ(), "XRAYKEEPER_DESKTOP_WORKER_TEST=command")
	raw, err := cmd.Output()
	var exit *exec.ExitError
	if !errors.As(err, &exit) {
		t.Fatalf("probe = %v", err)
	}
	var report struct {
		Server   string             `json:"server"`
		Profiles []app.ProfileCheck `json:"profiles"`
	}
	decoder := json.NewDecoder(strings.NewReader(string(raw)))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&report); err != nil || report.Server != "web" || len(report.Profiles) != 3 {
		t.Fatalf("probe = %s %v\n%s", raw, err, exit.Stderr)
	}
	for i := range report.Profiles {
		// The time and the reason depend on the computer.
		if report.Profiles[i].Checked {
			report.Profiles[i].DurationMS, report.Profiles[i].ErrorCode = 2000, "timeout"
		}
	}
	return report.Profiles
}

func line(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func comma(i, count int) string {
	if i < count-1 {
		return ",\n"
	}
	return "\n"
}
