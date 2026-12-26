//go:build !windows

package main

import (
	"fmt"
	"os"
)

func main() {
	fmt.Fprintln(os.Stderr, "OrbitaBridge tray launcher is Windows-only. Run: node server.mjs [--demo] [--console]")
	os.Exit(1)
}
