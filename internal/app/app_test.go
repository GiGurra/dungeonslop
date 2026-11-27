package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/gigurra/dungeonslop/internal/sim"
	"github.com/gorilla/websocket"
)

type snap struct {
	T     string `json:"t"`
	Speed int    `json:"speed"`
	sim.Snapshot
}

func TestSessionTilesOnlyWhenChanged(t *testing.T) {
	s := NewSession(1)
	var first, second, third snap
	json.Unmarshal(s.Tick(), &first)
	json.Unmarshal(s.Tick(), &second)
	if len(first.Tiles) == 0 || len(second.Tiles) != 0 {
		t.Fatalf("tiles: first %d, second %d; want all, then none", len(first.Tiles), len(second.Tiles))
	}
	s.Handle(In{T: "cmd", Cmd: sim.Cmd{T: "dig", X0: 23, Y0: 16, X1: 23, Y1: 16}})
	json.Unmarshal(s.Tick(), &third)
	if len(third.Tiles) == 0 {
		t.Fatal("tiles changed but were not sent")
	}
}

func TestSessionSpeed(t *testing.T) {
	s := NewSession(1)
	s.Handle(In{T: "speed", Speed: 3})
	s.Tick()
	if s.W.Tick != 3 {
		t.Fatalf("tick %d after one clock tick at speed 3", s.W.Tick)
	}
	s.Handle(In{T: "speed", Speed: 0})
	s.Tick()
	if s.W.Tick != 3 {
		t.Fatal("paused session moved")
	}
}

// The whole path: page served, a websocket session, a command, ticks from a channel.
func TestServeOverWebsocket(t *testing.T) {
	tick := make(chan struct{})
	h := New(Options{
		Version: "test",
		Client:  fstest.MapFS{"index.html": {Data: []byte("<title>Dungeon Slop</title>")}},
		Ticks:   func() (<-chan struct{}, func()) { return tick, func() {} },
	})
	srv := httptest.NewServer(h)
	defer srv.Close()

	res, err := http.Get(srv.URL + "/")
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("page: %v %v", err, res)
	}
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	var s snap
	if err := c.ReadJSON(&s); err != nil || s.T != "snap" || s.Tick != 1 {
		t.Fatalf("first snapshot: %v %+v", err, s.Tick)
	}
	c.WriteJSON(In{T: "cmd", Cmd: sim.Cmd{T: "build", X0: 18, Y0: 14, X1: 18, Y1: 14, Room: "pen"}})
	// The command may land before or after the next tick; tick until it shows.
	for range 5 {
		tick <- struct{}{}
		if err := c.ReadJSON(&s); err != nil {
			t.Fatal(err)
		}
		if s.Mana < sim.StartMana {
			return
		}
	}
	t.Fatalf("build never applied: mana %d", s.Mana)
}

func dialTest(t *testing.T, o Options) *websocket.Conn {
	t.Helper()
	o.Client = fstest.MapFS{"index.html": {Data: []byte("x")}}
	srv := httptest.NewServer(New(o))
	t.Cleanup(srv.Close)
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

// --test: the client steps the clock; commands sent before a tick land in it, every
// tick sends its snapshot, then the ack. Nothing waits on real time.
func TestTestClockLockstep(t *testing.T) {
	c := dialTest(t, Options{TestClock: true, Ticks: func() (<-chan struct{}, func()) { panic("TestClock must not use Ticks") }})
	var s snap
	if err := c.ReadJSON(&s); err != nil || s.Tick != 1 {
		t.Fatalf("first snapshot: %v tick %d", err, s.Tick)
	}
	c.WriteJSON(In{T: "cmd", Cmd: sim.Cmd{T: "build", X0: 18, Y0: 14, X1: 18, Y1: 14, Room: "pen"}})
	c.WriteJSON(In{T: "tick", N: 3})
	var ticks []int
	for {
		var m struct {
			T    string `json:"t"`
			Tick int    `json:"tick"`
			Mana int    `json:"mana"`
		}
		if err := c.ReadJSON(&m); err != nil {
			t.Fatal(err)
		}
		if m.T == "ticked" {
			if m.Tick != 4 {
				t.Fatalf("ack at tick %d, want 4", m.Tick)
			}
			break
		}
		if len(ticks) == 0 && m.Mana >= sim.StartMana-50 {
			t.Fatalf("the command did not land in the first stepped tick: mana %d", m.Mana)
		}
		ticks = append(ticks, m.Tick)
	}
	if len(ticks) != 3 || ticks[0] != 2 || ticks[2] != 4 {
		t.Fatalf("snapshots at ticks %v, want [2 3 4]", ticks)
	}
}

// Outside --test a client cannot move the clock.
func TestTickIgnoredWithoutTestClock(t *testing.T) {
	tick := make(chan struct{})
	c := dialTest(t, Options{Ticks: func() (<-chan struct{}, func()) { return tick, func() {} }})
	var s snap
	c.ReadJSON(&s)
	c.WriteJSON(In{T: "tick", N: 5})
	c.WriteJSON(In{T: "speed", Speed: 1}) // read after the tick message
	tick <- struct{}{}
	if err := c.ReadJSON(&s); err != nil || s.T != "snap" || s.Tick != 2 {
		t.Fatalf("after a client tick request: %v %q tick %d, want snap at tick 2", err, s.T, s.Tick)
	}
}

// "grant" is test-mode setup: an artifact found, its room unlocked. Ignored otherwise.
func TestGrantOnlyInTestMode(t *testing.T) {
	read := func(c *websocket.Conn) (m struct {
		T      string   `json:"t"`
		Locked []string `json:"locked"`
		Found  []any    `json:"found"`
	}) {
		for {
			if err := c.ReadJSON(&m); err != nil {
				t.Fatal(err)
			}
			if m.T == "snap" {
				return m
			}
		}
	}
	c := dialTest(t, Options{TestClock: true})
	read(c)
	c.WriteJSON(In{T: "grant", N: 1})
	c.WriteJSON(In{T: "grant", N: 1})  // twice: still once
	c.WriteJSON(In{T: "grant", N: 99}) // no such artifact
	c.WriteJSON(In{T: "tick", N: 1})
	if m := read(c); len(m.Found) != 1 || slices.Contains(m.Locked, "library") || !slices.Contains(m.Locked, "golem") {
		t.Fatalf("after grant 1: found %v, locked %v", m.Found, m.Locked)
	}

	tick := make(chan struct{})
	c = dialTest(t, Options{Ticks: func() (<-chan struct{}, func()) { return tick, func() {} }})
	read(c)
	c.WriteJSON(In{T: "grant", N: 1})
	c.WriteJSON(In{T: "speed", Speed: 1})
	tick <- struct{}{}
	if m := read(c); len(m.Found) != 0 {
		t.Fatalf("granted without --test: %v", m.Found)
	}
}

// The page is never cached and points its client at /b/<build>/; files under the
// current build are immutable, under an older build served but not cached.
func TestBuildPrefixCaching(t *testing.T) {
	client := fstest.MapFS{
		"index.html":   {Data: []byte("<html><head><title>x</title></head><body><script type=\"module\" src=\"game/main.js\"></script></body></html>")},
		"game/main.js": {Data: []byte("console.log(1)")},
	}
	_, build := hashClient(client)
	srv := httptest.NewServer(New(Options{Client: client, Ticks: func() (<-chan struct{}, func()) { return nil, func() {} }}))
	defer srv.Close()
	get := func(path string) (*http.Response, string) {
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res, string(b)
	}
	res, page := get("/")
	if cc := res.Header.Get("Cache-Control"); cc != "no-store" {
		t.Errorf("page Cache-Control %q", cc)
	}
	if !strings.Contains(page, `<base href="/b/`+build+`/">`) || !strings.Contains(page, `content="`+build+`"`) {
		t.Errorf("page not stamped with build %s:\n%s", build, page)
	}
	res, body := get("/b/" + build + "/game/main.js")
	if res.StatusCode != 200 || body != "console.log(1)" || !strings.Contains(res.Header.Get("Cache-Control"), "immutable") {
		t.Errorf("current build file: %d %q %q", res.StatusCode, body, res.Header.Get("Cache-Control"))
	}
	if res.Header.Get("ETag") == "" {
		t.Error("no ETag")
	}
	res, _ = get("/b/0ld0ld0ld0l/game/main.js")
	if res.StatusCode != 200 || res.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("old build file: %d %q", res.StatusCode, res.Header.Get("Cache-Control"))
	}
	// A different client is a different build.
	client["game/main.js"] = &fstest.MapFile{Data: []byte("console.log(2)")}
	if _, b2 := hashClient(client); b2 == build {
		t.Error("changing a file kept the build")
	}
}

func TestSnapshotCarriesBuild(t *testing.T) {
	s := NewSession(1)
	s.Build = "abc123"
	var m struct{ Build string }
	json.Unmarshal(s.Tick(), &m)
	if m.Build != "abc123" {
		t.Fatalf("build %q", m.Build)
	}
}
