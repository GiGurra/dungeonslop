package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func TestParams(t *testing.T) {
	p, ran, err := parseParams([]string{"--addr", "127.0.0.1:9999", "--seed", "7"})
	if err != nil || !ran || p.Addr != "127.0.0.1:9999" || p.Seed != 7 {
		t.Fatalf("%+v %v %v", p, ran, err)
	}
	if p.Test {
		t.Fatal("test mode on by default")
	}
	if p, _, _ := parseParams([]string{"--test"}); !p.Test {
		t.Fatal("--test not parsed")
	}
	if _, _, err := parseParams([]string{"-addr", "x"}); err == nil {
		t.Fatal("single-dash long flag accepted")
	}
}

// Game time is ticks; the wall clock drives them only in production (wallTicks here,
// and the client's frame loop). Anything else reading real time makes a test flaky
// or a replay diverge.
func TestWallClockOnlyHere(t *testing.T) {
	goClock := regexp.MustCompile(`time\.(Now|Since|Until|Sleep|After|Tick|NewTicker|NewTimer|AfterFunc)\b`)
	jsClock := regexp.MustCompile(`\b(Date\.now|performance\.now|setTimeout|setInterval|new Date)\b`)
	allowed := map[string]bool{"main.go": true}
	filepath.WalkDir(".", func(path string, d fs.DirEntry, err error) error {
		if d.IsDir() && (strings.HasPrefix(d.Name(), ".") || d.Name() == "third_party") && path != "." {
			return filepath.SkipDir
		}
		b, _ := os.ReadFile(path)
		var re *regexp.Regexp
		switch {
		case strings.HasSuffix(path, "_test.go"):
			return nil
		case strings.HasSuffix(path, ".go"):
			re = goClock
		case strings.HasSuffix(path, ".js") || strings.HasSuffix(path, ".mjs"):
			re = jsClock
		default:
			return nil
		}
		for i, line := range strings.Split(string(b), "\n") {
			if re.MatchString(line) && !allowed[path] && !strings.Contains(line, "wall:") {
				t.Errorf("%s:%d reads the wall clock (mark a deliberate use with a `wall:` reason): %s", path, i+1, strings.TrimSpace(line))
			}
		}
		return nil
	})
}
