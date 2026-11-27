package sim

// RoomType is what a floor tile has been built into.
type RoomType uint8

const (
	NoRoom   RoomType = iota
	Pen               // a monster pen: a long fight
	Spikes            // a spike corridor: quick and sharp
	Treasure          // a treasure nook: gold that lures heroes in
	Library           // safe, slow study: little harm, little XP
	Golem             // a golem forge: a brutal, rewarding fight
)

// RoomDef is one room type's rules.
type RoomDef struct {
	Name   string `json:"name"`
	Cost   int    `json:"cost"`             // mana per tile to build; upgrading level L costs Cost*L
	Ticks  int    `json:"ticks"`            // how long one attempt takes
	Harm   int    `json:"harm"`             // percent of max HP an attempt costs a hero of the same level
	XP     int    `json:"xp"`               // XP per room level for a hero of the same level
	Gold   int    `json:"gold,omitempty"`   // treasure: gold per build or upgrade
	Burst  int    `json:"burst,omitempty"`  // percent of the harm dealt on the first tick (the rest spreads out)
	Unlock string `json:"unlock,omitempty"` // non-empty: needs the artifact that unlocks this (deep.go)
}

// Rooms are the room types, indexed by RoomType.
var Rooms = [...]RoomDef{
	NoRoom:   {Name: "none"},
	Pen:      {Name: "pen", Cost: 100, Ticks: 30, Harm: 40, XP: 12},
	Spikes:   {Name: "spikes", Cost: 50, Ticks: 10, Harm: 35, XP: 8, Burst: 60},
	Treasure: {Name: "treasure", Cost: 80, Ticks: 5, Gold: 3},
	Library:  {Name: "library", Cost: 150, Ticks: 50, Harm: 8, XP: 7, Unlock: "library"},
	Golem:    {Name: "golem", Cost: 250, Ticks: 40, Harm: 55, XP: 22, Unlock: "golem"},
}

// RoomByName returns the room type called name.
func RoomByName(name string) (RoomType, bool) {
	for i, r := range Rooms {
		if i > 0 && r.Name == name {
			return RoomType(i), true
		}
	}
	return NoRoom, false
}

// isChallenge reports whether a room is something heroes fight (and learn from).
func (r RoomType) isChallenge() bool { return r != NoRoom && r != Treasure }

// AttemptXP is what completing a challenge of level p (of room r) gives a hero of
// level l: too easy is boring, a stretch pays extra.
func AttemptXP(r RoomType, p, l int) int {
	m := 4 // quarters
	switch {
	case p < l-1:
		m = 1
	case p == l-1:
		m = 2
	case p > l:
		m = 6
	}
	return Rooms[r].XP * p * m / 4
}

// AttemptHarm is the damage one attempt does in total (before the seeded ±20%): the
// room's Harm percent of max HP at equal level, growing with (p/l)^2.
func AttemptHarm(r RoomType, p, l, maxHP int) int {
	return maxHP * Rooms[r].Harm * p * p / (100 * l * l)
}
