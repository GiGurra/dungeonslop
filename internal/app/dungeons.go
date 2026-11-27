package app

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sync"
)

// Dungeons keeps the players' dungeons across reconnects, page reloads and restarts.
// A browser names its dungeon with a random id (localStorage); the server keeps at most
// MaxDungeons of them, evicting the one used longest ago, and runs a dungeon only while
// a socket plays it. With a data directory every dungeon is saved there (on leaving,
// every SaveEvery clock ticks, and by SaveAll at shutdown) and found there again
// after a restart or deploy.
type Dungeons struct {
	Dir  string // "" keeps dungeons in memory only
	Seed uint32

	mu   sync.Mutex
	seq  int // use counter: a dungeon's last use (no wall clock here)
	byID map[string]*kept
}

// kept is one dungeon: its session, whether a socket plays it, its last use.
type kept struct {
	s       *Session
	playing bool
	kick    chan struct{} // closed to make the socket playing it let go
	seq     int
}

// MaxDungeons bounds the dungeons the server keeps (memory and disk).
const MaxDungeons = 8

// SaveEvery is how often (clock ticks) a played dungeon is saved.
const SaveEvery = 300

var idRE = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// ValidID reports whether id can name a dungeon.
func ValidID(id string) bool { return idRE.MatchString(id) }

// saved is a dungeon on disk.
type saved struct {
	Seq   int             `json:"seq"`
	Speed int             `json:"speed"`
	World json.RawMessage `json:"world"` // sim save file
}

// NewDungeons loads the index of saved dungeons from dir (created if missing).
func NewDungeons(dir string, seed uint32) (*Dungeons, error) {
	d := &Dungeons{Dir: dir, Seed: seed, byID: map[string]*kept{}}
	if dir == "" {
		return d, nil
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
	slices.Sort(files)
	for _, f := range files {
		id := filepath.Base(f[:len(f)-len(".json")])
		s, seq, err := d.load(id)
		if err != nil {
			slog.Warn("skipping a broken dungeon save", "file", f, "err", err)
			continue
		}
		d.byID[id] = &kept{s: s, seq: seq}
		d.seq = max(d.seq, seq)
	}
	d.evict()
	return d, nil
}

func (d *Dungeons) path(id string) string { return filepath.Join(d.Dir, id+".json") }

func (d *Dungeons) load(id string) (*Session, int, error) {
	b, err := os.ReadFile(d.path(id))
	if err != nil {
		return nil, 0, err
	}
	var f saved
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, 0, err
	}
	s, err := LoadSession(f.World, f.Speed)
	return s, f.Seq, err
}

// Attach hands out the dungeon named id (kept, saved or new) for one socket to play,
// and a channel closed when another socket takes it over. Call Detach when done.
func (d *Dungeons) Attach(id string) (*Session, <-chan struct{}, error) {
	if !ValidID(id) {
		return nil, nil, fmt.Errorf("bad dungeon id")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	k := d.byID[id]
	if k == nil {
		k = &kept{s: NewSession(d.Seed)}
		d.byID[id] = k
	}
	if k.playing {
		close(k.kick) // the newest tab wins; the older one is told to let go
	}
	d.seq++
	k.seq, k.playing, k.kick = d.seq, true, make(chan struct{})
	d.evict()
	return k.s, k.kick, nil
}

// Detach: the socket that attached s stopped playing it; it is saved.
func (d *Dungeons) Detach(id string, s *Session, kick <-chan struct{}) {
	d.mu.Lock()
	k := d.byID[id]
	if k != nil && k.s == s && k.kick == kick {
		k.playing = false
	}
	d.mu.Unlock()
	d.Save(id, s)
}

// evict drops the dungeons used longest ago, not being played, beyond MaxDungeons.
func (d *Dungeons) evict() {
	for len(d.byID) > MaxDungeons {
		victim, oldest := "", 0
		for id, k := range d.byID {
			if !k.playing && (victim == "" || k.seq < oldest || k.seq == oldest && id < victim) {
				victim, oldest = id, k.seq
			}
		}
		if victim == "" {
			return // every one is being played
		}
		delete(d.byID, victim)
		if d.Dir != "" {
			os.Remove(d.path(victim))
		}
		slog.Info("dungeon evicted", "id", victim)
	}
}

// Len is how many dungeons are kept.
func (d *Dungeons) Len() int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return len(d.byID)
}

// Save writes one dungeon to disk (no-op without a directory, or once evicted).
func (d *Dungeons) Save(id string, s *Session) {
	if d.Dir == "" {
		return
	}
	d.mu.Lock()
	k := d.byID[id]
	seq := 0
	if k != nil {
		seq = k.seq
	}
	d.mu.Unlock()
	if k == nil || k.s != s {
		return
	}
	w, speed, err := s.Save()
	if err == nil {
		var b []byte
		b, err = json.Marshal(saved{seq, speed, w})
		if err == nil {
			tmp := d.path(id) + ".tmp"
			if err = os.WriteFile(tmp, b, 0o644); err == nil {
				err = os.Rename(tmp, d.path(id))
			}
		}
	}
	if err != nil {
		slog.Error("saving a dungeon", "id", id, "err", err)
	}
}

// SaveAll saves every kept dungeon (shutdown).
func (d *Dungeons) SaveAll() {
	d.mu.Lock()
	ids := make([]string, 0, len(d.byID))
	for id := range d.byID {
		ids = append(ids, id)
	}
	d.mu.Unlock()
	slices.Sort(ids)
	for _, id := range ids {
		d.mu.Lock()
		k := d.byID[id]
		d.mu.Unlock()
		if k != nil {
			d.Save(id, k.s)
		}
	}
}
