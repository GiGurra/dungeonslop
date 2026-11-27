// Package app wires the simulation and the client into one HTTP handler: the page,
// its modules, and /ws, where a connection plays its browser's dungeon (singleplayer;
// Dungeons keeps them).
package app

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"slices"
	"sync"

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
	// Dungeons keeps players' dungeons (by the id in /ws?d=<id>) across reloads and,
	// with a directory, restarts. Nil (and in TestClock mode, and for a socket without
	// an id): every socket plays a fresh dungeon, kept nowhere.
	Dungeons *Dungeons
}

// New returns the HTTP handler.
//
// Caching: the page (/ and /index.html) is never cached and loads its client from
// /b/<build>/..., where build is a hash over every client file. Those URLs change
// with every deploy that changes the client, so browsers and the CDN may keep them
// forever, and a deploy can never mix old modules into a new page. A page from an
// older build sees the new build in its first snapshot and reloads itself.
func New(o Options) http.Handler {
	client := o.Client
	if o.Dev != "" {
		client = os.DirFS(o.Dev)
	}
	etags, build := hashClient(client)
	if o.Dev != "" {
		build = "dev" // files change under the same URLs: revalidate every time
	}
	static := withETags(http.FileServerFS(client), etags)
	index := func(w http.ResponseWriter, _ *http.Request) { serveIndex(w, client, build) }
	mux := http.NewServeMux()
	mux.HandleFunc("/{$}", index)
	mux.HandleFunc("/index.html", index)
	mux.HandleFunc("/b/{build}/{path...}", func(w http.ResponseWriter, r *http.Request) {
		path := r.PathValue("path")
		if path == "" || path == "index.html" {
			index(w, r)
			return
		}
		switch {
		case build == "dev":
			w.Header().Set("Cache-Control", "no-cache")
		case r.PathValue("build") == build:
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		default:
			// An older page asking for its build's files (a deploy landed mid-load):
			// serve the current ones so it boots and reloads, but let nobody cache them.
			w.Header().Set("Cache-Control", "no-store")
		}
		r2 := r.Clone(r.Context())
		r2.URL.Path, r2.URL.RawPath = "/"+path, ""
		static.ServeHTTP(w, r2)
	})
	mux.Handle("/", noCache(static)) // dev pages and anything linked directly
	mux.HandleFunc("/version", func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte(o.Version + "\n")) })
	up := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	mux.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		c, err := up.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		if o.TestClock {
			s := NewSession(o.Seed)
			s.Build, s.Manual = build, true
			s.Serve(c, nil, nil) // a nil channel never ticks: the client does
			return
		}
		ticks, stop := o.Ticks()
		defer stop()
		id := r.URL.Query().Get("d")
		if o.Dungeons == nil || id == "" {
			s := NewSession(o.Seed)
			s.Build = build
			s.Serve(c, ticks, nil)
			return
		}
		s, kick, err := o.Dungeons.Attach(id)
		if err != nil {
			c.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.ClosePolicyViolation, err.Error()))
			c.Close()
			return
		}
		defer o.Dungeons.Detach(id, s, kick)
		s.Build = build
		s.OnSave = func() { o.Dungeons.Save(id, s) }
		s.Serve(c, ticks, kick)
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
	// Build is the client build the server serves now (in every snapshot: a page of
	// another build reloads).
	Build string
	// OnSave, when set, is called every SaveEvery clock ticks (Dungeons saves it).
	OnSave func()

	mu sync.Mutex // the socket playing it vs. a save
}

// NewSession makes a fresh dungeon.
func NewSession(seed uint32) *Session {
	return &Session{W: sim.New(sim.Config{Seed: seed}), Speed: 1, sentVer: -1}
}

// LoadSession resumes a saved dungeon (Session.Save).
func LoadSession(world []byte, speed int) (*Session, error) {
	w, err := sim.Load(world)
	if err != nil {
		return nil, err
	}
	return &Session{W: w, Speed: max(0, min(8, speed)), sentVer: -1}, nil
}

// Save returns the world's save file and the speed.
func (s *Session) Save() ([]byte, int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, err := s.W.Save()
	return b, s.Speed, err
}

// Handle applies one client message.
func (s *Session) Handle(m In) {
	s.mu.Lock()
	defer s.mu.Unlock()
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
	s.mu.Lock()
	defer s.mu.Unlock()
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
		Build string `json:"build,omitempty"`
		sim.Snapshot
	}{"snap", s.Speed, s.Build, snap})
	if err != nil {
		panic(err) // a Snapshot always marshals
	}
	return b
}

// Serve plays the session over a websocket until it closes, or until kick closes
// (another socket took the dungeon over).
func (s *Session) Serve(c *websocket.Conn, ticks <-chan struct{}, kick <-chan struct{}) {
	defer c.Close()
	s.mu.Lock()
	s.sentVer = -1 // a new socket gets the whole map first
	s.mu.Unlock()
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
		case <-kick:
			c.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(4001, "opened in another tab"))
			return
		case _, ok := <-ticks:
			if !ok {
				return
			}
			if s.OnSave != nil && s.ticks > 0 && s.ticks%SaveEvery == 0 {
				s.OnSave()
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
	s.mu.Lock()
	defer s.mu.Unlock()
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

// hashClient returns a strong ETag per client file and the build: a hash over all of
// them (12 hex digits).
func hashClient(fsys fs.FS) (map[string]string, string) {
	etags := map[string]string{}
	all := sha256.New()
	fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := fs.ReadFile(fsys, p)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(b)
		etags["/"+p] = `"` + hex.EncodeToString(sum[:8]) + `"`
		all.Write([]byte(p))
		all.Write(sum[:])
		return nil
	})
	return etags, hex.EncodeToString(all.Sum(nil)[:6])
}

// withETags sets each file's ETag, so the file server answers If-None-Match with a
// 304 (embedded files have no modification times to go by).
func withETags(h http.Handler, etags map[string]string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if tag, ok := etags[r.URL.Path]; ok {
			w.Header().Set("ETag", tag)
		}
		h.ServeHTTP(w, r)
	})
}

func noCache(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		h.ServeHTTP(w, r)
	})
}

// serveIndex serves the page with its build stamped in: a <base> under /b/<build>/
// (every URL in the client is relative, so the whole client follows) and a
// ds-build meta the client compares with the server's.
func serveIndex(w http.ResponseWriter, fsys fs.FS, build string) {
	b, err := fs.ReadFile(fsys, "index.html")
	if err != nil {
		http.Error(w, "missing index.html", http.StatusInternalServerError)
		return
	}
	head := `<head>
  <base href="/b/` + build + `/">
  <meta name="ds-build" content="` + build + `">`
	b = bytes.Replace(b, []byte("<head>"), []byte(head), 1)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(b)
}
