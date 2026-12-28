package main

import (
	"strconv"
	"strings"
)

const bridgeVersion = "1.2.14"

// launchOptions is the parsed command line of OrbitaBridge.exe.
type launchOptions struct {
	Demo      bool
	Console   bool
	Autostart bool
	Help      bool
	Port      int
	// Forward holds bridge flags passed through to server.mjs unchanged
	// (--port, --hz, --pin, --grpc-target, --passphrase, --sc-dir).
	Forward []string
}

var valueFlags = map[string]bool{
	"--port":        true,
	"--hz":          true,
	"--pin":         true,
	"--grpc-target": true,
	"--passphrase":  true,
	"--sc-dir":      true,
}

func parseArgs(args []string) launchOptions {
	o := launchOptions{Port: 2943}
	for i := 0; i < len(args); i++ {
		a := args[i]
		// Accept "/demo" style too, but keep paths like "D:\..." intact.
		key := a
		if strings.HasPrefix(a, "/") && len(a) > 1 && !strings.Contains(a[1:], "/") && !strings.Contains(a, "\\") {
			key = "--" + strings.ToLower(a[1:])
		}
		switch key {
		case "--demo":
			o.Demo = true
		case "--console":
			o.Console = true
		case "--autostart":
			o.Autostart = true
		case "--help", "-h", "--?":
			o.Help = true
		case "--tray", "--quiet":
			// default behaviour, accepted for compatibility
		case "--reset-pin":
			o.Forward = append(o.Forward, "--reset-pin")
		default:
			if valueFlags[key] && i+1 < len(args) {
				val := args[i+1]
				i++
				o.Forward = append(o.Forward, key, val)
				if key == "--port" {
					if p, err := strconv.Atoi(strings.TrimSpace(val)); err == nil && p > 0 && p < 65536 {
						o.Port = p
					}
				}
			}
		}
	}
	return o
}

// nodeArgs builds the argv for the hidden bridge process.
func (o launchOptions) nodeArgs() []string {
	args := []string{"server.mjs", "--quiet"}
	if o.Demo {
		args = append(args, "--demo")
	}
	return append(args, o.Forward...)
}

// trayStatus mirrors GET /api/tray/status (localhost only).
type trayStatus struct {
	OK               bool   `json:"ok"`
	Service          string `json:"service"`
	Version          string `json:"version"`
	Mode             string `json:"mode"`
	ModeLabel        string `json:"modeLabel"`
	GameStatus       string `json:"gameStatus"`
	GameConnected    bool   `json:"gameConnected"`
	PassphraseLoaded bool   `json:"passphraseLoaded"`
	Port             int    `json:"port"`
	LanIP            string `json:"lanIp"`
	Address          string `json:"address"`
	Pin              string `json:"pin"`
	PairURL          string `json:"pairUrl"`
	Clients          int    `json:"clients"`
}

func gameStatusRU(s trayStatus) string {
	if s.Mode == "demo" {
		return "демо-симулятор"
	}
	switch s.GameStatus {
	case "connected":
		return "игра подключена"
	case "waiting_for_game":
		return "ожидание игры"
	case "auth_error":
		return "ошибка passphrase"
	case "connecting":
		return "подключение к игре"
	case "":
		return "ожидание игры"
	}
	return s.GameStatus
}

// tooltipText is limited to 127 UTF-16 chars by Windows.
func tooltipText(s *trayStatus, problem string) string {
	var t string
	if problem != "" {
		t = "ORBITA Bridge · " + problem
	} else if s == nil {
		t = "ORBITA Bridge · запуск…"
	} else {
		t = "ORBITA Bridge · " + s.ModeLabel + " · :" + strconv.Itoa(s.Port) + " · " + gameStatusRU(*s)
	}
	r := []rune(t)
	if len(r) > 120 {
		r = r[:120]
	}
	return string(r)
}

func statusMenuText(s *trayStatus, problem string) string {
	if problem != "" {
		return "Статус: " + problem
	}
	if s == nil {
		return "Статус: запуск…"
	}
	return "Статус: " + s.ModeLabel + " · порт " + strconv.Itoa(s.Port) + " · " + s.LanIP + " · " + gameStatusRU(*s)
}

// quoteArg quotes a path for a Windows command line / Run registry value.
func quoteArg(s string) string {
	if strings.ContainsAny(s, " \t") {
		return "\"" + s + "\""
	}
	return s
}

func autostartCommand(exe string) string {
	return quoteArg(exe) + " --autostart"
}
