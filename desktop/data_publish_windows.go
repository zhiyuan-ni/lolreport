package desktop

import "syscall"

// MoveFileW never replaces a destination created by a concurrent scan. A
// same-volume move also works on portable drives without hard link support.
func publishFile(src, dst string) error {
	from, err := syscall.UTF16PtrFromString(src)
	if err != nil {
		return err
	}
	to, err := syscall.UTF16PtrFromString(dst)
	if err != nil {
		return err
	}
	return syscall.MoveFile(from, to)
}
