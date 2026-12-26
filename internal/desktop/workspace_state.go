package desktop

import (
	"context"
	"database/sql"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"time"

	_ "modernc.org/sqlite" // the driver of the workspace database

	"xraykeeper/internal/util"
)

// The rule of the doctor in Core: a new copy after 30 days, and a week for the first one.
const (
	copyDueAfter   = 30 * 24 * time.Hour
	firstCopyAfter = 7 * 24 * time.Hour
	// clockSkew is how far in the future a time may be before it counts as wrong.
	clockSkew = time.Hour
)

// workspaceState is what the worker does not report: when the last copy was made and whether
// subscriptions wait after an import. When `workspace.summary` has these values, this file can go.
type workspaceState struct {
	exists         bool
	servers, users int
	oldestServer   time.Time
	lastCopy       time.Time
	deliveryHeld   bool
	// delivery are the names of the servers that give the subscriptions to people.
	delivery []string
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
	var oldest string
	err = db.QueryRowContext(ctx, `SELECT
		(SELECT COUNT(*) FROM servers),
		(SELECT COUNT(*) FROM users),
		COALESCE((SELECT MIN(created_at) FROM servers), '')`).
		Scan(&state.servers, &state.users, &oldest)
	if err != nil {
		return state, err
	}
	state.oldestServer, _ = time.Parse(time.RFC3339, oldest)
	// An older worker made the workspace without these tables: then there was no copy and no import.
	meta, err := column(ctx, db, `SELECT name FROM sqlite_master WHERE type='table' AND name IN ('workspace_meta', 'delivery_hosts')`)
	if err != nil {
		return state, err
	}
	if slices.Contains(meta, "workspace_meta") {
		var last, held string
		err = db.QueryRowContext(ctx, `SELECT
			COALESCE((SELECT value FROM workspace_meta WHERE key='last_copy_at'), ''),
			COALESCE((SELECT value FROM workspace_meta WHERE key='delivery_held_since'), '')`).Scan(&last, &held)
		if err != nil {
			return state, err
		}
		state.lastCopy, _ = time.Parse(time.RFC3339, last)
		state.deliveryHeld = held != ""
	}
	if slices.Contains(meta, "delivery_hosts") {
		state.delivery, err = column(ctx, db, `SELECT name FROM servers WHERE id IN (SELECT server_id FROM delivery_hosts)`)
	}
	return state, err
}

func column(ctx context.Context, db *sql.DB, query string) ([]string, error) {
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var values []string
	for rows.Next() {
		var value string
		if err := rows.Scan(&value); err != nil {
			return nil, err
		}
		values = append(values, value)
	}
	return values, rows.Err()
}

func (s workspaceState) empty() bool { return s.servers == 0 && s.users == 0 }

// inFuture reports a time that a wrong clock wrote. It says nothing about the age of a copy.
func inFuture(at, now time.Time) bool { return at.After(now.Add(clockSkew)) }

// copyDue follows the doctor of Core.
func (s workspaceState) copyDue(now time.Time) bool {
	if inFuture(s.lastCopy, now) {
		return !s.empty()
	}
	if !s.lastCopy.IsZero() {
		return now.Sub(s.lastCopy) > copyDueAfter
	}
	return s.servers > 0 && now.Sub(s.oldestServer) > firstCopyAfter
}
