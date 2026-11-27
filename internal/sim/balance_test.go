package sim

import (
	"fmt"
	"testing"
)

// keeper is a simple scripted player: it digs a training hall, fills it with pens and
// keeps upgrading them to just above the heroes it gets. Balance tests play it.
type keeper struct {
	pens []P // tiles it trains on, in build order
}

func (k *keeper) act(w *World) {
	if w.Tick == 0 {
		w.Queue(Cmd{T: "dig", X0: 10, Y0: 14, X1: 17, Y1: 18}) // a hall west of the Heart's chamber
		// A mine: a shaft down from the hall, a gallery across to each artifact (the
		// bot cheats: it knows where they are).
		for _, a := range findKind(w, Artifact) {
			w.Queue(Cmd{T: "dig", X0: 12, Y0: 19, X1: 12, Y1: a.Y})
			w.Queue(Cmd{T: "dig", X0: 12, Y0: a.Y, X1: a.X, Y1: a.Y})
		}
		return
	}
	if w.Tick%50 != 0 {
		return
	}
	top := 1
	for _, h := range w.Heroes {
		if h.State != Dead && h.State != Gone {
			top = max(top, h.Level)
		}
	}
	top = min(top, w.RoomMaxLevel())
	// Keep a ladder: when no pen matches the strongest hero, upgrade the best pen below.
	best, have := -1, false
	for i, p := range k.pens {
		l := w.TileAt(p.X, p.Y).Level
		have = have || l == top
		if l < top && (best < 0 || l > w.TileAt(k.pens[best].X, k.pens[best].Y).Level) {
			best = i
		}
	}
	// Lift the weakest pen once it is two below the strongest hero (boring for most).
	low := -1
	for i, p := range k.pens {
		if l := w.TileAt(p.X, p.Y).Level; l < top-1 && (low < 0 || l < w.TileAt(k.pens[low].X, k.pens[low].Y).Level) {
			low = i
		}
	}
	if have && low >= 0 {
		p := k.pens[low]
		if Rooms[Pen].Cost*w.TileAt(p.X, p.Y).Level <= w.Mana {
			w.Queue(Cmd{T: "upgrade", X: p.X, Y: p.Y})
		}
		return
	}
	if !have && best >= 0 {
		p := k.pens[best]
		if Rooms[Pen].Cost*w.TileAt(p.X, p.Y).Level <= w.Mana {
			w.Queue(Cmd{T: "upgrade", X: p.X, Y: p.Y})
		}
		return
	}
	// Else build another pen on dug hall floor.
	if len(k.pens) < 16 && w.Mana >= Rooms[Pen].Cost+100 {
		for y := 14; y <= 18; y += 2 {
			for x := 10; x <= 17; x += 2 {
				if t := w.TileAt(x, y); t.Kind == Floor && t.Room == NoRoom {
					w.Queue(Cmd{T: "build", X0: x, Y0: y, X1: x, Y1: y, Room: "pen"})
					k.pens = append(k.pens, P{x, y})
					return
				}
			}
		}
	}
}

// TestBalanceKeeper: an hour of game time with a sensible keeper. The dungeon must
// grow (mana, tier, hero levels), keep its reputation, and kill (almost) nobody:
// heroes judge challenges by their own reach, so a keeper who builds to the heroes'
// level farms them safely.
func TestBalanceKeeper(t *testing.T) {
	if testing.Short() {
		t.Skip("long")
	}
	w := New(Config{Seed: 11})
	k := &keeper{}
	t.Log("  min   mana   rep  tier  heroes  top  visits  deaths     xp  found  maxlvl")
	for minute := 0; minute <= 60; minute++ {
		if minute%10 == 0 {
			top := 0
			for _, h := range w.Heroes {
				top = max(top, h.Level)
			}
			t.Log(fmt.Sprintf("%5d %6d %5d %5d %7d %4d %7d %7d %6d %6d %7d", minute, w.Mana, w.Reputation, w.Tier(), w.heroesAlive(), top, w.Stats.Visits, w.Stats.Deaths, w.Stats.XPGiven, len(w.Found), w.RoomMaxLevel()))
		}
		for range 60 * TickHz {
			k.act(w)
			w.Step()
		}
	}
	top := 0
	for _, h := range w.Heroes {
		top = max(top, h.Level)
	}
	if top < 4 {
		t.Errorf("best hero level %d after an hour: too slow", top)
	}
	if w.Stats.Deaths > 2 {
		t.Errorf("%d deaths with a careful keeper", w.Stats.Deaths)
	}
	if w.Reputation < StartReputation {
		t.Errorf("reputation fell to %d", w.Reputation)
	}
	if len(w.Found) < 2 {
		t.Errorf("only %d artifacts found in an hour", len(w.Found))
	}
	if w.heroesAlive() < 5 {
		t.Errorf("only %d heroes after an hour", w.heroesAlive())
	}
}
