package main

import (
	"os/exec"
	"strings"
)

func gset(a ...string) (string, error) {
	b, err := exec.Command("gsettings", a...).Output()
	return strings.Trim(strings.TrimSpace(string(b)), "'"), err
}

// sysProxy — GNOME (va undan kelib chiqqan ish stollari) proksi sozlamasi. Chrome, Edge, Firefox shundan o'qiydi.
func sysProxy(u string) error {
	const s = "org.gnome.system.proxy"
	mode, err := gset("get", s, "mode")
	if err != nil {
		if u == "" {
			return nil
		}
		return err
	}
	cur, _ := gset("get", s, "autoconfig-url")
	if u == "" {
		if !oursPAC(cur) {
			return nil
		}
		_, _ = gset("set", s, "autoconfig-url", "")
		if mode == "auto" {
			_, err = gset("set", s, "mode", "none")
		}
		return err
	}
	if mode == "manual" || (mode == "auto" && cur != "" && !oursPAC(cur)) {
		return errProxyBusy
	}
	if mode == "auto" && cur == u {
		return nil
	}
	if _, err = gset("set", s, "autoconfig-url", u); err != nil {
		return err
	}
	_, err = gset("set", s, "mode", "auto")
	return err
}
