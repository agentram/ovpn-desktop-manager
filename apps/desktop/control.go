package main

import (
	"context"
	"time"
	"xraykeeper/internal/app/dto"
	operations "xraykeeper/internal/operations/api"
)

func (s *DeskService) Catalog(ctx context.Context) ([]operations.Action, error) {
	w, e := s.connect()
	if e != nil {
		return nil, e
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.Catalog(ctx)
}
func (s *DeskService) OperationPlan(ctx context.Context, r operations.Request) (operations.Plan, error) {
	w, e := s.connect()
	if e != nil {
		return operations.Plan{}, e
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.OperationPlan(ctx, r)
}
func (s *DeskService) OperationStart(ctx context.Context, r operations.Start) (operations.Job, error) {
	w, e := s.connect()
	if e != nil {
		return operations.Job{}, e
	}
	s.copies.Wait(ctx, copyStartLimit)
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.OperationStart(ctx, r)
}
func (s *DeskService) OperationList(ctx context.Context) ([]operations.Job, error) {
	w, e := s.connect()
	if e != nil {
		return nil, e
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.OperationList(ctx)
}
func (s *DeskService) OperationResume(ctx context.Context, id string) (operations.Job, error) {
	w, e := s.connect()
	if e != nil {
		return operations.Job{}, e
	}
	s.copies.Wait(ctx, copyStartLimit)
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.OperationResume(ctx, id)
}
func (s *DeskService) OperationCancel(ctx context.Context, id string) error {
	w, e := s.connect()
	if e != nil {
		return e
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.OperationCancel(ctx, id)
}
func (s *DeskService) OperationResult(ctx context.Context, id string) (operations.Result, error) {
	w, e := s.connect()
	if e != nil {
		return operations.Result{}, e
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return w.OperationResult(ctx, id)
}

func (s *DeskService) InstallAccess(ctx context.Context, r dto.AccessRequest) (dto.Access, error) {
	w, e := s.connect()
	if e != nil {
		return dto.Access{}, e
	}
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	return w.InstallAccess(ctx, r)
}
