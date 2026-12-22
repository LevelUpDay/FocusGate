//go:build !windows && !linux && !darwin

package main

import "fmt"

// FocusGate agenti Windows, Linux va macOS uchun. Boshqa tizimlarda ishlamaydi.
func main() { fmt.Println("FocusGate faqat Windows, Linux va macOS'da ishlaydi.") }
