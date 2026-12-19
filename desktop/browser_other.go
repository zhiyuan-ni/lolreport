//go:build !windows

package desktop

import (
	"os/exec"
	"runtime"
)

func openBrowser(path string) error {
	command := "xdg-open"
	if runtime.GOOS == "darwin" {
		command = "open"
	}
	return exec.Command(command, path).Start()
}

func quietProcess(cmd *exec.Cmd)           {}
func launchCenter(address, _ string) error { return openBrowser(address) }
