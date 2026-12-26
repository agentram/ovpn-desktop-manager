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

	"xraykeeper/internal/observation"
)

const (
	// The same limits as in Core, so a bad password is found before anything starts.
	minCopyPassword = 12
	maxCopyPassword = 1024

	defaultCopiesKept = 10
	maxCopiesKept     = 100

	copyTimeout = 15 * time.Minute
	// RestoreLimit ends an import that hangs. Until then nothing may stop it, also not the end of Desk.
	RestoreLimit = copyTimeout
	// copyCheckEvery is how often Desk looks whether an automatic copy is due.
	copyCheckEvery = time.Minute
	// copyRetryAfter is the pause after an automatic copy that failed, and copyBusyRetry the one
	// after a copy that had to wait for another change.
	copyRetryAfter = 6 * time.Hour
	copyBusyRetry  = 10 * time.Minute

	// keychainLimit is how long the system may ask the person to unlock the keychain.
	keychainLimit = time.Minute
	// partialAge is when an unfinished file in the folder is certainly left from a copy that was killed.
	partialAge = 24 * time.Hour
)

// ErrNoSecret says that the keychain works and has no such password.
var ErrNoSecret = errors.New("no saved password")

var (
	errRestoring = errors.New("RESTORE_RUNNING")
	// errUnreadableSettings is a file of settings that is there and cannot be used.
	errUnreadableSettings = errors.New("COPY_SETTINGS_UNREADABLE")
)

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
	Remember bool `json:"remember"`
	// OldPassword says that a password which nobody uses could not be removed from the keychain.
	OldPassword bool `json:"oldPassword,omitempty"`
	// NewFolder says that the folder was changed and has no copy yet.
	NewFolder bool         `json:"newFolder,omitempty"`
	LastFile  string       `json:"lastFile,omitempty"`
	LastAt    *time.Time   `json:"lastAt,omitempty"`
	Failure   *CopyFailure `json:"failure,omitempty"`
}

// CopyStatus is everything that the page shows about copies.
type CopyStatus struct {
	Settings CopySettings `json:"settings"`
	// Remembered says that the password is in the keychain.
	Remembered bool `json:"remembered"`
	// OldPassword says that a password which nobody uses is still in the keychain.
	OldPassword bool `json:"oldPassword"`
	// SettingsUnreadable says that the choices were lost, so there are no automatic copies.
	SettingsUnreadable bool `json:"settingsUnreadable"`
	// FolderMissing is a chosen folder that is not there now, such as a drive that is not connected.
	FolderMissing bool `json:"folderMissing"`
	Running       bool `json:"running"`
	// Restoring says that a copy is put in the place of the workspace now, so the rest is not known.
	Restoring bool `json:"restoring"`
	// LastAt is the last copy by anybody, also from the terminal. LastFile is the last file of Desk.
	LastAt     *time.Time `json:"lastAt,omitempty"`
	LastFile   string     `json:"lastFile,omitempty"`
	LastFileAt *time.Time `json:"lastFileAt,omitempty"`
	// LastUnknown says that there was a copy, and a wrong clock wrote its time.
	LastUnknown bool `json:"lastUnknown"`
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
	// OldPassword says that the password from before is still in the keychain.
	OldPassword bool `json:"oldPassword"`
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
	// keyLimit is keychainLimit, shorter in tests.
	keyLimit time.Duration
	// gate lets one command run at a time.
	gate chan struct{}
	// place is held by a restore, which renames the folder of the workspace: Windows refuses that
	// while the database is open.
	place sync.RWMutex

	mu        sync.Mutex // the file, and the values below
	busyUntil time.Time
	// unsaved is the outcome of an automatic copy that could not be written to the file.
	unsaved *copyRecord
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
		now: time.Now, keyLimit: keychainLimit, gate: make(chan struct{}, 1),
	}
}

// load returns the defaults together with errUnreadableSettings. The caller holds mu.
func (c *Copies) load() (copyRecord, error) {
	defaults := copyRecord{CopySettings: CopySettings{Every: "off", Keep: defaultCopiesKept}}
	record := defaults
	raw, err := os.ReadFile(c.path)
	if errors.Is(err, fs.ErrNotExist) {
		return defaults, nil
	}
	if err != nil || json.Unmarshal(raw, &record) != nil {
		return defaults, errUnreadableSettings
	}
	if record.CopySettings, err = checkSettings(record.CopySettings); err != nil {
		return defaults, errUnreadableSettings
	}
	if c.unsaved != nil && c.unsaved.Folder == record.Folder {
		record.Failure, record.NewFolder = c.unsaved.Failure, c.unsaved.NewFolder
		record.LastFile, record.LastAt = c.unsaved.LastFile, c.unsaved.LastAt
	}
	return record, nil
}

// save never leaves a half of a file: another Desk can read or write the same one. With aside the
// present file gets that name, but only when the new one is complete.
func (c *Copies) save(record copyRecord, aside string) error {
	raw, err := json.MarshalIndent(record, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(c.path), 0o700); err != nil {
		return err
	}
	temporary, err := os.CreateTemp(filepath.Dir(c.path), filepath.Base(c.path)+".*.tmp")
	if err != nil {
		return err
	}
	_, err = temporary.Write(append(raw, '\n'))
	err = errors.Join(err, temporary.Close())
	if err == nil && aside != "" {
		err = os.Rename(c.path, aside)
	}
	if err == nil {
		if err = os.Rename(temporary.Name(), c.path); err != nil && aside != "" {
			_ = os.Rename(aside, c.path)
		}
	}
	if err != nil {
		_ = os.Remove(temporary.Name())
		return err
	}
	c.unsaved = nil
	return nil
}

// change saves a choice of the person. Settings that cannot be read stay next to the new ones.
func (c *Copies) change(edit func(*copyRecord)) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	record, err := c.load()
	aside := ""
	if err != nil {
		aside = c.path + ".unreadable"
	}
	edit(&record)
	return c.save(record, aside)
}

// note saves what an automatic copy did. It never replaces settings that cannot be read, and an
// outcome that cannot be written stays in memory: without it the next copy would start in a minute.
func (c *Copies) note(edit func(*copyRecord)) {
	c.mu.Lock()
	defer c.mu.Unlock()
	record, err := c.load()
	if err != nil {
		return
	}
	edit(&record)
	if c.save(record, "") != nil {
		c.unsaved = &record
	}
}

func (c *Copies) record() (copyRecord, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.load()
}

// state reads the workspace, except while a restore replaces it.
func (c *Copies) state(ctx context.Context) (workspaceState, error) {
	if !c.place.TryRLock() {
		return workspaceState{}, errRestoring
	}
	defer c.place.RUnlock()
	return readWorkspaceState(ctx, c.cfg.DataDir)
}

// withDesk adds what only Desk knows: the workspace can fail to note a good copy.
func (r copyRecord) withDesk(state workspaceState, now time.Time) workspaceState {
	if r.LastAt != nil && !inFuture(*r.LastAt, now) && (r.LastAt.After(state.lastCopy) || inFuture(state.lastCopy, now)) {
		state.lastCopy = *r.LastAt
	}
	return state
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
func (c *Copies) Keychain() bool {
	if c.keys == nil {
		return false
	}
	available, err := limited(c.keyLimit, func() (bool, error) { return c.keys.Available(), nil })
	return err == nil && available
}

// limited gives up on a keychain that does not answer, for example because nobody sees its question.
func limited[T any](limit time.Duration, work func() (T, error)) (T, error) {
	type answer struct {
		value T
		err   error
	}
	done := make(chan answer, 1)
	go func() {
		value, err := work()
		done <- answer{value, err}
	}()
	select {
	case got := <-done:
		return got.value, got.err
	case <-time.After(limit):
		var none T
		return none, errors.New("the keychain did not answer")
	}
}

// remember saves the password and reads it back: a keychain can fail without an error.
func (c *Copies) remember(password string) bool {
	if c.keys == nil {
		return false
	}
	saved, err := limited(c.keyLimit, func() (string, error) {
		if err := c.keys.Set(c.account, password); err != nil {
			return "", err
		}
		return c.keys.Get(c.account)
	})
	return err == nil && saved == password
}

// removePassword reports whether the keychain has no password now.
func (c *Copies) removePassword() bool {
	if c.keys == nil {
		return true
	}
	_, err := limited(c.keyLimit, func() (struct{}, error) { return struct{}{}, c.keys.Delete(c.account) })
	return err == nil || errors.Is(err, ErrNoSecret)
}

// Status does not touch the keychain.
func (c *Copies) Status(ctx context.Context) (CopyStatus, error) {
	record, unreadable := c.record()
	status := CopyStatus{
		Settings: record.CopySettings, Remembered: record.Remember, OldPassword: record.OldPassword, SettingsUnreadable: unreadable != nil,
		LastFile: record.LastFile, LastFileAt: record.LastAt,
		FolderMissing: record.Folder != "" && !folderReady(record.Folder), Running: len(c.gate) > 0, Failure: record.Failure,
	}
	state, err := c.state(ctx)
	if errors.Is(err, errRestoring) {
		status.Restoring = true
		return status, nil
	}
	if err != nil {
		return status, errors.New("COPY_STATUS_UNAVAILABLE")
	}
	now := c.now()
	state = record.withDesk(state, now)
	if status.LastUnknown = inFuture(state.lastCopy, now); !status.LastUnknown && !state.lastCopy.IsZero() {
		status.LastAt = &state.lastCopy
		// A copy from the terminal is newer than the failure.
		if status.Failure != nil && status.Failure.At.Before(state.lastCopy) {
			status.Failure = nil
		}
	}
	status.Due, status.DeliveryHeld = state.copyDue(now), state.deliveryHeld
	return status, nil
}

// Configure changes the choices without a copy. Automatic copies need a saved password.
func (c *Copies) Configure(settings CopySettings) error {
	settings, err := checkSettings(settings)
	if err != nil {
		return err
	}
	if record, _ := c.record(); settings.period() > 0 && !record.Remember {
		return errors.New("COPY_PASSWORD_NEEDED")
	}
	return c.settingsError(c.change(func(record *copyRecord) {
		if record.Folder != settings.Folder {
			record.Failure, record.NewFolder = nil, true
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
	if !c.removePassword() {
		return errors.New("KEYCHAIN_UNAVAILABLE")
	}
	return c.settingsError(c.change(func(record *copyRecord) {
		record.Remember, record.OldPassword, record.Every, record.Failure = false, false, "off", nil
	}))
}

// begin takes the right to make a copy, here and against another Desk with the same workspace. The
// caller must not wait for the person after it: operations wait for the end of a copy.
func (c *Copies) begin() (end func(), ok bool) {
	select {
	case c.gate <- struct{}{}:
	default:
		return nil, false
	}
	unlock, err := observation.Lock(strings.TrimSuffix(c.path, ".json"))
	if errors.Is(err, observation.ErrLocked) {
		<-c.gate
		return nil, false
	}
	return func() {
		if err == nil {
			unlock()
		}
		<-c.gate
	}, true
}

// Make writes one copy that the person asked for.
func (c *Copies) Make(ctx context.Context, request CopyRequest) (CopyResult, error) {
	settings, err := checkSettings(request.Settings)
	if err != nil || settings.Folder == "" {
		return CopyResult{}, errors.New("INVALID_PARAMS")
	}
	if len(c.gate) > 0 {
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
	end, ok := c.begin()
	if !ok {
		return CopyResult{Code: "COPY_RUNNING"}, nil
	}
	result, err := c.export(ctx, settings, password)
	end()
	if err != nil || result.Code != "" {
		return result, err
	}
	before, _ := c.record()
	remember := !typed
	if typed && request.Remember {
		remember = c.remember(password)
		result.KeychainFailed = !remember
	}
	// Automatic copies with the password from before would surprise.
	if !remember && (before.Remember || before.OldPassword) {
		result.OldPassword = !c.removePassword()
	}
	if !remember {
		settings.Every = "off"
	}
	at := c.now().UTC().Truncate(time.Second)
	err = c.change(func(record *copyRecord) {
		*record = copyRecord{CopySettings: settings, Remember: remember, OldPassword: result.OldPassword, LastFile: result.File, LastAt: &at}
	})
	return result, c.settingsError(err)
}

// savedPassword returns the code of the reason as the error.
func (c *Copies) savedPassword() (string, error) {
	if record, _ := c.record(); !record.Remember || c.keys == nil {
		return "", errors.New("COPY_PASSWORD_NEEDED")
	}
	password, err := limited(c.keyLimit, func() (string, error) { return c.keys.Get(c.account) })
	switch {
	case errors.Is(err, ErrNoSecret) || err == nil && checkPassword(password) != "":
		return "", errors.New("COPY_PASSWORD_NEEDED")
	case err != nil:
		return "", errors.New("KEYCHAIN_UNAVAILABLE")
	}
	return password, nil
}

// removePartial deletes what a killed copy left in the folder.
func (c *Copies) removePartial(folder string) {
	files, _ := os.ReadDir(folder)
	for _, file := range files {
		if name := file.Name(); !strings.HasPrefix(name, ".xraykeeper-copy-") || !strings.HasSuffix(name, ".partial") {
			continue
		}
		if info, err := file.Info(); err == nil && info.Mode().IsRegular() && c.now().Sub(info.ModTime()) > partialAge {
			_ = os.Remove(filepath.Join(folder, file.Name()))
		}
	}
}

// export runs `workspace export`. The caller holds the gate.
func (c *Copies) export(ctx context.Context, settings CopySettings, password string) (CopyResult, error) {
	if !folderReady(settings.Folder) {
		return CopyResult{Code: "COPY_FOLDER_MISSING"}, nil
	}
	c.removePartial(settings.Folder)
	ctx, cancel := context.WithTimeout(ctx, copyTimeout)
	defer cancel()
	// Without a line feed: Core counts it in the longest password.
	out, err := runCommand(ctx, c.cfg, password, "workspace", "export", "--password-file", "-",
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
// so an operation that starts meanwhile would fail. It reports whether the work has ended.
func (c *Copies) Wait(ctx context.Context, limit time.Duration) bool {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	select {
	case c.gate <- struct{}{}:
		<-c.gate
		return true
	case <-ctx.Done():
		return false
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
	record, unreadable := c.load()
	busyUntil := c.busyUntil
	c.mu.Unlock()
	now := c.now()
	if unreadable != nil || record.period() == 0 || !record.Remember || record.Folder == "" || now.Before(busyUntil) {
		return
	}
	due := func(record copyRecord) bool {
		state, err := c.state(ctx)
		if err != nil || state.empty() {
			return false
		}
		last := record.withDesk(state, now).lastCopy
		return record.NewFolder || inFuture(last, now) || now.Sub(last) >= record.period()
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
	if !due(record) || busy != nil && busy(ctx) {
		return
	}
	result := CopyResult{}
	if missing {
		result.Code = "COPY_FOLDER_MISSING"
	} else if password, err := c.savedPassword(); err != nil {
		result.Code = err.Error()
	} else {
		end, ok := c.begin()
		if !ok {
			return
		}
		defer end()
		// Another Desk can have made this copy a moment ago, and the person can have changed the choices.
		if latest, err := c.record(); err != nil || latest.CopySettings != record.CopySettings || !due(latest) {
			return
		}
		if result, err = c.export(ctx, record.CopySettings, password); err != nil {
			result = CopyResult{Code: err.Error()}
		}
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
	c.note(func(saved *copyRecord) {
		if result.Code == "" {
			saved.LastFile, saved.LastAt = result.File, &at
		}
		// The person can have switched the copies off or chosen another folder meanwhile.
		if !saved.Remember || saved.period() == 0 || saved.Folder != record.Folder {
			return
		}
		if result.Code != "" {
			saved.Failure = &CopyFailure{Code: result.Code, Detail: result.Detail, At: at}
			return
		}
		saved.Failure, saved.NewFolder = nil, false
	})
}

// Restore imports a copy. The caller has stopped the worker and starts it again afterwards. A
// workspace with servers or users is never replaced here. When ctx ends, a restore that has begun
// goes on: half of one would leave the person without a workspace.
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
	}
	if ctx.Err() != nil {
		return RestoreResult{Code: "INTERRUPTED"}, nil
	}
	// Waits for a reader and keeps new ones out until the end.
	c.place.Lock()
	defer c.place.Unlock()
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
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), RestoreLimit)
	defer cancel()
	out, err := runCommand(ctx, c.cfg, request.Password, append(args, "--", file)...)
	var failure *CommandError
	if errors.As(err, &failure) {
		return RestoreResult{Code: failure.Code, Detail: failure.Detail}, nil
	}
	if err != nil {
		return RestoreResult{}, err
	}
	// What Desk knew about copies was about the workspace from before.
	c.note(func(record *copyRecord) { record.LastFile, record.LastAt, record.Failure = "", nil, nil })
	match := restoredLine.FindStringSubmatch(out)
	if match == nil {
		return RestoreResult{Code: "RESTORE_RESULT_UNKNOWN", Detail: strings.TrimSpace(out)}, nil
	}
	result := RestoreResult{Todo: listAfter(out, "To do before you manage the servers:")}
	result.Servers, _ = strconv.Atoi(match[1])
	result.Users, _ = strconv.Atoi(match[2])
	if match := previousLine.FindStringSubmatch(out); match != nil {
		result.Previous = match[1] + match[2]
	}
	state, err = readWorkspaceState(ctx, c.cfg.DataDir)
	result.DeliveryHeld = err != nil || state.deliveryHeld
	return result, nil
}
