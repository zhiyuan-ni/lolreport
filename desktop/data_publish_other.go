//go:build !windows

package desktop

import "os"

// Both callers use a temporary file on the same volume and defer its removal.
func publishFile(src, dst string) error {
	return os.Link(src, dst)
}
