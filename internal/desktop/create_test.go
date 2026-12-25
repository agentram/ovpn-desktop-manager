package desktop

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"xraykeeper/internal/desktop/fakenode"
	operations "xraykeeper/internal/operations/api"
)

// TestCreateAndShareThroughWorker sends the requests of the create-and-share panel in
// subscription mode to the real worker: a user with a one-time code and a user with a link.
// Core 1.18.5 refused the node step of every such create with APPLY_UNVERIFIED
// (agentram/xraykeeper#105). The servers are fake nodes; the delivery origin serves the
// workspace's own bundles over HTTPS.
func TestCreateAndShareThroughWorker(t *testing.T) {
	worker, fixture := os.Getenv("XRAYKEEPER_E2E_WORKER"), os.Getenv("XRAYKEEPER_E2E_FIXTURE")
	if worker == "" || fixture == "" {
		t.Skip("set XRAYKEEPER_E2E_WORKER and XRAYKEEPER_E2E_FIXTURE to the worker and fixture built from this tree")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	nodes := fakenode.Install(t)
	dir := nodes.Workspace(t, ctx, fixture)
	origin, ok := nodes.Delivery(t, ctx, dir)
	if !ok {
		t.Skip("the worker checks the delivery certificate against the macOS trust store, which a test cannot extend; the Linux worker job runs this check")
	}
	path, err := filepath.Abs(worker)
	if err != nil {
		t.Fatal(err)
	}
	binary, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256(binary)
	w, err := Launch(ctx, Config{Path: path, SHA256: hex.EncodeToString(digest[:]), DataDir: dir})
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()

	expiry := time.Now().UTC().AddDate(0, 1, 0).Format("2006-01-02")
	for _, tc := range []struct{ format, prefix string }{
		{format: "code", prefix: "OT1:"},
		{format: "link", prefix: origin + "/sub/"},
	} {
		// The panel's values with its "100 GB" and "1 month" presets.
		values := map[string]string{"username": "pilot-" + tc.format, "format": tc.format, "base-url": origin,
			"quota-bytes": "107374182400", "expiry": expiry}
		job := runRequest(t, ctx, w, operations.Request{Action: "user.subscription.create", Values: values, Arguments: []string{}})
		if job.State != "succeeded" {
			t.Fatalf("create with a %s = %s %s, steps %+v\n%s", tc.format, job.State, job.Code, job.Steps, nodes.Log())
		}
		if len(job.Steps) != 3 {
			t.Fatalf("create with a %s ran %d steps, want both servers and the workspace: %+v", tc.format, len(job.Steps), job.Steps)
		}
		result, err := w.OperationResult(ctx, job.ID)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(result.Content, tc.prefix) || result.QRData == "" {
			t.Fatalf("create with a %s shared %q (QR image %t), want %s…", tc.format, result.Content, result.QRData != "", tc.prefix)
		}
	}
}

// runRequest plans and starts a request as Desk does and waits for the job to end.
func runRequest(t *testing.T, ctx context.Context, w *Worker, request operations.Request) operations.Job {
	t.Helper()
	plan, err := w.OperationPlan(ctx, request)
	if err != nil {
		t.Fatalf("plan %s: %v", request.Action, err)
	}
	job, err := w.OperationStart(ctx, operations.Start{PlanID: plan.ID, Digest: plan.Digest, Key: plan.ID, Confirmed: true})
	if err != nil {
		t.Fatalf("start %s: %v", request.Action, err)
	}
	for deadline := time.Now().Add(time.Minute); job.State == "queued" || job.State == "running"; {
		if time.Now().After(deadline) {
			t.Fatalf("%s did not finish: %+v", request.Action, job)
		}
		time.Sleep(100 * time.Millisecond)
		jobs, err := w.OperationList(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range jobs {
			if item.ID == job.ID {
				job = item
			}
		}
	}
	return job
}
