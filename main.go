// Command dungeonslop serves the browser client and runs the dungeons.
package main

import (
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/GiGurra/boa/pkg/boa"
	"github.com/gigurra/dungeonslop/internal/app"
	"github.com/gigurra/dungeonslop/internal/sim"
	"github.com/gigurra/dungeonslop/web"
	"github.com/spf13/cobra"
)

// version is set at build time: go build -ldflags "-X main.version=<sha>".
var version = "dev"

// Params is the command line (boa): long flags take two dashes, no one-letter flags; a
// flag beats its env var.
type Params struct {
	Addr string `descr:"listen address" default:":8080" env:"DUNGEONSLOP_ADDR"`
	Dev  string `descr:"serve the client from this directory instead of the embedded copy (live edits)" optional:"true" env:"DUNGEONSLOP_DEV"`
	Seed int    `descr:"seed for new dungeons" default:"1" env:"DUNGEONSLOP_SEED"`
	Data string `descr:"directory to save dungeons in (kept across restarts; empty: memory only)" optional:"true" env:"DUNGEONSLOP_DATA"`
	Test bool   `descr:"test mode: each client steps its own clock (lockstep, for cmd/sim and ?test=1); rules and pacing unchanged" optional:"true"`
}

func parseParams(args []string) (p Params, ran bool, err error) {
	err = boa.CmdT[Params]{
		Use:         "dungeonslop",
		Short:       "dungeonslop: the dungeon that farms its heroes",
		Args:        cobra.NoArgs,
		ParamEnrich: boa.ParamEnricherCombine(boa.ParamEnricherName, boa.ParamEnricherBool),
		RunFunc:     func(params *Params, _ *cobra.Command, _ []string) { p, ran = *params, true },
	}.RunArgsE(args)
	return p, ran, err
}

// wallTicks is the production clock: sim.TickHz ticks a second of real time. The one
// place game time meets the wall clock (TestWallClockOnlyHere).
func wallTicks() (<-chan struct{}, func()) {
	t := time.NewTicker(time.Second / sim.TickHz)
	out, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer t.Stop()
		for {
			select {
			case <-t.C:
				select {
				case out <- struct{}{}:
				case <-done:
					return
				}
			case <-done:
				return
			}
		}
	}()
	return out, func() { close(done) }
}

func main() {
	p, ran, err := parseParams(os.Args[1:])
	if err != nil {
		fmt.Fprintf(os.Stderr, "dungeonslop: %v (see --help)\n", err)
		os.Exit(2)
	}
	if !ran {
		return // --help
	}
	dungeons, err := app.NewDungeons(p.Data, uint32(p.Seed))
	if err != nil {
		fmt.Fprintf(os.Stderr, "dungeonslop: data dir: %v\n", err)
		os.Exit(1)
	}
	h := app.New(app.Options{Version: version, Dev: p.Dev, Client: web.FS, Ticks: wallTicks, Seed: uint32(p.Seed), TestClock: p.Test, Dungeons: dungeons})
	// A restart or deploy (SIGTERM) saves every dungeon first.
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGTERM, os.Interrupt)
	go func() {
		<-sig
		dungeons.SaveAll()
		slog.Info("dungeons saved, stopping", "kept", dungeons.Len())
		os.Exit(0)
	}()
	slog.Info("dungeonslop listening", "addr", p.Addr, "version", version, "dev", p.Dev, "test", p.Test, "data", p.Data, "dungeons", dungeons.Len())
	if err := http.ListenAndServe(p.Addr, h); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}
