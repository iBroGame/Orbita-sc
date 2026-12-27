package main

import "testing"

func TestParseBinding(t *testing.T) {
	cases := map[string]string{
		"kb1_f5":      "F5",
		"f5":          "F5",
		"kb1_lalt+h":  "LALT+H",
		"f5+lalt":     "LALT+F5", // SC 5.0 defaultProfile writes modifier last
		"kb1_f7+lalt": "LALT+F7",
		"kb1_h":       "H",
	}
	for in, want := range cases {
		ks, ok := parseBinding(in)
		if !ok || ks.Label != want {
			t.Errorf("parseBinding(%q) = %q,%v want %q", in, ks.Label, ok, want)
		}
	}
	for _, in := range []string{"", "kb1_ ", "mouse1_button1", "js1_button3", "kb1_lalt", "kb1_a+b"} {
		if _, ok := parseBinding(in); ok {
			t.Errorf("parseBinding(%q) should fail", in)
		}
	}
	ks, _ := parseBinding("f5+lalt")
	if len(ks.Mods) != 1 || ks.Mods[0] != "lalt" || ks.Scan != 0x3F {
		t.Errorf("decrease stroke wrong: %+v", ks)
	}
}

func TestBindingFromXML(t *testing.T) {
	user := `<ActionMaps><actionmap name="spaceship_power">
<action name="v_engineering_assignment_weapons_increase"><rebind input="kb1_lctrl+f5"/></action>
<action name="v_mfd_quick_action_repair_all"><rebind input="kb1_k"/></action>
<action name="v_weapon_countermeasure_decoy_launch"><rebind input="mouse1_button4"/></action>
</actionmap></ActionMaps>`
	if tok, ok := bindingFromXML(user, "v_engineering_assignment_weapons_increase"); !ok || tok != "kb1_lctrl+f5" {
		t.Errorf("rebind: %q %v", tok, ok)
	}
	if tok, ok := bindingFromXML(user, "v_mfd_quick_action_repair_all"); !ok || tok != "kb1_k" {
		t.Errorf("repair: %q %v", tok, ok)
	}
	if tok, ok := bindingFromXML(user, "v_weapon_countermeasure_decoy_launch"); !ok || tok != "" {
		t.Errorf("mouse rebind should be found but non-keyboard: %q %v", tok, ok)
	}
	if _, ok := bindingFromXML(user, "v_engineering_assignment_reset"); ok {
		t.Errorf("absent action must not be found")
	}
	def := `<profile><actionmap name="spaceship_power"><action name="v_engineering_assignment_shields_decrease" keyboard="f7+lalt" /></actionmap></profile>`
	if tok, ok := bindingFromXML(def, "v_engineering_assignment_shields_decrease"); !ok || tok != "f7+lalt" {
		t.Errorf("default profile: %q %v", tok, ok)
	}
}

func TestDefaults(t *testing.T) {
	want := map[string]string{"power_weapons": "kb1_f5", "power_engines": "kb1_f6", "power_shields": "kb1_f7", "power_reset": "kb1_f8",
		"power_weapons_dec": "kb1_f5+lalt", "cm_decoy": "kb1_h", "cm_noise": "kb1_j", "repair_all": ""}
	for c, d := range want {
		if keyCommands[c].Default != d {
			t.Errorf("%s default %q want %q", c, keyCommands[c].Default, d)
		}
	}
}
