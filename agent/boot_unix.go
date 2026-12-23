//go:build linux || darwin

package main

import "golang.org/x/sys/unix"

// bootMs — yoqilgandan beri o'tgan ms, uyqu bilan (soat o'zgarishiga bog'liq emas).
func bootMs() int64 {
	var ts unix.Timespec
	if unix.ClockGettime(bootClock, &ts) != nil {
		return 0
	}
	return ts.Nano() / 1e6
}
