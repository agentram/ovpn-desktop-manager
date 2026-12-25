package desktop

import (
	"context"
	"xraykeeper/internal/app/dto"
	operations "xraykeeper/internal/operations/api"
)

func (w *Worker) Catalog(ctx context.Context) ([]operations.Action, error) {
	var v []operations.Action
	e := w.call(ctx, "operations.catalog", struct{}{}, &v)
	return v, e
}
func (w *Worker) OperationPlan(ctx context.Context, r operations.Request) (operations.Plan, error) {
	var v operations.Plan
	e := w.call(ctx, "operations.plan", r, &v)
	return v, e
}
func (w *Worker) OperationStart(ctx context.Context, r operations.Start) (operations.Job, error) {
	var v operations.Job
	e := w.call(ctx, "operations.start", r, &v)
	return v, e
}
func (w *Worker) OperationList(ctx context.Context) ([]operations.Job, error) {
	var v []operations.Job
	e := w.call(ctx, "operations.list", struct{}{}, &v)
	return v, e
}
func (w *Worker) OperationResume(ctx context.Context, id string) (operations.Job, error) {
	var v operations.Job
	e := w.call(ctx, "operations.resume", map[string]string{"id": id}, &v)
	return v, e
}
func (w *Worker) OperationCancel(ctx context.Context, id string) error {
	return w.call(ctx, "operations.cancel", map[string]string{"id": id}, nil)
}
func (w *Worker) OperationResult(ctx context.Context, id string) (operations.Result, error) {
	var v operations.Result
	e := w.call(ctx, "operations.result", map[string]string{"id": id}, &v)
	return v, e
}

// InstallAccess sends the password to the worker once. Neither side saves it.
func (w *Worker) InstallAccess(ctx context.Context, r dto.AccessRequest) (dto.Access, error) {
	var v dto.Access
	e := w.call(ctx, "access.install", r, &v)
	return v, e
}
