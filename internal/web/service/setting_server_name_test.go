package service

import (
	"strings"
	"testing"
)

func TestServerNameReachesThePagesThatCannotReadSettings(t *testing.T) {
	initHappTestDB(t)
	s := &SettingService{}

	settings, err := s.GetAllSetting()
	if err != nil {
		t.Fatal(err)
	}
	if settings.ServerName != "" {
		t.Fatalf("fresh serverName = %q, want empty", settings.ServerName)
	}
	settings.ServerName = "  东京 1  "
	if err := s.UpdateAllSetting(settings, SecretClears{}); err != nil {
		t.Fatal(err)
	}
	defaults, err := s.GetDefaultSettings("panel.example")
	if err != nil {
		t.Fatal(err)
	}
	if got := defaults.(map[string]any)["serverName"]; got != "东京 1" {
		t.Fatalf("defaults serverName = %#v, want the trimmed name", got)
	}
}

func TestServerNameLengthCountsCharacters(t *testing.T) {
	initHappTestDB(t)
	s := &SettingService{}
	settings, err := s.GetAllSetting()
	if err != nil {
		t.Fatal(err)
	}

	settings.ServerName = strings.Repeat("京", 64)
	if err := settings.CheckValid(); err != nil {
		t.Fatalf("64 characters refused: %v", err)
	}
	settings.ServerName = strings.Repeat("京", 65)
	if err := settings.CheckValid(); err == nil || !strings.Contains(err.Error(), "server name") {
		t.Fatalf("65 characters: err = %v, want one naming the server name", err)
	}
}
