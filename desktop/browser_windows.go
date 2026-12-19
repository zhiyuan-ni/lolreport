package desktop

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"
)

// Ask the registered HTML handler to open this exact file, without a command shell.
func openBrowser(path string) error {
	file, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	verb, _ := syscall.UTF16PtrFromString("open")
	proc := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW")
	code, _, _ := proc.Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(file)), 0, 0, 1)
	runtime.KeepAlive(file)
	runtime.KeepAlive(verb)
	if code <= 32 {
		return fmt.Errorf("ShellExecute failed with code %d", code)
	}
	return nil
}

func quietProcess(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
}

// Leave an existing terminal visible. Hide only a console created for the launcher.
func hideLauncherConsole() {
	kernel := syscall.NewLazyDLL("kernel32.dll")
	var processes [2]uint32
	n, _, _ := kernel.NewProc("GetConsoleProcessList").Call(uintptr(unsafe.Pointer(&processes[0])), 2)
	if n != 1 {
		return
	}
	handle, _, _ := kernel.NewProc("GetConsoleWindow").Call()
	if handle != 0 {
		syscall.NewLazyDLL("user32.dll").NewProc("ShowWindow").Call(handle, 0)
	}
}

func workArea() (int, int) {
	var rect struct{ left, top, right, bottom int32 }
	const spiGetWorkArea = 0x30
	ok, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("SystemParametersInfoW").Call(spiGetWorkArea, 0, uintptr(unsafe.Pointer(&rect)), 0)
	if ok == 0 {
		return 0, 0
	}
	return int(rect.right - rect.left), int(rect.bottom - rect.top)
}

func launchCenter(address, window string) error {
	if window == "browser" {
		return launchDefault(address)
	}
	width, height := workArea()
	width, height = windowSize(window, width, height)
	for _, app := range []string{"Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"} {
		for _, base := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")} {
			if !filepath.IsAbs(base) {
				continue
			}
			exe := filepath.Join(base, app)
			if _, err := os.Stat(exe); err != nil {
				continue
			}
			cmd := exec.Command(exe, "--app="+address, fmt.Sprintf("--window-size=%d,%d", width, height))
			if cmd.Start() == nil {
				go cmd.Wait()
				hideLauncherConsole()
				return nil
			}
		}
	}
	return launchDefault(address)
}

func launchDefault(address string) error {
	if err := openBrowser(address); err != nil {
		return err
	}
	hideLauncherConsole()
	return nil
}
