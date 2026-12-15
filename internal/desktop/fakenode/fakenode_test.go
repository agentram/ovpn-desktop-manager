package fakenode

import (
	"testing"
	"time"
)

func TestDelayIsTakenUntilReset(t *testing.T) {
	nodes := &Nodes{state: t.TempDir()}
	pause(nodes.state) // no delay chosen: at once
	if err := nodes.SetDelay(60 * time.Millisecond); err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	pause(nodes.state)
	if waited := time.Since(start); waited < 60*time.Millisecond {
		t.Fatalf("paused %v, want at least 60ms", waited)
	}
	if err := nodes.SetDelay(0); err != nil {
		t.Fatal(err)
	}
	start = time.Now()
	pause(nodes.state)
	if waited := time.Since(start); waited > 30*time.Millisecond {
		t.Fatalf("paused %v after reset", waited)
	}
}
