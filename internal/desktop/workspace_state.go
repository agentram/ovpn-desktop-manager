package desktop

import (
	"context"
	"database/sql"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite" // the driver of the workspace database

	"xraykeeper/internal/util"
)

// The rule of the doctor in Core: a new copy after 30 days, and a week for the first one.
const (
	copyDueAfter   = 30 * 24 * time.Hour
	firstCopyAfter = 7 * 24 * time.Hour
)

// workspaceState is what the worker does not report: when the last copy was made and whether
// subscriptions wait after an import. When `workspace.summary` has these values, this file can go.
type workspaceState struct {
	exists         bool
	servers, users int
	oldestServer   time.Time
	lastCopy       time.Time
	deliveryHeld   bool
}

// readWorkspaceState opens the database read-only and reads no keys and no names.
func readWorkspaceState(ctx context.Context, dataDir string) (workspaceState, error) {
	var state workspaceState
	path, err := filepath.Abs(filepath.Join(dataDir, "xraykeeper.db"))
	if err != nil {
		return state, err
	}
	if _, err := os.Stat(path); errors.Is(err, fs.ErrNotExist) {
		return state, nil
	} else if err != nil {
		return state, err
	}
	state.exists = true
	address := util.FileURL(path)
	query := address.Query()
	query.Set("mode", "ro")
	query.Add("_pragma", "busy_timeout(2000)")
	query.Add("_pragma", "query_only(1)")
	address.RawQuery = query.Encode()
	db, err := sql.Open("sqlite", address.String())
	if err != nil {
		return state, err
	}
	defer db.Close()
	var oldest, last, held string
	err = db.QueryRowContext(ctx, `SELECT
		(SELECT COUNT(*) FROM servers),
		(SELECT COUNT(*) FROM users),
		COALESCE((SELECT MIN(created_at) FROM servers), ''),
		COALESCE((SELECT value FROM workspace_meta WHERE key='last_copy_at'), ''),
		COALESCE((SELECT value FROM workspace_meta WHERE key='delivery_held_since'), '')`).
		Scan(&state.servers, &state.users, &oldest, &last, &held)
	if err != nil {
		return state, err
	}
	state.oldestServer, _ = time.Parse(time.RFC3339, oldest)
	state.lastCopy, _ = time.Parse(time.RFC3339, last)
	state.deliveryHeld = held != ""
	return state, nil
}

func (s workspaceState) empty() bool { return s.servers == 0 && s.users == 0 }

// copyDue follows the doctor of Core.
func (s workspaceState) copyDue(now time.Time) bool {
	if !s.lastCopy.IsZero() {
		return now.Sub(s.lastCopy) > copyDueAfter
	}
	return s.servers > 0 && now.Sub(s.oldestServer) > firstCopyAfter
}
