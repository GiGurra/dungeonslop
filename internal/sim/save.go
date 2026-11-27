package sim

import (
	"encoding/json"
	"fmt"
)

// Saves: the whole world as JSON (the state itself, not a replay of commands, so a
// save survives rule changes; fields a newer version adds load as zero values).

// SaveVersion is the save format's version.
const SaveVersion = 1

type saveFile struct {
	Version int    `json:"version"`
	World   *World `json:"world"`
}

// Save returns the world as a save file.
func (w *World) Save() ([]byte, error) {
	return json.Marshal(saveFile{SaveVersion, w})
}

// Load reads a save file.
func Load(b []byte) (*World, error) {
	var f saveFile
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("reading save: %w", err)
	}
	if f.Version != SaveVersion || f.World == nil {
		return nil, fmt.Errorf("save version %d, want %d", f.Version, SaveVersion)
	}
	w := f.World
	if w.W <= 0 || w.H <= 0 || len(w.Tiles) != w.W*w.H {
		return nil, fmt.Errorf("save has a broken map (%dx%d, %d tiles)", w.W, w.H, len(w.Tiles))
	}
	return w, nil
}
