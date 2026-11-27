package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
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
