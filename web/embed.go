// Package web embeds the browser client served by the Go binary.
package web

import "embed"

//go:embed index.html style.css game third_party
var FS embed.FS
