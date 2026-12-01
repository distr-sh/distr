package types

type DiscoveryIndex struct {
	Schema string           `json:"$schema"`
	Skills []DiscoverySkill `json:"skills"`
}

type DiscoverySkill struct {
	Name        string `json:"name"`
	Type        string `json:"type"`
	Description string `json:"description"`
	URL         string `json:"url"`
	Digest      string `json:"digest"`
}
