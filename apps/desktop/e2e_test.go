package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"encoding/pem"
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

	"ovpn/internal/desktop"
	"ovpn/internal/store/local"
)

func TestDeskBrowserJourneys(t *testing.T) {
	worker := os.Getenv("OVPN_E2E_WORKER")
	fixture := os.Getenv("OVPN_E2E_FIXTURE")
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
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	dir := t.TempDir()
	if err := exec.CommandContext(ctx, fixture, "workspace", dir).Run(); err != nil {
		t.Fatal(err)
	}
	seedAppliedSubscriptionProfiles(t, ctx, dir)
	service := &DeskService{cfg: desktop.Config{Path: worker, SHA256: fmt.Sprintf("%x", sha256.Sum256(binary)), DataDir: dir}}
	if err := service.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		t.Fatal(err)
	}
	defer service.ServiceShutdown()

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
	mux.HandleFunc("POST /wails/runtime", func(w http.ResponseWriter, r *http.Request) {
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
	})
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
	cmd := exec.CommandContext(ctx, "npm", "run", "e2e")
	cmd.Dir = "frontend"
	cmd.Env = append(os.Environ(), "OVPN_E2E_DESK_URL="+server.URL)
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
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
	}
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
