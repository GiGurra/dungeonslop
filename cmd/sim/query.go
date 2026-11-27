package main

import (
	"fmt"
	"strconv"
	"strings"
)

// query reads a path out of a page's state (__ds.state(), as decoded JSON), in the
// syntax of internal/sim's cases: "mana", "heroes.0.state", "heroes.#" (a length),
// "minions[state=idle].#" (a filter), "tile.X.Y.field" (the decoded tile at X,Y:
// kind, room, level, mark, gold), "ui.tool".
func query(v any, path string) (any, error) {
	parts := strings.Split(path, ".")
	if parts[0] == "tile" {
		if len(parts) != 4 {
			return nil, fmt.Errorf("want tile.X.Y.field")
		}
		x, err1 := strconv.Atoi(parts[1])
		y, err2 := strconv.Atoi(parts[2])
		if err1 != nil || err2 != nil {
			return nil, fmt.Errorf("bad tile coordinates in %q", path)
		}
		m, _ := v.(map[string]any)
		w, _ := m["w"].(float64)
		h, _ := m["h"].(float64)
		if x < 0 || y < 0 || x >= int(w) || y >= int(h) {
			return nil, fmt.Errorf("tile %d,%d outside the %vx%v map", x, y, w, h)
		}
		parts = []string{"tiles", strconv.Itoa(y*int(w) + x), parts[3]}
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
			out := []any{}
			for _, e := range a {
				if m, ok := e.(map[string]any); ok && fmt.Sprint(m[k]) == want {
					out = append(out, e)
				}
			}
			v = out
		}
	}
	return v, nil
}

// Expect is an assertion on one state path; set exactly the comparisons you mean.
type Expect struct {
	Path string `json:"path"`
	Eq   any    `json:"eq,omitempty"`
	Ne   any    `json:"ne,omitempty"`
	Gt   any    `json:"gt,omitempty"`
	Ge   any    `json:"ge,omitempty"`
	Lt   any    `json:"lt,omitempty"`
	Le   any    `json:"le,omitempty"`
}

// check returns "" when state satisfies e, else what is wrong.
func (e Expect) check(state any) string {
	got, err := query(state, e.Path)
	if err != nil {
		return fmt.Sprintf("%s: %v", e.Path, err)
	}
	if e.Eq != nil && fmt.Sprint(got) != fmt.Sprint(e.Eq) {
		return fmt.Sprintf("%s = %v, want %v", e.Path, got, e.Eq)
	}
	if e.Ne != nil && fmt.Sprint(got) == fmt.Sprint(e.Ne) {
		return fmt.Sprintf("%s = %v, want anything else", e.Path, got)
	}
	g, gok := got.(float64)
	for _, c := range []struct {
		name string
		want any
		ok   func(a, b float64) bool
	}{
		{">", e.Gt, func(a, b float64) bool { return a > b }},
		{">=", e.Ge, func(a, b float64) bool { return a >= b }},
		{"<", e.Lt, func(a, b float64) bool { return a < b }},
		{"<=", e.Le, func(a, b float64) bool { return a <= b }},
	} {
		if c.want == nil {
			continue
		}
		w, wok := c.want.(float64)
		if !gok || !wok {
			return fmt.Sprintf("%s = %v: %s needs numbers", e.Path, got, c.name)
		}
		if !c.ok(g, w) {
			return fmt.Sprintf("%s = %v, want %s %v", e.Path, got, c.name, w)
		}
	}
	return ""
}

func (e Expect) empty() bool {
	return e.Eq == nil && e.Ne == nil && e.Gt == nil && e.Ge == nil && e.Lt == nil && e.Le == nil
}
