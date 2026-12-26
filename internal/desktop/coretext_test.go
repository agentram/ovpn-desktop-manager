package desktop

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestCoreStillWritesTheseWords guards the sentences that the page reads out of an operation. The
// tests of the page use the same file. A failure means that Core has other words now: change the
// file and the parsers in serverTasksModel.ts together.
func TestCoreStillWritesTheseWords(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "apps", "desktop", "frontend", "src", "desk", "testdata", "core-text.json"))
	if err != nil {
		t.Fatal(err)
	}
	var sentences map[string]string
	if err := json.Unmarshal(raw, &sentences); err != nil || len(sentences) == 0 {
		t.Fatalf("%d sentences, %v", len(sentences), err)
	}
	files, err := filepath.Glob(filepath.Join("..", "cli", "*.go"))
	if err != nil {
		t.Fatal(err)
	}
	var source strings.Builder
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		source.Write(raw)
	}
	for name, sentence := range sentences {
		if !strings.Contains(source.String(), sentence) {
			t.Errorf("%s: Core does not write %q", name, sentence)
		}
	}
}
