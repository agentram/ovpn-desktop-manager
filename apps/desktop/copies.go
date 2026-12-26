package main

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"xraykeeper/internal/desktop"
)

const (
	// copyStartLimit is how long an operation waits for a copy that is being written.
	copyStartLimit = 20 * time.Second
	// copyStopLimit leaves a stopped copy time to remove its temporary files.
	copyStopLimit = 12 * time.Second
	// restoreStopLimit is how long Desk waits at its end for a restore, which must not stop halfway:
	// longer than the import itself can take.
	restoreStopLimit = desktop.RestoreLimit + copyStopLimit

	// restoreRunningEvent tells the page that Desk does not close now.
	restoreRunningEvent = "desk:restore-running"
)

// mayClose is asked before a window closes and before Desk quits.
func (s *DeskService) mayClose() bool {
	if !s.restoring.Load() {
		return true
	}
	if app := application.Get(); app != nil {
		go app.Event.Emit(restoreRunningEvent)
	}
	return false
}

func (s *DeskService) CopyStatus(ctx context.Context) (desktop.CopyStatus, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return s.copies.Status(ctx)
}

// CopyKeychain reports whether this computer can save the password of the copies.
func (s *DeskService) CopyKeychain() (bool, error) { return s.copies.Keychain(), nil }

func (s *DeskService) CopyConfigure(settings desktop.CopySettings) error {
	return s.copies.Configure(settings)
}

// CopyMake does not end with the page that asked for it, only with Desk.
func (s *DeskService) CopyMake(request desktop.CopyRequest) (desktop.CopyResult, error) {
	return s.copies.Make(s.copyCtx, request)
}

func (s *DeskService) CopyForget() error { return s.copies.Forget() }

// CopyChooseFolder and CopyChooseFile return an empty path when the person closes the window.
func (s *DeskService) CopyChooseFolder(title string) (string, error) {
	return chooseFile(func(dialog *application.OpenFileDialogStruct) {
		dialog.CanChooseDirectories(true).CanChooseFiles(false).CanCreateDirectories(true).SetTitle(title)
	})
}

func (s *DeskService) CopyChooseFile(title string) (string, error) {
	return chooseFile(func(dialog *application.OpenFileDialogStruct) {
		dialog.CanChooseFiles(true).SetTitle(title).AddFilter("XrayKeeper (*.xkcopy)", "*.xkcopy")
	})
}

func chooseFile(prepare func(*application.OpenFileDialogStruct)) (string, error) {
	app := application.Get()
	if app == nil {
		return "", errors.New("FILE_DIALOG_UNAVAILABLE")
	}
	dialog := app.Dialog.OpenFile()
	prepare(dialog)
	if window := app.Window.Current(); window != nil {
		dialog.AttachToWindow(window)
	}
	path, err := dialog.PromptForSingleSelection()
	if err != nil {
		// Windows reports a closed window as an error of an internal package.
		if strings.Contains(err.Error(), "cancelled by user") {
			return "", nil
		}
		return "", errors.New("FILE_DIALOG_UNAVAILABLE")
	}
	return path, nil
}

// working reports an operation that runs now.
func (s *DeskService) working(ctx context.Context) bool {
	s.mu.Lock()
	worker := s.worker
	s.mu.Unlock()
	return worker != nil && worker.Alive() && runsOperation(ctx, worker)
}

func runsOperation(ctx context.Context, worker *desktop.Worker) bool {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	jobs, err := worker.OperationList(ctx)
	if err != nil {
		return true
	}
	for _, job := range jobs {
		if job.State == "queued" || job.State == "running" {
			return true
		}
	}
	return false
}

// WorkspaceRestore puts a copy in the place of a workspace without servers and users. The import
// needs the workspace for itself, so the worker stops for it. The lock keeps other calls from
// starting it too early, and it starts again whatever happens.
func (s *DeskService) WorkspaceRestore(request desktop.RestoreRequest) (desktop.RestoreResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	worker, err := s.startWorker()
	if err != nil {
		return desktop.RestoreResult{}, err
	}
	if runsOperation(s.copyCtx, worker) {
		return desktop.RestoreResult{Code: "OPERATION_RUNNING"}, nil
	}
	ctx, cancel := context.WithTimeout(s.copyCtx, 10*time.Second)
	summary, err := worker.Summary(ctx)
	cancel()
	if err != nil {
		return desktop.RestoreResult{}, err
	}
	if summary.Servers > 0 || summary.Users > 0 {
		return desktop.RestoreResult{Code: "WORKSPACE_NOT_EMPTY"}, nil
	}
	s.stopWorker()
	defer func() {
		// Without a worker now, the next call of the page tries again and reports it.
		if s.copyCtx.Err() == nil {
			_, _ = s.startWorker()
		}
	}()
	s.restoring.Store(true)
	defer s.restoring.Store(false)
	return s.copies.Restore(s.copyCtx, request)
}
