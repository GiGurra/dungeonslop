# Dungeon Slop

A silly browser parody of dungeon-keeper games, with a twist: you are the dungeon, and
the heroes are not your enemies. They are your livestock, your customers and your
partners. Heroes come in for loot and experience; you feed on what they leave behind
(mana, effort, the occasional dramatic death) and grow. Kill them and they stop coming.

So the job is symbiosis: build rooms, traps and monsters that are *just* hard enough for
the heroes who visit, let them level up, and level up with them. A dungeon that is too
easy earns nothing; one that is too hard runs out of heroes (resurrection exists, but it
costs, and heroes remember).

Everything you see and hear is generated: shaders, code-built geometry, synthesized
sound and a deliberately silly formant text-to-voice. No textures, samples or models.

## Play

    go run . --addr 127.0.0.1:8080        # then open http://127.0.0.1:8080
    make run                              # same, serving web/ from disk for live edits

Dig (1) to mark rock for your gremlins, build Monster Pens (3), Spikes (4) and Treasure
(5) on dug floor, upgrade (6) them as your heroes level up, and use the Hand (8) to pick
a hero up and put them somewhere more educational. Right-drag pans, the wheel zooms,
space pauses.

## Develop

    make test-fast    # go vet + Go tests + the client's node tests + the sim cases

/dev/assets.html plays every synthesized sound and voice line and tunes the phonemes.

The game is one deterministic Go simulation (`internal/sim`): commands in, ticks, full
snapshots out. Scripted games live in `internal/sim/testdata/cases/*.json`; every command
has one. The client (`web/`, plain ES modules, Preact HUD) only draws and sends commands.

Status: first playable slice. MIT licensed.
