//go:build windows

// Manzil qatori UI Automation orqali o'qiladi (ekran o'quvchi dasturlar ishlatadigan rasmiy yo'l). Sahifaning ichi o'qilmaydi.
package main

import (
	"runtime"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

type comObj struct{ vt *[64]uintptr }

func (o *comObj) call(i int, a ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vt[i], append([]uintptr{uintptr(unsafe.Pointer(o))}, a...)...)
	return r
}
func (o *comObj) release() {
	if o != nil {
		o.call(2)
	}
}

type variant struct {
	vt  uint16
	_   [3]uint16
	val uintptr
	_   uintptr
}

const (
	uiaControlType = 30003
	uiaHasFocus    = 30008
	uiaValue       = 30045
	ctCombo        = 50003
	ctEdit         = 50004
	ctDocument     = 50030
)

var (
	oleaut         = windows.NewLazySystemDLL("oleaut32.dll")
	pVariantClear  = oleaut.NewProc("VariantClear")
	pCoCreate      = windows.NewLazySystemDLL("ole32.dll").NewProc("CoCreateInstance")
	uiaReq         = make(chan uintptr)
	uiaRes         = make(chan string, 1)
	uiaOn, uiaHung bool
)

func (o *comObj) prop(id uintptr) (vt uint16, n uintptr, s string) {
	var v variant
	if o.call(10, id, uintptr(unsafe.Pointer(&v))) != 0 {
		return
	}
	vt, n = v.vt, v.val
	if vt == 8 && v.val != 0 {
		s = windows.UTF16PtrToString(*(**uint16)(unsafe.Pointer(&v.val)))
	}
	pVariantClear.Call(uintptr(unsafe.Pointer(&v)))
	return
}

// readURL — brauzer javob bermay qolsa ham kuzatuv to'xtamaydi (kutish 600 ms dan oshmaydi).
func readURL(fg Foreground) string {
	if !uiaOn {
		uiaOn = true
		go uiaLoop()
	}
	if uiaHung {
		select {
		case <-uiaRes: // kechikkan javob — endi bo'sh
			uiaHung = false
		default:
			return ""
		}
	}
	select {
	case uiaReq <- fg.HWND:
	case <-time.After(300 * time.Millisecond):
		return ""
	}
	select {
	case s := <-uiaRes:
		return s
	case <-time.After(600 * time.Millisecond):
		uiaHung = true
		return ""
	}
}

func uiaNew() (au, walker *comObj) {
	pCoInitEx.Call(0, 0)
	clsid := windows.GUID{Data1: 0xff48dba4, Data2: 0x60ef, Data3: 0x4201, Data4: [8]byte{0xaa, 0x87, 0x54, 0x10, 0x3e, 0xef, 0x59, 0x4e}}
	iid := windows.GUID{Data1: 0x30cbe57d, Data2: 0xd9d0, Data3: 0x452a, Data4: [8]byte{0xab, 0x13, 0x7a, 0xc5, 0xac, 0x48, 0x25, 0xee}}
	pCoCreate.Call(uintptr(unsafe.Pointer(&clsid)), 0, 1, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&au)))
	if au != nil {
		au.call(14, uintptr(unsafe.Pointer(&walker))) // ControlViewWalker
	}
	return
}

func uiaLoop() {
	runtime.LockOSThread()
	au, walker := uiaNew()
	var bar *comObj
	var barWnd uintptr
	var missAt time.Time
	for h := range uiaReq {
		if walker == nil {
			uiaRes <- ""
			continue
		}
		if h != barWnd {
			bar.release()
			bar, barWnd, missAt = nil, h, time.Time{}
		}
		out := ""
		for try := 0; try < 2; try++ {
			if bar == nil {
				if time.Since(missAt) < 5*time.Second {
					break
				}
				var root *comObj
				if au.call(6, h, uintptr(unsafe.Pointer(&root))) == 0 && root != nil {
					n := 0
					bar = findBar(walker, root, 0, &n)
					root.release()
				}
				if bar == nil {
					missAt = time.Now()
					break
				}
			}
			vt, _, s := bar.prop(uiaValue)
			if vt != 8 { // oyna qayta qurilgan — manzil qatorini qaytadan topamiz
				bar.release()
				bar = nil
				continue
			}
			if ft, f, _ := bar.prop(uiaHasFocus); ft == 11 && f&0xffff == 0 {
				out = s
			}
			break
		}
		uiaRes <- out
	}
}

// findBar — birinchi tahrirlash maydoni (manzil qatori). Sahifa (Document) ichiga kirilmaydi.
func findBar(w, el *comObj, depth int, n *int) *comObj {
	if depth > 14 {
		return nil
	}
	var c *comObj
	w.call(4, uintptr(unsafe.Pointer(el)), uintptr(unsafe.Pointer(&c)))
	for c != nil && *n < 500 {
		*n++
		_, t, _ := c.prop(uiaControlType)
		switch t & 0xffffffff {
		case ctEdit:
			return c
		case ctCombo: // Firefox: manzil qatori — ComboBox
			if _, _, v := c.prop(uiaValue); urlHost(v) != "" {
				return c
			}
			if r := findBar(w, c, depth+1, n); r != nil {
				c.release()
				return r
			}
		case ctDocument:
		default:
			if r := findBar(w, c, depth+1, n); r != nil {
				c.release()
				return r
			}
		}
		var next *comObj
		w.call(6, uintptr(unsafe.Pointer(c)), uintptr(unsafe.Pointer(&next)))
		c.release()
		c = next
	}
	c.release()
	return nil
}
