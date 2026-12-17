package frontend

import (
	"embed"
	"io/fs"

	"github.com/distr-sh/distr/internal/util"
)

//go:embed dist/*
var embeddedFsys embed.FS

func BrowserFS() fs.FS {
	return util.Require(fs.Sub(embeddedFsys, "dist/ui/browser"))
}

// OutputFS holds the files Angular writes next to the browser bundle, such as 3rdpartylicenses.txt.
func OutputFS() fs.FS {
	return util.Require(fs.Sub(embeddedFsys, "dist/ui"))
}
