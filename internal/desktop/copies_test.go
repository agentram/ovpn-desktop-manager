package desktop

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"xraykeeper/internal/cli"
	"xraykeeper/internal/model"
	"xraykeeper/internal/store/local"
)

const testPassword = "correct horse battery"

// runTestCommand stands for the worker binary: the real command line of Core, or a script. It
// notes its arguments and its input when the test wants to see them.
func runTestCommand() int {
	if log := os.Getenv("XRAYKEEPER_DESKTOP_COMMAND_LOG"); log != "" {
		input, _ := io.ReadAll(os.Stdin)
		text := fmt.Sprintf("args=%q\nenv=%q\nstdin=%q\n", os.Args[1:], os.Environ(), input)
		if os.WriteFile(log, []byte(text), 0o600) != nil {
			return 1
		}
	}
	switch script := os.Getenv("XRAYKEEPER_DESKTOP_COMMAND"); script {
	case "":
		return cli.Execute()
	case "wait":
		stop := make(chan os.Signal, 1)
		signal.Notify(stop, syscall.SIGTERM)
		_ = os.WriteFile(os.Getenv("XRAYKEEPER_DESKTOP_COMMAND_STATE"), []byte("started"), 0o600)
		<-stop
		_ = os.WriteFile(os.Getenv("XRAYKEEPER_DESKTOP_COMMAND_STATE"), []byte("cleaned"), 0o600)
		return 1
	case "slow import":
		state := os.Getenv("XRAYKEEPER_DESKTOP_COMMAND_STATE")
		signal.Ignore(syscall.SIGTERM)
		_ = os.WriteFile(state, []byte("started"), 0o600)
		for range 1000 {
			if raw, _ := os.ReadFile(state); string(raw) == "go on" {
				fmt.Println("Restored 1 server and 2 users to /workspace.")
				return 0
			}
			time.Sleep(10 * time.Millisecond)
		}
		return 1
	case "strange import":
		fmt.Println("The workspace is ready.")
		return 0
	case "saved":
		folder := os.Args[len(os.Args)-1]
		fmt.Printf("Saved 1 server and 2 users to %s (12.0 KB). The file was read back and checked.\n", filepath.Join(folder, "xraykeeper-00000000-20261226T000000Z.xkcopy"))
		return 0
	default:
		fmt.Fprint(os.Stderr, script)
		return 1
	}
}

// memoryKeys is a keychain for tests. broken stands for a system without one, and deaf for one
// that takes a password and loses it.
type memoryKeys struct {
	saved        map[string]string
	broken, deaf bool
	// kept refuses to remove a password, and silent holds each answer until it is closed.
	kept   bool
	silent chan struct{}
}

func (k *memoryKeys) Available() bool { return !k.broken }
func (k *memoryKeys) Get(account string) (string, error) {
	if k.silent != nil {
		<-k.silent
	}
	if k.broken {
		return "", errors.New("no keychain")
	}
	if secret, ok := k.saved[account]; ok {
		return secret, nil
	}
	return "", ErrNoSecret
}
func (k *memoryKeys) Set(account, secret string) error {
	if k.broken {
		return errors.New("no keychain")
	}
	if k.saved == nil {
		k.saved = map[string]string{}
	}
	if !k.deaf {
		k.saved[account] = secret
	}
	return nil
}
func (k *memoryKeys) Delete(account string) error {
	if k.broken || k.kept {
		return errors.New("no keychain")
	}
	if _, ok := k.saved[account]; !ok {
		return ErrNoSecret
	}
	delete(k.saved, account)
	return nil
}

type copyTest struct {
	*Copies
	keys   *memoryKeys
	folder string
	clock  time.Time
}

// newCopyTest has a workspace with one server and one user, and a folder for copies.
func newCopyTest(t *testing.T) *copyTest {
	t.Helper()
	t.Setenv("XRAYKEEPER_DESKTOP_WORKER_TEST", "command")
	cfg := helperConfig(t)
	test := &copyTest{keys: &memoryKeys{}, folder: t.TempDir(), clock: time.Now()}
	test.Copies = NewCopies(cfg, t.TempDir(), test.keys)
	test.now = func() time.Time { return test.clock }
	fillWorkspace(t, cfg.DataDir)
	return test
}

// elsewhere uses the same worker with another workspace.
func (c *copyTest) elsewhere(t *testing.T, workspace string) *Copies {
	cfg := c.cfg
	cfg.DataDir = workspace
	return NewCopies(cfg, t.TempDir(), &memoryKeys{})
}

func fillWorkspace(t *testing.T, dir string) {
	t.Helper()
	// Core looks for a secret key in the usual workspace, which must not be the one of the developer.
	t.Setenv("HOME", t.TempDir())
	t.Setenv("USERPROFILE", t.TempDir())
	store := openStore(t, dir)
	server := model.Server{
		Name: "node", Role: model.ServerRoleVPN, Enabled: true, Host: "192.0.2.10", Domain: "node.example.test", XrayVersion: "test", SSHUser: "root", SSHPort: 22,
		RealityPrivateKey: "private", RealityPublicKey: "public", RealityShortIDs: "abcd",
		RealityServerName: "example.test", RealityTarget: "example.test:443", PrimaryProfile: model.TransportProfileRealityTCPVision,
	}
	if err := store.AddServer(t.Context(), &server); err != nil {
		t.Fatal(err)
	}
	user := model.User{ServerID: server.ID, Username: "alice", Email: "alice@example.test", UUID: "11111111-1111-4111-8111-111111111111", Enabled: true}
	if err := store.AddUser(t.Context(), &user); err != nil {
		t.Fatal(err)
	}
}

func openStore(t *testing.T, dir string) *local.Store {
	t.Helper()
	store, err := local.Open(t.Context(), dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	return store
}

func (c *copyTest) request() CopyRequest {
	return CopyRequest{Settings: CopySettings{Folder: c.folder, Every: "weekly", Keep: 2}, Password: testPassword, Remember: true}
}

func (c *copyTest) make(t *testing.T, request CopyRequest) CopyResult {
	t.Helper()
	result, err := c.Make(t.Context(), request)
	if err != nil {
		t.Fatal(err)
	}
	return result
}

func (c *copyTest) status(t *testing.T) CopyStatus {
	t.Helper()
	status, err := c.Status(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return status
}

func (c *copyTest) files(t *testing.T) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(c.folder, "*"))
	if err != nil {
		t.Fatal(err)
	}
	return files
}

func TestCopyAndRestoreWithTheRealCommands(t *testing.T) {
	c := newCopyTest(t)
	if status := c.status(t); status.LastAt != nil || status.Remembered || status.Settings.Every != "off" || status.Settings.Keep != defaultCopiesKept {
		t.Fatalf("status before the first copy = %+v", status)
	}
	result := c.make(t, c.request())
	if result.Code != "" || result.Servers != 1 || result.Users != 1 || result.Size == "" || result.KeychainFailed {
		t.Fatalf("copy = %+v", result)
	}
	if files := c.files(t); len(files) != 1 || files[0] != result.File {
		t.Fatalf("files = %q, reported %q", files, result.File)
	}
	status := c.status(t)
	if status.LastAt == nil || status.LastFile != result.File || !status.Remembered || status.Settings.Every != "weekly" || status.Due || status.DeliveryHeld {
		t.Fatalf("status after the copy = %+v", status)
	}

	// The same folder now stands for another computer.
	other := c.elsewhere(t, filepath.Join(t.TempDir(), "workspace"))
	wrong, err := other.Restore(t.Context(), RestoreRequest{File: result.File, Password: "another password"})
	if err != nil || wrong.Code != "COPY_PASSWORD_WRONG" {
		t.Fatalf("restore with a wrong password = %+v, %v", wrong, err)
	}
	// Desk makes an empty database at its first start.
	_ = openStore(t, other.cfg.DataDir).Close()
	restored, err := other.Restore(t.Context(), RestoreRequest{File: result.File, Password: testPassword})
	if err != nil || restored.Code != "" || restored.Servers != 1 || restored.Users != 1 || restored.Previous == "" {
		t.Fatalf("restore = %+v, %v", restored, err)
	}
	if len(restored.Todo) == 0 || !strings.Contains(strings.Join(restored.Todo, "\n"), "node: ") {
		t.Fatalf("what is left to do = %q", restored.Todo)
	}
	again, err := other.Restore(t.Context(), RestoreRequest{File: result.File, Password: testPassword})
	if err != nil || again.Code != "WORKSPACE_NOT_EMPTY" {
		t.Fatalf("a restore over servers = %+v, %v", again, err)
	}
}

func TestPasswordGoesOnlyToTheStandardInput(t *testing.T) {
	c := newCopyTest(t)
	log := filepath.Join(t.TempDir(), "log")
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND_LOG", log)
	for name, run := range map[string]func() error{
		"export": func() error {
			t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
			result, err := c.Make(t.Context(), c.request())
			return errors.Join(err, codeError(result.Code))
		},
		"import": func() error {
			t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "Error: the file is damaged\nNext: Copy it again.\nCode: COPY_DAMAGED\n")
			file := filepath.Join(t.TempDir(), "a.xkcopy")
			if err := os.WriteFile(file, nil, 0o600); err != nil {
				return err
			}
			other := c.elsewhere(t, t.TempDir())
			result, err := other.Restore(t.Context(), RestoreRequest{File: file, Password: testPassword})
			if result.Code != "COPY_DAMAGED" || result.Detail != "the file is damaged" {
				return fmt.Errorf("result = %+v", result)
			}
			return err
		},
	} {
		if err := run(); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		raw, err := os.ReadFile(log)
		if err != nil {
			t.Fatal(err)
		}
		before, input, _ := strings.Cut(string(raw), "\nstdin=")
		if strings.Contains(before, "correct horse") || input != fmt.Sprintf("%q\n", testPassword) {
			t.Fatalf("%s: the command got\n%s", name, raw)
		}
		if !strings.Contains(before, `"--password-file" "-"`) {
			t.Fatalf("%s: the command does not read its input:\n%s", name, before)
		}
	}
	saved, err := os.ReadFile(c.path)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(saved), "correct horse") {
		t.Fatalf("the settings have the password: %s", saved)
	}
	if info, err := os.Stat(c.path); err != nil || runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 {
		t.Fatalf("settings file: %v, %v", info, err)
	}
}

func codeError(code string) error {
	if code == "" {
		return nil
	}
	return errors.New(code)
}

func TestCopyRefusesBeforeAnythingStarts(t *testing.T) {
	c := newCopyTest(t)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "must not start")
	for name, tc := range map[string]struct {
		change func(*CopyRequest)
		code   string
	}{
		"short password":  {func(r *CopyRequest) { r.Password = "eleven char" }, "COPY_PASSWORD_SHORT"},
		"two lines":       {func(r *CopyRequest) { r.Password = "first line\nsecond line" }, "COPY_PASSWORD_INVALID"},
		"no password":     {func(r *CopyRequest) { r.Password = "" }, "COPY_PASSWORD_NEEDED"},
		"no such folder":  {func(r *CopyRequest) { r.Settings.Folder = filepath.Join(c.folder, "away") }, "COPY_FOLDER_MISSING"},
		"letters count":   {func(r *CopyRequest) { r.Password = "пароль двенадц"; r.Settings.Folder += "/away" }, "COPY_FOLDER_MISSING"},
		"folder not full": {func(r *CopyRequest) { r.Settings.Folder = "copies" }, "INVALID_PARAMS"},
		"unknown period":  {func(r *CopyRequest) { r.Settings.Every = "hourly" }, "INVALID_PARAMS"},
	} {
		request := c.request()
		tc.change(&request)
		result, err := c.Make(t.Context(), request)
		if err != nil {
			result.Code = err.Error()
		}
		if result.Code != tc.code || result.Detail != "" {
			t.Errorf("%s: %+v, want %s", name, result, tc.code)
		}
	}
	if len(c.keys.saved) != 0 || c.status(t).Settings.Folder != "" {
		t.Fatal("a refused copy changed the settings or the keychain")
	}
}

func TestCommandErrorsKeepCodeAndExplanation(t *testing.T) {
	for text, want := range map[string]CommandError{
		"Warning: x\nError: the workspace is busy: more\nNext: Wait.\nCode: WORKSPACE_BUSY\n": {"WORKSPACE_BUSY", "the workspace is busy: more"},
		"Error: write to /x: no space left\n":                                                 {"COMMAND_FAILED", "write to /x: no space left"},
		"Error: bad flag\nHelp: xraykeeper --help\n":                                          {"COMMAND_FAILED", "bad flag"},
		"panic: something": {"COMMAND_FAILED", ""},
	} {
		if got := commandFailure(text); *got != want {
			t.Errorf("%q = %+v, want %+v", text, *got, want)
		}
	}
}

func TestKeychainIsOptional(t *testing.T) {
	c := newCopyTest(t)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
	for name, keys := range map[string]*memoryKeys{"none": {broken: true}, "loses the password": {deaf: true}} {
		c.keys, c.Copies.keys = keys, keys
		result := c.make(t, c.request())
		if result.Code != "" || !result.KeychainFailed {
			t.Fatalf("%s: copy = %+v", name, result)
		}
		if status := c.status(t); status.Remembered || status.Settings.Every != "off" || status.LastFile == "" {
			t.Fatalf("%s: status = %+v", name, status)
		}
		if err := c.Configure(c.request().Settings); err == nil || err.Error() != "COPY_PASSWORD_NEEDED" {
			t.Fatalf("%s: automatic copies without a password: %v", name, err)
		}
	}
	c.keys = &memoryKeys{}
	c.Copies.keys = c.keys
	c.make(t, c.request())
	if len(c.keys.saved) != 1 || !c.status(t).Remembered {
		t.Fatal("the password was not saved")
	}
	// A copy with another password that must not be saved also removes the old one: automatic copies
	// with the old one would surprise.
	request := c.request()
	request.Remember = false
	c.make(t, request)
	if status := c.status(t); len(c.keys.saved) != 0 || status.Remembered || status.Settings.Every != "off" {
		t.Fatalf("status = %+v, keychain has %d", status, len(c.keys.saved))
	}
	c.make(t, c.request())
	if err := c.Forget(); err != nil {
		t.Fatal(err)
	}
	if status := c.status(t); len(c.keys.saved) != 0 || status.Remembered || status.Settings.Every != "off" {
		t.Fatalf("after forgetting: %+v", status)
	}
}

func TestAutomaticCopies(t *testing.T) {
	c := newCopyTest(t)
	free := func(context.Context) bool { return false }
	c.automatic(t.Context(), free)
	if len(c.files(t)) != 0 {
		t.Fatal("a copy without being asked for")
	}
	first := c.make(t, c.request())
	c.automatic(t.Context(), free)
	if status := c.status(t); status.LastFile != first.File {
		t.Fatal("a second copy too early")
	}

	c.clock = c.clock.Add(8 * 24 * time.Hour)
	c.automatic(t.Context(), func(context.Context) bool { return true })
	if status := c.status(t); status.LastFile != first.File || status.Failure != nil {
		t.Fatalf("a copy during another operation: %+v", status)
	}

	// The drive is away: one note, and nothing else until it is back.
	away := c.folder + "-away"
	if err := os.Rename(c.folder, away); err != nil {
		t.Fatal(err)
	}
	c.automatic(t.Context(), free)
	noted := c.status(t)
	if noted.Failure == nil || noted.Failure.Code != "COPY_FOLDER_MISSING" || !noted.FolderMissing {
		t.Fatalf("missing folder = %+v", noted)
	}
	c.clock = c.clock.Add(24 * time.Hour)
	c.automatic(t.Context(), free)
	if status := c.status(t); !status.Failure.At.Equal(noted.Failure.At) {
		t.Fatal("the missing folder was noted again")
	}
	if err := os.Rename(away, c.folder); err != nil {
		t.Fatal(err)
	}
	time.Sleep(1100 * time.Millisecond) // the name of a copy has seconds
	c.automatic(t.Context(), free)
	if status := c.status(t); status.Failure != nil || status.LastFile == first.File || len(c.files(t)) != 2 {
		t.Fatalf("after the drive came back: %+v, %q", status, c.files(t))
	}
}

func TestAutomaticCopyFailuresWait(t *testing.T) {
	c := newCopyTest(t)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
	c.make(t, c.request())
	log := filepath.Join(t.TempDir(), "log")
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND_LOG", log)
	started := func() bool {
		t.Helper()
		_ = os.Remove(log)
		c.automatic(t.Context(), nil)
		_, err := os.Stat(log)
		return err == nil
	}
	c.clock = c.clock.Add(8 * 24 * time.Hour)

	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "Error: another command works with this workspace\nNext: Wait.\nCode: WORKSPACE_BUSY\n")
	if !started() || c.status(t).Failure != nil {
		t.Fatal("a busy workspace is no failure")
	}
	if started() {
		t.Fatal("no pause after a busy workspace")
	}
	c.clock = c.clock.Add(copyBusyRetry + time.Second)

	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "Error: write to the folder: no space left on device\n")
	if !started() {
		t.Fatal("no try after the pause")
	}
	if failure := c.status(t).Failure; failure == nil || failure.Code != "COMMAND_FAILED" || !strings.Contains(failure.Detail, "no space left") {
		t.Fatalf("failure = %+v", failure)
	}
	c.clock = c.clock.Add(time.Hour)
	if started() {
		t.Fatal("retry after an hour")
	}
	c.clock = c.clock.Add(copyRetryAfter)
	if !started() {
		t.Fatal("no retry after the pause")
	}

	// The keychain lost the password: no command starts.
	c.keys.saved = nil
	c.clock = c.clock.Add(copyRetryAfter + time.Minute)
	if started() || c.status(t).Failure.Code != "COPY_PASSWORD_NEEDED" {
		t.Fatalf("status = %+v", c.status(t))
	}
}

func waitFor(t *testing.T, ready func() bool) {
	t.Helper()
	for deadline := time.Now().Add(20 * time.Second); !ready(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("waited too long")
		}
	}
}

func TestStoppedCopyCleansUp(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows has no signal for this")
	}
	c := newCopyTest(t)
	state := filepath.Join(t.TempDir(), "state")
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "wait")
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND_STATE", state)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan CopyResult, 1)
	go func() {
		result, _ := c.Make(ctx, c.request())
		done <- result
	}()
	read := func() string { raw, _ := os.ReadFile(state); return string(raw) }
	waitFor(t, func() bool { return read() == "started" })
	if status := c.status(t); !status.Running {
		t.Fatal("the running copy is not reported")
	}
	if second := c.make(t, c.request()); second.Code != "COPY_RUNNING" {
		t.Fatalf("a second copy at the same time = %+v", second)
	}
	begin := time.Now()
	c.Wait(t.Context(), 50*time.Millisecond)
	if waited := time.Since(begin); waited < 50*time.Millisecond || waited > 5*time.Second {
		t.Fatalf("waited %s for the copy", waited)
	}
	cancel()
	if result := <-done; result.Code != "INTERRUPTED" || read() != "cleaned" {
		t.Fatalf("stopped copy = %+v, state %q", result, read())
	}
}

func TestWorkspaceStateFollowsTheDoctor(t *testing.T) {
	dir := t.TempDir()
	state, err := readWorkspaceState(t.Context(), dir)
	if err != nil || state.exists || state.copyDue(time.Now()) {
		t.Fatalf("no workspace = %+v, %v", state, err)
	}
	fillWorkspace(t, dir)
	read := func() workspaceState {
		t.Helper()
		state, err := readWorkspaceState(t.Context(), dir)
		if err != nil {
			t.Fatal(err)
		}
		return state
	}
	const day = 24 * time.Hour
	now := time.Now()
	if state = read(); state.servers != 1 || state.users != 1 || state.copyDue(now) || !state.copyDue(now.Add(8*day)) {
		t.Fatalf("new workspace = %+v", state)
	}
	store := openStore(t, dir)
	if err := store.SetLastCopy(t.Context(), now); err != nil {
		t.Fatal(err)
	}
	if state = read(); state.copyDue(now.Add(29*day)) || !state.copyDue(now.Add(31*day)) || state.deliveryHeld {
		t.Fatalf("after a copy = %+v", state)
	}
	if err := store.HoldDelivery(t.Context()); err != nil {
		t.Fatal(err)
	}
	if !read().deliveryHeld {
		t.Fatal("held subscriptions are not seen")
	}
	if err := store.ReleaseDelivery(t.Context()); err != nil {
		t.Fatal(err)
	}
	if read().deliveryHeld {
		t.Fatal("the hold stays")
	}
}

func TestCopyFromTheFutureIsDue(t *testing.T) {
	c := newCopyTest(t)
	first := c.make(t, c.request())
	store := openStore(t, c.cfg.DataDir)
	if err := store.SetLastCopy(t.Context(), c.clock.Add(90*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	// The time that Desk noted is right.
	if status := c.status(t); status.LastUnknown || status.Due || status.LastAt == nil || status.LastAt.After(c.clock) {
		t.Fatalf("with the time of Desk: %+v", status)
	}
	if err := c.change(func(record *copyRecord) { record.LastAt = nil }); err != nil {
		t.Fatal(err)
	}
	if status := c.status(t); !status.LastUnknown || !status.Due || status.LastAt != nil {
		t.Fatalf("without a right time: %+v", status)
	}
	time.Sleep(1100 * time.Millisecond) // the name of a copy has seconds
	c.automatic(t.Context(), nil)
	if status := c.status(t); status.LastFile == first.File || status.LastUnknown || status.Due {
		t.Fatalf("after the automatic copy: %+v", status)
	}
}

// countStarts makes the command a script and returns how often it ran in work.
func countStarts(t *testing.T, script string) func(work func()) int {
	t.Helper()
	log := filepath.Join(t.TempDir(), "log")
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", script)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND_LOG", log)
	return func(work func()) int {
		_ = os.Remove(log)
		work()
		if _, err := os.Stat(log); err != nil {
			return 0
		}
		return 1
	}
}

func TestPauseWithoutASettingsFile(t *testing.T) {
	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Skip("needs a folder that refuses new files")
	}
	for script, code := range map[string]string{"saved": "", "Error: no space left on device\n": "COMMAND_FAILED"} {
		c := newCopyTest(t)
		started := countStarts(t, "saved")
		c.make(t, c.request())
		t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", script)
		c.clock = c.clock.Add(8 * 24 * time.Hour)
		dir := filepath.Dir(c.path)
		if err := os.Chmod(dir, 0o500); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = os.Chmod(dir, 0o700) })
		automatic := func() { c.automatic(t.Context(), nil) }
		if started(automatic) != 1 {
			t.Fatalf("%q: no copy", script)
		}
		c.clock = c.clock.Add(2 * time.Minute)
		if started(automatic) != 0 {
			t.Fatalf("%q: the pause was lost with the file", script)
		}
		status := c.status(t)
		if got := status.Failure; (got != nil) != (code != "") || got != nil && got.Code != code {
			t.Fatalf("%q: failure = %+v", script, got)
		}
		if code == "" && status.Due {
			t.Fatal("a good copy is not known")
		}
	}
}

func TestUnreadableSettingsAreKept(t *testing.T) {
	c := newCopyTest(t)
	started := countStarts(t, "saved")
	c.make(t, c.request())
	const damaged = `{"folder": "/copies", "every": "weekly`
	if err := os.WriteFile(c.path, []byte(damaged), 0o600); err != nil {
		t.Fatal(err)
	}
	c.clock = c.clock.Add(8 * 24 * time.Hour)
	if started(func() { c.automatic(t.Context(), nil) }) != 0 {
		t.Fatal("a copy without settings")
	}
	c.note(func(record *copyRecord) { record.LastFile = "x" })
	if raw, _ := os.ReadFile(c.path); string(raw) != damaged {
		t.Fatalf("the settings were replaced: %s", raw)
	}
	if status := c.status(t); !status.SettingsUnreadable {
		t.Fatalf("status = %+v", status)
	}
	// A choice that cannot be saved changes nothing, so the person still sees the notice.
	noDate := time.Date(10000, 1, 1, 0, 0, 0, 0, time.UTC) // JSON has no such year
	if err := c.change(func(record *copyRecord) { record.LastAt = &noDate }); err == nil {
		t.Fatal("an impossible record was saved")
	}
	if raw, _ := os.ReadFile(c.path); string(raw) != damaged || !c.status(t).SettingsUnreadable {
		t.Fatalf("a failed save lost the settings: %q", raw)
	}
	// Choosing again is the way out, and the old file stays.
	c.make(t, c.request())
	if raw, _ := os.ReadFile(c.path + ".unreadable"); string(raw) != damaged {
		t.Fatalf("the old settings are lost: %q", raw)
	}
	if status := c.status(t); status.SettingsUnreadable || status.Settings.Every != "weekly" {
		t.Fatalf("after choosing again: %+v", status)
	}
}

func TestTwoDesksSaveSettingsAtOnce(t *testing.T) {
	c := newCopyTest(t)
	other := NewCopies(c.cfg, filepath.Dir(c.path), c.keys)
	var work sync.WaitGroup
	for _, desk := range []*Copies{c.Copies, other} {
		work.Go(func() {
			for range 200 {
				if err := desk.change(func(record *copyRecord) { record.Folder = c.folder }); err != nil {
					t.Error(err)
				}
				if _, err := desk.record(); err != nil {
					t.Error(err)
				}
			}
		})
	}
	work.Wait()
	if files, _ := filepath.Glob(filepath.Join(filepath.Dir(c.path), "*.tmp")); len(files) != 0 {
		t.Fatalf("temporary files stay: %q", files)
	}
}

func TestTwoDesksMakeOneCopy(t *testing.T) {
	c := newCopyTest(t)
	other := NewCopies(c.cfg, filepath.Dir(c.path), c.keys)
	other.now = c.now
	c.make(t, c.request())
	c.clock = c.clock.Add(8 * 24 * time.Hour)
	time.Sleep(1100 * time.Millisecond) // the name of a copy has seconds
	var work sync.WaitGroup
	for _, desk := range []*Copies{c.Copies, other} {
		work.Go(func() { desk.automatic(t.Context(), nil) })
	}
	work.Wait()
	if files := c.files(t); len(files) != 2 || c.status(t).Failure != nil {
		t.Fatalf("files = %q, status = %+v", files, c.status(t))
	}
	// The other Desk makes the copy after this one has seen that it is due.
	c.clock = c.clock.Add(8 * 24 * time.Hour)
	time.Sleep(1100 * time.Millisecond)
	before, made := c.status(t).LastFile, ""
	c.automatic(t.Context(), func(context.Context) bool {
		other.automatic(t.Context(), nil)
		made = c.status(t).LastFile
		time.Sleep(1100 * time.Millisecond)
		return false
	})
	if last := c.status(t).LastFile; made == before || last != made {
		t.Fatalf("before %q, the other Desk made %q, last %q", before, made, last)
	}
	end, ok := other.begin()
	if !ok {
		t.Fatal("the lock was not given back")
	}
	defer end()
	if result := c.make(t, c.request()); result.Code != "COPY_RUNNING" {
		t.Fatalf("a copy next to the one of another Desk = %+v", result)
	}
}

func TestOldWorkspaceHasNoCopyAndNoHold(t *testing.T) {
	c := newCopyTest(t)
	db, err := sql.Open("sqlite", filepath.Join(c.cfg.DataDir, "xraykeeper.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, table := range []string{"workspace_meta", "delivery_hosts"} {
		if _, err := db.ExecContext(t.Context(), "DROP TABLE "+table); err != nil {
			t.Fatal(err)
		}
	}
	if status := c.status(t); status.LastAt != nil || status.DeliveryHeld {
		t.Fatalf("status = %+v", status)
	}
	if err := c.CheckHeld(t.Context(), "deploy", []string{"node"}); err != nil {
		t.Fatal(err)
	}
}

func TestHeldSubscriptionsAreNotSentByAnyOperation(t *testing.T) {
	c := newCopyTest(t)
	check := func(action, target string) string {
		if err := c.CheckHeld(t.Context(), action, []string{"other", target}); err != nil {
			return err.Error()
		}
		return ""
	}
	store := openStore(t, c.cfg.DataDir)
	node, err := store.GetServerByName(t.Context(), "node")
	if err != nil {
		t.Fatal(err)
	}
	if err := errors.Join(store.SetSubscriptionDelivery(t.Context(), node.ID, true), store.HoldDelivery(t.Context())); err != nil {
		t.Fatal(err)
	}
	for _, action := range sendingActions {
		if code := check(action, "node"); code != "USERS_NOT_COMPARED" {
			t.Errorf("%s = %q", action, code)
		}
		if code := check(action, "third"); (code != "") != (action == "subscription.sync") {
			t.Errorf("%s of a server without subscriptions = %q", action, code)
		}
	}
	if code := check("doctor", "node"); code != "" {
		t.Errorf("a check = %q", code)
	}
	if err := store.ReleaseDelivery(t.Context()); err != nil {
		t.Fatal(err)
	}
	if code := check("deploy", "node"); code != "" {
		t.Errorf("released = %q", code)
	}
	damaged := c.elsewhere(t, t.TempDir())
	if err := os.WriteFile(filepath.Join(damaged.cfg.DataDir, "xraykeeper.db"), []byte("this is not a database"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := damaged.CheckHeld(t.Context(), "deploy", []string{"node"}); err == nil || err.Error() != "DELIVERY_STATE_UNKNOWN" {
		t.Errorf("an unreadable workspace = %v", err)
	}
}

func TestLateFailureDoesNotDisturbAPersonWhoSwitchedOff(t *testing.T) {
	for name, change := range map[string]func(*copyTest, CopySettings) error{
		"off":            func(c *copyTest, s CopySettings) error { s.Every = "off"; return c.Configure(s) },
		"another folder": func(c *copyTest, s CopySettings) error { s.Folder = t.TempDir(); return c.Configure(s) },
		"no password":    func(c *copyTest, _ CopySettings) error { return c.Forget() },
	} {
		c := newCopyTest(t)
		t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
		c.make(t, c.request())
		c.clock = c.clock.Add(8 * 24 * time.Hour)
		t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "Error: no space left on device\n")
		// The person changes the choice after the copy has started.
		clock, calls := c.now, 0
		c.now = func() time.Time {
			if calls++; calls == 2 {
				if err := change(c, c.request().Settings); err != nil {
					t.Errorf("%s: %v", name, err)
				}
			}
			return clock()
		}
		c.automatic(t.Context(), nil)
		if calls < 2 {
			t.Fatalf("%s: the copy did not end", name)
		}
		if status := c.status(t); status.Failure != nil {
			t.Errorf("%s: failure = %+v", name, status.Failure)
		}
	}
}

func TestOldPasswordThatStaysCanBeRemovedLater(t *testing.T) {
	c := newCopyTest(t)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
	c.make(t, c.request())
	c.keys.kept = true
	request := c.request()
	request.Remember = false
	if result := c.make(t, request); !result.OldPassword {
		t.Fatalf("copy = %+v", result)
	}
	if status := c.status(t); !status.OldPassword || status.Remembered || status.Settings.Every != "off" {
		t.Fatalf("status = %+v", status)
	}
	if err := c.Forget(); err == nil || err.Error() != "KEYCHAIN_UNAVAILABLE" {
		t.Fatalf("forget = %v", err)
	}
	c.keys.kept = false
	if err := c.Forget(); err != nil || c.status(t).OldPassword || len(c.keys.saved) != 0 {
		t.Fatalf("forget = %v, status = %+v", err, c.status(t))
	}
}

func TestFailureEndsWithANewerCopy(t *testing.T) {
	c := newCopyTest(t)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
	c.make(t, c.request())
	c.clock = c.clock.Add(8 * 24 * time.Hour)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "Error: no space left on device\n")
	c.automatic(t.Context(), nil)
	if c.status(t).Failure == nil {
		t.Fatal("no failure")
	}
	// A copy from the terminal.
	c.clock = c.clock.Add(time.Hour)
	if err := openStore(t, c.cfg.DataDir).SetLastCopy(t.Context(), c.clock); err != nil {
		t.Fatal(err)
	}
	if failure := c.status(t).Failure; failure != nil {
		t.Fatalf("failure = %+v", failure)
	}
}

func TestNewFolderGetsACopyAtOnce(t *testing.T) {
	c := newCopyTest(t)
	c.make(t, c.request())
	settings := c.request().Settings
	settings.Folder = t.TempDir()
	if err := c.Configure(settings); err != nil {
		t.Fatal(err)
	}
	copied := func() int {
		c.automatic(t.Context(), nil)
		files, _ := filepath.Glob(filepath.Join(settings.Folder, "*.xkcopy"))
		return len(files)
	}
	if copied() != 1 {
		t.Fatal("the new folder is empty")
	}
	time.Sleep(1100 * time.Millisecond) // the name of a copy has seconds
	if copied() != 1 {
		t.Fatal("a second copy too early")
	}
}

func TestLongestPassword(t *testing.T) {
	c := newCopyTest(t)
	request := c.request()
	request.Password = strings.Repeat("p", maxCopyPassword)
	copied := c.make(t, request)
	if copied.Code != "" {
		t.Fatalf("copy = %+v", copied)
	}
	restored, err := c.elsewhere(t, t.TempDir()).Restore(t.Context(), RestoreRequest{File: copied.File, Password: request.Password})
	if err != nil || restored.Servers != 1 {
		t.Fatalf("restore = %+v, %v", restored, err)
	}
	request.Password += "p"
	if result := c.make(t, request); result.Code != "COPY_PASSWORD_INVALID" {
		t.Fatalf("a longer one = %+v", result)
	}
}

func TestSilentKeychainStopsNothing(t *testing.T) {
	c := newCopyTest(t)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
	c.make(t, c.request())
	c.keys.silent = make(chan struct{})
	defer close(c.keys.silent)
	c.keyLimit = 200 * time.Millisecond
	done := make(chan CopyResult, 1)
	go func() {
		result, _ := c.Make(t.Context(), CopyRequest{Settings: c.request().Settings})
		done <- result
	}()
	time.Sleep(50 * time.Millisecond)
	// An operation does not wait for the answer of the person.
	if c.status(t).Running || !c.Wait(t.Context(), 100*time.Millisecond) {
		t.Fatal("the question of the keychain counts as a copy")
	}
	if result := <-done; result.Code != "KEYCHAIN_UNAVAILABLE" {
		t.Fatalf("copy = %+v", result)
	}
}

func TestLeftoversOfKilledCopiesAreRemoved(t *testing.T) {
	c := newCopyTest(t)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "saved")
	old, fresh, other := filepath.Join(c.folder, ".xraykeeper-copy-1.partial"), filepath.Join(c.folder, ".xraykeeper-copy-2.partial"), filepath.Join(c.folder, "notes.partial")
	for _, file := range []string{old, fresh, other} {
		if err := os.WriteFile(file, nil, 0o600); err != nil {
			t.Fatal(err)
		}
		if at := c.clock.Add(-2 * partialAge); file != fresh {
			if err := os.Chtimes(file, at, at); err != nil {
				t.Fatal(err)
			}
		}
	}
	c.make(t, c.request())
	exists := func(file string) bool { _, err := os.Lstat(file); return err == nil }
	if exists(old) || !exists(fresh) || !exists(other) {
		t.Fatalf("old %t, fresh %t, other %t", exists(old), exists(fresh), exists(other))
	}
}

func TestRestoreIsNotStoppedHalfway(t *testing.T) {
	c := newCopyTest(t)
	other := c.elsewhere(t, t.TempDir())
	file, state := filepath.Join(t.TempDir(), "a.xkcopy"), filepath.Join(t.TempDir(), "state")
	if err := os.WriteFile(file, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND_STATE", state)
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "slow import")
	ctx, quit := context.WithCancel(t.Context())
	defer quit()
	done := make(chan RestoreResult, 1)
	go func() {
		result, _ := other.Restore(ctx, RestoreRequest{File: file, Password: testPassword})
		done <- result
	}()
	waitFor(t, func() bool { raw, _ := os.ReadFile(state); return string(raw) == "started" })
	// The database stays closed while the folder is renamed, and nothing is said about it.
	status, err := other.Status(t.Context())
	if err != nil || !status.Restoring || !status.Running {
		t.Fatalf("status = %+v, %v", status, err)
	}
	if err := other.CheckHeld(t.Context(), "deploy", nil); err == nil {
		t.Fatal("an operation can send subscriptions during a restore")
	}
	quit()
	if other.Wait(t.Context(), 100*time.Millisecond) {
		t.Fatal("the restore ended with Desk")
	}
	if err := os.WriteFile(state, []byte("go on"), 0o600); err != nil {
		t.Fatal(err)
	}
	if result := <-done; result.Code != "" || result.Users != 2 {
		t.Fatalf("restore = %+v", result)
	}
	if late, _ := other.Restore(ctx, RestoreRequest{File: file, Password: testPassword}); late.Code != "INTERRUPTED" {
		t.Fatalf("a restore that starts while Desk quits = %+v", late)
	}
}

func TestRestoreNeedsAnAnswerThatDeskKnows(t *testing.T) {
	c := newCopyTest(t)
	other := c.elsewhere(t, t.TempDir())
	file := filepath.Join(t.TempDir(), "a.xkcopy")
	if err := os.WriteFile(file, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("XRAYKEEPER_DESKTOP_COMMAND", "strange import")
	result, err := other.Restore(t.Context(), RestoreRequest{File: file, Password: testPassword})
	if err != nil || result.Code != "RESTORE_RESULT_UNKNOWN" || result.Detail != "The workspace is ready." {
		t.Fatalf("restore = %+v, %v", result, err)
	}
}
