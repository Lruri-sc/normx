package main

import (
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// A merge from 3x-ui brings its new download addresses along without a conflict, and any one
// of them puts the original panel, or its script, back on somebody's server.
func TestDownloadsComeFromThisRepository(t *testing.T) {
	address := regexp.MustCompile(`(?i)https://(?:raw\.githubusercontent\.com|github\.com|api\.github\.com/repos)/([\w.-]+/(?:3x-ui|normx))/`)
	for _, pattern := range []string{"*.sh", "deploy/cloud-init/*.yaml", "internal/web/service/panel/panel.go"} {
		files, err := filepath.Glob(pattern)
		if err != nil {
			t.Fatal(err)
		}
		found := 0
		for _, file := range files {
			source, err := os.ReadFile(file)
			if err != nil {
				t.Fatal(err)
			}
			for _, match := range address.FindAllStringSubmatch(string(source), -1) {
				found++
				if match[1] != "Lruri-sc/normx" {
					t.Errorf("%s downloads from %s", file, match[1])
				}
			}
		}
		if found == 0 {
			t.Errorf("%s names no download address; follow it to where it went", pattern)
		}
	}
}
