package desktop

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	// The same limits as in Core, so a bad password is found before anything starts.
	minCopyPassword = 12
	maxCopyPassword = 1024

	defaultCopiesKept = 10
	maxCopiesKept     = 100

	copyTimeout = 15 * time.Minute
	// copyCheckEvery is how often Desk looks whether an automatic copy is due.
	copyCheckEvery = time.Minute
	// copyRetryAfter is the pause after an automatic copy that failed, and copyBusyRetry the one
	// after a copy that had to wait for another change.
	copyRetryAfter = 6 * time.Hour
	copyBusyRetry  = 10 * time.Minute
)

// ErrNoSecret says that the keychain works and has no such password.
var ErrNoSecret = errors.New("no saved password")

// Keychain keeps passwords in the keychain of the system.
type Keychain interface {
	Available() bool
	Get(account string) (string, error)
	Set(account, secret string) error
	Delete(account string) error
}

// CopySettings are the choices of the person. Every is off, daily, weekly or monthly.
type CopySettings struct {
	Folder   string `json:"folder"`
	Every    string `json:"every"`
	Keep     int    `json:"keep"`
	WithKeys bool   `json:"withKeys"`
}

// CopyFailure is the last automatic copy that did not work. A copy that works removes it.
type CopyFailure struct {
	Code   string    `json:"code"`
	Detail string    `json:"detail,omitempty"`
	At     time.Time `json:"at"`
}

// copyRecord is what Desk saves about copies. The password is never here.
type copyRecord struct {
	CopySettings
	// Remember says that the password is in the keychain.
	Remember bool         `json:"remember"`
	LastFile string       `json:"lastFile,omitempty"`
	LastAt   *time.Time   `json:"lastAt,omitempty"`
	Failure  *CopyFailure `json:"failure,omitempty"`
}

// CopyStatus is everything that the page shows about copies.
type CopyStatus struct {
	Settings CopySettings `json:"settings"`
	// Remembered says that the password is in the keychain.
	Remembered bool `json:"remembered"`
	// FolderMissing is a chosen folder that is not there now, such as a drive that is not connected.
	FolderMissing bool `json:"folderMissing"`
	Running       bool `json:"running"`
	// LastAt is the last copy by anybody, also from the terminal. LastFile is the last file of Desk.
	LastAt     *time.Time `json:"lastAt,omitempty"`
	LastFile   string     `json:"lastFile,omitempty"`
	LastFileAt *time.Time `json:"lastFileAt,omitempty"`
	// Due follows the doctor: no copy for 30 days, or none a week after the first server.
	Due     bool         `json:"due"`
	Failure *CopyFailure `json:"failure,omitempty"`
	// DeliveryHeld says that subscriptions wait until the person compared the list of users.
	DeliveryHeld bool `json:"deliveryHeld"`
}

// CopyRequest makes a copy now. An empty password means the saved one.
type CopyRequest struct {
	Settings CopySettings `json:"settings"`
	Password string       `json:"password"`
	Remember bool         `json:"remember"`
}

// CopyResult has a code when no copy was made.
type CopyResult struct {
	Code    string   `json:"code,omitempty"`
	Detail  string   `json:"detail,omitempty"`
	File    string   `json:"file,omitempty"`
	Size    string   `json:"size,omitempty"`
	Servers int      `json:"servers"`
	Users   int      `json:"users"`
	Missing []string `json:"missing"`
	// Warnings are problems of a copy that was made, such as old copies that could not be removed.
	Warnings []string `json:"warnings"`
	// KeychainFailed says that the copy is good, but the password could not be saved.
	KeychainFailed bool `json:"keychainFailed"`
}

// RestoreRequest names the file of a copy and its password.
type RestoreRequest struct {
	File     string `json:"file"`
	Password string `json:"password"`
}

// RestoreResult has a code when nothing was restored.
type RestoreResult struct {
	Code    string   `json:"code,omitempty"`
	Detail  string   `json:"detail,omitempty"`
	Servers int      `json:"servers"`
	Users   int      `json:"users"`
	Todo    []string `json:"todo"`
	// Previous is the folder with what was here before.
	Previous string `json:"previous,omitempty"`
	// DeliveryHeld says that subscriptions wait until the person compared the list of users.
	DeliveryHeld bool `json:"deliveryHeld"`
}

// Copies makes and restores encrypted copies of one workspace with the worker's own commands.
type Copies struct {
	cfg     Config
	path    string
	account string
	keys    Keychain
	now     func() time.Time
	// gate lets one command run at a time.
	gate chan struct{}

	mu        sync.Mutex // the file, and the value below
	busyUntil time.Time
}

// NewCopies keeps its settings in dir, which must be outside the workspace: a file that Core does
// not know there would stop an import.
func NewCopies(cfg Config, dir string, keys Keychain) *Copies {
	workspace, err := filepath.Abs(cfg.DataDir)
	if err != nil {
		workspace = cfg.DataDir
	}
	sum := sha256.Sum256([]byte(workspace))
	account := hex.EncodeToString(sum[:8])
	return &Copies{
		cfg: cfg, path: filepath.Join(dir, "copies-"+account+".json"), account: account, keys: keys,
		now: time.Now, gate: make(chan struct{}, 1),
	}
}

func (c *Copies) load() copyRecord {
	record := copyRecord{CopySettings: CopySettings{Every: "off", Keep: defaultCopiesKept}}
	raw, err := os.ReadFile(c.path)
	if err != nil || json.Unmarshal(raw, &record) != nil {
		return copyRecord{CopySettings: CopySettings{Every: "off", Keep: defaultCopiesKept}}
	}
	record.CopySettings, _ = checkSettings(record.CopySettings)
	return record
}

func (c *Copies) save(record copyRecord) error {
	raw, err := json.MarshalIndent(record, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(c.path), 0o700); err != nil {
		return err
	}
	temporary := c.path + ".tmp"
	if err := os.WriteFile(temporary, append(raw, '\n'), 0o600); err != nil {
		return err
	}
	return os.Rename(temporary, c.path)
}

// change edits the saved record.
func (c *Copies) change(edit func(*copyRecord)) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	record := c.load()
	edit(&record)
	return c.save(record)
}

func (c *Copies) record() copyRecord {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.load()
}

// period returns the time between automatic copies, or zero when they are off.
func (s CopySettings) period() time.Duration {
	switch s.Every {
	case "daily":
		return 24 * time.Hour
	case "weekly":
		return 7 * 24 * time.Hour
	case "monthly":
		return 30 * 24 * time.Hour
	}
	return 0
}

func checkSettings(s CopySettings) (CopySettings, error) {
	s.Folder = strings.TrimSpace(s.Folder)
	if rest, ok := strings.CutPrefix(s.Folder, "~"); ok && (rest == "" || os.IsPathSeparator(rest[0])) {
		if home, err := os.UserHomeDir(); err == nil {
			s.Folder = filepath.Join(home, rest)
		}
	}
	bad := s.Folder != "" && !filepath.IsAbs(s.Folder)
	if s.period() == 0 {
		bad = bad || s.Every != "off" && s.Every != ""
		s.Every = "off"
	}
	if s.Keep == 0 {
		s.Keep = defaultCopiesKept
	}
	if s.Keep < 1 || s.Keep > maxCopiesKept {
		bad, s.Keep = true, defaultCopiesKept
	}
	if bad {
		return s, errors.New("INVALID_PARAMS")
	}
	return s, nil
}

func checkPassword(password string) string {
	switch {
	case utf8.RuneCountInString(password) < minCopyPassword:
		return "COPY_PASSWORD_SHORT"
	case len(password) > maxCopyPassword || strings.ContainsAny(password, "\r\n\x00"):
		return "COPY_PASSWORD_INVALID"
	}
	return ""
}

func folderReady(folder string) bool {
	info, err := os.Stat(folder)
	return err == nil && info.IsDir()
}

// Keychain reports whether a password can be saved here. The system can ask the person to unlock
// the keychain, so only a page that offers to save the password calls this.
func (c *Copies) Keychain() bool { return c.keys != nil && c.keys.Available() }

// remember saves the password and reads it back: a keychain can fail without an error.
func (c *Copies) remember(password string) bool {
	if c.keys == nil || c.keys.Set(c.account, password) != nil {
		return false
	}
	saved, err := c.keys.Get(c.account)
	return err == nil && saved == password
}

// Status does not touch the keychain.
func (c *Copies) Status(ctx context.Context) (CopyStatus, error) {
	record := c.record()
	status := CopyStatus{
		Settings: record.CopySettings, Remembered: record.Remember, LastFile: record.LastFile, LastFileAt: record.LastAt,
		FolderMissing: record.Folder != "" && !folderReady(record.Folder), Running: len(c.gate) > 0, Failure: record.Failure,
	}
	state, err := readWorkspaceState(ctx, c.cfg.DataDir)
	if err != nil {
		return status, errors.New("COPY_STATUS_UNAVAILABLE")
	}
	if !state.lastCopy.IsZero() {
		status.LastAt = &state.lastCopy
	}
	status.Due, status.DeliveryHeld = state.copyDue(c.now()), state.deliveryHeld
	return status, nil
}

// Configure changes the choices without a copy. Automatic copies need a saved password.
func (c *Copies) Configure(settings CopySettings) error {
	settings, err := checkSettings(settings)
	if err != nil {
		return err
	}
	if settings.period() > 0 && !c.record().Remember {
		return errors.New("COPY_PASSWORD_NEEDED")
	}
	return c.settingsError(c.change(func(record *copyRecord) {
		if record.Folder != settings.Folder {
			record.Failure = nil
		}
		record.CopySettings = settings
		if settings.period() == 0 {
			record.Failure = nil
		}
	}))
}

func (*Copies) settingsError(err error) error {
	if err != nil {
		return errors.New("COPY_SETTINGS_NOT_SAVED")
	}
	return nil
}

// Forget removes the password from the keychain, which also ends automatic copies.
func (c *Copies) Forget() error {
	if c.keys != nil {
		if err := c.keys.Delete(c.account); err != nil && !errors.Is(err, ErrNoSecret) {
			return errors.New("KEYCHAIN_UNAVAILABLE")
		}
	}
	return c.settingsError(c.change(func(record *copyRecord) {
		record.Remember, record.Every, record.Failure = false, "off", nil
	}))
}

// Make writes one copy that the person asked for.
func (c *Copies) Make(ctx context.Context, request CopyRequest) (CopyResult, error) {
	settings, err := checkSettings(request.Settings)
	if err != nil || settings.Folder == "" {
		return CopyResult{}, errors.New("INVALID_PARAMS")
	}
	select {
	case c.gate <- struct{}{}:
		defer func() { <-c.gate }()
	default:
		return CopyResult{Code: "COPY_RUNNING"}, nil
	}
	password, typed := request.Password, request.Password != ""
	if typed {
		if code := checkPassword(password); code != "" {
			return CopyResult{Code: code}, nil
		}
	} else if password, err = c.savedPassword(); err != nil {
		return CopyResult{Code: err.Error()}, nil
	}
	result, err := c.export(ctx, settings, password)
	if err != nil || result.Code != "" {
		return result, err
	}
	remember := !typed
	if typed && request.Remember {
		remember = c.remember(password)
		result.KeychainFailed = !remember
	} else if typed && c.keys != nil && c.record().Remember {
		_ = c.keys.Delete(c.account)
	}
	if !remember {
		settings.Every = "off"
	}
	at := c.now().UTC().Truncate(time.Second)
	err = c.change(func(record *copyRecord) {
		*record = copyRecord{CopySettings: settings, Remember: remember, LastFile: result.File, LastAt: &at}
	})
	return result, c.settingsError(err)
}

// savedPassword returns the code of the reason as the error.
func (c *Copies) savedPassword() (string, error) {
	if !c.record().Remember || c.keys == nil {
		return "", errors.New("COPY_PASSWORD_NEEDED")
	}
	password, err := c.keys.Get(c.account)
	switch {
	case errors.Is(err, ErrNoSecret) || err == nil && checkPassword(password) != "":
		return "", errors.New("COPY_PASSWORD_NEEDED")
	case err != nil:
		return "", errors.New("KEYCHAIN_UNAVAILABLE")
	}
	return password, nil
}

// export runs `workspace export`. The caller holds the gate.
func (c *Copies) export(ctx context.Context, settings CopySettings, password string) (CopyResult, error) {
	if !folderReady(settings.Folder) {
		return CopyResult{Code: "COPY_FOLDER_MISSING"}, nil
	}
	ctx, cancel := context.WithTimeout(ctx, copyTimeout)
	defer cancel()
	out, err := runCommand(ctx, c.cfg, password+"\n", "workspace", "export", "--password-file", "-",
		"--keep", strconv.Itoa(settings.Keep), "--with-ssh-keys="+strconv.FormatBool(settings.WithKeys), "--", settings.Folder)
	var failure *CommandError
	if errors.As(err, &failure) {
		// The drive can go away while the copy is written.
		if failure.Code == "COMMAND_FAILED" && !folderReady(settings.Folder) {
			failure.Code = "COPY_FOLDER_MISSING"
		}
		return CopyResult{Code: failure.Code, Detail: failure.Detail}, nil
	}
	if err != nil {
		return CopyResult{}, err
	}
	return readExport(out)
}

var (
	savedLine    = regexp.MustCompile(`(?m)^Saved (\d+) servers? and (\d+) users? to (.+) \(([^()]+)\)\. The file was read back and checked\.$`)
	restoredLine = regexp.MustCompile(`(?m)^Restored (\d+) servers? and (\d+) users? to .+\.$`)
	previousLine = regexp.MustCompile(`(?m)^(?:The previous workspace is now (.+)\. Delete it when|The folder was there without servers and users\. Its files are now in (.+)\.$)`)
)

func readExport(out string) (CopyResult, error) {
	match := savedLine.FindStringSubmatch(out)
	if match == nil {
		return CopyResult{}, errors.New("COPY_RESULT_UNKNOWN")
	}
	result := CopyResult{File: match[3], Size: match[4], Missing: listAfter(out, "Not in the file:"), Warnings: []string{}}
	result.Servers, _ = strconv.Atoi(match[1])
	result.Users, _ = strconv.Atoi(match[2])
	for line := range strings.Lines(out) {
		if text, ok := strings.CutPrefix(line, "Warning: "); ok {
			result.Warnings = append(result.Warnings, strings.TrimSpace(text))
		}
	}
	return result, nil
}

// listAfter returns the lines with a dash below a heading.
func listAfter(out, heading string) []string {
	items := []string{}
	_, rest, found := strings.Cut(out, heading+"\n")
	if !found {
		return items
	}
	for line := range strings.Lines(rest) {
		text, ok := strings.CutPrefix(line, "  - ")
		if !ok {
			break
		}
		items = append(items, strings.TrimSpace(text))
	}
	return items
}

// Wait returns when no copy is written, or after a while. A copy holds the lock of the workspace,
// so an operation that starts meanwhile would fail.
func (c *Copies) Wait(ctx context.Context, limit time.Duration) {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	select {
	case c.gate <- struct{}{}:
		<-c.gate
	case <-ctx.Done():
	}
}

// Watch makes automatic copies until ctx ends. busy reports work that a copy must not disturb.
func (c *Copies) Watch(ctx context.Context, busy func(context.Context) bool) {
	timer := time.NewTimer(copyCheckEvery)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			c.automatic(ctx, busy)
			timer.Reset(copyCheckEvery)
		}
	}
}

// automatic makes a copy when one is due. A missing folder costs one look at the disk each time
// and nothing else; the copy is made when the folder is back. Other failures wait for hours.
func (c *Copies) automatic(ctx context.Context, busy func(context.Context) bool) {
	c.mu.Lock()
	record, busyUntil := c.load(), c.busyUntil
	c.mu.Unlock()
	now := c.now()
	if record.period() == 0 || !record.Remember || record.Folder == "" || now.Before(busyUntil) {
		return
	}
	missing := !folderReady(record.Folder)
	if last := record.Failure; last != nil {
		if last.Code == "COPY_FOLDER_MISSING" && missing {
			return
		}
		if last.Code != "COPY_FOLDER_MISSING" && now.Sub(last.At) < copyRetryAfter && now.After(last.At.Add(-time.Minute)) {
			return
		}
	}
	state, err := readWorkspaceState(ctx, c.cfg.DataDir)
	if err != nil || state.empty() || now.Sub(state.lastCopy) < record.period() {
		return
	}
	if busy != nil && busy(ctx) {
		return
	}
	select {
	case c.gate <- struct{}{}:
		defer func() { <-c.gate }()
	default:
		return
	}
	result := CopyResult{}
	if missing {
		result.Code = "COPY_FOLDER_MISSING"
	} else if password, err := c.savedPassword(); err != nil {
		result.Code = err.Error()
	} else if result, err = c.export(ctx, record.CopySettings, password); err != nil {
		result = CopyResult{Code: err.Error()}
	}
	if ctx.Err() != nil {
		return
	}
	if slices.Contains([]string{"WORKSPACE_BUSY", "STALE_PLAN"}, result.Code) {
		c.mu.Lock()
		c.busyUntil = now.Add(copyBusyRetry)
		c.mu.Unlock()
		return
	}
	at := c.now().UTC().Truncate(time.Second)
	_ = c.change(func(record *copyRecord) {
		if result.Code != "" {
			record.Failure = &CopyFailure{Code: result.Code, Detail: result.Detail, At: at}
			return
		}
		record.Failure, record.LastFile, record.LastAt = nil, result.File, &at
	})
}

// Restore imports a copy. The caller has stopped the worker and starts it again afterwards. A
// workspace with servers or users is never replaced here.
func (c *Copies) Restore(ctx context.Context, request RestoreRequest) (RestoreResult, error) {
	settings, err := checkSettings(CopySettings{Folder: request.File})
	file := settings.Folder
	if err != nil || file == "" {
		return RestoreResult{}, errors.New("INVALID_PARAMS")
	}
	if request.Password == "" || len(request.Password) > maxCopyPassword || strings.ContainsAny(request.Password, "\r\n\x00") {
		return RestoreResult{Code: "COPY_PASSWORD_WRONG"}, nil
	}
	if info, err := os.Stat(file); errors.Is(err, fs.ErrNotExist) || err == nil && !info.Mode().IsRegular() {
		return RestoreResult{Code: "COPY_FILE_MISSING"}, nil
	}
	select {
	case c.gate <- struct{}{}:
		defer func() { <-c.gate }()
	case <-ctx.Done():
		return RestoreResult{Code: "COPY_RUNNING"}, nil
	}
	state, err := readWorkspaceState(ctx, c.cfg.DataDir)
	if err != nil {
		return RestoreResult{Code: "WORKSPACE_UNREADABLE"}, nil
	}
	if !state.empty() {
		return RestoreResult{Code: "WORKSPACE_NOT_EMPTY"}, nil
	}
	args := []string{"workspace", "import", "--password-file", "-"}
	if state.exists {
		// The worker made this database at its first start. Core keeps it under another name.
		args = append(args, "--replace")
	}
	ctx, cancel := context.WithTimeout(ctx, copyTimeout)
	defer cancel()
	out, err := runCommand(ctx, c.cfg, request.Password+"\n", append(args, "--", file)...)
	var failure *CommandError
	if errors.As(err, &failure) {
		return RestoreResult{Code: failure.Code, Detail: failure.Detail}, nil
	}
	if err != nil {
		return RestoreResult{}, err
	}
	result := RestoreResult{Todo: listAfter(out, "To do before you manage the servers:")}
	if match := restoredLine.FindStringSubmatch(out); match != nil {
		result.Servers, _ = strconv.Atoi(match[1])
		result.Users, _ = strconv.Atoi(match[2])
	}
	if match := previousLine.FindStringSubmatch(out); match != nil {
		result.Previous = match[1] + match[2]
	}
	if state, err := readWorkspaceState(ctx, c.cfg.DataDir); err == nil {
		result.DeliveryHeld = state.deliveryHeld
	}
	return result, nil
}
