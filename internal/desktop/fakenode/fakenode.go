// Package fakenode lets the real worker run operations that change servers in tests,
// without any server.
//
// The worker runs `ssh` and `scp` from PATH. Install puts wrappers first on PATH that run
// the test binary instead; its TestMain hands them to Run. For the fake SSH user they answer
// what the worker sends to a node: the writer lock, the config upload, a deploy and
// xraykeeper-agent calls through curl. Other destinations go to the real tools.
package fakenode

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"
	"time"

	"xraykeeper/internal/deploy"
	"xraykeeper/internal/model"
	"xraykeeper/internal/store/local"
	"xraykeeper/internal/subscription"
)

// User is the SSH user of fake nodes in a workspace.
const User = "fake-node"

const (
	toolVariable  = "XRAYKEEPER_FAKE_NODE_TOOL"
	stateVariable = "XRAYKEEPER_FAKE_NODE_STATE"
	realVariable  = "XRAYKEEPER_FAKE_NODE_REAL_"
)

// Nodes are the fake nodes of one test.
type Nodes struct {
	state string
	// spaces counts the workspaces: each has nodes of its own.
	spaces int
}

// node is what a fake node's agent knows, kept in a file per node.
type node struct {
	Policies []model.UserPolicy      `json:"policies"`
	Quotas   []model.QuotaUserPolicy `json:"quotas"`
	// Runtime holds the emails Xray has an identity for.
	Runtime map[string]bool `json:"runtime"`
	// Usage is today's report per transport profile; without connections when diagnostics are off.
	Usage       []model.ProfileUsage `json:"usage"`
	Connections bool                 `json:"connections"`
}

// Run answers as a fake ssh or scp when this process was started as one. TestMain calls it
// first and exits with the code when ok is true.
func Run() (code int, ok bool) {
	tool := os.Getenv(toolVariable)
	if tool == "" {
		return 0, false
	}
	return run(tool, os.Args[1:]), true
}

// Install puts the ssh and scp wrappers first on PATH for the rest of the test. A worker
// inherits PATH when it starts, so start it after this call.
func Install(t testing.TB) *Nodes {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("fake nodes use POSIX shell wrappers")
	}
	binary, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	bin, state := t.TempDir(), t.TempDir()
	for _, tool := range []string{"ssh", "scp"} {
		if real, err := exec.LookPath(tool); err == nil {
			t.Setenv(realVariable+strings.ToUpper(tool), real)
		}
		script := fmt.Sprintf("#!/bin/sh\n%s=%s exec '%s' \"$@\"\n", toolVariable, tool, binary)
		if err := os.WriteFile(filepath.Join(bin, tool), []byte(script), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv(stateVariable, state)
	// A deploy uploads the programs of the server; the worker of a test is built without them.
	program := filepath.Join(state, "program")
	if err := os.WriteFile(program, nil, 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("XRAYKEEPER_AGENT_BINARY", program)
	t.Setenv("XRAYKEEPER_TELEGRAM_BOT_BINARY", program)
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	return &Nodes{state: state}
}

// Workspace creates the operator-journey fixture workspace with its servers on fake nodes,
// published in managed subscriptions. Each node starts as deployed: its agent knows the
// users of the workspace.
func (n *Nodes) Workspace(t testing.TB, ctx context.Context, fixture string) string {
	t.Helper()
	dir := t.TempDir()
	if err := exec.CommandContext(ctx, fixture, "workspace", dir).Run(); err != nil {
		t.Fatal(err)
	}
	store, err := local.Open(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	first := 10 + 20*n.spaces
	n.spaces++
	for i, name := range []string{"Primary fixture", "Backup fixture"} {
		server, err := store.GetServerByName(ctx, name)
		if err != nil {
			t.Fatal(err)
		}
		// Documentation addresses (RFC 5737): SSH goes to the fake node, and nothing
		// else answers there.
		server.Host = fmt.Sprintf("198.51.100.%d", first+i)
		server.SSHUser = User
		if err := store.UpdateServer(ctx, server); err != nil {
			t.Fatal(err)
		}
		if err := store.SetSubscriptionNode(ctx, server.ID, true); err != nil {
			t.Fatal(err)
		}
		if err := store.SaveAppliedSubscriptionNode(ctx, *server); err != nil {
			t.Fatal(err)
		}
		hash, err := store.DeploySettingsHash(ctx, *server)
		if err != nil {
			t.Fatal(err)
		}
		if err := store.SaveDeploySettings(ctx, server.ID, local.DeploySettings{}); err != nil {
			t.Fatal(err)
		}
		if err := store.RecordDeploy(ctx, server.ID, hash); err != nil {
			t.Fatal(err)
		}
		if err := store.AddDeployRevision(ctx, &model.DeployRevision{ServerID: server.ID, Revision: "fixture", Status: "success"}); err != nil {
			t.Fatal(err)
		}
		users, err := store.ListUsers(ctx, server.ID)
		if err != nil {
			t.Fatal(err)
		}
		agent := node{Runtime: map[string]bool{}, Usage: []model.ProfileUsage{fixtureUsage(*server, i)}, Connections: i == 0}
		now := time.Now()
		for _, user := range users {
			const tag = "vless-reality"
			agent.Policies = append(agent.Policies, model.UserPolicy{Username: user.Username, Email: user.Email,
				UUID: user.UUID, Enabled: user.Enabled, ExpiryAt: user.ExpiryDate, InboundTag: tag})
			if user.Enabled && (user.ExpiryDate == nil || user.ExpiryDate.After(now)) {
				agent.Quotas = append(agent.Quotas, model.QuotaUserPolicy{Email: user.Email, UUID: user.UUID,
					InboundTag: tag, QuotaEnabled: user.QuotaEnabled, MonthlyQuotaByte: user.TrafficLimitByte})
				agent.Runtime[user.Email] = true
			}
		}
		if err := save(filepath.Join(n.state, server.Host), agent); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// fixtureUsage is a day of traffic on the server's primary profile: 3 GiB today and 150 GiB in
// total on the first server, with connection counts; 1 GiB and 64 GiB on the second, without.
func fixtureUsage(server model.Server, index int) model.ProfileUsage {
	const mib = int64(1) << 20
	profile, _ := model.LookupTransportProfile(server.PrimaryProfile)
	usage := model.ProfileUsage{Profile: profile.Name, InboundTag: profile.InboundTag,
		UplinkBytes: 256 * mib, DownlinkBytes: 2816 * mib, TotalUplinkBytes: 10 << 30, TotalDownlinkBytes: 140 << 30}
	if index > 0 {
		return model.ProfileUsage{Profile: profile.Name, InboundTag: profile.InboundTag,
			UplinkBytes: 128 * mib, DownlinkBytes: 896 * mib, TotalUplinkBytes: 4 << 30, TotalDownlinkBytes: 60 << 30}
	}
	accepted, blocked, active := int64(412), int64(3), int64(2)
	usage.AcceptedConnections, usage.BlockedConnections, usage.ActiveUsers = &accepted, &blocked, &active
	return usage
}

// Delivery serves the subscriptions of a workspace over HTTPS, as `xraykeeper subscription serve`
// does, and returns its origin. The worker trusts its certificate through SSL_CERT_FILE,
// which Go reads on Linux and other Unix systems but not on macOS; ok is false there.
func (n *Nodes) Delivery(t testing.TB, ctx context.Context, workspace string) (origin string, ok bool) {
	t.Helper()
	if runtime.GOOS == "darwin" {
		return "", false
	}
	certificate, key := n.certificate(t)
	t.Setenv("SSL_CERT_FILE", certificate)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := listener.Addr().String()
	_ = listener.Close()
	options := subscription.ServeOptions{Dir: filepath.Join(workspace, "delivery", "bundles"),
		InviteDir: filepath.Join(workspace, "delivery", "invites"), Listen: address, CertFile: certificate, KeyFile: key}
	for _, dir := range []string{options.Dir, options.InviteDir} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	ctx, cancel := context.WithCancel(ctx)
	done := make(chan error, 1)
	go func() { done <- subscription.Serve(ctx, options) }()
	t.Cleanup(func() { cancel(); <-done })
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(50 * time.Millisecond) {
		if conn, err := net.DialTimeout("tcp", address, time.Second); err == nil {
			_ = conn.Close()
			return "https://" + address, true
		}
		if time.Now().After(deadline) {
			t.Fatalf("subscription delivery did not start: %v", <-done)
		}
	}
}

// certificate writes a self-signed certificate for 127.0.0.1 and its key.
func (n *Nodes) certificate(t testing.TB) (string, string) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "fake delivery"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour),
		IPAddresses: []net.IP{net.ParseIP("127.0.0.1")}, IsCA: true, BasicConstraintsValid: true,
		KeyUsage:    x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	raw, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	private, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	certificate, keyFile := filepath.Join(dir, "delivery.pem"), filepath.Join(dir, "delivery.key")
	if err := os.WriteFile(certificate, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: raw}), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(keyFile, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: private}), 0o600); err != nil {
		t.Fatal(err)
	}
	return certificate, keyFile
}

// SetDelay makes every fake node take d for its backup, for applying a config and for each
// change sent to its agent, so a journey can watch a slow operation. Zero makes them answer
// at once again.
func (n *Nodes) SetDelay(d time.Duration) error {
	return os.WriteFile(filepath.Join(n.state, "delay"), []byte(d.String()), 0o600)
}

// brokenFile exists while containers do not start.
const brokenFile = "broken"

// SetBroken decides whether containers start on the fake nodes. While they do not, a deploy fails
// and the return to the backup fails too.
func (n *Nodes) SetBroken(broken bool) error {
	file := filepath.Join(n.state, brokenFile)
	if broken {
		return os.WriteFile(file, nil, 0o600)
	}
	if err := os.Remove(file); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// ChangeElsewhere makes the node look as if another computer had changed it: it names a change that
// no workspace knows, and has one more user.
func (n *Nodes) ChangeElsewhere(host, username string) error {
	dir := filepath.Join(n.state, host)
	state, err := load(dir)
	if err != nil {
		return err
	}
	email := username + "@example.test"
	state.Policies = append(state.Policies, model.UserPolicy{Username: username, Email: email,
		UUID: "44444444-4444-4444-8444-444444444444", Enabled: true, InboundTag: "vless-reality"})
	state.Runtime[email] = true
	if err := save(dir, state); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, changeFile), []byte("elsewhere "+time.Now().UTC().Format(time.RFC3339)+"\n"), 0o600)
}

// changeFile keeps what the node answers as its last change (Core 2.2).
const changeFile = "last-change"

var changeWritten = regexp.MustCompile(`printf '%s\\n' '([^']+)' \| sudo -n tee `)

// pause waits for the delay SetDelay chose.
func pause(state string) {
	raw, err := os.ReadFile(filepath.Join(state, "delay"))
	if err != nil {
		return
	}
	if d, err := time.ParseDuration(strings.TrimSpace(string(raw))); err == nil && d > 0 {
		time.Sleep(d)
	}
}

// Log returns the commands fake nodes did not understand, for a failure message.
func (n *Nodes) Log() string {
	raw, _ := os.ReadFile(filepath.Join(n.state, "unknown.log"))
	return string(raw)
}

func run(tool string, args []string) int {
	target, rest := splitArgs(tool, args)
	user, host, _ := strings.Cut(target, "@")
	if host == "" || user != User {
		return runReal(tool, args)
	}
	host, _, _ = strings.Cut(host, ":")
	state := os.Getenv(stateVariable)
	if tool == "scp" {
		// The worker uploads a rendered config; the fake node only accepts it.
		return 0
	}
	for _, arg := range args {
		if arg == "-O" {
			// A control command for a shared connection (Core 1.20 ends its masters with
			// `-O exit`); the fake node keeps no connection to end.
			return 0
		}
	}
	command := strings.Join(rest, " ")
	switch {
	case command == "true":
		return 0
	case strings.Contains(command, deploy.OwnerCommand()), strings.Contains(command, deploy.ReadInstallationCommand()):
		// Nobody else installed XrayKeeper on this node.
		fmt.Println("none")
		return 0
	case strings.Contains(command, deploy.PresenceCommand()):
		fmt.Println(deploy.PresencePresent)
		return 0
	case strings.Contains(command, " up -d --force-recreate"):
		if _, err := os.Stat(filepath.Join(state, brokenFile)); err == nil {
			fmt.Fprintln(os.Stderr, "fake node: the containers do not start")
			return 1
		}
		return 0
	case strings.Contains(command, deploy.RemoteStageDir), strings.Contains(command, "sudo cp -a "+deploy.RemoteDir+" "+deploy.RemoteBackupDir),
		strings.Contains(command, "sudo docker compose ps"):
		// A deploy: its backup, the upload, the checks of the new files and the move to their place.
		_, _ = io.Copy(io.Discard, os.Stdin)
		pause(state)
		return 0
	case strings.Contains(command, "flock -n /var/lock/xraykeeper-control.lock"):
		fmt.Println("XRAYKEEPER_LOCKED")
		_, _ = io.Copy(io.Discard, os.Stdin)
		return 0
	case strings.Contains(command, "mv /tmp/xraykeeper-config.json"):
		pause(state)
		return 0
	case strings.Contains(command, "/.config.json.XXXXXX") && strings.Contains(command, "sha256sum -c"):
		// Core 1.20 sends the config on the session's input and installs it in the same
		// command (checksum, then rename), instead of an scp and a move.
		_, _ = io.Copy(io.Discard, os.Stdin)
		pause(state)
		return 0
	case strings.Contains(command, "\nsnapshot /opt/xraykeeper-backups/"):
		// The backup taken before a change.
		pause(state)
		return 0
	case strings.Contains(command, "head -c 200 "+deploy.RemoteChangeFile):
		// A node without a recorded change answers with nothing.
		if raw, err := os.ReadFile(filepath.Join(state, host, changeFile)); err == nil {
			fmt.Print(string(raw))
		}
		return 0
	case strings.Contains(command, "tee "+deploy.RemoteChangeFile+".new"):
		if match := changeWritten.FindStringSubmatch(command); match != nil {
			if err := os.WriteFile(filepath.Join(state, host, changeFile), []byte(match[1]+"\n"), 0o600); err == nil {
				return 0
			}
		}
	case strings.Contains(command, "/bundles/.push-"):
		// The subscriptions arrive as an archive on the input.
		_, _ = io.Copy(io.Discard, os.Stdin)
		pause(state)
		return 0
	case strings.Contains(command, "/invites\n") && strings.Contains(command, "-name '*.claim'"):
		// Nobody has used an invitation on this node.
		return 0
	case strings.Contains(command, "/notify\""):
		// Telegram notifications are best effort.
		return 0
	case strings.Contains(command, "curl") && strings.Contains(command, "XRAYKEEPER_HTTP_STATUS"):
		if out, err := agent(filepath.Join(state, host), command); err == nil {
			fmt.Print(out)
			return 0
		}
	}
	if f, err := os.OpenFile(filepath.Join(state, "unknown.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		line, _, _ := strings.Cut(command, "\n")
		fmt.Fprintf(f, "%s %s: %.200s\n", tool, host, line)
		_ = f.Close()
	}
	fmt.Fprintln(os.Stderr, "fake node: unsupported command")
	return 1
}

// splitArgs returns the destination and the arguments after it.
func splitArgs(tool string, args []string) (string, []string) {
	withValue := map[string]bool{"-p": true, "-P": true, "-o": true, "-i": true, "-F": true, "-l": true, "-O": true, "-S": true}
	for i := 0; i < len(args); i++ {
		switch {
		case withValue[args[i]]:
			i++
		case strings.HasPrefix(args[i], "-"):
		case tool == "scp":
			// scp copies local sources to the last argument.
			return args[len(args)-1], nil
		default:
			return args[i], args[i+1:]
		}
	}
	return "", nil
}

func runReal(tool string, args []string) int {
	real := os.Getenv(realVariable + strings.ToUpper(tool))
	if real == "" {
		fmt.Fprintf(os.Stderr, "fake node: no %s to run\n", tool)
		return 255
	}
	cmd := exec.Command(real, args...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	err := cmd.Run()
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		return exit.ExitCode()
	}
	if err != nil {
		return 255
	}
	return 0
}

var (
	// Core 2.2 takes the port of the agent from the .env of the server, inside double quotes.
	curlURL    = regexp.MustCompile(`['"](https?://[^'"]+)['"]`)
	agentPort  = regexp.MustCompile(`\$\{XRAYKEEPER_AGENT_PORT:-(\d+)\}`)
	curlMethod = regexp.MustCompile(`-X ([A-Z]+)`)
)

// agent answers one curl command as xraykeeper-agent would, each body followed by the status
// marker the worker parses.
func agent(dir, command string) (string, error) {
	// The request is on the first line; a JSON payload follows in a here-document.
	line, _, _ := strings.Cut(command, "\n")
	urls := curlURL.FindAllStringSubmatch(line, -1)
	if len(urls) == 0 {
		return "", errors.New("no URL")
	}
	method := "GET"
	if m := curlMethod.FindStringSubmatch(line); m != nil {
		method = m[1]
	}
	if method != "GET" {
		// A change takes a while on a slow node; reads stay quick.
		pause(filepath.Dir(dir))
	}
	var payload []byte
	if _, body, ok := strings.Cut(command, "<<'JSON'"); ok {
		if _, data, ok := strings.Cut(body, "\n"); ok {
			payload = []byte(strings.TrimSuffix(strings.TrimSpace(data), "JSON"))
		}
	}
	unlock, err := lock(dir)
	if err != nil {
		return "", err
	}
	defer unlock()
	state, err := load(dir)
	if err != nil {
		return "", err
	}
	var out strings.Builder
	for _, match := range urls {
		target, err := url.Parse(agentPort.ReplaceAllString(match[1], "$1"))
		if err != nil {
			return "", err
		}
		body, status, changed := state.answer(method, target, payload)
		if changed {
			if err := save(dir, state); err != nil {
				return "", err
			}
		}
		fmt.Fprintf(&out, "%s\nXRAYKEEPER_HTTP_STATUS:%d", body, status)
		if len(urls) > 1 {
			out.WriteString("\n")
		}
	}
	return out.String(), nil
}

func (n *node) answer(method string, target *url.URL, payload []byte) (string, int, bool) {
	now := time.Now().UTC()
	reply := func(value any) (string, int, bool) {
		raw, _ := json.Marshal(value)
		return string(raw), http.StatusOK, false
	}
	switch method + " " + target.Path {
	case "GET /health":
		return reply(map[string]any{"last_collect_at": now.Format(time.RFC3339), "xray_api_reachable": true})
	case "GET /users/online":
		return reply(model.UserPresence{Supported: true, SampledAt: now.Format(time.RFC3339), Online: []string{}})
	case "GET /quota/status":
		return reply(map[string]any{"users": []any{}})
	case "GET /users/status":
		return reply(n.status(now))
	case "GET /stats/profiles":
		return reply(model.ProfileUsageReport{Date: now.Format("2006-01-02"), ConnectionsAvailable: n.Connections, Profiles: n.Usage})
	case "POST /users/sync":
		var body struct {
			Users []model.UserPolicy `json:"users"`
		}
		if json.Unmarshal(payload, &body) != nil {
			return "invalid payload", http.StatusBadRequest, false
		}
		n.Policies = body.Users
		return `{"ok":true}`, http.StatusOK, true
	case "POST /quota/sync":
		var body struct {
			Users []model.QuotaUserPolicy `json:"users"`
		}
		if json.Unmarshal(payload, &body) != nil {
			return "invalid payload", http.StatusBadRequest, false
		}
		n.Quotas = body.Users
		return `{"ok":true}`, http.StatusOK, true
	case "POST /runtime/user/add", "POST /runtime/user/remove":
		var body struct {
			Email string `json:"email"`
		}
		if json.Unmarshal(payload, &body) != nil || body.Email == "" {
			return "invalid payload", http.StatusBadRequest, false
		}
		if n.Runtime == nil {
			n.Runtime = map[string]bool{}
		}
		if strings.HasSuffix(target.Path, "/add") {
			n.Runtime[body.Email] = true
		} else {
			delete(n.Runtime, body.Email)
		}
		return `{"ok":true}`, http.StatusOK, true
	}
	return "not found", http.StatusNotFound, false
}

// status reports each synced user once, as the agent's /users/status does.
func (n *node) status(now time.Time) model.UserStatusResponse {
	quotas := map[string]model.QuotaUserPolicy{}
	for _, quota := range n.Quotas {
		quotas[quota.Email] = quota
	}
	response := model.UserStatusResponse{Time: now.Format(time.RFC3339), Users: []model.UserAccessStatus{}}
	seen := map[string]bool{}
	for _, policy := range n.Policies {
		if seen[policy.Username] {
			continue
		}
		seen[policy.Username] = true
		expired := policy.ExpiryAt != nil && !policy.ExpiryAt.After(now)
		user := model.UserAccessStatus{
			TrafficKnown: true, QuotaPolicyKnown: true, Username: policy.Username, Email: policy.Email,
			UUID: policy.UUID, Enabled: policy.Enabled, ExpiryAt: policy.ExpiryAt,
			ExpiryDate: model.ExpiryDateString(policy.ExpiryAt), Expired: expired,
			EffectiveEnabled: policy.Enabled && !expired, HasRuntimeIdentity: n.Runtime[policy.Email],
		}
		if quota, ok := quotas[policy.Email]; ok {
			user.QuotaEnabled = quota.QuotaEnabled
			user.Window30DQuotaByte = 300 << 30 // what the agent applies to a user without an own limit
			if quota.MonthlyQuotaByte != nil {
				user.Window30DQuotaByte = *quota.MonthlyQuotaByte
			}
		}
		if user.EffectiveEnabled {
			response.EffectiveEnabledUsers++
		}
		response.Users = append(response.Users, user)
	}
	return response
}

func load(dir string) (node, error) {
	var state node
	raw, err := os.ReadFile(filepath.Join(dir, "node.json"))
	if err != nil {
		return state, err
	}
	return state, json.Unmarshal(raw, &state)
}

func save(dir string, state node) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	raw, err := json.Marshal(state)
	if err != nil {
		return err
	}
	temporary := filepath.Join(dir, "node.json.tmp")
	if err := os.WriteFile(temporary, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(temporary, filepath.Join(dir, "node.json"))
}

// lock serializes changes to one node across the worker's concurrent SSH calls.
func lock(dir string) (func(), error) {
	path := filepath.Join(dir, "lock")
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		err := os.Mkdir(path, 0o700)
		if err == nil {
			return func() { _ = os.Remove(path) }, nil
		}
		if !os.IsExist(err) || time.Now().After(deadline) {
			return nil, fmt.Errorf("lock fake node: %w", err)
		}
	}
}
