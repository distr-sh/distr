package types

type PluginManifest struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Author      Author   `json:"author"`
	Homepage    string   `json:"homepage"`
	Repository  string   `json:"repository"`
	License     string   `json:"license"`
	Keywords    []string `json:"keywords"`
}

type Author struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}
