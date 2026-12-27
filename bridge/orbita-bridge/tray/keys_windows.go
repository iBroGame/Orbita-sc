//go:build windows

package main

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// v1.2.13: stream-deck style single key presses into the focused Star Citizen window.
// The Node bridge forwards a whitelisted command here over loopback HTTP with the per-run control token.

var (
	pSendInput                = user32.NewProc("SendInput")
	pGetForegroundWindow      = user32.NewProc("GetForegroundWindow")
	pGetWindowThreadProcessId = user32.NewProc("GetWindowThreadProcessId")
)

const (
	inputKeyboard     = 1
	keyeventfExtended = 0x0001
	keyeventfKeyUp    = 0x0002
	keyeventfScancode = 0x0008
	keysPortOffset    = 1 // keys endpoint listens on bridge port + 1, loopback only
)

type keyboardInput struct {
	Vk        uint16
	Scan      uint16
	Flags     uint32
	Time      uint32
	ExtraInfo uintptr
}

type winInput struct {
	Type uint32
	_    uint32
	Ki   keyboardInput
	_pad [8]byte
}

func sendScan(scan uint16, ext bool, up bool) bool {
	flags := uint32(keyeventfScancode)
	if ext {
		flags |= keyeventfExtended
	}
	if up {
		flags |= keyeventfKeyUp
	}
	in := winInput{Type: inputKeyboard, Ki: keyboardInput{Scan: scan, Flags: flags}}
	n, _, _ := pSendInput.Call(1, uintptr(unsafe.Pointer(&in)), unsafe.Sizeof(in))
	return n == 1
}

func pressStroke(ks keyStroke) bool {
	ok := true
	for _, m := range ks.Mods {
		ok = sendScan(modScan[m], modExt[m], false) && ok
	}
	ok = sendScan(ks.Scan, ks.Extended, false) && ok
	time.Sleep(45 * time.Millisecond)
	ok = sendScan(ks.Scan, ks.Extended, true) && ok
	for i := len(ks.Mods) - 1; i >= 0; i-- {
		m := ks.Mods[i]
		ok = sendScan(modScan[m], modExt[m], true) && ok
	}
	return ok
}

func foregroundProcessName() string {
	hwnd, _, _ := pGetForegroundWindow.Call()
	if hwnd == 0 {
		return ""
	}
	var pid uint32
	pGetWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return ""
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, 1024)
	size := uint32(len(buf))
	if err := windows.QueryFullProcessImageName(h, 0, &buf[0], &size); err != nil {
		return ""
	}
	return filepath.Base(windows.UTF16ToString(buf[:size]))
}

func isStarCitizenProcess(name string) bool {
	n := strings.ToLower(name)
	if v := strings.TrimSpace(os.Getenv("ORBITA_KEYS_TEST_PROCESS")); v != "" {
		return n == strings.ToLower(v)
	}
	return n == "starcitizen.exe"
}

// findActionMaps returns candidate actionmaps.xml paths, newest first.
func findActionMaps() []string {
	var roots []string
	if v := strings.TrimSpace(os.Getenv("ORBITA_SC_DIR")); v != "" {
		roots = append(roots, v)
	}
	for _, drive := range []string{"C", "D", "E", "F", "G"} {
		roots = append(roots,
			drive+":\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE",
			drive+":\\Program Files\\Roberts Space Industries\\StarCitizen\\PTU",
			drive+":\\Roberts Space Industries\\StarCitizen\\LIVE",
			drive+":\\StarCitizen\\LIVE",
			drive+":\\Games\\StarCitizen\\LIVE",
		)
	}
	type cand struct {
		path string
		mod  time.Time
	}
	var found []cand
	seen := map[string]bool{}
	for _, r := range roots {
		p := filepath.Join(r, "user", "client", "0", "profiles", "default", "actionmaps.xml")
		key := strings.ToLower(p)
		if seen[key] {
			continue
		}
		seen[key] = true
		if st, err := os.Stat(p); err == nil {
			found = append(found, cand{p, st.ModTime()})
		}
	}
	sort.Slice(found, func(i, j int) bool { return found[i].mod.After(found[j].mod) })
	out := make([]string, 0, len(found))
	for _, c := range found {
		out = append(out, c.path)
	}
	return out
}

type keyResult struct {
	OK      bool   `json:"ok"`
	Status  string `json:"status"`
	Command string `json:"command"`
	Action  string `json:"action,omitempty"`
	Key     string `json:"key,omitempty"`
	Source  string `json:"source,omitempty"`
	Message string `json:"message,omitempty"`
}

var keyPressMu sync.Mutex
var lastKeyPress time.Time

// foregroundSCDir returns the install folder of the focused Star Citizen (…\StarCitizen\LIVE), if any.
func foregroundSCDir() string {
	hwnd, _, _ := pGetForegroundWindow.Call()
	if hwnd == 0 {
		return ""
	}
	var pid uint32
	pGetWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return ""
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, 1024)
	size := uint32(len(buf))
	if err := windows.QueryFullProcessImageName(h, 0, &buf[0], &size); err != nil {
		return ""
	}
	full := windows.UTF16ToString(buf[:size])
	if !isStarCitizenProcess(filepath.Base(full)) {
		return ""
	}
	// <install>\Bin64\StarCitizen.exe
	return filepath.Dir(filepath.Dir(full))
}

func resolveKey(cmd string) (keyStroke, string, keyResult) {
	kc, ok := keyCommands[cmd]
	if !ok {
		return keyStroke{}, "", keyResult{Status: "UNKNOWN_COMMAND", Message: "command not allowed"}
	}
	token, source := kc.Default, "default"
	files := findActionMaps()
	if dir := foregroundSCDir(); dir != "" {
		// Prefer the actionmaps of the game copy that is currently focused.
		p := filepath.Join(dir, "user", "client", "0", "profiles", "default", "actionmaps.xml")
		if _, err := os.Stat(p); err == nil {
			rest := []string{p}
			for _, f := range files {
				if !strings.EqualFold(f, p) {
					rest = append(rest, f)
				}
			}
			files = rest
		}
	}
	if len(files) > 0 {
		if b, err := os.ReadFile(files[0]); err == nil {
			for _, action := range kc.Actions {
				if t, found := bindingFromXML(string(b), action); found {
					token, source = t, "actionmaps"
					break
				}
			}
		}
	}
	if strings.TrimSpace(token) == "" {
		return keyStroke{}, source, keyResult{Status: "NOT_BOUND", Action: kc.Actions[0], Source: source, Message: "no keyboard key assigned"}
	}
	ks, ok := parseBinding(token)
	if !ok {
		return keyStroke{}, source, keyResult{Status: "NOT_KEYBOARD", Action: kc.Actions[0], Source: source, Message: "bound to a non-keyboard input: " + token}
	}
	return ks, source, keyResult{Action: kc.Actions[0]}
}

func handleKeyPress(cmd string) keyResult {
	keyPressMu.Lock()
	defer keyPressMu.Unlock()
	if time.Since(lastKeyPress) < 200*time.Millisecond {
		return keyResult{Status: "RATE_LIMITED", Command: cmd}
	}
	ks, source, res := resolveKey(cmd)
	res.Command = cmd
	if res.Status != "" {
		return res
	}
	res.Key, res.Source = ks.Label, source
	fg := foregroundProcessName()
	if !isStarCitizenProcess(fg) {
		res.Status = "GAME_NOT_FOCUSED"
		res.Message = "foreground: " + fg
		return res
	}
	if !pressStroke(ks) {
		res.Status = "SEND_FAILED"
		return res
	}
	lastKeyPress = time.Now()
	res.OK, res.Status = true, "OK"
	return res
}

// startKeysEndpoint serves loopback-only POST /press {"command": "..."} for the Node bridge.
func (a *app) startKeysEndpoint(bridgePort int) {
	token := a.controlToken
	if token == "" {
		return
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/press", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method != http.MethodPost || r.Header.Get("X-Orbita-Control") != token {
			w.WriteHeader(403)
			json.NewEncoder(w).Encode(keyResult{Status: "FORBIDDEN"})
			return
		}
		var body struct {
			Command string `json:"command"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body); err != nil {
			w.WriteHeader(400)
			json.NewEncoder(w).Encode(keyResult{Status: "BAD_JSON"})
			return
		}
		json.NewEncoder(w).Encode(handleKeyPress(strings.TrimSpace(body.Command)))
	})
	mux.HandleFunc("/bindings", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("X-Orbita-Control") != token {
			w.WriteHeader(403)
			return
		}
		out := map[string]keyResult{}
		for cmd := range keyCommands {
			ks, source, res := resolveKey(cmd)
			res.Command, res.Source = cmd, source
			if res.Status == "" {
				res.OK, res.Key = true, ks.Label
			}
			out[cmd] = res
		}
		json.NewEncoder(w).Encode(map[string]any{"files": findActionMaps(), "bindings": out, "foreground": foregroundProcessName()})
	})
	addr := fmt.Sprintf("127.0.0.1:%d", bridgePort+keysPortOffset)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		a.logf("keys endpoint not started: %v", err)
		return
	}
	a.logf("keys endpoint on %s", addr)
	go http.Serve(ln, mux)
}
