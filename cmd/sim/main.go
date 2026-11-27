// Command sim plays scripted scenarios (sim/scenarios/*.json) against an in-process
// server in test mode with headless Chrome, and writes what it saw (PNG + state JSON)
// so agents and CI can see and drive the game without a display.
//
//	go run ./cmd/sim                 # every scenario
//	go run ./cmd/sim dig-drag        # one (or more) by name
//	go run ./cmd/sim -list
//
// Everything runs in lockstep: the server ticks only when the page asks (app
// Options.TestClock, the page's __ds.step), and the page's clocks, timers and
// animation frames run on a virtual clock (vclock.js, 100 ms of frames per tick). So
// a scenario plays the same on any machine. Wall time is left only for hang guards
// (marked `wall:`). Output: out/snapshots/<scenario>/<NN>-<name>.png/.json,
// fail.png/.json when a step fails, and out/snapshots/index.html.
package main

import (
	_ "embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/gigurra/dungeonslop/internal/app"
	"github.com/gigurra/dungeonslop/web"
)

// Scenario is one file in sim/scenarios.
//
//	{"description": "...", "seed": 1, "steps": [
//	  {"ticks": 10},                         10 server ticks, each followed by its 100 ms of frames
//	  {"frames": 50},                        50 ms of frames, no server time
//	  {"key": "3"},                          a real key press (keyDown + keyUp)
//	  {"key": "w", "hold": 300},             ... held for 300 ms of frames (the camera keys)
//	  {"key": "B", "shift": true},           ... with Shift held
//	  {"click": ".tools button", "text": "Pen"}   a real click on the first match (containing text)
//	  {"click": "input", "at": [0.1, 0.5]}  ... at that fraction of its box (default the center)
//	  {"clickAt": [640, 360]},               a real click at viewport px
//	  {"drag": [[23, 16], [25, 16]]},        a real left-button drag from tile to tile (centers)
//	  {"drag": [[20, 16], [22, 16]], "button": "right"}   ... with another button (pan)
//	  {"drag": [[20, 16], [22, 16]], "held": true}   ... the button stays down (mid-drag state)
//	  {"release": true},                     releases a held drag where it ended
//	  {"wheel": [20, 16, -120]},             a real wheel event over a tile (deltaY < 0: zoom in)
//	  {"clickTile": [21, 16]},               a real click on a tile's center
//	  {"clickHero": 5},                      move onto unit 5 (a hero or a gremlin) where it is drawn, then click
//	  {"clickHero": 1, "button": "right"}    ... clickTile and clickHero take a button too
//	  {"call": "send", "args": [{...}]},     any window.__ds method (web/game/testapi.js); a call is
//	                                         not player input, so it covers no registry action
//	  {"expect": {"path": "mana", "eq": 400}},   assert on __ds.state() (query.go)
//	  {"until": {"path": "heroes.#", "eq": 1}, "max": 300}  tick until it holds (max ticks, default 600)
//	  {"snapshot": "name"}                   PNG + state JSON
//	]}
//
// The UI action registry (web/game/actions.js): a full run (no scenario names) fails
// when an action has no passing scenario that performed it with real input, unless
// sim/registry-exempt.json exempts it with a reason. Any step fails when the page
// shows a button or input without a data-action (it would escape the registry).
type Scenario struct {
	Description string `json:"description"`
	Seed        uint32 `json:"seed"`
	Steps       []Step `json:"steps"`
}

// Step is one action: exactly one of its action fields is set (validate).
type Step struct {
	Ticks     int         `json:"ticks,omitempty"`
	Frames    int         `json:"frames,omitempty"`
	Key       string      `json:"key,omitempty"`
	Hold      int         `json:"hold,omitempty"`  // with key: ms held
	Shift     bool        `json:"shift,omitempty"` // with key: Shift held
	Click     string      `json:"click,omitempty"`
	Text      string      `json:"text,omitempty"` // with click
	At        []float64   `json:"at,omitempty"`   // with click: where in its box, [fx, fy] (default the center)
	ClickAt   []float64   `json:"clickAt,omitempty"`
	Drag      [][]float64 `json:"drag,omitempty"`
	Button    string      `json:"button,omitempty"` // with drag, clickTile, clickHero: left (default), right, middle
	Held      bool        `json:"held,omitempty"`   // with drag: don't release (a later release step does)
	Release   bool        `json:"release,omitempty"`
	Wheel     []float64   `json:"wheel,omitempty"`
	ClickTile []float64   `json:"clickTile,omitempty"`
	ClickHero int         `json:"clickHero,omitempty"`
	Call      string      `json:"call,omitempty"`
	Args      []any       `json:"args,omitempty"`
	Expect    *Expect     `json:"expect,omitempty"`
	Until     *Expect     `json:"until,omitempty"`
	Max       int         `json:"max,omitempty"` // with until
	Snapshot  string      `json:"snapshot,omitempty"`
}

func (s Step) actions() []string {
	var a []string
	add := func(on bool, name string) {
		if on {
			a = append(a, name)
		}
	}
	add(s.Ticks > 0, "ticks")
	add(s.Frames > 0, "frames")
	add(s.Key != "", "key")
	add(s.Click != "", "click")
	add(s.ClickAt != nil, "clickAt")
	add(s.Drag != nil, "drag")
	add(s.Release, "release")
	add(s.Wheel != nil, "wheel")
	add(s.ClickTile != nil, "clickTile")
	add(s.ClickHero != 0, "clickHero")
	add(s.Call != "", "call")
	add(s.Expect != nil, "expect")
	add(s.Until != nil, "until")
	add(s.Snapshot != "", "snapshot")
	return a
}

// validate: every step does one thing, and the scenario asserts something.
func (sc Scenario) validate() error {
	asserts := false
	for i, s := range sc.Steps {
		a := s.actions()
		if len(a) != 1 {
			return fmt.Errorf("step %d: want exactly one action, have %v", i+1, a)
		}
		switch {
		case s.Text != "" && s.Click == "":
			return fmt.Errorf("step %d: text goes with click", i+1)
		case s.At != nil && (s.Click == "" || len(s.At) != 2):
			return fmt.Errorf("step %d: at goes with click, as [fx, fy]", i+1)
		case s.Max != 0 && s.Until == nil:
			return fmt.Errorf("step %d: max goes with until", i+1)
		case s.Shift && s.Key == "":
			return fmt.Errorf("step %d: shift goes with key", i+1)
		case s.Held && s.Drag == nil:
			return fmt.Errorf("step %d: held goes with drag", i+1)
		case s.Hold != 0 && s.Key == "":
			return fmt.Errorf("step %d: hold goes with key", i+1)
		case s.Button != "" && s.Drag == nil && s.ClickTile == nil && s.ClickHero == 0:
			return fmt.Errorf("step %d: button goes with drag, clickTile or clickHero", i+1)
		case s.Button != "" && s.Button != "left" && s.Button != "right" && s.Button != "middle":
			return fmt.Errorf("step %d: button %q: want left, right or middle", i+1, s.Button)
		case s.Wheel != nil && len(s.Wheel) != 3:
			return fmt.Errorf("step %d: wheel wants [x, y, deltaY]", i+1)
		case s.ClickAt != nil && len(s.ClickAt) != 2, s.ClickTile != nil && len(s.ClickTile) != 2:
			return fmt.Errorf("step %d: want [x, y]", i+1)
		case s.Drag != nil && (len(s.Drag) != 2 || len(s.Drag[0]) != 2 || len(s.Drag[1]) != 2):
			return fmt.Errorf("step %d: drag wants [[x0, y0], [x1, y1]]", i+1)
		}
		for _, e := range []*Expect{s.Expect, s.Until} {
			if e == nil {
				continue
			}
			if e.Path == "" || e.empty() {
				return fmt.Errorf("step %d: an expectation needs a path and a comparison", i+1)
			}
			asserts = true
		}
	}
	if !asserts {
		return errors.New("asserts nothing: add an expect or until step (snapshots are for eyes)")
	}
	return nil
}

//go:embed vclock.js
var vclockJS string

// noDrawJS: the pages' frames skip the GPU draw (software GL costs whole cores a
// frame); a snapshot draws one (__ds.draw). No assertion reads pixels.
const noDrawJS = "window.__dsNoDraw = true;"

var (
	dir     = flag.String("scenarios", "sim/scenarios", "scenario directory")
	outDir  = flag.String("out", "out/snapshots", "output directory")
	webDir  = flag.String("dev", "web", "serve the client from this directory (empty: the embedded copy)")
	list    = flag.Bool("list", false, "list the scenarios and exit")
	noShots = flag.Bool("no-shots", false, "snapshot steps write only the state JSON (a failed step still gets fail.png)")
	width   = flag.Int("width", 1280, "viewport width (CSS px)")
	height  = flag.Int("height", 720, "viewport height (CSS px)")
)

func main() {
	flag.Parse()
	log.SetFlags(0)
	names, err := scenarioNames(*dir)
	if err != nil {
		log.Fatal(err)
	}
	if *list {
		for _, n := range names {
			sc, err := loadScenario(*dir, n)
			if err != nil {
				log.Fatal(err)
			}
			fmt.Printf("%-20s %s\n", n, sc.Description)
		}
		return
	}
	if flag.NArg() > 0 {
		names = flag.Args()
	}
	b, err := launchBrowser(*width, *height, true)
	if err != nil {
		log.Fatal(err)
	}
	defer b.close()
	var failed []string
	shots := map[string][]string{}
	reg := &registry{covered: map[string]string{}}
	for _, n := range names {
		t0 := time.Now() // wall: report how long a scenario took
		files, err := runScenario(b, n, reg)
		shots[n] = files
		took := time.Since(t0).Round(time.Millisecond) // wall: report
		if err != nil {
			log.Printf("FAIL %s (%v): %v", n, took, err)
			failed = append(failed, n)
			continue
		}
		log.Printf("ok   %s (%v)", n, took)
	}
	writeIndex(shots)
	if flag.NArg() == 0 { // the registry needs every scenario
		exempt, err := loadExempt(filepath.Join(filepath.Dir(*dir), "registry-exempt.json"))
		if err == nil {
			err = reg.check(exempt)
		}
		if err != nil {
			log.Printf("FAIL registry: %v", err)
			failed = append(failed, "registry")
		} else {
			log.Printf("ok   registry: %d actions, every one performed by a passing scenario or exempt", len(reg.all))
		}
	}
	if len(failed) > 0 {
		log.Printf("FAIL: %s", strings.Join(failed, " "))
		b.close()
		os.Exit(1)
	}
}

func scenarioNames(dir string) ([]string, error) {
	files, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return nil, err
	}
	var names []string
	for _, f := range files {
		names = append(names, strings.TrimSuffix(filepath.Base(f), ".json"))
	}
	sort.Strings(names)
	return names, nil
}

func loadScenario(dir, name string) (Scenario, error) {
	var sc Scenario
	f, err := os.Open(filepath.Join(dir, name+".json"))
	if err != nil {
		return sc, err
	}
	defer f.Close()
	d := json.NewDecoder(f)
	d.DisallowUnknownFields()
	if err := d.Decode(&sc); err != nil {
		return sc, fmt.Errorf("%s: %w", name, err)
	}
	if err := sc.validate(); err != nil {
		return sc, fmt.Errorf("%s: %w", name, err)
	}
	return sc, nil
}

// serve starts a test-mode server for one scenario on a free local port.
func serve(seed uint32) (url string, stop func(), err error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", nil, err
	}
	h := app.New(app.Options{Version: "sim", Dev: *webDir, Client: web.FS, Seed: seed, TestClock: true})
	srv := &http.Server{Handler: h}
	go srv.Serve(ln)
	return "http://" + ln.Addr().String() + "/?test=1", func() { srv.Close() }, nil
}

// run is one scenario in progress.
type run struct {
	name string
	p    *page
	out  string
	n    int      // snapshots written
	shot []string // PNGs written (relative to *outDir)
	// The registry as the page reports it: every action, and those done so far.
	all, done []string
	held      *heldDrag // a drag whose button is still down (drag with held)
}

// heldDrag is where a held drag ended, and its button.
type heldDrag struct {
	at     [2]float64
	button string
}

func runScenario(b *browser, name string, reg *registry) ([]string, error) {
	sc, err := loadScenario(*dir, name)
	if err != nil {
		return nil, err
	}
	url, stop, err := serve(sc.Seed)
	if err != nil {
		return nil, err
	}
	defer stop()
	p, err := b.newPage(url, *width, *height, pageInit{scripts: []string{vclockJS, noDrawJS}})
	if err != nil {
		return nil, err
	}
	defer p.dispose()
	r := &run{name: name, p: p, out: filepath.Join(*outDir, name)}
	_ = os.RemoveAll(r.out)
	if err := os.MkdirAll(r.out, 0o755); err != nil {
		return nil, err
	}
	if err := r.boot(); err != nil {
		return nil, r.fail(0, err)
	}
	for i, s := range sc.Steps {
		if err := r.step(s); err != nil {
			return r.shot, r.fail(i+1, err)
		}
		if err := r.actions(); err != nil {
			return r.shot, r.fail(i+1, err)
		}
		if logs := b.takeLogs(p.session); len(logs) > 0 {
			for _, l := range logs {
				if strings.HasPrefix(l, "exception:") {
					return r.shot, r.fail(i+1, errors.New(l))
				}
				log.Printf("  %s: %s", name, l)
			}
		}
	}
	reg.add(name, r.all, r.done)
	return r.shot, nil
}

// actions reads the page's registry record (__ds.actions) into r.reg, and fails
// when a control on the page is not tagged with its action.
func (r *run) actions() error {
	var a struct {
		All      []string `json:"all"`
		Done     []string `json:"done"`
		Untagged []string `json:"untagged"`
	}
	if err := r.p.eval("__ds.actions()", &a); err != nil {
		return err
	}
	if len(a.Untagged) > 0 {
		return fmt.Errorf("controls without a data-action (add them to web/game/actions.js): %s", strings.Join(a.Untagged, " | "))
	}
	r.all, r.done = a.All, a.Done
	return nil
}

// boot waits for the page's test API and the first snapshot, then runs one tick's
// frames so the first frame is drawn. The load is the browser's own work, so its
// wait is on wall time (a hang guard, not game time).
func (r *run) boot() error {
	for i := 0; ; i++ {
		var ok bool
		if err := r.p.eval("typeof window.__ds === 'object' && typeof window.__vclock === 'object'", &ok); err == nil && ok {
			break
		}
		if i == 150 {
			return errors.New("no test API (window.__ds) after 15 s")
		}
		time.Sleep(100 * time.Millisecond) // wall: polls the page load; hang guard 15 s
	}
	// One drawn frame: the view's first draw sets up the camera (Render3D focuses on
	// the Heart), so -no-shots runs see the same view as runs with shots.
	return r.p.eval("__ds.ready().then(() => __ds.frames(100)).then(() => __ds.draw())", nil)
}

func (r *run) state() (any, error) {
	var v any
	err := r.p.eval("__ds.state()", &v)
	return v, err
}

func (r *run) step(s Step) error {
	p := r.p
	if s.Shift {
		p.mods = 8
		defer func() { p.mods = 0 }()
	}
	switch {
	case s.Ticks > 0:
		return p.eval(fmt.Sprintf("__ds.step(%d)", s.Ticks), nil)
	case s.Frames > 0:
		return p.eval(fmt.Sprintf("__ds.frames(%d)", s.Frames), nil)
	case s.Key != "" && s.Hold > 0:
		if err := p.keyEvent("keyDown", s.Key); err != nil {
			return err
		}
		if err := p.eval(fmt.Sprintf("__ds.frames(%d)", s.Hold), nil); err != nil {
			return err
		}
		return p.keyEvent("keyUp", s.Key)
	case s.Key != "":
		return p.key(s.Key)
	case s.Click != "":
		var at *struct {
			X, Y  float64
			Under string // what a click there would hit instead ("": e itself)
		}
		fx, fy := 0.5, 0.5
		if s.At != nil {
			fx, fy = s.At[0], s.At[1]
		}
		js := fmt.Sprintf(`(() => {
  const e = [...document.querySelectorAll(%q)].find((e) => e.textContent.includes(%q));
  if (!e) return null;
  const r = e.getBoundingClientRect(), x = r.left + r.width * %v, y = r.top + r.height * %v;
  const hit = document.elementFromPoint(x, y);
  return { x, y, under: hit && e.contains(hit) ? '' : (hit ? hit.outerHTML.slice(0, 60) : 'nothing') };
})()`, s.Click, s.Text, fx, fy)
		if err := p.eval(js, &at); err != nil {
			return err
		}
		if at == nil {
			return fmt.Errorf("click: no %q containing %q", s.Click, s.Text)
		}
		if at.Under != "" { // a player could not click it either
			return fmt.Errorf("click: %q %q is covered by %s", s.Click, s.Text, at.Under)
		}
		return r.click(at.X, at.Y)
	case s.ClickAt != nil:
		return r.click(s.ClickAt[0], s.ClickAt[1])
	case s.ClickTile != nil:
		at, err := r.screen(s.ClickTile)
		if err != nil {
			return err
		}
		return r.clickView(at[0], at[1], s.Button)
	case s.Drag != nil:
		a, err := r.screen(s.Drag[0])
		if err != nil {
			return err
		}
		z, err := r.screen(s.Drag[1])
		if err != nil {
			return err
		}
		for _, e := range []struct {
			typ  string
			at   [2]float64
			down bool
		}{{"mouseMoved", a, false}, {"mousePressed", a, true}, {"mouseMoved", z, true}, {"mouseReleased", z, false}} {
			if e.typ == "mouseReleased" && s.Held {
				r.held = &heldDrag{z, s.Button}
				break
			}
			if err := p.mouseButton(e.typ, e.at[0], e.at[1], e.down, s.Button); err != nil {
				return err
			}
		}
		return nil
	case s.Release:
		if r.held == nil {
			return errors.New("release: no held drag")
		}
		h := r.held
		r.held = nil
		return p.mouseButton("mouseReleased", h.at[0], h.at[1], false, h.button)
	case s.Wheel != nil:
		at, err := r.screen(s.Wheel[:2])
		if err != nil {
			return err
		}
		if err := p.mouse("mouseMoved", at[0], at[1], false); err != nil {
			return err
		}
		return p.b.call(p.session, "Input.dispatchMouseEvent", map[string]any{"type": "mouseWheel", "x": at[0], "y": at[1], "deltaX": 0, "deltaY": s.Wheel[2]}, nil)
	case s.ClickHero != 0:
		var at *struct{ X, Y float64 }
		if err := p.eval(fmt.Sprintf("__ds.heroScreen(%d)", s.ClickHero), &at); err != nil {
			return err
		}
		if at == nil {
			return fmt.Errorf("clickHero: unit %d is not where a click can pick it", s.ClickHero)
		}
		return r.clickView(at.X, at.Y, s.Button)
	case s.Call != "":
		js, err := callExpr(s.Call, s.Args)
		if err != nil {
			return err
		}
		return p.eval(js, nil)
	case s.Expect != nil:
		st, err := r.state()
		if err != nil {
			return err
		}
		if msg := s.Expect.check(st); msg != "" {
			return errors.New(msg)
		}
		return nil
	case s.Until != nil:
		limit := s.Max
		if limit == 0 {
			limit = 600
		}
		for i := 0; ; i++ {
			st, err := r.state()
			if err != nil {
				return err
			}
			msg := s.Until.check(st)
			if msg == "" {
				return nil
			}
			if i == limit {
				return fmt.Errorf("after %d ticks: %s", limit, msg)
			}
			if err := p.eval("__ds.step(1)", nil); err != nil {
				return err
			}
		}
	case s.Snapshot != "":
		r.n++
		return r.snapshot(fmt.Sprintf("%02d-%s", r.n, s.Snapshot), !*noShots)
	}
	return errors.New("empty step")
}

// screen is a viewport point where a click picks tile t (its center when the view
// shows it there: __ds.tileScreen). A tile the view hides is an error.
func (r *run) screen(t []float64) ([2]float64, error) {
	var at *struct{ X, Y float64 }
	if err := r.p.eval(fmt.Sprintf("__ds.tileScreen(%v, %v)", t[0], t[1]), &at); err != nil {
		return [2]float64{}, err
	}
	if at == nil {
		return [2]float64{}, fmt.Errorf("tile %v,%v is not visible in the view (behind a wall, or off screen)", t[0], t[1])
	}
	return [2]float64{at.X, at.Y}, nil
}

// callExpr is the page expression for {"call": name, "args": [...]}: no args is ().
func callExpr(name string, args []any) (string, error) {
	if args == nil {
		args = []any{}
	}
	b, err := json.Marshal(args)
	return fmt.Sprintf("__ds[%q](...%s)", name, b), err
}

// clickView clicks the game view at (x, y): it fails if a HUD element is on top
// there (a player could not click through it either).
func (r *run) clickView(x, y float64, button string) error {
	var under string
	js := fmt.Sprintf("(() => { const e = document.elementFromPoint(%v, %v); return e && e.id === 'view' ? '' : (e ? e.outerHTML.slice(0, 60) : 'nothing'); })()", x, y)
	if err := r.p.eval(js, &under); err != nil {
		return err
	}
	if under != "" {
		return fmt.Errorf("the view at %.0f,%.0f is covered by %s", x, y, under)
	}
	if button != "" && button != "left" {
		if err := r.p.mouse("mouseMoved", x, y, false); err != nil {
			return err
		}
		if err := r.p.mouseButton("mousePressed", x, y, true, button); err != nil {
			return err
		}
		return r.p.mouseButton("mouseReleased", x, y, false, button)
	}
	return r.click(x, y)
}

// click moves the mouse there first (hover state, as a hand would), then clicks.
func (r *run) click(x, y float64) error {
	if err := r.p.mouse("mouseMoved", x, y, false); err != nil {
		return err
	}
	return r.p.click(x, y)
}

// snapshot writes name.json (the state and the page's console warnings) and, with
// png, draws one frame and writes name.png.
func (r *run) snapshot(name string, png bool) error {
	st, err := r.state()
	if err != nil {
		return err
	}
	j, _ := json.MarshalIndent(st, "", " ")
	if err := os.WriteFile(filepath.Join(r.out, name+".json"), j, 0o644); err != nil {
		return err
	}
	if !png {
		return nil
	}
	if err := r.p.eval("__ds.draw()", nil); err != nil {
		return err
	}
	img, err := r.p.screenshot()
	if err != nil {
		return err
	}
	r.shot = append(r.shot, filepath.Join(r.name, name+".png"))
	return os.WriteFile(filepath.Join(r.out, name+".png"), img, 0o644)
}

// fail saves fail.png/.json for a failed step and returns the error, with the step.
func (r *run) fail(step int, err error) error {
	if serr := r.snapshot("fail", true); serr != nil {
		log.Printf("  %s: fail snapshot: %v", r.name, serr)
	}
	return fmt.Errorf("step %d: %w (see %s)", step, err, filepath.Join(r.out, "fail.png"))
}

// writeIndex writes the contact sheet: every PNG of this run, by scenario.
func writeIndex(shots map[string][]string) {
	var sb strings.Builder
	sb.WriteString("<!doctype html><meta charset=utf-8><title>dungeonslop snapshots</title><style>body{background:#111;color:#ddd;font:14px sans-serif}img{width:420px;margin:4px;border:1px solid #333}</style>\n")
	names := make([]string, 0, len(shots))
	for n := range shots {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		fmt.Fprintf(&sb, "<h2>%s</h2>\n", html.EscapeString(n))
		for _, f := range shots[n] {
			fmt.Fprintf(&sb, "<a href=%q><img src=%q title=%q></a>\n", f, f, html.EscapeString(filepath.Base(f)))
		}
	}
	_ = os.MkdirAll(*outDir, 0o755)
	_ = os.WriteFile(filepath.Join(*outDir, "index.html"), []byte(sb.String()), 0o644)
}
