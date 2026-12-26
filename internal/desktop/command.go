package desktop

import (
	"bytes"
	"context"
	"errors"
	"os/exec"
	"strings"
	"time"
)

const (
	// commandGrace is how long a stopped command may take to remove its temporary files.
	commandGrace     = 10 * time.Second
	maxCommandOutput = 256 << 10
)

// CommandError is the failure of a terminal command of the worker. Its message is the code, as in
// every other answer to the page. Detail is the explanation of the command, for the person.
type CommandError struct{ Code, Detail string }

func (e *CommandError) Error() string { return e.Code }

// runCommand runs one terminal command of the verified worker and returns what it printed. The
// input is written to the standard input only. A password must come this way: arguments are visible
// to other programs of the computer.
func runCommand(ctx context.Context, cfg Config, input string, args ...string) (string, error) {
	if err := verifyWorker(cfg); err != nil {
		return "", err
	}
	args = append([]string{"--data-dir", cfg.DataDir}, args...)
	cmd := exec.CommandContext(ctx, cfg.Path, args...) // #nosec G204 -- absolute bundled executable verified against the host's embedded digest.
	var stdout, stderr limitedBuffer
	cmd.Stdin, cmd.Stdout, cmd.Stderr = strings.NewReader(input), &stdout, &stderr
	prepareOwnedProcess(cmd)
	cmd.Cancel = func() error { return interruptProcess(cmd) }
	cmd.WaitDelay = commandGrace
	if err := cmd.Start(); err != nil {
		return "", errWorker
	}
	terminate, err := ownProcess(cmd)
	if err != nil {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		return "", errWorker
	}
	err = cmd.Wait()
	terminate()
	switch {
	case err == nil:
		return stdout.String(), nil
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return "", &CommandError{Code: "COMMAND_TIMEOUT"}
	case ctx.Err() != nil:
		return "", &CommandError{Code: "INTERRUPTED"}
	}
	return "", commandFailure(stderr.String())
}

// commandFailure reads what the command line prints for an error: "Error: ...", and for the known
// ones also "Next: ..." with commands of the terminal, and "Code: ...".
func commandFailure(stderr string) *CommandError {
	failure := &CommandError{Code: "COMMAND_FAILED"}
	_, text, found := strings.Cut("\n"+stderr, "\nError: ")
	if !found {
		return failure
	}
	text, rest, _ := strings.Cut(text, "\nNext: ")
	if _, code, ok := strings.Cut(rest, "\nCode: "); ok {
		failure.Code = strings.TrimSpace(code)
	}
	text, _, _ = strings.Cut(text, "\nHelp: ")
	failure.Detail = strings.TrimSpace(text)
	return failure
}

// limitedBuffer keeps the start of an output and drops the rest.
type limitedBuffer struct{ bytes.Buffer }

func (b *limitedBuffer) Write(p []byte) (int, error) {
	if room := maxCommandOutput - b.Len(); room > 0 {
		b.Buffer.Write(p[:min(room, len(p))])
	}
	return len(p), nil
}
