//go:build windows

package main

import (
	"os"

	"golang.org/x/sys/windows"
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