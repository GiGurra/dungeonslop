package web

import (
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/gigurra/dungeonslop/internal/sim"
)

// TestJSMirrorsSim: the client's tile names (game/tiles.js) match the sim's.
func TestJSMirrorsSim(t *testing.T) {
	b, err := os.ReadFile("game/tiles.js")
	if err != nil {
		t.Fatal(err)
	}
	list := func(name string) []string {
		m := regexp.MustCompile(`export const ` + name + ` = \[([^\]]*)\]`).FindStringSubmatch(string(b))
		if m == nil {
			t.Fatalf("no %s in tiles.js", name)
		}
		var out []string
		for _, s := range strings.Split(m[1], ",") {
			out = append(out, strings.Trim(strings.TrimSpace(s), "'"))
		}
		return out
	}
	kinds := list("KINDS")
	if len(kinds) != int(sim.Artifact)+1 {
		t.Errorf("KINDS %v: the sim has %d kinds", kinds, sim.Artifact+1)
	}
	for k := sim.Bedrock; k <= sim.Artifact; k++ {
		if int(k) >= len(kinds) || kinds[k] != k.String() {
			t.Errorf("KINDS[%d] = %v, want %q", k, kinds, k.String())
		}
	}
	rooms := list("ROOMS")
	if len(rooms) != len(sim.Rooms) {
		t.Fatalf("ROOMS %v, sim has %d", rooms, len(sim.Rooms))
	}
	for i, r := range sim.Rooms {
		if rooms[i] != r.Name {
			t.Errorf("ROOMS[%d] = %q, want %q", i, rooms[i], r.Name)
		}
	}
}
