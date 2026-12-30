package main

import (
	"testing"
)

func TestCompleteWord(t *testing.T) {
	cases := []struct {
		word string
		want string
	}{
		{"/p", "/plan"},     // ambiguous, diverges immediately -> first sorted match
		{"/pro", "/profile"}, // ambiguous -> first sorted match
		{"/hi", "/history"},  // unique
		{"/zzz", ""},         // no match
		{"/", "/ac"},         // too many -> first sorted match
		{"/plan", "/plan"},   // exact match
	}
	for _, c := range cases {
		got := completeWord(c.word, builtinCommands)
		t.Logf("completeWord(%q) = %q", c.word, got)
		if got != c.want {
			t.Errorf("completeWord(%q) = %q, want %q", c.word, got, c.want)
		}
	}
}

func TestSuggestCommands(t *testing.T) {
	m := SuggestCommands("/pro")
	if len(m) < 2 {
		t.Errorf("SuggestCommands(/pro) = %v, want at least /profile and /profiles", m)
	}
	m = SuggestCommands("/zzz")
	if len(m) != 0 {
		t.Errorf("SuggestCommands(/zzz) = %v, want empty", m)
	}
}

func TestGhost(t *testing.T) {
	e := newLineEditor()
	e.buf = "/pl"
	if g := e.ghost(); g != "an" {
		t.Errorf("ghost for /pl = %q, want %q", g, "an")
	}
	e.buf = "hello"
	if g := e.ghost(); g != "" {
		t.Errorf("ghost for plain text = %q, want empty", g)
	}
	e.buf = "/pl "
	if g := e.ghost(); g != "" {
		t.Errorf("ghost with space = %q, want empty", g)
	}
}