package assets

import "embed"

//go:embed login.html context/assistant.md context/specification.json
var Files embed.FS
