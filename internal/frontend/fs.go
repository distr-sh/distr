package frontend

import (
	"embed"
	"io/fs"
)

//go:embed dist/*
var embeddedFsys embed.FS

func BrowserFS() fs.FS {
	return sub("dist/ui/browser")
}

// OutputFS holds the files Angular writes next to the browser bundle, such as 3rdpartylicenses.txt.
func OutputFS() fs.FS {
	return sub("dist/ui")
}

func sub(dir string) fs.FS {
	if fs, err := fs.Sub(embeddedFsys, dir); err != nil {
		panic(err)
	} else {
		return fs
	}
}
