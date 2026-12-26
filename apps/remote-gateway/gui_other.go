//go:build !windows

package main

func launchPlatformGUI(dir string, updater *gatewayUpdater) bool { return false }
