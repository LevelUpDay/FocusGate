//go:build !windows && !linux

package main

import "fmt"

// FocusGate agenti Windows va Linux uchun. Boshqa tizimlarda (macOS) hozircha ishlamaydi.
func main() { fmt.Println("FocusGate faqat Windows va Linux'da ishlaydi.") }
