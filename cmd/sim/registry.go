package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"sort"
	"strings"
)

// registry collects, over a run, which UI actions (web/game/actions.js) passing
// scenarios performed with real input.
type registry struct {
	all     []string          // every action, as the pages report it
	covered map[string]string // action -> the first passing scenario that did it
}

func (g *registry) add(scenario string, all, done []string) {
	for _, a := range all {
		if !slices.Contains(g.all, a) {
			g.all = append(g.all, a)
		}
	}
	for _, a := range done {
		if _, ok := g.covered[a]; !ok {
			g.covered[a] = scenario
		}
	}
}

// check: every action covered or exempt; every exemption names a real action that
// no scenario covers (else it is stale) and gives a reason.
func (g *registry) check(exempt map[string]string) error {
	if len(g.all) == 0 {
		return errors.New("no passing scenario reported the action list")
	}
	var missing, stale []string
	for _, a := range g.all {
		_, ok := g.covered[a]
		if _, ex := exempt[a]; !ok && !ex {
			missing = append(missing, a)
		}
	}
	for a, why := range exempt {
		switch {
		case !slices.Contains(g.all, a):
			stale = append(stale, a+" (no such action)")
		case g.covered[a] != "":
			stale = append(stale, a+" (covered by "+g.covered[a]+": drop the exemption)")
		case strings.TrimSpace(why) == "":
			stale = append(stale, a+" (no reason given)")
		}
	}
	sort.Strings(missing)
	sort.Strings(stale)
	var msgs []string
	if len(missing) > 0 {
		msgs = append(msgs, fmt.Sprintf("%d actions no passing scenario performed (add a scenario, or exempt with a reason in sim/registry-exempt.json): %s", len(missing), strings.Join(missing, " ")))
	}
	if len(stale) > 0 {
		msgs = append(msgs, "bad exemptions: "+strings.Join(stale, ", "))
	}
	if len(msgs) > 0 {
		return errors.New(strings.Join(msgs, "; "))
	}
	return nil
}

// loadExempt reads sim/registry-exempt.json: {"<action>": "<why>"}; missing is empty.
func loadExempt(path string) (map[string]string, error) {
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return map[string]string{}, nil
	}
	if err != nil {
		return nil, err
	}
	m := map[string]string{}
	if err := json.Unmarshal(b, &m); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return m, nil
}
