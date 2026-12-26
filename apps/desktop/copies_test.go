package main

import (
	"context"
	"crypto/sha256"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"xraykeeper/internal/desktop"
	"xraykeeper/internal/store/local"
)

// memoryKeychain keeps the tests away from the keychain of the developer.
type memoryKeychain struct{ saved map[string]string }

func (*memoryKeychain) Available() bool { return true }
func (k *memoryKeychain) Get(account string) (string, error) {
	if secret, ok := k.saved[account]; ok {
		return secret, nil
	}
	return "", desktop.ErrNoSecret
}
func (k *memoryKeychain) Set(account, secret string) error {
	k.saved = map[string]string{account: secret}
	return nil
}
func (k *memoryKeychain) Delete(string) error { k.saved = nil; return nil }

// TestRestoreStopsAndStartsTheWorker uses the real worker: an import refuses while one is open.
func TestRestoreStopsAndStartsTheWorker(t *testing.T) {
	worker, fixture := os.Getenv("XRAYKEEPER_E2E_WORKER"), os.Getenv("XRAYKEEPER_E2E_FIXTURE")
	if worker == "" || fixture == "" {
		t.Skip("needs the real worker and the fixture of the operator journeys")
	}
	binary, err := os.ReadFile(worker)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Minute)
	defer cancel()
	source := t.TempDir()
	if err := exec.CommandContext(ctx, fixture, "workspace", source).Run(); err != nil {
		t.Fatal(err)
	}
	start := func(dir string) *DeskService {
		t.Helper()
		service := newDeskService(desktop.Config{Path: worker, SHA256: fmt.Sprintf("%x", sha256.Sum256(binary)), DataDir: dir}, t.TempDir(), &memoryKeychain{})
		if err := service.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = service.ServiceShutdown() })
		if _, err := service.Summary(ctx); err != nil {
			t.Fatal(err)
		}
		return service
	}
	running := func(service *DeskService) *desktop.Worker {
		service.mu.Lock()
		defer service.mu.Unlock()
		return service.worker
	}
	const password = "correct horse battery"
	from := start(source)
	copied, err := from.CopyMake(desktop.CopyRequest{Settings: desktop.CopySettings{Folder: t.TempDir(), Every: "off"}, Password: password})
	if err != nil || copied.Code != "" {
		t.Fatalf("copy = %+v, %v", copied, err)
	}

	to := start(filepath.Join(t.TempDir(), "workspace"))
	for _, tc := range []struct {
		name, file, password, code string
		servers                    int
	}{
		{name: "no file", file: copied.File + ".away", password: password, code: "COPY_FILE_MISSING"},
		{name: "wrong password", file: copied.File, password: "wrong password", code: "COPY_PASSWORD_WRONG"},
		{name: "restored", file: copied.File, password: password, servers: 2},
		{name: "never over servers", file: copied.File, password: password, code: "WORKSPACE_NOT_EMPTY", servers: 2},
	} {
		before := running(to)
		result, err := to.WorkspaceRestore(desktop.RestoreRequest{File: tc.file, Password: tc.password})
		if err != nil || result.Code != tc.code {
			t.Fatalf("%s: %+v, %v", tc.name, result, err)
		}
		after := running(to)
		if after == nil || !after.Alive() {
			t.Fatalf("%s: no worker after the import", tc.name)
		}
		if stopped := !before.Alive(); stopped != (tc.code != "WORKSPACE_NOT_EMPTY") {
			t.Fatalf("%s: the worker was stopped: %t", tc.name, stopped)
		}
		summary, err := to.Summary(ctx)
		if err != nil || summary.Servers != tc.servers {
			t.Fatalf("%s: summary = %+v, %v", tc.name, summary, err)
		}
	}
	store, err := local.OpenReadOnly(ctx, source)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if last, err := store.LastCopy(ctx); err != nil || last.IsZero() {
		t.Fatalf("last copy = %v, %v", last, err)
	}
}
