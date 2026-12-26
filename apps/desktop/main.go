package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"xraykeeper/internal/app/dto"
	"xraykeeper/internal/desktop"
	"xraykeeper/internal/machine/protocol"
	"xraykeeper/internal/util"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed assets/icon.png
var icon []byte

var workerSHA256 string
var deskVersion = "dev"

type DeskService struct {
	mu     sync.Mutex
	ctx    context.Context
	cfg    desktop.Config
	worker *desktop.Worker

	copies *desktop.Copies
	// copyCtx ends before the worker does, so that a copy in progress can clean up.
	copyCtx   context.Context
	stopCopy  context.CancelFunc
	restoring atomic.Bool
	plans     plans
}

// newDeskService keeps the settings of copies in settingsDir, outside the workspace.
func newDeskService(cfg desktop.Config, settingsDir string, keys desktop.Keychain) *DeskService {
	return &DeskService{cfg: cfg, copies: desktop.NewCopies(cfg, settingsDir, keys)}
}

func (s *DeskService) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	s.ctx = ctx
	s.copyCtx, s.stopCopy = context.WithCancel(ctx)
	go s.copies.Watch(s.copyCtx, s.working)
	return nil
}
func (s *DeskService) ServiceShutdown() error {
	s.stopCopy()
	limit := copyStopLimit
	if s.restoring.Load() {
		limit = restoreStopLimit
	}
	if !s.copies.Wait(context.Background(), limit) && s.restoring.Load() {
		// The import holds the lock of the service. The worker was stopped for it.
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.stopWorker()
	return nil
}

// stopWorker ends the worker. The caller holds the lock.
func (s *DeskService) stopWorker() {
	if s.worker == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	_ = s.worker.DeskPause(ctx)
	_ = s.worker.ObserverAction(ctx, "stop", "")
	cancel()
	s.worker.Close()
	s.worker = nil
}

func (s *DeskService) connect() (*desktop.Worker, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.startWorker()
}

// startWorker returns the worker and starts it when it does not run. The caller holds the lock.
func (s *DeskService) startWorker() (*desktop.Worker, error) {
	if s.worker != nil {
		if s.worker.Alive() {
			return s.worker, nil
		}
		s.worker.Close()
		s.worker = nil
	}
	w, err := desktop.Launch(s.ctx, s.cfg)
	if err != nil {
		return nil, errors.New("WORKER_UNAVAILABLE")
	}
	s.worker = w
	return w, nil
}

func (s *DeskService) AppVersion() (string, error) { return deskVersion, nil }

func (s *DeskService) Hello() (protocol.Hello, error) {
	w, err := s.connect()
	if err != nil {
		return protocol.Hello{}, err
	}
	return w.Hello, nil
}
func (s *DeskService) Summary(ctx context.Context) (dto.Summary, error) {
	w, err := s.connect()
	if err != nil {
		return dto.Summary{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.Summary(ctx)
}
func (s *DeskService) Servers(ctx context.Context, cursor string) (dto.ServerPage, error) {
	w, err := s.connect()
	if err != nil {
		return dto.ServerPage{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.Servers(ctx, cursor)
}
func (s *DeskService) Users(ctx context.Context, cursor string) (dto.UserPage, error) {
	w, err := s.connect()
	if err != nil {
		return dto.UserPage{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.Users(ctx, cursor)
}
func (s *DeskService) Check(ctx context.Context, request dto.CheckRequest) (dto.Check, error) {
	w, err := s.connect()
	if err != nil {
		return dto.Check{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	return w.Check(ctx, request)
}

func (s *DeskService) CheckUsers(ctx context.Context, serverID, cursor string) (dto.CheckUserPage, error) {
	w, err := s.connect()
	if err != nil {
		return dto.CheckUserPage{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.CheckUsers(ctx, serverID, cursor)
}

// ConnectionProfiles lists the profiles of Core with their ports on a server with the enabled ones.
func (s *DeskService) ConnectionProfiles(enabled []string) ([]desktop.Profile, error) {
	return desktop.Profiles(enabled), nil
}

func (s *DeskService) PlanUser(ctx context.Context, request dto.UserPlanRequest) (dto.UserPlan, error) {
	w, err := s.connect()
	if err != nil {
		return dto.UserPlan{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.PlanUser(ctx, request)
}

func (s *DeskService) ObserverStatus(ctx context.Context) (dto.ObserverSnapshot, error) {
	w, err := s.connect()
	if err != nil {
		return dto.ObserverSnapshot{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.ObserverStatus(ctx)
}
func (s *DeskService) ObserverConfigure(ctx context.Context, p dto.ObservationPolicy) (dto.ObservationPolicy, error) {
	w, err := s.connect()
	if err != nil {
		return dto.ObservationPolicy{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.ObserverConfigure(ctx, p)
}
func (s *DeskService) ObserverAction(ctx context.Context, action, id string) error {
	w, err := s.connect()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.ObserverAction(ctx, action, id)
}
func (s *DeskService) ObserverRun(ctx context.Context, p dto.PolicyRunRequest) (dto.ObservationJob, error) {
	w, err := s.connect()
	if err != nil {
		return dto.ObservationJob{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.ObserverRun(ctx, p)
}
func (s *DeskService) DiagnosticStart(ctx context.Context, p dto.DiagnosticRequest) (dto.ObservationJob, error) {
	w, err := s.connect()
	if err != nil {
		return dto.ObservationJob{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.DiagnosticStart(ctx, p)
}
func (s *DeskService) IntegrationInstall(ctx context.Context, engine string) (dto.ObservationJob, error) {
	w, err := s.connect()
	if err != nil {
		return dto.ObservationJob{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.IntegrationInstall(ctx, engine)
}
func (s *DeskService) IntegrationSetup(ctx context.Context, p dto.ToolSetup) (dto.ObservationTool, error) {
	w, err := s.connect()
	if err != nil {
		return dto.ObservationTool{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.IntegrationSetup(ctx, p)
}

func main() {
	_ = os.Unsetenv("FRONTEND_DEVSERVER_URL")
	defaultDir := os.Getenv("XRAYKEEPER_DESK_DATA_DIR")
	if defaultDir == "" {
		defaultDir = util.DefaultDataDir()
	}
	dataDir := flag.String("data-dir", defaultDir, "Existing XrayKeeper workspace")
	checkWorker := flag.Bool("check-worker", false, "Verify the bundled worker handshake and exit")
	flag.Parse()
	executable, err := os.Executable()
	if err != nil {
		os.Exit(1)
	}
	workerName := "xraykeeper-worker"
	if filepath.Ext(executable) == ".exe" {
		workerName += ".exe"
	}
	cfg := desktop.Config{Path: filepath.Join(filepath.Dir(executable), workerName), SHA256: workerSHA256, DataDir: *dataDir}
	if *checkWorker {
		worker, err := desktop.Launch(context.Background(), cfg)
		if err != nil {
			_, _ = fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		defer worker.Close()
		fmt.Println(worker.Hello.EngineVersion)
		return
	}
	frontend, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		os.Exit(1)
	}
	settings, err := os.UserConfigDir()
	if err != nil {
		os.Exit(1)
	}
	service := newDeskService(cfg, filepath.Join(settings, "XrayKeeper Desk"), systemKeychain{})
	app := application.New(application.Options{
		Name: "XrayKeeper Desk", Icon: icon, Description: "Local Xray fleet management",
		Services: []application.Service{application.NewService(service)},
		Assets:   application.AssetOptions{Handler: application.BundledAssetFileServer(frontend), DisableLogging: true},
		// Below the level of an error the framework logs the arguments of calls, and those can have passwords.
		Logger:     slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelError})),
		Mac:        application.MacOptions{ApplicationShouldTerminateAfterLastWindowClosed: true},
		ShouldQuit: service.mayClose,
	})
	window := app.Window.NewWithOptions(application.WebviewWindowOptions{Title: "XrayKeeper Desk", URL: "/", Width: 1280, Height: 860, MinWidth: 1024, MinHeight: 720, DevToolsEnabled: false})
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		if !service.mayClose() {
			event.Cancel()
		}
	})
	if err := app.Run(); err != nil {
		os.Exit(1)
	}
}
