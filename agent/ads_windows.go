package main

import (
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const inetKey = `Software\Microsoft\Windows\CurrentVersion\Internet Settings`

var pInternetSetOption = windows.NewLazySystemDLL("wininet.dll").NewProc("InternetSetOptionW")

// sysProxy — tizimning avtomatik proksi manzili ("" — o'zimiznikini olib tashlash). Boshqa proksi sozlangan bo'lsa tegilmaydi.
func sysProxy(u string) error {
	k, err := registry.OpenKey(registry.CURRENT_USER, inetKey, registry.QUERY_VALUE|registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	cur, _, _ := k.GetStringValue("AutoConfigURL")
	if u == "" {
		if !oursPAC(cur) {
			return nil
		}
		err = k.DeleteValue("AutoConfigURL")
	} else {
		if on, _, _ := k.GetIntegerValue("ProxyEnable"); on != 0 || (cur != "" && !oursPAC(cur)) {
			return errProxyBusy
		}
		if cur == u {
			return nil
		}
		err = k.SetStringValue("AutoConfigURL", u)
	}
	// Ochiq brauzerlar o'zgarishni darhol ko'rsin: SETTINGS_CHANGED, REFRESH
	_, _, _ = pInternetSetOption.Call(0, 39, 0, 0)
	_, _, _ = pInternetSetOption.Call(0, 37, 0, 0)
	return err
}
