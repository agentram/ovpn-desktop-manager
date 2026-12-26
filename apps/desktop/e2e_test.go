package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"golang.org/x/crypto/ssh"

	"xraykeeper/internal/desktop"
	"xraykeeper/internal/desktop/fakenode"
	operations "xraykeeper/internal/operations/api"
	"xraykeeper/internal/store/local"
	"xraykeeper/internal/testenv"
)

// home is the folder of the developer. Only the browser of the journeys uses it.
var home = os.Getenv("HOME")

func TestMain(m *testing.M) {
	// The fake nodes of the journeys run this binary as ssh and scp.
	if code, ok := fakenode.Run(); ok {
		os.Exit(code)
	}
	os.Exit(testenv.Run(m))
}

func TestDeskBrowserJourneys(t *testing.T) {
	worker := os.Getenv("XRAYKEEPER_E2E_WORKER")
	fixture := os.Getenv("XRAYKEEPER_E2E_FIXTURE")
	if worker == "" || fixture == "" {
		t.Skip("run make e2e-desktop to exercise Desk in Chromium with the real worker")
	}
	worker, err := filepath.Abs(worker)
	if err != nil {
		t.Fatal(err)
	}
	binary, err := os.ReadFile(worker)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Minute)
	defer cancel()
	// Workers inherit PATH when they start, so the fake nodes come first.
	nodes := fakenode.Install(t)
	dir := t.TempDir()
	if err := exec.CommandContext(ctx, fixture, "workspace", dir).Run(); err != nil {
		t.Fatal(err)
	}
	seedAppliedSubscriptionProfiles(t, ctx, dir)
	cfg := desktop.Config{Path: worker, SHA256: fmt.Sprintf("%x", sha256.Sum256(binary)), DataDir: dir}
	service := newDeskService(cfg, t.TempDir(), &memoryKeychain{})
	if err := service.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		t.Fatal(err)
	}
	defer service.ServiceShutdown()
	checkSubscriptionStatus(t, ctx, fixture, service.cfg)
	checkDeliveryDisableIsDestructive(t, ctx, service)

	web, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(web)))
	credentials := sshWizardFixture(t)
	mux.HandleFunc("GET /fixture/ssh", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(credentials)
	})
	mux.Handle("POST /wails/runtime", deskRuntime(service))
	mux.HandleFunc("POST /fixture/add-ha", func(w http.ResponseWriter, r *http.Request) {
		if err := exec.CommandContext(r.Context(), fixture, "ha-workspace", dir).Run(); err != nil {
			http.Error(w, "fixture update failed", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /fixture/disable-alice", func(w http.ResponseWriter, r *http.Request) {
		if err := exec.CommandContext(r.Context(), fixture, "disable-alice", dir).Run(); err != nil {
			http.Error(w, "fixture update failed", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	server := httptest.NewServer(mux)
	defer server.Close()

	// A second workspace whose servers are fake nodes: operations that change servers
	// run to the end there.
	nodeCfg := cfg
	nodeCfg.DataDir = nodes.Workspace(t, ctx, fixture)
	nodeService := newDeskService(nodeCfg, t.TempDir(), &memoryKeychain{})
	if err := nodeService.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		t.Fatal(err)
	}
	defer nodeService.ServiceShutdown()
	nodeMux := http.NewServeMux()
	nodeMux.Handle("/", http.FileServer(http.FS(web)))
	// Slow fake nodes, for a journey that watches an operation's progress.
	nodeMux.HandleFunc("POST /fixture/delay", func(w http.ResponseWriter, r *http.Request) {
		delay, err := time.ParseDuration(r.URL.Query().Get("d"))
		if err == nil {
			err = nodes.SetDelay(delay)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// Containers that do not start: a deploy fails, and so does the return to the backup.
	nodeMux.HandleFunc("POST /fixture/broken", func(w http.ResponseWriter, r *http.Request) {
		if err := nodes.SetBroken(r.URL.Query().Get("on") == "true"); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	nodeMux.HandleFunc("POST /fixture/restart", func(w http.ResponseWriter, _ *http.Request) {
		if err := errors.Join(nodeService.ServiceShutdown(), nodeService.ServiceStartup(ctx, application.ServiceOptions{})); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	nodeMux.Handle("POST /wails/runtime", deskRuntime(nodeService))
	nodeServer := httptest.NewServer(nodeMux)
	defer nodeServer.Close()

	restoreServer := serveNewComputer(t, ctx, fixture, cfg, nodes, web)

	cmd := exec.CommandContext(ctx, "npm", "run", "e2e")
	cmd.Dir = "frontend"
	cmd.Env = append(os.Environ(), "HOME="+home, "XRAYKEEPER_E2E_DESK_URL="+server.URL, "XRAYKEEPER_E2E_NODES_URL="+nodeServer.URL,
		"XRAYKEEPER_E2E_NEW_URL="+restoreServer.URL)
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		t.Fatalf("%v\n%s", err, nodes.Log())
	}
}

// serveNewComputer serves Desk with an empty workspace, and tells the journey where the copy of
// another computer is. Its servers are fake nodes and one of them delivers subscriptions.
func serveNewComputer(t *testing.T, ctx context.Context, fixture string, cfg desktop.Config, nodes *fakenode.Nodes, web fs.FS) *httptest.Server {
	t.Helper()
	const id = "fedcba9876543210fedcba9876543210"
	password := "a password for this test"
	old, folder := nodes.Workspace(t, ctx, fixture), t.TempDir()
	seedSubscriptionBundle(t, ctx, old, filepath.Join(old, "delivery", "bundles", id+".json"), id)
	store, err := local.Open(ctx, old)
	if err != nil {
		t.Fatal(err)
	}
	server, err := store.GetServerByName(ctx, "Primary fixture")
	if err == nil {
		err = store.SetSubscriptionDelivery(ctx, server.ID, true)
	}
	if err := errors.Join(err, store.Close()); err != nil {
		t.Fatal(err)
	}
	export := exec.CommandContext(ctx, cfg.Path, "--data-dir", old, "workspace", "export", "--password-file", "-", folder)
	export.Stdin = strings.NewReader(password + "\n")
	if out, err := export.CombinedOutput(); err != nil {
		t.Fatalf("export: %v\n%s", err, out)
	}
	files, err := filepath.Glob(filepath.Join(folder, "*.xkcopy"))
	if err != nil || len(files) != 1 {
		t.Fatalf("copies = %v, %v", files, err)
	}

	cfg.DataDir = filepath.Join(t.TempDir(), "workspace")
	service := newDeskService(cfg, t.TempDir(), &memoryKeychain{})
	if err := service.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = service.ServiceShutdown() })
	copies := t.TempDir()
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(web)))
	mux.HandleFunc("GET /fixture/copy", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{"file": files[0], "password": password, "folder": copies})
	})
	mux.HandleFunc("POST /fixture/change-elsewhere", func(w http.ResponseWriter, _ *http.Request) {
		if err := nodes.ChangeElsewhere(server.Host, "carol"); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.Handle("POST /wails/runtime", deskRuntime(service))
	page := httptest.NewServer(mux)
	t.Cleanup(page.Close)
	return page
}

// deskRuntime serves the Wails runtime calls of the page from service.
func deskRuntime(service *DeskService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var envelope struct {
			Args struct {
				Name string            `json:"methodName"`
				Args []json.RawMessage `json:"args"`
			} `json:"args"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&envelope); err != nil {
			http.Error(w, "invalid runtime request", http.StatusBadRequest)
			return
		}
		value, err := callDesk(r.Context(), service, envelope.Args.Name, envelope.Args.Args)
		w.Header().Set("Content-Type", "application/json")
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"kind": "RuntimeError", "message": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(value)
	}
}

func seedAppliedSubscriptionProfiles(t *testing.T, ctx context.Context, dir string) {
	t.Helper()
	store, err := local.Open(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	for _, name := range []string{"Primary fixture", "Backup fixture"} {
		server, err := store.GetServerByName(ctx, name)
		if err != nil {
			t.Fatal(err)
		}
		if err := store.SetSubscriptionNode(ctx, server.ID, true); err != nil {
			t.Fatal(err)
		}
		if err := store.SaveAppliedSubscriptionNode(ctx, *server); err != nil {
			t.Fatal(err)
		}
		if name == "Backup fixture" {
			if err := store.SetServerCountry(ctx, server.ID, "DE", true); err != nil {
				t.Fatal(err)
			}
		}
	}
}

// checkDeliveryDisableIsDestructive expects the worker to warn before subscription
// delivery is turned off: that removes the subscription files from the server at once.
func checkDeliveryDisableIsDestructive(t *testing.T, ctx context.Context, service *DeskService) {
	t.Helper()
	catalog, err := service.Catalog(ctx)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, action := range catalog {
		if action.ID == "server.delivery" {
			found = action.Destructive
		}
	}
	if !found {
		t.Fatal("catalog does not mark server.delivery as destructive")
	}
	for _, tc := range []struct {
		values      map[string]string
		destructive bool
	}{
		{values: map[string]string{"enable": "true"}},
		{values: map[string]string{"disable": "true"}, destructive: true},
	} {
		plan, err := service.OperationPlan(ctx, operations.Request{Action: "server.delivery", Values: tc.values, Arguments: []string{"Primary fixture"}})
		if err != nil {
			t.Fatalf("plan delivery %v: %v", tc.values, err)
		}
		if plan.Destructive != tc.destructive {
			t.Fatalf("delivery %v: destructive=%t, want %t", tc.values, plan.Destructive, tc.destructive)
		}
	}
}

// checkSubscriptionStatus lists and refreshes a subscription whose bundle has an
// access status. The stale second entry makes the refresh rewrite the bundle, which
// removes the status when the embedded worker does not know it.
func checkSubscriptionStatus(t *testing.T, ctx context.Context, fixture string, cfg desktop.Config) {
	t.Helper()
	const id = "0123456789abcdef0123456789abcdef"
	dir := t.TempDir()
	if err := exec.CommandContext(ctx, fixture, "workspace", dir).Run(); err != nil {
		t.Fatal(err)
	}
	seedAppliedSubscriptionProfiles(t, ctx, dir)
	path := filepath.Join(dir, "delivery", "bundles", id+".json")
	seedSubscriptionBundle(t, ctx, dir, path, id)
	makeUnreachable(t, ctx, dir)

	cfg.DataDir = dir
	service := newDeskService(cfg, t.TempDir(), &memoryKeychain{})
	if err := service.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		t.Fatal(err)
	}
	defer service.ServiceShutdown()
	if text := runDeskAction(t, ctx, service, "subscription.list", "succeeded"); !strings.Contains(text, "alice  "+id+"  active  2 profiles") {
		t.Fatalf("subscription list before refresh = %q", text)
	}
	// The refresh saves the bundle, then reports that the fixture servers are unreachable.
	runDeskAction(t, ctx, service, "subscription.sync", "failed")
	if text := runDeskAction(t, ctx, service, "subscription.list", "succeeded"); !strings.Contains(text, "alice  "+id+"  active  1 profiles") {
		t.Fatalf("subscription list after refresh = %q", text)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var bundle struct {
		Status struct {
			State      string `json:"state"`
			QuotaBytes int64  `json:"quota_bytes"`
			UsedBytes  int64  `json:"used_bytes"`
		} `json:"status"`
	}
	if err := json.Unmarshal(raw, &bundle); err != nil {
		t.Fatal(err)
	}
	if got := bundle.Status; got.State != "active" || got.QuotaBytes != 1000 || got.UsedBytes != 250 {
		t.Fatalf("access status after refresh = %+v", got)
	}
}

// makeUnreachable moves both servers to a port where nothing listens.
func makeUnreachable(t *testing.T, ctx context.Context, dir string) {
	t.Helper()
	store, err := local.Open(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	for _, name := range []string{"Primary fixture", "Backup fixture"} {
		server, err := store.GetServerByName(ctx, name)
		if err != nil {
			t.Fatal(err)
		}
		server.SSHPort = 1
		if err := store.UpdateServer(ctx, server); err != nil {
			t.Fatal(err)
		}
	}
}

func seedSubscriptionBundle(t *testing.T, ctx context.Context, dir, path, id string) {
	t.Helper()
	store, err := local.Open(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	var nodes []int64
	for _, name := range []string{"Primary fixture", "Backup fixture"} {
		server, err := store.GetServerByName(ctx, name)
		if err != nil {
			t.Fatal(err)
		}
		nodes = append(nodes, server.ID)
	}
	alice, err := store.GetUser(ctx, nodes[0], "alice")
	if err != nil {
		t.Fatal(err)
	}
	link := "vless://" + alice.UUID + "@127.0.0.1:443?encryption=none&flow=xtls-rprx-vision&security=tls&sni=fixture.invalid&fp=chrome&type=tcp#Fixture"
	identity, token := sha256.Sum256([]byte(alice.UUID)), sha256.Sum256([]byte("fixture"))
	now := time.Now().UTC()
	raw, err := json.Marshal(map[string]any{
		"version": 1, "id": id, "owner": "alice", "title": "xraykeeper",
		"token_hash": hex.EncodeToString(token[:]), "managed_key": hex.EncodeToString(identity[:]), "updated_at": now,
		// Alice has no account on the second server.
		"entries": []map[string]any{{"link": link, "node_id": nodes[0]}, {"link": link, "node_id": nodes[1]}},
		"status":  map[string]any{"state": "active", "quota_bytes": 1000, "used_bytes": 250, "usage_at": now, "node_id": nodes[0]},
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
}

// runDeskAction plans and starts an action as the UI does, expects its final state and
// returns its output.
func runDeskAction(t *testing.T, ctx context.Context, service *DeskService, action, state string) string {
	t.Helper()
	plan, err := service.OperationPlan(ctx, operations.Request{Action: action, Values: map[string]string{}, Arguments: []string{}})
	if err != nil {
		t.Fatalf("plan %s: %v", action, err)
	}
	job, err := service.OperationStart(ctx, operations.Start{PlanID: plan.ID, Digest: plan.Digest, Key: plan.ID, Confirmed: true}, false)
	if err != nil {
		t.Fatalf("start %s: %v", action, err)
	}
	for deadline := time.Now().Add(time.Minute); job.State == "queued" || job.State == "running"; {
		if time.Now().After(deadline) {
			t.Fatalf("%s did not finish: %+v", action, job)
		}
		time.Sleep(100 * time.Millisecond)
		jobs, err := service.OperationList(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range jobs {
			if item.ID == job.ID {
				job = item
			}
		}
	}
	if job.State != state {
		t.Fatalf("%s = %+v, want %s", action, job, state)
	}
	if state != "succeeded" {
		return ""
	}
	result, err := service.OperationResult(ctx, job.ID)
	if err != nil {
		t.Fatalf("result of %s: %v", action, err)
	}
	return result.Text
}

// Replace the WebView transport only. The production JS runtime still sends
// its binding envelope and the production Go binding calls the verified worker.
func callDesk(ctx context.Context, service *DeskService, qualified string, raw []json.RawMessage) (any, error) {
	name, ok := strings.CutPrefix(qualified, "main.DeskService.")
	if !ok || strings.HasPrefix(name, "Service") {
		return nil, fmt.Errorf("unknown runtime method")
	}
	method := reflect.ValueOf(service).MethodByName(name)
	if !method.IsValid() {
		return nil, fmt.Errorf("unknown runtime method")
	}
	typ := method.Type()
	args := make([]reflect.Value, 0, typ.NumIn())
	index := 0
	for i := range typ.NumIn() {
		if typ.In(i) == reflect.TypeFor[context.Context]() {
			args = append(args, reflect.ValueOf(ctx))
			continue
		}
		if index >= len(raw) {
			return nil, fmt.Errorf("missing runtime argument")
		}
		value := reflect.New(typ.In(i))
		if err := json.Unmarshal(raw[index], value.Interface()); err != nil {
			return nil, fmt.Errorf("invalid runtime argument")
		}
		args = append(args, value.Elem())
		index++
	}
	if index != len(raw) || typ.NumOut() < 1 || typ.NumOut() > 2 {
		return nil, fmt.Errorf("invalid runtime signature")
	}
	result := method.Call(args)
	if err, _ := result[len(result)-1].Interface().(error); err != nil {
		return nil, err
	}
	if len(result) == 2 {
		return result[0].Interface(), nil
	}
	return nil, nil
}

func sshWizardFixture(t *testing.T) map[string]any {
	t.Helper()
	dir := t.TempDir()
	key := func(name string) (string, ssh.Signer) {
		_, private, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		signer, err := ssh.NewSignerFromKey(private)
		if err != nil {
			t.Fatal(err)
		}
		block, err := ssh.MarshalPrivateKey(private, "desk-e2e")
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, pem.EncodeToMemory(block), 0o600); err != nil {
			t.Fatal(err)
		}
		return path, signer
	}
	identity, authorized := key("working")
	wrongIdentity, _ := key("rejected")
	_, hostKey := key("host")
	config := &ssh.ServerConfig{
		PublicKeyCallback: func(conn ssh.ConnMetadata, public ssh.PublicKey) (*ssh.Permissions, error) {
			if conn.User() == "operator" && string(public.Marshal()) == string(authorized.PublicKey().Marshal()) {
				return nil, nil
			}
			return nil, fmt.Errorf("fixture identity rejected")
		},
	}
	config.AddHostKey(hostKey)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	go func() {
		for {
			connection, err := listener.Accept()
			if err != nil {
				return
			}
			go serveWizardSSH(connection, config)
		}
	}()
	return map[string]any{"port": listener.Addr().(*net.TCPAddr).Port, "identity": identity, "wrong": wrongIdentity}
}

// The fixture accepts just the readiness check over an authenticated SSH session.
func serveWizardSSH(connection net.Conn, config *ssh.ServerConfig) {
	defer connection.Close()
	_ = connection.SetDeadline(time.Now().Add(10 * time.Second))
	_, channels, requests, err := ssh.NewServerConn(connection, config)
	if err != nil {
		return
	}
	go ssh.DiscardRequests(requests)
	for channel := range channels {
		if channel.ChannelType() != "session" {
			_ = channel.Reject(ssh.UnknownChannelType, "session required")
			continue
		}
		stream, sessionRequests, err := channel.Accept()
		if err != nil {
			return
		}
		defer stream.Close()
		for request := range sessionRequests {
			var raw struct{ Command string }
			valid := request.Type == "exec" && ssh.Unmarshal(request.Payload, &raw) == nil &&
				strings.Contains(raw.Command, "test -r /etc/os-release")
			_ = request.Reply(valid, nil)
			if valid {
				_, _ = stream.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{0}))
				return
			}
		}
	}
}
