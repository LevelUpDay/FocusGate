package main

import (
	"os/exec"
	"strings"
)

func netset(a ...string) (string, error) {
	b, err := exec.Command("/usr/sbin/networksetup", a...).CombinedOutput()
	if err == nil && strings.Contains(string(b), "requires admin") {
		err = proxyErr("admin")
	}
	return string(b), err
}

func field(out, name string) string {
	for _, l := range strings.Split(out, "\n") {
		if v, ok := strings.CutPrefix(strings.TrimSpace(l), name+":"); ok {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

// sysProxy — har bir tarmoq (Wi-Fi, Ethernet …) uchun "Automatic proxy configuration".
func sysProxy(u string) error {
	out, err := netset("-listallnetworkservices")
	if err != nil {
		return err
	}
	var last error
	done := 0
	for i, s := range strings.Split(strings.TrimSpace(out), "\n") {
		if i == 0 || s == "" || s[0] == '*' { // birinchi qator — izoh, * — o'chirilgan tarmoq
			continue
		}
		cur, err := netset("-getautoproxyurl", s)
		if err != nil {
			last = err
			continue
		}
		on, url := field(cur, "Enabled") == "Yes", field(cur, "URL")
		if u == "" {
			if on && oursPAC(url) {
				if _, err = netset("-setautoproxystate", s, "off"); err != nil {
					last = err
				}
			}
			continue
		}
		web, _ := netset("-getwebproxy", s)
		sec, _ := netset("-getsecurewebproxy", s)
		if field(web, "Enabled") == "Yes" || field(sec, "Enabled") == "Yes" || (on && !oursPAC(url)) {
			last = errProxyBusy
			continue
		}
		if !on || url != u {
			if _, err = netset("-setautoproxyurl", s, u); err != nil {
				last = err
				continue
			}
		}
		done++
	}
	if done > 0 {
		return nil
	}
	return last
}
