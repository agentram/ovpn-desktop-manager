package main

import (
	"context"
	"errors"
	"slices"
	"sync"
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
	plan, e := w.OperationPlan(ctx, r)
	if e == nil {
		s.plans.add(plan)
	}
	return plan, e
}

// OperationStart asks for usersCompared when the operation sends subscriptions that wait after a
// restore: then the person has compared the list of users.
func (s *DeskService) OperationStart(ctx context.Context, r operations.Start, usersCompared bool) (operations.Job, error) {
	w, e := s.connect()
	if e != nil {
		return operations.Job{}, e
	}
	s.copies.Wait(ctx, copyStartLimit)
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if !usersCompared {
		plan, known := s.plans.get(r.PlanID)
		if !known {
			return operations.Job{}, errors.New("STALE_PLAN")
		}
		if e := s.checkHeld(ctx, plan.action, plan.targets); e != nil {
			return operations.Job{}, e
		}
	}
	return w.OperationStart(ctx, r)
}

func (s *DeskService) checkHeld(ctx context.Context, action string, targets []operations.Target) error {
	names := make([]string, len(targets))
	for i, target := range targets {
		names[i] = target.Name
	}
	return s.copies.CheckHeld(ctx, action, names)
}

// planned is what the host must know about a plan: the start names only its ID.
type planned struct {
	id, action string
	targets    []operations.Target
}

// plans keeps the last plans of the page.
type plans struct {
	mu   sync.Mutex
	list []planned
}

const plansKept = 200

func (p *plans) add(plan operations.Plan) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.list = append(p.list, planned{plan.ID, plan.Action, plan.Targets})
	if extra := len(p.list) - plansKept; extra > 0 {
		p.list = slices.Delete(p.list, 0, extra)
	}
}

func (p *plans) get(id string) (planned, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	i := slices.IndexFunc(p.list, func(plan planned) bool { return plan.id == id })
	if i < 0 {
		return planned{}, false
	}
	return p.list[i], true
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

// OperationResume goes on with an operation, which can send subscriptions like its start.
func (s *DeskService) OperationResume(ctx context.Context, id string, usersCompared bool) (operations.Job, error) {
	w, e := s.connect()
	if e != nil {
		return operations.Job{}, e
	}
	s.copies.Wait(ctx, copyStartLimit)
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if !usersCompared {
		jobs, e := w.OperationList(ctx)
		if e != nil {
			return operations.Job{}, e
		}
		i := slices.IndexFunc(jobs, func(job operations.Job) bool { return job.ID == id })
		if i < 0 {
			return operations.Job{}, errors.New("JOB_NOT_FOUND")
		}
		var targets []operations.Target
		for _, step := range jobs[i].Steps {
			targets = append(targets, step.Target)
		}
		if e := s.checkHeld(ctx, jobs[i].Action, targets); e != nil {
			return operations.Job{}, e
		}
	}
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
