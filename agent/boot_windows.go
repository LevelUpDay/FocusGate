package main

var pGetTickCount64 = kernel32.NewProc("GetTickCount64")

// bootMs — yoqilgandan beri o'tgan ms, uyqu bilan (soat o'zgarishiga bog'liq emas).
func bootMs() int64 {
	r, _, _ := pGetTickCount64.Call()
	return int64(r)
}
