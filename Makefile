.PHONY: test test-fast sim build run

# go vet + every Go test + the client's node tests (web/js_test.go).
test-fast:
	go vet ./... && go test ./...

# Headless scenarios (cmd/sim, sim/scenarios): real server + Chrome in lockstep.
# One: make sim S=dig-drag. Contact sheet: out/snapshots/index.html.
sim:
	go run ./cmd/sim $(S)

test: test-fast sim

build:
	go build -ldflags "-X main.version=$$(git rev-parse --short HEAD)" -o dungeonslop .

# Live edits: the client is served from web/ on disk.
run:
	go run . --addr 127.0.0.1:8080 --dev web
