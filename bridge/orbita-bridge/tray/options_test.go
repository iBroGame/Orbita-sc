package main

import (
	"reflect"
	"strings"
	"testing"
)

func TestParseArgsDefaults(t *testing.T) {
	o := parseArgs(nil)
	if o.Demo || o.Console || o.Autostart || o.Port != 2943 {
		t.Fatalf("unexpected defaults: %+v", o)
	}
	if got := o.nodeArgs(); !reflect.DeepEqual(got, []string{"server.mjs", "--quiet"}) {
		t.Fatalf("nodeArgs = %v", got)
	}
}

func TestParseArgsDemoConsoleAutostartAndForward(t *testing.T) {
	o := parseArgs([]string{"--demo", "--console", "--autostart", "--port", "3000", "--sc-dir", `D:\Games\StarCitizen\LIVE`, "--pin", "ABC123", "--unknown"})
	if !o.Demo || !o.Console || !o.Autostart {
		t.Fatalf("flags not parsed: %+v", o)
	}
	if o.Port != 3000 {
		t.Fatalf("port = %d", o.Port)
	}
	want := []string{"server.mjs", "--quiet", "--demo", "--port", "3000", "--sc-dir", `D:\Games\StarCitizen\LIVE`, "--pin", "ABC123"}
	if got := o.nodeArgs(); !reflect.DeepEqual(got, want) {
		t.Fatalf("nodeArgs = %v, want %v", got, want)
	}
}

func TestParseArgsSlashStyle(t *testing.T) {
	o := parseArgs([]string{"/demo"})
	if !o.Demo {
		t.Fatal("/demo should enable demo")
	}
}

func TestTooltipAndStatusMenu(t *testing.T) {
	if got := tooltipText(nil, ""); got != "ORBITA Bridge · запуск…" {
		t.Fatalf("tooltip start = %q", got)
	}
	live := &trayStatus{Mode: "sc50", ModeLabel: "LIVE", GameStatus: "connected", Port: 2943, LanIP: "192.168.1.8"}
	if got := tooltipText(live, ""); got != "ORBITA Bridge · LIVE · :2943 · игра подключена" {
		t.Fatalf("tooltip live = %q", got)
	}
	demo := &trayStatus{Mode: "demo", ModeLabel: "DEMO", GameStatus: "demo", Port: 2943, LanIP: "192.168.1.8"}
	if got := statusMenuText(demo, ""); got != "Статус: DEMO · порт 2943 · 192.168.1.8 · демо-симулятор" {
		t.Fatalf("menu demo = %q", got)
	}
	if got := statusMenuText(nil, "порт 2943 занят"); got != "Статус: порт 2943 занят" {
		t.Fatalf("menu problem = %q", got)
	}
	long := &trayStatus{Mode: "sc50", ModeLabel: strings.Repeat("X", 300), Port: 1}
	if n := len([]rune(tooltipText(long, ""))); n > 120 {
		t.Fatalf("tooltip too long: %d", n)
	}
}

func TestAutostartCommandQuoting(t *testing.T) {
	if got := autostartCommand(`C:\Games\Orbita Bridge\OrbitaBridge.exe`); got != `"C:\Games\Orbita Bridge\OrbitaBridge.exe" --autostart` {
		t.Fatalf("quoted = %s", got)
	}
	if got := autostartCommand(`C:\Orbita\OrbitaBridge.exe`); got != `C:\Orbita\OrbitaBridge.exe --autostart` {
		t.Fatalf("plain = %s", got)
	}
}

func TestParseArgsResetPin(t *testing.T) {
	o := parseArgs([]string{"--reset-pin", "--port", "2943"})
	want := []string{"server.mjs", "--quiet", "--reset-pin", "--port", "2943"}
	if got := o.nodeArgs(); !reflect.DeepEqual(got, want) {
		t.Fatalf("nodeArgs = %v, want %v", got, want)
	}
}
