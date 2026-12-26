package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"xraykeeper/internal/desktop"
	operations "xraykeeper/internal/operations/api"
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

	// Desk ends while a restore works: the restore is finished first.
	quitting := start(filepath.Join(t.TempDir(), "workspace"))
	if !quitting.mayClose() {
		t.Fatal("Desk does not close")
	}
	restored := make(chan desktop.RestoreResult, 1)
	go func() {
		result, err := quitting.WorkspaceRestore(desktop.RestoreRequest{File: copied.File, Password: password})
		if err != nil {
			t.Error(err)
		}
		restored <- result
	}()
	for quitting.mayClose() {
		if ctx.Err() != nil {
			t.Fatal("the restore did not start")
		}
		time.Sleep(time.Millisecond)
	}
	if err := quitting.ServiceShutdown(); err != nil {
		t.Fatal(err)
	}
	if result := <-restored; result.Code != "" || result.Servers != 2 || !quitting.mayClose() {
		t.Fatalf("restore while Desk quits = %+v", result)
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

// TestHostKeepsHeldSubscriptions asks the host itself: a page can be late or wrong.
func TestHostKeepsHeldSubscriptions(t *testing.T) {
	service, dir := heldService(t)
	plan, err := service.OperationPlan(t.Context(), operations.Request{Action: "deploy", Arguments: []string{"Primary fixture"}})
	if err != nil {
		t.Fatal(err)
	}
	start := operations.Start{PlanID: plan.ID, Digest: plan.Digest, Key: strings.Repeat("a", 32), Confirmed: true}
	if _, err := service.OperationStart(t.Context(), start, false); err == nil || err.Error() != "USERS_NOT_COMPARED" {
		t.Fatalf("a deploy that sends subscriptions = %v", err)
	}
	store, err := local.Open(t.Context(), dir)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if held, err := store.DeliveryHeld(t.Context()); err != nil || !held {
		t.Fatalf("held = %t, %v", held, err)
	}
	start.PlanID = "unknown"
	if _, err := service.OperationStart(t.Context(), start, false); err == nil || err.Error() != "STALE_PLAN" {
		t.Fatalf("a plan that the host does not know = %v", err)
	}
	if _, err := service.OperationResume(t.Context(), "unknown", false); err == nil || err.Error() != "JOB_NOT_FOUND" {
		t.Fatalf("an operation that the host does not know = %v", err)
	}
}

// TestDeskWaitsLongerThanARestoreTakes: the end of Desk must not kill an import that still may run.
func TestDeskWaitsLongerThanARestoreTakes(t *testing.T) {
	if restoreStopLimit <= desktop.RestoreLimit {
		t.Fatalf("Desk waits %s, and an import can take %s", restoreStopLimit, desktop.RestoreLimit)
	}
}

func TestPlansAreForgotten(t *testing.T) {
	var kept plans
	for i := range plansKept + 1 {
		kept.add(operations.Plan{ID: fmt.Sprint(i), Action: "deploy"})
	}
	if _, found := kept.get("0"); found || len(kept.list) != plansKept {
		t.Fatalf("%d plans", len(kept.list))
	}
	if plan, found := kept.get("1"); !found || plan.action != "deploy" {
		t.Fatalf("plan = %+v", plan)
	}
}

// heldService is Desk with a restored workspace whose first server delivers subscriptions.
func heldService(t *testing.T) (*DeskService, string) {
	t.Helper()
	worker, fixture := os.Getenv("XRAYKEEPER_E2E_WORKER"), os.Getenv("XRAYKEEPER_E2E_FIXTURE")
	if worker == "" || fixture == "" {
		t.Skip("needs the real worker and the fixture of the operator journeys")
	}
	binary, err := os.ReadFile(worker)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err := exec.CommandContext(t.Context(), fixture, "workspace", dir).Run(); err != nil {
		t.Fatal(err)
	}
	store, err := local.Open(t.Context(), dir)
	if err != nil {
		t.Fatal(err)
	}
	server, err := store.GetServerByName(t.Context(), "Primary fixture")
	if err != nil {
		t.Fatal(err)
	}
	if err := errors.Join(store.SetSubscriptionDelivery(t.Context(), server.ID, true), store.HoldDelivery(t.Context()), store.Close()); err != nil {
		t.Fatal(err)
	}
	service := newDeskService(desktop.Config{Path: worker, SHA256: fmt.Sprintf("%x", sha256.Sum256(binary)), DataDir: dir}, t.TempDir(), &memoryKeychain{})
	if err := service.ServiceStartup(context.WithoutCancel(t.Context()), application.ServiceOptions{}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = service.ServiceShutdown() })
	return service, dir
}
