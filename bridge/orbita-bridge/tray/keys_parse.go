package main

import (
	"regexp"
	"strings"
)

// v1.2.13: key-press commands the app may ask for (one tap = one key press, like a stream deck).
// Each maps to a Star Citizen action; the actual key is read from the player's actionmaps.xml,
// falling back to the current default binding.
type keyCommand struct {
	Actions []string // candidate SC actions, first one found in actionmaps.xml wins
	Default string   // SC input token, e.g. "kb1_f5"; empty = no default key
}

// SC 5.0 moved the power triangle (F5-F8) to the "engineering assignment" actions;
// the legacy v_power_focus_* names are kept as a fallback for older rebind files.
var keyCommands = map[string]keyCommand{
	"power_weapons":     {Actions: []string{"v_engineering_assignment_weapons_increase", "v_power_focus_weapons"}, Default: "kb1_f5"},
	"power_engines":     {Actions: []string{"v_engineering_assignment_engine_increase", "v_power_focus_thrusters"}, Default: "kb1_f6"},
	"power_shields":     {Actions: []string{"v_engineering_assignment_shields_increase", "v_power_focus_shields"}, Default: "kb1_f7"},
	"power_reset":       {Actions: []string{"v_engineering_assignment_reset", "v_power_reset_focus"}, Default: "kb1_f8"},
	"power_weapons_dec": {Actions: []string{"v_engineering_assignment_weapons_decrease"}, Default: "kb1_f5+lalt"},
	"power_engines_dec": {Actions: []string{"v_engineering_assignment_engine_decrease"}, Default: "kb1_f6+lalt"},
	"power_shields_dec": {Actions: []string{"v_engineering_assignment_shields_decrease"}, Default: "kb1_f7+lalt"},
	"cm_decoy":          {Actions: []string{"v_weapon_countermeasure_decoy_launch"}, Default: "kb1_h"},
	"cm_noise":          {Actions: []string{"v_weapon_countermeasure_noise_launch"}, Default: "kb1_j"},
	"repair_all":        {Actions: []string{"v_mfd_quick_action_repair_all"}, Default: ""},
}

// scanCodes: PC set-1 scan codes, so the game sees the same hardware key as a real keyboard / stream deck.
var scanCodes = map[string]uint16{
	"escape": 0x01, "1": 0x02, "2": 0x03, "3": 0x04, "4": 0x05, "5": 0x06, "6": 0x07, "7": 0x08, "8": 0x09, "9": 0x0A, "0": 0x0B,
	"minus": 0x0C, "equals": 0x0D, "backspace": 0x0E, "tab": 0x0F,
	"q": 0x10, "w": 0x11, "e": 0x12, "r": 0x13, "t": 0x14, "y": 0x15, "u": 0x16, "i": 0x17, "o": 0x18, "p": 0x19,
	"lbracket": 0x1A, "rbracket": 0x1B, "enter": 0x1C,
	"a": 0x1E, "s": 0x1F, "d": 0x20, "f": 0x21, "g": 0x22, "h": 0x23, "j": 0x24, "k": 0x25, "l": 0x26,
	"semicolon": 0x27, "apostrophe": 0x28, "grave": 0x29, "backslash": 0x2B,
	"z": 0x2C, "x": 0x2D, "c": 0x2E, "v": 0x2F, "b": 0x30, "n": 0x31, "m": 0x32,
	"comma": 0x33, "period": 0x34, "slash": 0x35, "space": 0x39,
	"f1": 0x3B, "f2": 0x3C, "f3": 0x3D, "f4": 0x3E, "f5": 0x3F, "f6": 0x40, "f7": 0x41, "f8": 0x42, "f9": 0x43, "f10": 0x44,
	"np_0": 0x52, "np_1": 0x4F, "np_2": 0x50, "np_3": 0x51, "np_4": 0x4B, "np_5": 0x4C, "np_6": 0x4D, "np_7": 0x47, "np_8": 0x48, "np_9": 0x49,
	"np_period": 0x53, "np_subtract": 0x4A, "np_add": 0x4E,
	"f11": 0x57, "f12": 0x58,
}

var extScanCodes = map[string]uint16{
	"np_enter": 0x1C, "np_divide": 0x35,
	"home": 0x47, "up": 0x48, "pgup": 0x49, "left": 0x4B, "right": 0x4D, "end": 0x4F, "down": 0x50, "pgdn": 0x51,
	"insert": 0x52, "delete": 0x53,
}

var modScan = map[string]uint16{"lalt": 0x38, "ralt": 0x38, "lctrl": 0x1D, "rctrl": 0x1D, "lshift": 0x2A, "rshift": 0x36}
var modExt = map[string]bool{"ralt": true, "rctrl": true}

type keyStroke struct {
	Mods     []string
	Key      string
	Scan     uint16
	Extended bool
	Label    string
}

// parseBinding converts an SC input token like "kb1_f5", "kb1_lalt+h" or "f5+lalt" into a key stroke.
// Returns ok=false for unbound, mouse, joystick or unknown keys.
func parseBinding(tok string) (keyStroke, bool) {
	t := strings.ToLower(strings.TrimSpace(tok))
	if t == "" {
		return keyStroke{}, false
	}
	if strings.HasPrefix(t, "kb") {
		i := strings.Index(t, "_")
		if i < 0 {
			return keyStroke{}, false
		}
		t = t[i+1:]
	} else if strings.HasPrefix(t, "mouse") || strings.HasPrefix(t, "js") || strings.HasPrefix(t, "gp") || strings.HasPrefix(t, "xi") {
		return keyStroke{}, false
	}
	if strings.TrimSpace(t) == "" {
		return keyStroke{}, false
	}
	parts := strings.Split(t, "+")
	var ks keyStroke
	keySeen := false
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if _, ok := modScan[p]; ok {
			ks.Mods = append(ks.Mods, p)
			continue
		}
		if keySeen {
			return keyStroke{}, false
		}
		keySeen = true
		if sc, ok := scanCodes[p]; ok {
			ks.Key, ks.Scan = p, sc
		} else if sc, ok := extScanCodes[p]; ok {
			ks.Key, ks.Scan, ks.Extended = p, sc, true
		} else {
			return keyStroke{}, false
		}
	}
	if !keySeen {
		return keyStroke{}, false
	}
	ks.Label = strings.ToUpper(strings.Join(append(append([]string{}, ks.Mods...), ks.Key), "+"))
	return ks, true
}

var (
	reActionMap = regexp.MustCompile("(?s)<actionmap\\b([^>]*)>(.*?)</actionmap>")
	reAction    = regexp.MustCompile("(?s)<action\\b([^>]*?)(?:/>|>(.*?)</action>)")
	reRebind    = regexp.MustCompile("<rebind\\b([^>]*?)/?\\s*>")
	reName      = regexp.MustCompile("\\bname\\s*=\\s*\"([^\"]*)\"")
	reKeyboard  = regexp.MustCompile("\\bkeyboard\\s*=\\s*\"([^\"]*)\"")
	reInput     = regexp.MustCompile("\\binput\\s*=\\s*\"([^\"]*)\"")
)

func attr(re *regexp.Regexp, s string) (string, bool) {
	m := re.FindStringSubmatch(s)
	if m == nil {
		return "", false
	}
	return m[1], true
}

// bindingFromXML finds the keyboard binding of an action in an actionmaps XML (defaultProfile or user actionmaps).
// In user actionmaps a <rebind input="kb1_..."> overrides the default. Returns token, found.
func bindingFromXML(xml string, action string) (string, bool) {
	for _, mm := range reActionMap.FindAllStringSubmatch(xml, -1) {
		body := mm[2]
		for _, am := range reAction.FindAllStringSubmatch(body, -1) {
			attrs, inner := am[1], am[2]
			name, _ := attr(reName, attrs)
			if name != action {
				continue
			}
			kbRebind := ""
			otherRebind := false
			for _, rb := range reRebind.FindAllStringSubmatch(inner, -1) {
				in, _ := attr(reInput, rb[1])
				if strings.HasPrefix(strings.ToLower(in), "kb") {
					kbRebind = in
				} else if strings.TrimSpace(in) != "" {
					otherRebind = true
				}
			}
			if kbRebind != "" {
				return kbRebind, true
			}
			if otherRebind {
				return "", true
			}
			if kb, ok := attr(reKeyboard, attrs); ok {
				return kb, true
			}
			return "", true
		}
	}
	return "", false
}
