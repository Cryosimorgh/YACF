//go:build !windows

package main

// enableVirtualTerminal is a no-op on non-Windows platforms.
// The line editor uses term.MakeRaw() instead, which works on all
// POSIX terminals (Linux, macOS, WSL).
func enableVirtualTerminal() {}