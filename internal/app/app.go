// Package app wires the simulation and the client into one HTTP handler: the page,
// its modules, and /ws, where each connection plays its own dungeon (singleplayer).
package app

import (
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"slices"

	"github.com/gigurra/dungeonslop/internal/sim"
	"github.com/gorilla/websocket"
)

// Options configure the app.
type Options struct {
	Version string // git SHA, at /version
	Dev     string // serve the client from this directory instead of the embedded copy
	Client  fs.FS  // the embedded client (web.FS)
	// Ticks returns a new tick source for a session and a stop func: one receive is
	// one tick of game time. The binary passes a wall-clock ticker at sim.TickHz;
	// tests pass a channel they feed, so no test waits on real time.
	Ticks func() (<-chan struct{}, func())
	// Seed makes every session's dungeon (0: derive from nothing, i.e. seed 0).
	Seed uint32
	// TestClock (--test): the client drives each session's clock ({"t":"tick","n":N}
	// runs N clock ticks, then a {"t":"ticked"} ack) and Ticks is not used. Only who
	// drives the clock changes: a clock tick is the same Tick() as in production.
	TestClock bool
}

// New returns the HTTP handler.
func New(o Options) http.Handler {
	client := o.Client
	if o.Dev != "" {
		client = os.DirFS(o.Dev)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServerFS(client))
	mux.HandleFunc("/version", func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte(o.Version + "\n")) })
	up := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	mux.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		c, err := up.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		s := NewSession(o.Seed)
		if o.TestClock {
			s.Manual = true
			s.Serve(c, nil) // a nil channel never ticks: the client does
			return
		}
		ticks, stop := o.Ticks()
		defer stop()
		s.Serve(c, ticks)
	})
	return mux
}

// In is a client message: a command ("cmd"), the game speed ("speed": N ticks per
// tick of the clock, 0 pauses) or, on a Manual session only, N clock ticks ("tick").
type In struct {
	T     string  `json:"t"`
	Cmd   sim.Cmd `json:"cmd"`
	Speed int     `json:"speed"`
	N     int     `json:"n"`
}

// MaxTicksPerMsg bounds one "tick" message.
const MaxTicksPerMsg = 1000

// Session is one player's dungeon.
type Session struct {
	W       *sim.World
	Speed   int
	sentVer int
	ticks   int // clock ticks seen (for the periodic full resend)
	// Manual: the client drives the clock with "tick" messages (Options.TestClock).
	Manual bool
}

// NewSession makes a fresh dungeon.
func NewSession(seed uint32) *Session {
	return &Session{W: sim.New(sim.Config{Seed: seed}), Speed: 1, sentVer: -1}
}

// Handle applies one client message.
func (s *Session) Handle(m In) {
	switch m.T {
	case "cmd":
		s.W.Queue(m.Cmd)
	case "speed":
		s.Speed = max(0, min(8, m.Speed))
	}
}

// FullEvery is how often (clock ticks) tiles are resent even when unchanged.
const FullEvery = 50

// Tick advances the dungeon one clock tick (Speed steps) and returns the snapshot
// message: the full state; tiles only when they changed (or every FullEvery ticks).
func (s *Session) Tick() []byte {
	var events []sim.Event
	for range s.Speed {
		s.W.Step()
		events = append(events, s.W.Events...)
	}
	snap := s.W.Snapshot()
	snap.Events = append([]sim.Event{}, events...)
	s.ticks++
	if snap.TilesVer == s.sentVer && s.ticks%FullEvery != 0 {
		snap.Tiles = nil
	}
	s.sentVer = snap.TilesVer
	b, err := json.Marshal(struct {
		T     string `json:"t"`
		Speed int    `json:"speed"`
		sim.Snapshot
	}{"snap", s.Speed, snap})
	if err != nil {
		panic(err) // a Snapshot always marshals
	}
	return b
}

// Serve plays the session over a websocket until it closes.
func (s *Session) Serve(c *websocket.Conn, ticks <-chan struct{}) {
	defer c.Close()
	in := make(chan In, 64)
	go func() {
		defer close(in)
		for {
			var m In
			if err := c.ReadJSON(&m); err != nil {
				return
			}
			in <- m
		}
	}()
	if err := c.WriteMessage(websocket.TextMessage, s.Tick()); err != nil {
		return
	}
	for {
		select {
		case m, ok := <-in:
			if !ok {
				return
			}
			if m.T == "tick" {
				if s.Manual && !s.manualTicks(c, m.N) {
					return
				}
				continue
			}
			if m.T == "grant" {
				if s.Manual {
					s.Grant(m.N)
				}
				continue
			}
			s.Handle(m)
		case _, ok := <-ticks:
			if !ok {
				return
			}
			if err := c.WriteMessage(websocket.TextMessage, s.Tick()); err != nil {
				slog.Debug("session closed", "err", err)
				return
			}
		}
	}
}

// Grant is test-mode setup ("grant", --test sessions only): the dungeon has found
// artifact n (sim.Artifacts), as if dug up, so a scenario can reach what it unlocks
// without digging forty rows. It takes effect at the next tick.
func (s *Session) Grant(n int) {
	if n < 0 || n >= len(sim.Artifacts) || slices.Contains(s.W.Found, n) {
		return
	}
	s.W.Found = append(s.W.Found, n)
}

// manualTicks runs n clock ticks for the client (Manual), each snapshot sent as the
// real clock's would be, then the ack carrying the world's tick. False: the socket died.
func (s *Session) manualTicks(c *websocket.Conn, n int) bool {
	for range max(0, min(MaxTicksPerMsg, n)) {
		if err := c.WriteMessage(websocket.TextMessage, s.Tick()); err != nil {
			return false
		}
	}
	return c.WriteJSON(map[string]any{"t": "ticked", "tick": s.W.Tick}) == nil
}
