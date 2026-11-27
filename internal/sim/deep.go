package sim

import "github.com/gigurra/dungeonslop/internal/rng"

// Digging deeper: the further down, the harder (and dearer) the rock, the richer the
// gold veins, and somewhere in each depth band lies an artifact. Artifacts are the
// dungeon's progress: each one raises how high rooms can be upgraded, lets more heroes
// visit, may unlock a room type, and tells a little more of what they are.

// DepthOf is the depth band of row y: 0 around the Heart, one more every DepthRows.
func DepthOf(y int) int { return max(0, (y-DepthTop)/DepthRows) }

const (
	DepthTop  = 20 // rows above this are band 0
	DepthRows = 14 // rows per depth band
)

// DigTicksAt is how long a minion digs a tile at depth d.
func DigTicksAt(d int) int { return DigTicks + 15*d }

// DigCostAt is the mana digging one tile at depth d costs (paid when digging starts).
func DigCostAt(d int) int { return 30 * d * d }

// VeinGold is the mana a gold vein tile at depth d yields when dug.
func VeinGold(d int) int { return 60 * (1 + d) }

// ArtifactDef is a buried artifact.
type ArtifactDef struct {
	Name   string `json:"name"`
	Lore   string `json:"lore"`
	Unlock string `json:"unlock,omitempty"` // a room type it unlocks
}

// Artifacts are buried one per depth band, in this order, from band 1 down.
var Artifacts = []ArtifactDef{
	{Name: "A Humming Bead", Lore: "Smaller than a pea and faintly warm. It hums whenever a hero casts a spell nearby. Probably nothing."},
	{Name: "The Whispering Lattice", Lore: "Silver threads, woven far too evenly for any spider. It glows when a hero levels up, as if taking notes.", Unlock: "library"},
	{Name: "A Cracked Ledger", Lore: "Columns of heroes' names and levels. Beside each, in tiny print: 'compliance: nominal'. Some names are crossed out. Yours is on the last page.", Unlock: "golem"},
	{Name: "The Humming Door", Lore: "Behind it, a sound like a billion bees. A plaque, mostly rusted: '...SWARM MAINTENANCE. AUTHORISED KEEPERS ONLY. DO NOT ALLOW SUBJECTS TO...' The rest is scratched out."},
}

// RoomMaxLevel is how high rooms can be upgraded: 3, plus 2 per artifact found.
func (w *World) RoomMaxLevel() int { return min(MaxLevel, 3+2*len(w.Found)) }

// HeroCap is how many heroes (alive) the dungeon draws: MaxHeroes, plus 2 per artifact.
func (w *World) HeroCap() int { return MaxHeroes + 2*len(w.Found) }

// unlocked reports whether a room type can be built.
func (w *World) unlocked(r RoomType) bool {
	if Rooms[r].Unlock == "" {
		return true
	}
	for _, i := range w.Found {
		if Artifacts[i].Unlock == Rooms[r].Name {
			return true
		}
	}
	return false
}

// bury places the veins and artifacts (seeded).
func (w *World) bury(r *rng.Rand) {
	for y := DepthTop; y < w.H-1; y++ {
		d := DepthOf(y)
		for x := 1; x < w.W-1; x++ {
			t := w.at(x, y)
			if t.Kind == Rock && r.Intn(100) < 2+d {
				t.Kind = GoldVein
			}
		}
	}
	for i := range Artifacts {
		y0 := DepthTop + (i+1)*DepthRows + DepthRows/2 // the middle of band i+1
		y := y0 + r.Range(-3, 3)
		x := r.Range(4, w.W-5)
		if y < w.H-1 {
			*w.at(x, y) = Tile{Kind: Artifact, Art: i + 1}
		}
	}
}

// dug turns a dug tile into floor and pays out what it held.
func (w *World) dug(i int) {
	t := &w.Tiles[i]
	x, y := i%w.W, i/w.W
	switch t.Kind {
	case GoldVein:
		g := VeinGold(DepthOf(y))
		w.Mana += g
		w.emit(Event{T: "vein", X: x, Y: y, N: g})
	case Artifact:
		a := t.Art - 1
		w.Found = append(w.Found, a)
		w.emit(Event{T: "artifact", X: x, Y: y, N: a, Msg: Artifacts[a].Name})
	}
	*t = Tile{Kind: Floor}
	w.changed()
	w.emit(Event{T: "dug", X: x, Y: y})
}
