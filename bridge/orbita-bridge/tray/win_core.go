//go:build windows

package main

import (
	"bytes"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	shell32  = windows.NewLazySystemDLL("shell32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")

	pRegisterClassEx               = user32.NewProc("RegisterClassExW")
	pCreateWindowEx                = user32.NewProc("CreateWindowExW")
	pDefWindowProc                 = user32.NewProc("DefWindowProcW")
	pDestroyWindow                 = user32.NewProc("DestroyWindow")
	pShowWindow                    = user32.NewProc("ShowWindow")
	pUpdateWindow                  = user32.NewProc("UpdateWindow")
	pGetMessage                    = user32.NewProc("GetMessageW")
	pTranslateMessage              = user32.NewProc("TranslateMessage")
	pDispatchMessage               = user32.NewProc("DispatchMessageW")
	pPostQuitMessage               = user32.NewProc("PostQuitMessage")
	pPostMessage                   = user32.NewProc("PostMessageW")
	pSendMessage                   = user32.NewProc("SendMessageW")
	pFindWindow                    = user32.NewProc("FindWindowW")
	pRegisterWindowMessage         = user32.NewProc("RegisterWindowMessageW")
	pLoadCursor                    = user32.NewProc("LoadCursorW")
	pBeginPaint                    = user32.NewProc("BeginPaint")
	pEndPaint                      = user32.NewProc("EndPaint")
	pInvalidateRect                = user32.NewProc("InvalidateRect")
	pGetClientRect                 = user32.NewProc("GetClientRect")
	pFillRect                      = user32.NewProc("FillRect")
	pDrawText                      = user32.NewProc("DrawTextW")
	pSetForegroundWindow           = user32.NewProc("SetForegroundWindow")
	pGetSystemMetrics              = user32.NewProc("GetSystemMetrics")
	pSetWindowPos                  = user32.NewProc("SetWindowPos")
	pAdjustWindowRectEx            = user32.NewProc("AdjustWindowRectEx")
	pCreatePopupMenu               = user32.NewProc("CreatePopupMenu")
	pAppendMenu                    = user32.NewProc("AppendMenuW")
	pTrackPopupMenu                = user32.NewProc("TrackPopupMenu")
	pDestroyMenu                   = user32.NewProc("DestroyMenu")
	pGetCursorPos                  = user32.NewProc("GetCursorPos")
	pMessageBox                    = user32.NewProc("MessageBoxW")
	pOpenClipboard                 = user32.NewProc("OpenClipboard")
	pCloseClipboard                = user32.NewProc("CloseClipboard")
	pEmptyClipboard                = user32.NewProc("EmptyClipboard")
	pSetClipboardData              = user32.NewProc("SetClipboardData")
	pGetDpiForSystem               = user32.NewProc("GetDpiForSystem")
	pSetProcessDpiAwarenessContext = user32.NewProc("SetProcessDpiAwarenessContext")
	pSetProcessDPIAware            = user32.NewProc("SetProcessDPIAware")
	pIsWindowVisible               = user32.NewProc("IsWindowVisible")
	pCreateIconFromResourceEx      = user32.NewProc("CreateIconFromResourceEx")
	pLoadIcon                      = user32.NewProc("LoadIconW")
	pGetSystemMetricsForDpi        = user32.NewProc("GetSystemMetricsForDpi")

	pCreateSolidBrush       = gdi32.NewProc("CreateSolidBrush")
	pCreateFont             = gdi32.NewProc("CreateFontW")
	pSelectObject           = gdi32.NewProc("SelectObject")
	pDeleteObject           = gdi32.NewProc("DeleteObject")
	pSetTextColor           = gdi32.NewProc("SetTextColor")
	pSetBkMode              = gdi32.NewProc("SetBkMode")
	pRoundRect              = gdi32.NewProc("RoundRect")
	pCreatePen              = gdi32.NewProc("CreatePen")
	pGetStockObject         = gdi32.NewProc("GetStockObject")
	pStretchDIBits          = gdi32.NewProc("StretchDIBits")
	pSetStretchBltMode      = gdi32.NewProc("SetStretchBltMode")
	pCreateCompatibleDC     = gdi32.NewProc("CreateCompatibleDC")
	pCreateCompatibleBitmap = gdi32.NewProc("CreateCompatibleBitmap")
	pBitBlt                 = gdi32.NewProc("BitBlt")
	pDeleteDC               = gdi32.NewProc("DeleteDC")

	pShellNotifyIcon = shell32.NewProc("Shell_NotifyIconW")

	pCreateMutex              = kernel32.NewProc("CreateMutexW")
	pGetModuleHandle          = kernel32.NewProc("GetModuleHandleW")
	pGlobalAlloc              = kernel32.NewProc("GlobalAlloc")
	pGlobalLock               = kernel32.NewProc("GlobalLock")
	pGlobalUnlock             = kernel32.NewProc("GlobalUnlock")
	pCreateJobObject          = kernel32.NewProc("CreateJobObjectW")
	pSetInformationJobObject  = kernel32.NewProc("SetInformationJobObject")
	pAssignProcessToJobObject = kernel32.NewProc("AssignProcessToJobObject")
	pOpenProcess              = kernel32.NewProc("OpenProcess")
	pCloseHandle              = kernel32.NewProc("CloseHandle")
	pGetExitCodeProcess       = kernel32.NewProc("GetExitCodeProcess")
	pAttachConsole            = kernel32.NewProc("AttachConsole")
)

const (
	wmDestroy       = 0x0002
	wmClose         = 0x0010
	wmPaint         = 0x000F
	wmCommand       = 0x0111
	wmTimer         = 0x0113
	wmLButtonUp     = 0x0202
	wmLButtonDblClk = 0x0203
	wmRButtonUp     = 0x0205
	wmContextMenu   = 0x007B
	wmKeyDown       = 0x0100
	wmApp           = 0x8000
	wmTray          = wmApp + 1
	wmRefresh       = wmApp + 2
	wmQuitTray      = wmApp + 3

	ninSelect    = 0x0400
	ninKeySelect = 0x0401

	wsCaption      = 0x00C00000
	wsSysMenu      = 0x00080000
	wsMinimizeBox  = 0x00020000
	wsClipChildren = 0x02000000

	swHide    = 0
	swShow    = 5
	swRestore = 9

	nimAdd             = 0
	nimModify          = 1
	nimDelete          = 2
	nimSetVersion      = 4
	nifMessage         = 0x01
	nifIcon            = 0x02
	nifTip             = 0x04
	nifShowTip         = 0x80
	notifyIconVersion4 = 4

	mfString       = 0x0000
	mfGrayed       = 0x0001
	mfChecked      = 0x0008
	mfSeparator    = 0x0800
	tpmRightButton = 0x0002
	tpmReturnCmd   = 0x0100

	dtCenter      = 0x0001
	dtVCenter     = 0x0004
	dtSingleLine  = 0x0020
	dtEndEllipsis = 0x8000
	dtNoPrefix    = 0x0800

	idShowQR    = 1001
	idStatus    = 1002
	idCopyLink  = 1003
	idAutostart = 1004
	idExit      = 1005
	idHideBtn   = 1006

	trayIconID   = 1
	runKeyPath   = "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
	runValueName = "OrbitaBridge"
	trayClass    = "OrbitaBridgeTrayWnd"
	qrClass      = "OrbitaBridgeQRWnd"
)

type point struct{ X, Y int32 }
type rect struct{ Left, Top, Right, Bottom int32 }

type msg struct {
	HWnd    windows.Handle
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      point
}

type wndClassEx struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   windows.Handle
	Icon       windows.Handle
	Cursor     windows.Handle
	Background windows.Handle
	MenuName   *uint16
	ClassName  *uint16
	IconSm     windows.Handle
}

type paintStruct struct {
	Hdc         uintptr
	Erase       int32
	RcPaint     rect
	Restore     int32
	IncUpdate   int32
	RgbReserved [32]byte
}

type notifyIconData struct {
	CbSize           uint32
	HWnd             windows.Handle
	UID              uint32
	UFlags           uint32
	UCallbackMessage uint32
	HIcon            windows.Handle
	SzTip            [128]uint16
	DwState          uint32
	DwStateMask      uint32
	SzInfo           [256]uint16
	UVersion         uint32
	SzInfoTitle      [64]uint16
	DwInfoFlags      uint32
	GuidItem         windows.GUID
	HBalloonIcon     windows.Handle
}

type bitmapInfoHeader struct {
	Size          uint32
	Width         int32
	Height        int32
	Planes        uint16
	BitCount      uint16
	Compression   uint32
	SizeImage     uint32
	XPelsPerMeter int32
	YPelsPerMeter int32
	ClrUsed       uint32
	ClrImportant  uint32
}

func utf16Ptr(s string) *uint16 {
	p, _ := windows.UTF16PtrFromString(s)
	return p
}

func rgb(r, g, b byte) uintptr { return uintptr(r) | uintptr(g)<<8 | uintptr(b)<<16 }

type qrBitmap struct {
	w, h int
	bgra []byte
}

type app struct {
	opts       launchOptions
	exeDir     string
	exePath    string
	hInst      windows.Handle
	hwndTray   windows.Handle
	hwndQR     windows.Handle
	hwndButton windows.Handle
	icon       windows.Handle
	iconSmall  windows.Handle
	nid        notifyIconData
	msgShowQR  uint32
	msgTaskbar uint32
	dpi        int32

	mu       sync.Mutex
	status   *trayStatus
	qr       *qrBitmap
	qrFor    string
	problem  string
	copiedAt time.Time

	cmd          *exec.Cmd
	stdin        io.WriteCloser
	controlToken string
	job          windows.Handle
	ownsBridge   bool
	attach       bool
	launcherPath string
	exited       bool
	quitting     bool
	logFile      *os.File

	fonts      map[string]uintptr
	btnPressed bool
}

var theApp *app

func main() {
	runtime.LockOSThread()
	opts := parseArgs(os.Args[1:])
	exe, err := os.Executable()
	if err != nil {
		return
	}
	exe, _ = filepath.Abs(exe)
	a := &app{opts: opts, exePath: exe, exeDir: filepath.Dir(exe), dpi: 96, fonts: map[string]uintptr{}}
	theApp = a

	if opts.Console {
		a.runConsole()
		return
	}
	a.runTray()
}

func (a *app) logf(format string, args ...any) {
	if a.logFile == nil {
		f, err := os.OpenFile(filepath.Join(a.exeDir, "orbita-bridge.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
		if err != nil {
			return
		}
		if st, err := f.Stat(); err == nil && st.Size() > 1<<20 {
			f.Truncate(0)
		}
		a.logFile = f
	}
	fmt.Fprintf(a.logFile, time.Now().Format("2006-01-02 15:04:05 ")+format+"\n", args...)
}

func messageBox(text, title string, flags uintptr) {
	pMessageBox.Call(0, uintptr(unsafe.Pointer(utf16Ptr(text))), uintptr(unsafe.Pointer(utf16Ptr(title))), flags)
}

func (a *app) findNode() (string, error) {
	bundled := filepath.Join(a.exeDir, "runtime", "node.exe")
	if st, err := os.Stat(bundled); err == nil && !st.IsDir() {
		return bundled, nil
	}
	if p, err := exec.LookPath("node.exe"); err == nil {
		return p, nil
	}
	for _, env := range []string{"ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"} {
		base := os.Getenv(env)
		if base == "" {
			continue
		}
		cand := filepath.Join(base, "nodejs", "node.exe")
		if env == "LOCALAPPDATA" {
			cand = filepath.Join(base, "Programs", "nodejs", "node.exe")
		}
		if st, err := os.Stat(cand); err == nil && !st.IsDir() {
			return cand, nil
		}
	}
	return "", errors.New("node.exe not found")
}

func (a *app) ensureDeps(node string) error {
	if _, err := os.Stat(filepath.Join(a.exeDir, "node_modules", "ws", "package.json")); err == nil {
		return nil
	}
	npmCli := filepath.Join(filepath.Dir(node), "node_modules", "npm", "bin", "npm-cli.js")
	if _, err := os.Stat(npmCli); err != nil {
		if sysNode, err2 := exec.LookPath("node.exe"); err2 == nil {
			npmCli = filepath.Join(filepath.Dir(sysNode), "node_modules", "npm", "bin", "npm-cli.js")
			node = sysNode
		}
	}
	if _, err := os.Stat(npmCli); err != nil {
		return errors.New("node_modules missing and npm not found")
	}
	cmd := exec.Command(node, npmCli, "install", "--omit=dev", "--no-audit", "--no-fund")
	cmd.Dir = a.exeDir
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	out, err := cmd.CombinedOutput()
	if err != nil {
		a.logf("npm install failed: %v %s", err, string(out))
		return err
	}
	return nil
}

func (a *app) createJob() {
	h, _, _ := pCreateJobObject.Call(0, 0)
	if h == 0 {
		return
	}
	type basicLimit struct {
		PerProcessUserTimeLimit int64
		PerJobUserTimeLimit     int64
		LimitFlags              uint32
		MinimumWorkingSetSize   uintptr
		MaximumWorkingSetSize   uintptr
		ActiveProcessLimit      uint32
		Affinity                uintptr
		PriorityClass           uint32
		SchedulingClass         uint32
	}
	type ioCounters struct {
		a, b, c, d, e, f uint64
	}
	type extendedLimit struct {
		BasicLimitInformation basicLimit
		IoInfo                ioCounters
		ProcessMemoryLimit    uintptr
		JobMemoryLimit        uintptr
		PeakProcessMemoryUsed uintptr
		PeakJobMemoryUsed     uintptr
	}
	info := extendedLimit{}
	info.BasicLimitInformation.LimitFlags = 0x2000 // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	pSetInformationJobObject.Call(h, 9, uintptr(unsafe.Pointer(&info)), unsafe.Sizeof(info))
	a.job = windows.Handle(h)
}

func (a *app) startBridge() error {
	if _, err := os.Stat(filepath.Join(a.exeDir, "server.mjs")); err != nil {
		return errors.New("server.mjs not found next to OrbitaBridge.exe")
	}
	node, err := a.findNode()
	if err != nil {
		return err
	}
	if err := a.ensureDeps(node); err != nil {
		return err
	}
	tok := make([]byte, 24)
	rand.Read(tok)
	a.controlToken = hex.EncodeToString(tok)

	cmd := exec.Command(node, a.opts.nodeArgs()...)
	cmd.Dir = a.exeDir
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000} // CREATE_NO_WINDOW
	cmd.Env = append(os.Environ(), "ORBITA_TRAY_PARENT=1", "ORBITA_CONTROL_TOKEN="+a.controlToken)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	logPath := filepath.Join(a.exeDir, "orbita-bridge.log")
	if lf, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644); err == nil {
		cmd.Stdout = lf
		cmd.Stderr = lf
		defer lf.Close()
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	if a.job != 0 {
		if hp, _, _ := pOpenProcess.Call(0x0100|0x0001, 0, uintptr(cmd.Process.Pid)); hp != 0 { // SET_QUOTA | TERMINATE
			pAssignProcessToJobObject.Call(uintptr(a.job), hp)
			pCloseHandle.Call(hp)
		}
	}
	a.cmd = cmd
	a.stdin = stdin
	a.ownsBridge = true
	go func(c *exec.Cmd) {
		err := c.Wait()
		a.mu.Lock()
		quitting := a.quitting
		current := a.cmd == c
		if current {
			a.exited = true
		}
		a.mu.Unlock()
		if quitting || !current {
			return
		}
		a.logf("bridge process exited: %v", err)
		if a.hwndTray != 0 {
			pPostMessage.Call(uintptr(a.hwndTray), wmRefresh, 1, 0)
		}
	}(cmd)
	return nil
}

func (a *app) bridgeExited() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.exited
}

func (a *app) stopBridge() {
	a.mu.Lock()
	a.quitting = true
	a.mu.Unlock()
	// Single-file build: the tray is attached to the SEA process and does not own it,
	// but "Выход" must still stop that bridge through the per-run control token.
	if !a.ownsBridge {
		if a.attach && a.controlToken != "" {
			req, _ := http.NewRequest("GET", fmt.Sprintf("http://127.0.0.1:%d/api/tray/shutdown", a.opts.Port), nil)
			if req != nil {
				req.Header.Set("X-Orbita-Control", a.controlToken)
				client := &http.Client{Timeout: 1500 * time.Millisecond}
				if resp, err := client.Do(req); err == nil {
					resp.Body.Close()
				}
			}
		}
		return
	}
	if a.cmd == nil || a.cmd.Process == nil {
		return
	}
	req, _ := http.NewRequest("GET", fmt.Sprintf("http://127.0.0.1:%d/api/tray/shutdown", a.opts.Port), nil)
	if req != nil {
		req.Header.Set("X-Orbita-Control", a.controlToken)
		client := &http.Client{Timeout: 1500 * time.Millisecond}
		if resp, err := client.Do(req); err == nil {
			resp.Body.Close()
		}
	}
	if a.stdin != nil {
		a.stdin.Close()
	}
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if a.bridgeExited() {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	_ = a.cmd.Process.Kill()
}

var localClient = &http.Client{Timeout: 2 * time.Second}

func (a *app) fetchStatus() (*trayStatus, error) {
	resp, err := localClient.Get(fmt.Sprintf("http://127.0.0.1:%d/api/tray/status", a.opts.Port))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("status http %d", resp.StatusCode)
	}
	var s trayStatus
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&s); err != nil {
		return nil, err
	}
	if s.Service != "orbita-sc50-bridge" {
		return nil, errors.New("unexpected service")
	}
	return &s, nil
}

func (a *app) fetchQR() ([]byte, error) {
	resp, err := localClient.Get(fmt.Sprintf("http://127.0.0.1:%d/api/tray/qr.png", a.opts.Port))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("qr http %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 4<<20))
}

func decodeQR(pngBytes []byte) (*qrBitmap, error) {
	img, err := png.Decode(bytes.NewReader(pngBytes))
	if err != nil {
		return nil, err
	}
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	out := make([]byte, w*h*4)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			r, g, bb, _ := img.At(b.Min.X+x, b.Min.Y+y).RGBA()
			i := (y*w + x) * 4
			out[i] = byte(bb >> 8)
			out[i+1] = byte(g >> 8)
			out[i+2] = byte(r >> 8)
			out[i+3] = 255
		}
	}
	return &qrBitmap{w: w, h: h, bgra: out}, nil
}

func portInUse(port int) bool {
	c, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 500*time.Millisecond)
	if err != nil {
		return false
	}
	c.Close()
	return true
}

func (a *app) pollLoop() {
	started := time.Now()
	for {
		s, err := a.fetchStatus()
		var qr *qrBitmap
		if err == nil {
			a.mu.Lock()
			need := a.qrFor != s.PairURL
			a.mu.Unlock()
			if need {
				if b, err2 := a.fetchQR(); err2 == nil {
					qr, _ = decodeQR(b)
				}
			}
		}
		a.mu.Lock()
		if err == nil {
			a.status = s
			a.problem = ""
			if qr != nil {
				a.qr = qr
				a.qrFor = s.PairURL
			}
		} else {
			a.status = nil
			if time.Since(started) > 4*time.Second {
				a.problem = "мост не отвечает"
			}
		}
		a.mu.Unlock()
		if a.hwndTray != 0 {
			pPostMessage.Call(uintptr(a.hwndTray), wmRefresh, 0, 0)
		}
		time.Sleep(1500 * time.Millisecond)
	}
}

func iconFromICO(data []byte, want int) windows.Handle {
	if len(data) < 6 {
		return 0
	}
	count := int(binary.LittleEndian.Uint16(data[4:6]))
	best, bestDiff, bestSize, bestOff := -1, 1<<30, 0, 0
	for i := 0; i < count; i++ {
		e := 6 + i*16
		if e+16 > len(data) {
			break
		}
		w := int(data[e])
		if w == 0 {
			w = 256
		}
		d := w - want
		if d < 0 {
			d = -d*2 + 1 // prefer larger over smaller
		}
		if d < bestDiff {
			bestDiff, best = d, i
			bestSize = int(binary.LittleEndian.Uint32(data[e+8 : e+12]))
			bestOff = int(binary.LittleEndian.Uint32(data[e+12 : e+16]))
		}
	}
	if best < 0 || bestOff+bestSize > len(data) {
		return 0
	}
	img := data[bestOff : bestOff+bestSize]
	h, _, _ := pCreateIconFromResourceEx.Call(uintptr(unsafe.Pointer(&img[0])), uintptr(len(img)), 1, 0x00030000, uintptr(want), uintptr(want), 0)
	return windows.Handle(h)
}

func autostartEnabled() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKeyPath, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	v, _, err := k.GetStringValue(runValueName)
	return err == nil && strings.TrimSpace(v) != ""
}

func setAutostart(exe string, on bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, runKeyPath, registry.SET_VALUE|registry.QUERY_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	if !on {
		err := k.DeleteValue(runValueName)
		if errors.Is(err, registry.ErrNotExist) {
			return nil
		}
		return err
	}
	return k.SetStringValue(runValueName, autostartCommand(exe))
}

func refreshAutostartPath(exe string) {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKeyPath, registry.QUERY_VALUE|registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	v, _, err := k.GetStringValue(runValueName)
	if err != nil || v == "" {
		return
	}
	if !strings.EqualFold(v, autostartCommand(exe)) && strings.Contains(strings.ToLower(v), "orbitabridge.exe") {
		_ = k.SetStringValue(runValueName, autostartCommand(exe))
	}
}

func copyToClipboard(hwnd windows.Handle, text string) bool {
	u, err := windows.UTF16FromString(text)
	if err != nil {
		return false
	}
	if r, _, _ := pOpenClipboard.Call(uintptr(hwnd)); r == 0 {
		return false
	}
	defer pCloseClipboard.Call()
	pEmptyClipboard.Call()
	size := uintptr(len(u) * 2)
	h, _, _ := pGlobalAlloc.Call(0x0002, size) // GMEM_MOVEABLE
	if h == 0 {
		return false
	}
	p, _, _ := pGlobalLock.Call(h)
	if p == 0 {
		return false
	}
	dst := unsafe.Slice((*uint16)(unsafe.Pointer(p)), len(u))
	copy(dst, u)
	pGlobalUnlock.Call(h)
	r, _, _ := pSetClipboardData.Call(13, h) // CF_UNICODETEXT
	return r != 0
}
