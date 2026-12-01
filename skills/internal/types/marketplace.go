package types

type Marketplace struct {
	Name     string              `json:"name"`
	Owner    Author              `json:"owner"`
	Metadata MarketplaceMetadata `json:"metadata"`
	Plugins  []MarketplacePlugin `json:"plugins"`
}

type MarketplaceMetadata struct {
	Description string `json:"description"`
}

type MarketplacePlugin struct {
	Name        string       `json:"name"`
	Description string       `json:"description"`
	Version     string       `json:"version"`
	Source      PluginSource `json:"source"`
}

type PluginSource struct {
	Source string `json:"source"`
	URL    string `json:"url"`
	SHA256 string `json:"sha256"`
}
