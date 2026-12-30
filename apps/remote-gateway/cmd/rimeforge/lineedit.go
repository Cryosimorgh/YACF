package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"runtime"
	"sort"
	"strings"

	"golang.org/x/sys/windows"
	"golang.org/x/term"
)

// enableVirtualTerminal makes the Windows console interpret ANSI escape
// sequences (colors) AND deliver raw key events to our reader instead of
// letting the console do its own cooked-mode line editing.
//
// The critical detail: SetConsoleMode needs the *console* handle, not the
// file handle returned by os.Stdin/os.Stdout. Passing the file handle makes
// GetConsoleMode fail silently, leaving the console in cooked mode — which is
// why arrow keys leaked as ^[[A and Backspace misbehaved.
func enableVirtualTerminal() {
	if runtime.GOOS != "windows" {
		return
	}
	enableOn(os.Stdout.Fd(), windows.ENABLE_VIRTUAL_TERMINAL_PROCESSING)
	enableOn(os.Stdin.Fd(), windows.ENABLE_VIRTUAL_TERMINAL_INPUT)
}

// enableOn ORs the requested mode bits into the console mode for a file
// descriptor. On Windows the std handles are already console handles, so we
// pass them straight to Get/SetConsoleMode. It is a no-op when the descriptor
// is not a console (piped/redirected I/O).
func enableOn(fd uintptr, bits uint32) {
	h := windows.Handle(fd)
	var current uint32
	if err := windows.GetConsoleMode(h, &current); err != nil {
		return // not a console
	}
	_ = windows.SetConsoleMode(h, current|bits)
}

// terminal reports whether both stdin and stdout are interactive consoles,
// in which case the line editor may take over input.
func terminal() bool {
	return term.IsTerminal(int(os.Stdin.Fd())) && term.IsTerminal(int(os.Stdout.Fd()))
}

// completeWord returns the best completion for word. When exactly one
// candidate matches, it returns that candidate. When several match, it returns
// the longest common prefix extended to the first candidate in sorted order,
// so the ghost suggestion always shows a concrete, useful target. Returns ""
// only when nothing matches.
func completeWord(word string, candidates []string) string {
	var matches []string
	for _, c := range candidates {
		if strings.HasPrefix(c, word) {
			matches = append(matches, c)
		}
	}
	if len(matches) == 0 {
		return ""
	}
	if len(matches) == 1 {
		return matches[0]
	}
	// Ambiguous: compute the longest common prefix, but if it equals the word
	// (candidates diverge immediately), fall back to the first sorted match so
	// the ghost still shows a real command.
	sort.Strings(matches)
	common := matches[0]
	for _, c := range matches[1:] {
		i := 0
		for i < len(common) && i < len(c) && common[i] == c[i] {
			i++
		}
		common = common[:i]
	}
	if len(common) > len(word) {
		return common
	}
	return matches[0]
}

// listEditor draws raw line editing with inline ghost suggestions and Tab
// completion. It owns the prompt rendering, so callers must not print the
// prompt themselves while it is active.
type listEditor struct {
	r         *bufio.Reader
	buf       string
	history   []string
	historyAt int // index into history; len(history) means "new line"
	draft     string
}

func newLineEditor() *listEditor {
	return &listEditor{r: bufio.NewReader(os.Stdin), historyAt: 0}
}

// draw renders the prompt line, the typed text, and a ghost suggestion when
// the typed prefix matches exactly one command.
func (e *listEditor) draw() {
	fmt.Print(cyan("rimeforge") + dim("> ") + bold(e.buf))
	if ghost := e.ghost(); ghost != "" {
		fmt.Print(dim(ghost))
	}
	fmt.Print("\x1b[K")
	os.Stdout.Sync()
}

// ghost returns the completion suffix for the current buffer, or "".
// For an ambiguous prefix it shows the longest common prefix across all
// candidates, so the ghost grows as the user types and disambiguates.
func (e *listEditor) ghost() string {
	if e.buf == "" || !strings.HasPrefix(e.buf, "/") || strings.Contains(e.buf, " ") {
		return ""
	}
	c := completeWord(e.buf, builtinCommands)
	// c is the unique completion or the longest common prefix. Show the ghost
	// only when c extends the current buffer.
	if len(c) <= len(e.buf) || !strings.HasPrefix(c, e.buf) {
		return ""
	}
	return c[len(e.buf):]
}

func (e *listEditor) clearLine() {
	fmt.Print("\r\x1b[K")
}

// readLine reads one line with live suggestions. Enter submits, Tab completes
// or lists candidates, Up/Down walk history, Ctrl-C interrupts, Ctrl-D quits.
func (e *listEditor) readLine() (string, error) {
	e.buf = ""
	e.historyAt = len(e.history)
	e.draft = ""
	e.draw()
	for {
		b, err := e.r.ReadByte()
		if err != nil {
			e.clearLine()
			return "", err
		}
		switch b {
		case '\r', '\n':
			e.clearLine()
			fmt.Println()
			if strings.TrimSpace(e.buf) != "" {
				e.history = append(e.history, e.buf)
			}
			e.historyAt = len(e.history)
			return e.buf, nil
		case 3: // Ctrl-C
			e.clearLine()
			fmt.Println("^C")
			return "", errors.New("interrupted")
		case 4: // Ctrl-D on empty line quits
			if e.buf == "" {
				e.clearLine()
				return "", io.EOF
			}
			e.buf = e.buf[:len(e.buf)-1]
			e.draw()
		case 8, 127: // Backspace
			if e.buf != "" {
				_, size := decodeRune(e.buf[len(e.buf)-1:])
				e.buf = e.buf[:len(e.buf)-size]
				e.draw()
			}
		case 9: // Tab
			e.tab()
		case 27: // Escape sequence: arrows and history
			e.escape()
		default:
			if b < 32 {
				continue // ignore other control characters
			}
			// Collect full UTF-8 runes.
			seq := []byte{b}
			readCont := func() {
				if cb, err := e.r.ReadByte(); err == nil {
					seq = append(seq, cb)
				}
			}
			if b >= 0xF0 {
				readCont()
				readCont()
				readCont()
			} else if b >= 0xE0 {
				readCont()
				readCont()
			} else if b >= 0xC0 {
				readCont()
			}
			e.buf += string(seq)
			e.draw()
		}
	}
}

// tab completes the current command word or lists all candidates below it.
func (e *listEditor) tab() {
	if !strings.HasPrefix(e.buf, "/") || strings.Contains(e.buf, " ") {
		return
	}
	if len(builtinCommands) == 0 {
		return
	}
	// Gather all candidates matching the current buffer.
	var matches []string
	for _, c := range builtinCommands {
		if strings.HasPrefix(c, e.buf) {
			matches = append(matches, c)
		}
	}
	if len(matches) == 0 {
		return
	}
	sort.Strings(matches)
	// Unique match: fill it in.
	if len(matches) == 1 {
		e.buf = matches[0]
		e.draw()
		return
	}
	// Ambiguous: try the longest common prefix first; if it extends the buffer,
	// fill that in so repeated Tabs narrow down. Otherwise list all candidates.
	common := matches[0]
	for _, c := range matches[1:] {
		i := 0
		for i < len(common) && i < len(c) && common[i] == c[i] {
			i++
		}
		common = common[:i]
	}
	if len(common) > len(e.buf) {
		e.buf = common
		e.draw()
		return
	}
	// Candidates diverge immediately: list them below the prompt.
	e.clearLine()
	e.draw()
	fmt.Println()
	fmt.Println(dim("  Suggestions:"))
	for _, m := range matches {
		fmt.Printf("    %s\n", cyan(m))
	}
	e.draw()
}

// escape consumes an escape sequence for arrow keys / history navigation.
func (e *listEditor) escape() {
	b1, err := e.r.ReadByte()
	if err != nil {
		return
	}
	if b1 != '[' && b1 != 'O' {
		return
	}
	b2, err := e.r.ReadByte()
	if err != nil {
		return
	}
	switch b2 {
	case 'A': // Up: previous history entry
		e.moveHistory(-1)
	case 'B': // Down: next history entry
		e.moveHistory(1)
	case 'C': // Right: accept ghost suggestion if present
		if ghost := e.ghost(); ghost != "" {
			e.buf += ghost
			e.draw()
		}
	case 'D': // Left: no-op, cursor stays at end
	case '3': // Delete key: skip the trailing '~'
		e.r.ReadByte()
		if e.buf != "" {
			e.buf = e.buf[:len(e.buf)-1]
			e.draw()
		}
	}
}

func (e *listEditor) moveHistory(delta int) {
	if len(e.history) == 0 {
		return
	}
	if delta < 0 {
		if e.historyAt == 0 {
			return
		}
		if e.historyAt == len(e.history) {
			e.draft = e.buf // stash the in-progress line
		}
		e.historyAt--
	} else {
		if e.historyAt >= len(e.history) {
			e.buf = e.draft
			e.historyAt = len(e.history)
			e.draw()
			return
		}
		e.historyAt++
	}
	e.buf = e.history[e.historyAt]
	e.draw()
}

// decodeRune extracts one rune from a buffer tail (best effort for backspace).
func decodeRune(s string) (rune, int) {
	for i := len(s) - 1; i >= 0; i-- {
		switch {
		case s[i] >= 0xF0 && len(s)-i >= 4:
			return rune(s[i]), 4
		case s[i] >= 0xE0 && len(s)-i >= 3:
			return rune(s[i]), 3
		case s[i] >= 0xC0 && len(s)-i >= 2:
			return rune(s[i]), 2
		}
	}
	return 0, 1
}