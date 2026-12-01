package web

import "embed"

// Files contains the exact Studio client served behind authentication.
//
//go:embed *.js *.css *.html *.md *.json *.pdf *.zip vendor
var Files embed.FS
