// Packs skills/distr for a release into dist/skill: assets/ holds the archives uploaded to the
// GitHub release of the tag, site/ the files synced to distr.sh that point at them.
//
// Run it from the repository root: go run ./skills <tag>
package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"time"

	"github.com/distr-sh/distr/skills/internal/types"
	"gopkg.in/yaml.v3"
)

// A release candidate is tagged before release-please bumps metadata.version, so the shipped
// SKILL.md takes its version from the tag.
var versionLine = regexp.MustCompile(`(?m)^(\s+version: )'[^']*'`)

// A fixed modification time keeps the archives from depending on when the files were checked out.
var modified = time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)

var distrAuthor = types.Author{Name: "Distr", URL: "https://distr.sh"}

const pluginDescription = "Use the Distr API and prepare and ship applications for self-hosted delivery with Distr, " +
	"whether on-premises or BYOC."

type file struct {
	path    string
	content []byte
}

func main() {
	if len(os.Args) != 2 {
		log.Fatal("usage: go run ./skills <tag>")
	}
	tag := os.Args[1]

	skill := readSkill(tag)
	skillMD := skill[0].content

	// The frontmatter is the first YAML document of SKILL.md, which a decoder reads up to the next "---".
	var meta struct{ Name, Description string }
	check(yaml.NewDecoder(bytes.NewReader(skillMD)).Decode(&meta))

	archive := zipFiles(skill)
	pluginArchive := zipFiles(pluginFiles(meta.Name, skill))

	assetURL := "https://github.com/distr-sh/distr/releases/download/" + tag + "/" + meta.Name
	index := types.DiscoveryIndex{
		Schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
		Skills: []types.DiscoverySkill{{
			Name:        meta.Name,
			Type:        "archive",
			Description: meta.Description,
			URL:         assetURL + ".zip",
			Digest:      "sha256:" + sha256Hex(archive),
		}},
	}
	claudeMarketplace := types.Marketplace{
		Name:     "distr",
		Owner:    distrAuthor,
		Metadata: types.MarketplaceMetadata{Description: "Skills for Distr"},
		Plugins: []types.MarketplacePlugin{{
			Name:        meta.Name,
			Description: meta.Description,
			Version:     tag,
			Source: types.PluginSource{
				Source: "archive",
				URL:    assetURL + "-claude-plugin.zip",
				SHA256: sha256Hex(pluginArchive),
			},
		}},
	}

	site := "site/.well-known/agent-skills/"
	writeFiles("dist/skill", []file{
		{"assets/" + meta.Name + ".zip", archive},
		{"assets/" + meta.Name + "-claude-plugin.zip", pluginArchive},
		{site + "index.json", marshal(index)},
		{site + "marketplace.json", marshal(claudeMarketplace)},
		{site + meta.Name + "/SKILL.md", skillMD},
	})
}

// readSkill returns the files of skills/distr, SKILL.md first and with the tag as its version.
func readSkill(tag string) []file {
	skillFS := os.DirFS("skills/distr")
	skillMD := must(fs.ReadFile(skillFS, "SKILL.md"))
	if !versionLine.Match(skillMD) {
		log.Fatal("skills/distr/SKILL.md has no metadata.version")
	}

	files := []file{{"SKILL.md", versionLine.ReplaceAll(skillMD, []byte("${1}'"+tag+"'"))}}
	check(fs.WalkDir(skillFS, ".", func(path string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() && path != "SKILL.md" {
			files = append(files, file{path, must(fs.ReadFile(skillFS, path))})
		}
		return err
	}))
	return files
}

// pluginFiles lays the skill out as a Claude Code plugin.
func pluginFiles(name string, skill []file) []file {
	manifest := types.PluginManifest{
		Name:        name,
		Description: pluginDescription,
		Author:      distrAuthor,
		Homepage:    "https://distr.sh/docs/integrations/skills/",
		Repository:  "https://github.com/distr-sh/distr",
		License:     "Apache-2.0",
		Keywords:    []string{"distr", "self-hosted", "on-prem", "byoc", "docker", "docker-compose", "helm", "kubernetes"},
	}
	files := make([]file, 0, len(skill)+1)
	files = append(files, file{".claude-plugin/plugin.json", marshal(manifest)})
	for _, f := range skill {
		files = append(files, file{"skills/" + name + "/" + f.path, f.content})
	}
	return files
}

func zipFiles(files []file) []byte {
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for _, f := range files {
		header := &zip.FileHeader{Name: f.path, Method: zip.Deflate, Modified: modified}
		header.SetMode(0o644)
		entry := must(w.CreateHeader(header))
		must(entry.Write(f.content))
	}
	check(w.Close())
	return buf.Bytes()
}

func marshal(v any) []byte {
	return append(must(json.MarshalIndent(v, "", "  ")), '\n')
}

// writeFiles replaces dir with the given files.
func writeFiles(dir string, files []file) {
	check(os.RemoveAll(dir))
	for _, f := range files {
		path := filepath.Join(dir, f.path)
		check(os.MkdirAll(filepath.Dir(path), 0o755))
		check(os.WriteFile(path, f.content, 0o644))
	}
}

func sha256Hex(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func must[T any](v T, err error) T {
	check(err)
	return v
}

func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}
