package main

import (
	"encoding/json"
	"os/exec"
	"strings"
	"testing"
)

// TestScenariosLoad: every scenario parses strictly, does one thing per step and
// asserts something.
func TestScenariosLoad(t *testing.T) {
	names, err := scenarioNames("../../sim/scenarios")
	if err != nil || len(names) == 0 {
		t.Fatalf("no scenarios: %v", err)
	}
	for _, n := range names {
		if _, err := loadScenario("../../sim/scenarios", n); err != nil {
			t.Error(err)
		}
	}
}

func TestValidate(t *testing.T) {
	ok := Expect{Path: "mana", Eq: 1.0}
	for name, sc := range map[string]Scenario{
		"no asserts":   {Steps: []Step{{Ticks: 1}, {Snapshot: "x"}}},
		"two actions":  {Steps: []Step{{Ticks: 1, Key: "1"}, {Expect: &ok}}},
		"empty step":   {Steps: []Step{{}, {Expect: &ok}}},
		"no compare":   {Steps: []Step{{Expect: &Expect{Path: "mana"}}}},
		"stray text":   {Steps: []Step{{Key: "1", Text: "x"}, {Expect: &ok}}},
		"stray max":    {Steps: []Step{{Ticks: 1, Max: 3}, {Expect: &ok}}},
		"bad drag":     {Steps: []Step{{Drag: [][]float64{{1, 2}}}, {Expect: &ok}}},
		"bad tile":     {Steps: []Step{{ClickTile: []float64{1}}, {Expect: &ok}}},
		"bad clickAt:": {Steps: []Step{{ClickAt: []float64{1, 2, 3}}, {Expect: &ok}}},
	} {
		if sc.validate() == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	if err := (Scenario{Steps: []Step{{Until: &ok, Max: 5}}}).validate(); err != nil {
		t.Error(err)
	}
}

func TestQuery(t *testing.T) {
	var st any
	json.Unmarshal([]byte(`{"w": 2, "h": 2, "mana": 7, "ui": {"tool": "dig"},
	  "tiles": [{"kind":"rock"},{"kind":"floor"},{"kind":"heart"},{"kind":"rock","mark":true}],
	  "heroes": [{"id": 5, "state": "seeking"}, {"id": 6, "state": "town"}]}`), &st)
	for path, want := range map[string]any{
		"mana": 7.0, "ui.tool": "dig", "tile.1.0.kind": "floor", "tile.0.1.kind": "heart", "tile.1.1.mark": true,
		"heroes.#": 2.0, "heroes.1.id": 6.0, "heroes[state=town].#": 1.0, "heroes[state=town].0.id": 6.0,
	} {
		got, err := query(st, path)
		if err != nil || got != want {
			t.Errorf("%s = %v (%v), want %v", path, got, err, want)
		}
	}
	for _, path := range []string{"nope", "tile.2.0.kind", "tile.0.kind", "heroes.9", "mana.#", "mana.x"} {
		if _, err := query(st, path); err == nil {
			t.Errorf("%s: no error", path)
		}
	}
	for e, want := range map[Expect]bool{
		{Path: "mana", Eq: 7.0}: true, {Path: "mana", Eq: 8.0}: false, {Path: "mana", Ne: 7.0}: false,
		{Path: "mana", Gt: 6.0}: true, {Path: "mana", Gt: 7.0}: false, {Path: "mana", Ge: 7.0}: true,
		{Path: "mana", Lt: 7.0}: false, {Path: "mana", Le: 7.0}: true, {Path: "ui.tool", Gt: 1.0}: false,
		{Path: "heroes.0.state", Eq: "seeking"}: true,
	} {
		if got := e.check(st) == ""; got != want {
			t.Errorf("%+v: ok %v, want %v (%s)", e, got, want, e.check(st))
		}
	}
}

// TestVClock runs vclock.test.mjs (the virtual clock the pages run on).
func TestVClock(t *testing.T) {
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("no node")
	}
	out, err := exec.Command("node", "--test", "vclock.test.mjs").CombinedOutput()
	if err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
}

// TestVClockNotServed: the virtual clock is a classic script that only the harness
// injects; it lives here, not under web/.
func TestVClockNotServed(t *testing.T) {
	if strings.Contains(vclockJS, "export ") || !strings.Contains(vclockJS, "__vclock") {
		t.Fatal("vclock.js should be a classic script defining __vclock")
	}
}
