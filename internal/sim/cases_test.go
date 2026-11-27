package sim

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// A case is a scripted game: a seed, commands at ticks, and expectations on the
// snapshot at ticks. Files: testdata/cases/*.json.
//
//	{"name": "...", "seed": 1,
//	 "steps":  [{"at": 0, "cmd": {"t": "dig", "x0": 23, "y0": 16, "x1": 25, "y1": 16}}],
//	 "expect": [{"at": 200, "path": "tile.23.16.kind", "eq": "floor"}]}
//
// A command "at" tick T is applied by the step of tick T; an expectation "at" T reads
// the state after T steps. Paths walk the snapshot's JSON: "mana", "heroes.0.lvl",
// "heroes.#" (a length), "heroes[state=dead].#" (a filter), "tile.X.Y.kind|room|level|mark".
// Compare with one of eq, ne, gt, ge, lt, le.
type Case struct {
	Name   string `json:"name"`
	Seed   uint32 `json:"seed"`
	Steps  []Step `json:"steps"`
	Expect []Exp  `json:"expect"`
}

type Step struct {
	At  int `json:"at"`
	Cmd Cmd `json:"cmd"`
}

type Exp struct {
	At   int    `json:"at"`
	Path string `json:"path"`
	Eq   any    `json:"eq,omitempty"`
	Ne   any    `json:"ne,omitempty"`
	Gt   any    `json:"gt,omitempty"`
	Ge   any    `json:"ge,omitempty"`
	Lt   any    `json:"lt,omitempty"`
	Le   any    `json:"le,omitempty"`
}

func loadCases(t *testing.T) []Case {
	t.Helper()
	files, err := filepath.Glob("testdata/cases/*.json")
	if err != nil || len(files) == 0 {
		t.Fatalf("no cases: %v", err)
	}
	var cs []Case
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		var c Case
		dec := json.NewDecoder(strings.NewReader(string(b)))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&c); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		if want := strings.TrimSuffix(filepath.Base(f), ".json"); c.Name != want {
			t.Fatalf("%s: name %q, want %q", f, c.Name, want)
		}
		cs = append(cs, c)
	}
	return cs
}

// runCase plays a case, calling check at every tick with the state after that many
// steps. It returns the final world.
func runCase(c Case, check func(w *World)) *World {
	w := New(Config{Seed: c.Seed})
	end := 0
	for _, s := range c.Steps {
		end = max(end, s.At+1)
	}
	for _, e := range c.Expect {
		end = max(end, e.At)
	}
	for {
		if check != nil {
			check(w)
		}
		if w.Tick == end {
			return w
		}
		for _, s := range c.Steps {
			if s.At == w.Tick {
				w.Queue(s.Cmd)
			}
		}
		w.Step()
	}
}

func viewOf(w *World) any {
	b, err := json.Marshal(w.Snapshot())
	if err != nil {
		panic(err)
	}
	var v map[string]any
	if err := json.Unmarshal(b, &v); err != nil {
		panic(err)
	}
	v["world"] = w
	return v
}

func TestCases(t *testing.T) {
	for _, c := range loadCases(t) {
		t.Run(c.Name, func(t *testing.T) {
			runCase(c, func(w *World) {
				tick := w.Tick
				var view any
				for _, e := range c.Expect {
					if e.At != tick {
						continue
					}
					if view == nil {
						view = viewOf(w)
					}
					got, err := query(view, e.Path)
					if err != nil {
						t.Errorf("tick %d %s: %v", tick, e.Path, err)
						continue
					}
					if msg := compare(got, e); msg != "" {
						t.Errorf("tick %d %s = %v: %s", tick, e.Path, got, msg)
					}
				}
			})
		})
	}
}

// TestCommandRegistry: every command has a case that uses it.
func TestCommandRegistry(t *testing.T) {
	used := map[string]bool{}
	for _, c := range loadCases(t) {
		for _, s := range c.Steps {
			if !slices.Contains(Commands, s.Cmd.T) {
				t.Errorf("case %s: unknown command %q", c.Name, s.Cmd.T)
			}
			used[s.Cmd.T] = true
		}
	}
	for _, name := range Commands {
		if !used[name] {
			t.Errorf("command %q has no case in testdata/cases", name)
		}
	}
}

// TestCasesDeterministic: playing a case twice gives the same world, bit for bit.
func TestCasesDeterministic(t *testing.T) {
	for _, c := range loadCases(t) {
		a, _ := json.Marshal(runCase(c, nil).Snapshot())
		b, _ := json.Marshal(runCase(c, nil).Snapshot())
		if string(a) != string(b) {
			t.Errorf("case %s: two runs differ", c.Name)
		}
	}
}

func query(v any, path string) (any, error) {
	parts := strings.Split(path, ".")
	if parts[0] == "tile" {
		if len(parts) != 4 {
			return nil, fmt.Errorf("want tile.X.Y.field")
		}
		x, err1 := strconv.Atoi(parts[1])
		y, err2 := strconv.Atoi(parts[2])
		if err1 != nil || err2 != nil {
			return nil, fmt.Errorf("bad tile coordinates")
		}
		t := v.(map[string]any)["world"].(*World).TileAt(x, y)
		switch parts[3] {
		case "kind":
			return t.Kind.String(), nil
		case "room":
			return Rooms[t.Room].Name, nil
		case "level":
			return float64(t.Level), nil
		case "mark":
			return t.Mark, nil
		case "gold":
			return float64(t.Gold), nil
		case "auto":
			return t.Auto, nil
		}
		return nil, fmt.Errorf("no tile field %q", parts[3])
	}
	for _, p := range parts {
		filter := ""
		if i := strings.IndexByte(p, '['); i >= 0 && strings.HasSuffix(p, "]") {
			p, filter = p[:i], p[i+1:len(p)-1]
		}
		if p == "#" {
			a, ok := v.([]any)
			if !ok {
				return nil, fmt.Errorf("# of a non-array")
			}
			v = float64(len(a))
			continue
		}
		switch x := v.(type) {
		case map[string]any:
			n, ok := x[p]
			if !ok {
				return nil, fmt.Errorf("no field %q", p)
			}
			v = n
		case []any:
			i, err := strconv.Atoi(p)
			if err != nil || i < 0 || i >= len(x) {
				return nil, fmt.Errorf("no index %q (len %d)", p, len(x))
			}
			v = x[i]
		default:
			return nil, fmt.Errorf("can't index %T with %q", v, p)
		}
		if filter != "" {
			k, want, _ := strings.Cut(filter, "=")
			a, ok := v.([]any)
			if !ok {
				return nil, fmt.Errorf("filter on a non-array")
			}
			var out []any
			for _, e := range a {
				if m, ok := e.(map[string]any); ok && fmt.Sprint(m[k]) == want {
					out = append(out, e)
				}
			}
			v = append([]any{}, out...)
		}
	}
	return v, nil
}

func compare(got any, e Exp) string {
	num := func(a any) (float64, bool) { f, ok := a.(float64); return f, ok }
	if e.Eq != nil && fmt.Sprint(got) != fmt.Sprint(e.Eq) {
		return fmt.Sprintf("want %v", e.Eq)
	}
	if e.Ne != nil && fmt.Sprint(got) == fmt.Sprint(e.Ne) {
		return fmt.Sprintf("want not %v", e.Ne)
	}
	g, gok := num(got)
	for _, c := range []struct {
		name string
		want any
		ok   func(a, b float64) bool
	}{
		{"gt", e.Gt, func(a, b float64) bool { return a > b }},
		{"ge", e.Ge, func(a, b float64) bool { return a >= b }},
		{"lt", e.Lt, func(a, b float64) bool { return a < b }},
		{"le", e.Le, func(a, b float64) bool { return a <= b }},
	} {
		if c.want == nil {
			continue
		}
		w, wok := num(c.want)
		if !gok || !wok {
			return fmt.Sprintf("%s needs numbers", c.name)
		}
		if !c.ok(g, w) {
			return fmt.Sprintf("want %s %v", c.name, c.want)
		}
	}
	return ""
}
