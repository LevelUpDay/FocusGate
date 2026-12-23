//go:build darwin

package main

/*
#include <stdlib.h>
#include "mac_darwin.h"
*/
import "C"

import (
	"os"
	"path/filepath"
	"strings"
	"unsafe"
)

func allowForeground()  {}
func runWindow()        {}
func windowOpen() bool  { return C.fgWinOpen() != 0 }
func winEval(js string) { withC(js, func(c *C.char) { C.fgWinEval(c) }) }
func openBrowserApp()   { openURL(AppURL) }
func platformAsk()      { askTrust() }
func openApp(hash string) {
	u, i, o := C.CString(deskURL), C.CString(deskInit("webkit.messageHandlers.fg.postMessage(JSON.stringify(o))")), C.CString(offlineHTML())
	C.fgWindow(u, i, o)
	for _, p := range []*C.char{u, i, o} {
		C.free(unsafe.Pointer(p))
	}
}

//export goDesk
func goDesk(s *C.char) {
	if m := C.GoString(s); strings.HasPrefix(m, "{") {
		go onDesk(m)
	}
}

func downloadsDir() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Downloads")
}

func readURL(fg Foreground) string { return goStr(C.fgBrowserURL(C.int32_t(fg.PID))) }
