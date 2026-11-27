.PHONY: test test-fast build run

# go vet + every Go test + the client's node tests (web/js_test.go).
test-fast:
	go vet ./... && go test ./...

test: test-fast

build:
	go build -ldflags "-X main.version=$$(git rev-parse --short HEAD)" -o dungeonslop .

# Live edits: the client is served from web/ on disk.
run:
	go run . --addr 127.0.0.1:8080 --dev web
