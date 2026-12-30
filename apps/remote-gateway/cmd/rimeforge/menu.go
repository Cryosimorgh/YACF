package main

import (
	"bufio"
	"fmt"
	"strconv"
	"strings"
)

// MenuItem represents a single selectable option in a menu.
type MenuItem struct {
	Label    string
	Desc     string // optional secondary description
	Active   bool   // for toggle-style menus
	Disabled bool   // greyed out / not selectable
}

// Menu renders an interactive numbered-list menu in the terminal.
// It returns the index of the chosen item, or -1 if the user typed "q"/"quit".
// If allowToggle is true, items can be toggled with their number and the menu
// re-renders. Otherwise selecting an item immediately returns.
func Menu(reader *bufio.Reader, title string, items []MenuItem, allowToggle bool) int {
	if len(items) == 0 {
		fmt.Println(dim("  (no items)"))
		fmt.Println()
		return -1
	}

	for {
		// Print header with modern styling
		fmt.Println()
		fmt.Println(cyan("  ╭─ ") + bold(title) + cyan(" " + strings.Repeat("─", 50-len(title)) + "─╮"))
		fmt.Println(cyan("  │"))

		// Print items
		for i, it := range items {
			num := cyan("  │ ") + white(fmt.Sprintf("%2d", i+1)) + cyan(". ")

			if it.Disabled {
				fmt.Printf("%s%s %s\n", num, dim(it.Label), dim(it.Desc))
				continue
			}

			var marker string
			if allowToggle {
				if it.Active {
					marker = green("●")
				} else {
					marker = dim("○")
				}
			} else {
				marker = cyan("▸")
			}

			desc := ""
			if it.Desc != "" {
				desc = dim("  " + it.Desc)
			}
			fmt.Printf("%s%s %s%s\n", num, marker, bold(it.Label), desc)
		}

		fmt.Println(cyan("  │"))
		fmt.Println(cyan("  ╰─ " + strings.Repeat("─", 58) + "─╯"))
		fmt.Println()
		
		if allowToggle {
			fmt.Print(dim("  Enter number to toggle, ") + bold("q") + dim(" to go back: "))
		} else {
			fmt.Print(dim("  Enter number, ") + bold("q") + dim(" to go back: "))
		}

		line, err := reader.ReadString('\n')
		if err != nil {
			return -1
		}
		line = strings.TrimSpace(line)
		if line == "" || strings.EqualFold(line, "q") || strings.EqualFold(line, "quit") || strings.EqualFold(line, "back") {
			return -1
		}

		idx, err := strconv.Atoi(line)
		if err != nil || idx < 1 || idx > len(items) {
			fmt.Println(yellow("  ⚠ Invalid choice."))
			continue
		}
		idx-- // 0-based

		if items[idx].Disabled {
			fmt.Println(yellow("  ⚠ That option is not available."))
			continue
		}

		if allowToggle {
			items[idx].Active = !items[idx].Active
			continue
		}

		return idx
	}
}

// ToggleMenu is a convenience wrapper for a simple on/off toggle.
// Returns the new state.
func ToggleMenu(reader *bufio.Reader, title string, items []MenuItem) int {
	return Menu(reader, title, items, true)
}

// ChooseMenu is a convenience wrapper for a pick-one menu.
// Returns the chosen index or -1.
func ChooseMenu(reader *bufio.Reader, title string, items []MenuItem) int {
	return Menu(reader, title, items, false)
}

// MenuContext holds everything the menu system needs to perform actions.
type MenuContext struct {
	Reader       *bufio.Reader
	Store        interface{ /* placeholder — actual store methods used directly in main.go */ }
	Workspace    string
	Session      int64
	Profile      string
	Model        string
	Plan         bool
	ContextSize  int
	MaxTokens    int
}

// QuickActions shows the top-level quick-actions menu.
// Returns the selected index, or -1.
func QuickActions(reader *bufio.Reader) int {
	items := []MenuItem{
		{Label: "Switch mode", Desc: "Toggle between Plan and Act"},
		{Label: "Switch profile", Desc: "Change API profile / model"},
		{Label: "Session history", Desc: "Browse, favorite, and resume sessions"},
		{Label: "Checkpoints", Desc: "View and restore workspace snapshots"},
		{Label: "New session", Desc: "Start fresh"},
		{Label: "Token budget", Desc: "Adjust context and output limits"},
	}
	return ChooseMenu(reader, "Quick Actions", items)
}