//go:build windows || linux

package main

import (
	"os/exec"

	"fyne.io/systray"
)

func launch(exe string, args ...string) error { return exec.Command(exe, args...).Start() }
func installFile(src, dst string) error       { return copyFile(src, dst) }
func setTrayTitle()                           { systray.SetTitle("Timelatch") }
func platformMenu()                           {}
