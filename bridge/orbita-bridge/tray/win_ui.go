//go:build windows

package main

import (
	_ "embed"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

//go:embed orbita.ico
var iconData []byte

const (
	qrClientW = 400
	qrClientH = 612
)

func (a *app) px(v int) int32 { return int32(float64(v) * float64(a.dpi) / 96.0) }

func (a *app) enableDpiAwareness() {
	// DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
	if err := pSetProcessDpiAwarenessContext.Find(); err == nil {
		pSetProcessDpiAwarenessContext.Call(^uintptr(3))
	} else if err := pSetProcessDPIAware.Find(); err == nil {
		pSetProcessDPIAware.Call()
	}
	if err := pGetDpiForSystem.Find(); err == nil {
		if d, _, _ := pGetDpiForSystem.Call(); d >= 72 {
			a.dpi = int32(d)
		}
	}
}

func (a *app) runConsole() {
	// Debug mode: attach to the parent console (cmd / PowerShell) and run the bridge in foreground.
	if r, _, _ := pAttachConsole.Call(^uintptr(0)); r == 0 { // ATTACH_PARENT_PROCESS
		kernel32.NewProc("AllocConsole").Call()
	}
	node, err := a.findNode()
	if err == nil {
		err = a.ensureDeps(node)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "Orbita Bridge:", err)
		messageBox("Не найден runtime моста.\nРаспакуй архив целиком и запусти OrbitaBridge.exe из папки orbita-bridge.", "ORBITA Bridge", 0x10)
		return
	}
	args := []string{"server.mjs", "--console"}
	if a.opts.Demo {
		args = append(args, "--demo")
	}
	args = append(args, a.opts.Forward...)
	cmd := exec.Command(node, args...)
	cmd.Dir = a.exeDir
	cmd.Stdin = os.Stdin
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	cmd.SysProcAttr = &syscall.SysProcAttr{}
	_ = cmd.Run()
}

func (a *app) runTray() {
	a.enableDpiAwareness()

	if a.opts.Help {
		messageBox("ORBITA Bridge "+bridgeVersion+"\n\nOrbitaBridge.exe — запуск в трее (мост Star Citizen 5.0)\nOrbitaBridge.exe --demo — демо-режим без игры\nOrbitaBridge.exe --console — отладочный запуск с консолью\n\nЛевый клик по иконке в трее — показать QR-код.\nПравый клик — меню.", "ORBITA Bridge", 0x40)
	}

	// Single instance: a second launch just shows the QR window of the running one.
	mutexName := utf16Ptr("Local\\OrbitaBridgeTraySingleton")
	_, _, mErr := pCreateMutex.Call(0, 0, uintptr(unsafe.Pointer(mutexName)))
	if mErr == windows.ERROR_ALREADY_EXISTS {
		for i := 0; i < 40; i++ {
			if h, _, _ := pFindWindow.Call(uintptr(unsafe.Pointer(utf16Ptr(trayClass))), 0); h != 0 {
				m, _, _ := pRegisterWindowMessage.Call(uintptr(unsafe.Pointer(utf16Ptr("OrbitaBridgeShowQR"))))
				pPostMessage.Call(h, m, 0, 0)
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		return
	}

	hInst, _, _ := pGetModuleHandle.Call(0)
	a.hInst = windows.Handle(hInst)
	a.icon = iconFromICO(iconData, 32)
	sm, _, _ := pGetSystemMetrics.Call(49) // SM_CXSMICON
	if sm == 0 {
		sm = 16
	}
	a.iconSmall = iconFromICO(iconData, int(sm))
	if a.iconSmall == 0 {
		a.iconSmall = a.icon
	}
	if a.icon == 0 {
		h, _, _ := pLoadIcon.Call(0, 32512)
		a.icon = windows.Handle(h)
		a.iconSmall = a.icon
	}

	m, _, _ := pRegisterWindowMessage.Call(uintptr(unsafe.Pointer(utf16Ptr("OrbitaBridgeShowQR"))))
	a.msgShowQR = uint32(m)
	m, _, _ = pRegisterWindowMessage.Call(uintptr(unsafe.Pointer(utf16Ptr("TaskbarCreated"))))
	a.msgTaskbar = uint32(m)

	if !a.registerClasses() {
		return
	}
	a.createTrayWindow()
	a.createQRWindow()
	a.addTrayIcon()
	a.createJob()
	a.attach = os.Getenv("ORBITA_SEA_ATTACH") == "1"
	a.launcherPath = a.exePath
	if self := strings.TrimSpace(os.Getenv("ORBITA_SELF_EXE")); self != "" {
		a.launcherPath = self
	}
	if a.attach {
		a.controlToken = os.Getenv("ORBITA_CONTROL_TOKEN")
	}
	if !a.attach {
		refreshAutostartPath(a.exePath)
	}

	// If an Orbita bridge is already serving this port (e.g. old console version still open), reuse it.
	if a.attach {
		a.ownsBridge = false
		a.logf("attached to single-file bridge on port %d", a.opts.Port)
		go a.watchParent()
	} else if portInUse(a.opts.Port) {
		if s, err := a.fetchStatus(); err == nil && s != nil {
			a.ownsBridge = false
			a.logf("reusing bridge already listening on port %d", a.opts.Port)
		} else {
			a.setProblem("порт " + fmt.Sprint(a.opts.Port) + " занят")
			messageBox(fmt.Sprintf("Порт %d уже занят другой программой.\n\nЕсли открыто старое консольное окно «Orbita Bridge», закрой его и запусти OrbitaBridge.exe снова.", a.opts.Port), "ORBITA Bridge", 0x30)
		}
	} else if err := a.startBridge(); err != nil {
		a.logf("start failed: %v", err)
		a.setProblem("ошибка запуска")
		messageBox("Не удалось запустить мост:\n"+err.Error()+"\n\nПодробности: orbita-bridge.log рядом с OrbitaBridge.exe.", "ORBITA Bridge", 0x10)
	}

	go a.pollLoop()

	// v1.2.13: loopback endpoint for single key presses (stream-deck style), called by the Node bridge.
	a.startKeysEndpoint(a.opts.Port)

	if !a.opts.Autostart {
		a.showQR()
	}

	var msg msg
	for {
		r, _, _ := pGetMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		pTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
		pDispatchMessage.Call(uintptr(unsafe.Pointer(&msg)))
	}
}

func (a *app) setProblem(p string) {
	a.mu.Lock()
	a.problem = p
	a.mu.Unlock()
}

func (a *app) registerClasses() bool {
	cursor, _, _ := pLoadCursor.Call(0, 32512)
	bg, _, _ := pCreateSolidBrush.Call(rgb(7, 11, 18))
	cls := wndClassEx{
		Style:      0x0008 | 0x0002 | 0x0001, // DBLCLKS
		WndProc:    syscall.NewCallback(trayWndProc),
		Instance:   a.hInst,
		Icon:       a.icon,
		Cursor:     windows.Handle(cursor),
		Background: windows.Handle(bg),
		ClassName:  utf16Ptr(trayClass),
		IconSm:     a.iconSmall,
	}
	cls.Size = uint32(unsafe.Sizeof(cls))
	if r, _, _ := pRegisterClassEx.Call(uintptr(unsafe.Pointer(&cls))); r == 0 {
		return false
	}
	cls2 := cls
	cls2.WndProc = syscall.NewCallback(qrWndProc)
	cls2.ClassName = utf16Ptr(qrClass)
	if r, _, _ := pRegisterClassEx.Call(uintptr(unsafe.Pointer(&cls2))); r == 0 {
		return false
	}
	return true
}

func (a *app) createTrayWindow() {
	// Hidden top-level window (not message-only) so it receives TaskbarCreated broadcasts.
	h, _, _ := pCreateWindowEx.Call(0x80 /*WS_EX_TOOLWINDOW*/, uintptr(unsafe.Pointer(utf16Ptr(trayClass))),
		uintptr(unsafe.Pointer(utf16Ptr("ORBITA Bridge"))), 0,
		0, 0, 0, 0, 0, 0, uintptr(a.hInst), 0)
	a.hwndTray = windows.Handle(h)
}

func (a *app) windowSizeForClient(w, h int32, style, exStyle uintptr) (int32, int32) {
	rc := rect{0, 0, w, h}
	pAdjustWindowRectEx.Call(uintptr(unsafe.Pointer(&rc)), style, 0, exStyle)
	return rc.Right - rc.Left, rc.Bottom - rc.Top
}

func (a *app) createQRWindow() {
	style := uintptr(wsCaption | wsSysMenu | wsMinimizeBox | wsClipChildren)
	exStyle := uintptr(0x00040000) // WS_EX_APPWINDOW: shows in taskbar while open, with the Orbita icon
	w, h := a.windowSizeForClient(a.px(qrClientW), a.px(qrClientH), style, exStyle)
	sw, _, _ := pGetSystemMetrics.Call(0)
	sh, _, _ := pGetSystemMetrics.Call(1)
	x := (int32(sw) - w) / 2
	y := (int32(sh) - h) / 2
	title := "ORBITA Bridge"
	hwnd, _, _ := pCreateWindowEx.Call(exStyle, uintptr(unsafe.Pointer(utf16Ptr(qrClass))), uintptr(unsafe.Pointer(utf16Ptr(title))),
		style, uintptr(x), uintptr(y), uintptr(w), uintptr(h), 0, 0, uintptr(a.hInst), 0)
	a.hwndQR = windows.Handle(hwnd)
	pSendMessage.Call(hwnd, 0x0080, 1, uintptr(a.icon))      // WM_SETICON ICON_BIG
	pSendMessage.Call(hwnd, 0x0080, 0, uintptr(a.iconSmall)) // ICON_SMALL

	// Dark title bar on Windows 11 / 10 20H1+
	dwm := windows.NewLazySystemDLL("dwmapi.dll")
	if p := dwm.NewProc("DwmSetWindowAttribute"); p.Find() == nil {
		dark := int32(1)
		p.Call(hwnd, 20, uintptr(unsafe.Pointer(&dark)), 4)
	}

	// The "Свернуть в трей" button is painted by paintQR and hit-tested in WM_LBUTTONUP.

}

func (a *app) showQR() {
	if a.hwndQR == 0 {
		return
	}
	pShowWindow.Call(uintptr(a.hwndQR), swRestore)
	pShowWindow.Call(uintptr(a.hwndQR), swShow)
	pSetForegroundWindow.Call(uintptr(a.hwndQR))
	pInvalidateRect.Call(uintptr(a.hwndQR), 0, 0)
}

func (a *app) hideQR() {
	pShowWindow.Call(uintptr(a.hwndQR), swHide)
}

func (a *app) addTrayIcon() {
	nid := notifyIconData{
		HWnd:             a.hwndTray,
		UID:              trayIconID,
		UFlags:           nifMessage | nifIcon | nifTip | nifShowTip,
		UCallbackMessage: wmTray,
		HIcon:            a.iconSmall,
	}
	nid.CbSize = uint32(unsafe.Sizeof(nid))
	copyTip(&nid, tooltipText(nil, ""))
	a.nid = nid
	pShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&a.nid)))
	a.nid.UVersion = notifyIconVersion4
	pShellNotifyIcon.Call(nimSetVersion, uintptr(unsafe.Pointer(&a.nid)))
}

func copyTip(nid *notifyIconData, s string) {
	u, _ := windows.UTF16FromString(s)
	for i := range nid.SzTip {
		nid.SzTip[i] = 0
	}
	copy(nid.SzTip[:127], u)
}

func (a *app) updateTrayTip() {
	a.mu.Lock()
	tip := tooltipText(a.status, a.problem)
	a.mu.Unlock()
	copyTip(&a.nid, tip)
	a.nid.UFlags = nifTip | nifShowTip
	pShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&a.nid)))
}

func (a *app) removeTrayIcon() {
	pShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&a.nid)))
}

func (a *app) showMenu() {
	menu, _, _ := pCreatePopupMenu.Call()
	if menu == 0 {
		return
	}
	defer pDestroyMenu.Call(menu)
	a.mu.Lock()
	st := statusMenuText(a.status, a.problem)
	a.mu.Unlock()
	add := func(flags uintptr, id uintptr, text string) {
		pAppendMenu.Call(menu, flags, id, uintptr(unsafe.Pointer(utf16Ptr(text))))
	}
	add(mfString, idShowQR, "Показать QR-код")
	add(mfString|mfGrayed, idStatus, st)
	add(mfSeparator, 0, "")
	add(mfString, idCopyLink, "Копировать ссылку")
	autoFlags := uintptr(mfString)
	if autostartEnabled() {
		autoFlags |= mfChecked
	}
	add(autoFlags, idAutostart, "Автозапуск с Windows")
	add(mfSeparator, 0, "")
	add(mfString, idExit, "Выход")

	var pt point
	pGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	pSetForegroundWindow.Call(uintptr(a.hwndTray))
	cmd, _, _ := pTrackPopupMenu.Call(menu, tpmRightButton|tpmReturnCmd, uintptr(pt.X), uintptr(pt.Y), 0, uintptr(a.hwndTray), 0)
	pPostMessage.Call(uintptr(a.hwndTray), 0, 0, 0)
	if cmd != 0 {
		a.handleCommand(uint16(cmd))
	}
}

func (a *app) handleCommand(id uint16) {
	switch id {
	case idShowQR:
		a.showQR()
	case idCopyLink:
		a.mu.Lock()
		url := ""
		if a.status != nil {
			url = a.status.PairURL
		}
		a.mu.Unlock()
		if url != "" && copyToClipboard(a.hwndTray, url) {
			a.mu.Lock()
			a.copiedAt = time.Now()
			a.mu.Unlock()
			pInvalidateRect.Call(uintptr(a.hwndQR), 0, 0)
		}
	case idAutostart:
		on := !autostartEnabled()
		if err := setAutostart(a.launcherPath, on); err != nil {
			a.logf("autostart change failed: %v", err)
			messageBox("Не удалось изменить автозапуск: "+err.Error(), "ORBITA Bridge", 0x10)
		}
	case idExit:
		a.quit()
	case idHideBtn:
		a.hideQR()
	}
}


func (a *app) watchParent() {
	pidText := strings.TrimSpace(os.Getenv("ORBITA_PARENT_PID"))
	pid, err := strconv.Atoi(pidText)
	if err != nil || pid <= 0 {
		return
	}
	for {
		time.Sleep(700 * time.Millisecond)
		if !processAlive(pid) {
			a.mu.Lock()
			q := a.quitting
			a.mu.Unlock()
			if q {
				return
			}
			a.logf("single-file parent %d exited, closing tray", pid)
			if a.hwndTray != 0 {
				pPostMessage.Call(uintptr(a.hwndTray), wmQuitTray, 0, 0)
			}
			return
		}
	}
}

func processAlive(pid int) bool {
	const query = 0x1000 // PROCESS_QUERY_LIMITED_INFORMATION
	h, _, _ := pOpenProcess.Call(query, 0, uintptr(pid))
	if h == 0 {
		return false
	}
	defer pCloseHandle.Call(h)
	var code uint32
	r, _, _ := pGetExitCodeProcess.Call(h, uintptr(unsafe.Pointer(&code)))
	if r == 0 {
		return false
	}
	return code == 259 // STILL_ACTIVE
}

func (a *app) quit() {
	a.removeTrayIcon()
	a.stopBridge()
	pDestroyWindow.Call(uintptr(a.hwndQR))
	pDestroyWindow.Call(uintptr(a.hwndTray))
	pPostQuitMessage.Call(0)
}

func trayWndProc(hwnd windows.Handle, m uint32, wParam, lParam uintptr) uintptr {
	a := theApp
	if a == nil {
		r, _, _ := pDefWindowProc.Call(uintptr(hwnd), uintptr(m), wParam, lParam)
		return r
	}
	switch {
	case m == wmTray:
		switch loWord16(lParam) {
		case wmLButtonUp, ninSelect, ninKeySelect, wmLButtonDblClk:
			a.showQR()
		case wmRButtonUp, wmContextMenu:
			a.showMenu()
		}
		return 0
	case m == wmRefresh:
		if wParam == 1 {
			a.mu.Lock()
			q := a.quitting
			a.mu.Unlock()
			if !q {
				a.setProblem("мост остановлен")
			}
		}
		a.updateTrayTip()
		pInvalidateRect.Call(uintptr(a.hwndQR), 0, 0)
		return 0
	case a.msgShowQR != 0 && m == a.msgShowQR:
		a.showQR()
		return 0
	case a.msgTaskbar != 0 && m == a.msgTaskbar:
		a.nid.UFlags = nifMessage | nifIcon | nifTip | nifShowTip
		pShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&a.nid)))
		a.nid.UVersion = notifyIconVersion4
		pShellNotifyIcon.Call(nimSetVersion, uintptr(unsafe.Pointer(&a.nid)))
		return 0
	case m == wmQuitTray:
		a.quit()
		return 0
	case m == wmDestroy:
		return 0
	}
	r, _, _ := pDefWindowProc.Call(uintptr(hwnd), uintptr(m), wParam, lParam)
	return r
}

func loWord16(v uintptr) uint16 { return uint16(v & 0xffff) }

type drawItemStruct struct {
	CtlType    uint32
	CtlID      uint32
	ItemID     uint32
	ItemAction uint32
	ItemState  uint32
	HwndItem   windows.Handle
	HDC        uintptr
	RcItem     rect
	ItemData   uintptr
}

func qrWndProc(hwnd windows.Handle, m uint32, wParam, lParam uintptr) uintptr {
	a := theApp
	if a == nil {
		r, _, _ := pDefWindowProc.Call(uintptr(hwnd), uintptr(m), wParam, lParam)
		return r
	}
	switch m {
	case wmClose:
		// [X] hides to tray; the bridge keeps running.
		a.hideQR()
		return 0
	case 0x0005: // WM_SIZE
		if wParam == 1 { // SIZE_MINIMIZED -> tray
			a.hideQR()
			return 0
		}
	case wmCommand:
		if loWord16(wParam) == idHideBtn {
			a.hideQR()
			return 0
		}
	case 0x0201: // WM_LBUTTONDOWN
		if a.hitButton(lParam) {
			a.btnPressed = true
			pInvalidateRect.Call(uintptr(hwnd), 0, 0)
		}
		return 0
	case wmLButtonUp:
		if a.btnPressed {
			a.btnPressed = false
			pInvalidateRect.Call(uintptr(hwnd), 0, 0)
			if a.hitButton(lParam) {
				a.hideQR()
			}
		}
		return 0
	case wmKeyDown:
		if wParam == 0x1B { // ESC
			a.hideQR()
			return 0
		}
	case 0x02E0: // WM_DPICHANGED
		a.dpi = int32(loWord16(wParam))
		rc := (*rect)(unsafe.Pointer(lParam))
		pSetWindowPos.Call(uintptr(hwnd), 0, uintptr(rc.Left), uintptr(rc.Top), uintptr(rc.Right-rc.Left), uintptr(rc.Bottom-rc.Top), 0x0004|0x0010)
		a.fonts = map[string]uintptr{}
		pInvalidateRect.Call(uintptr(hwnd), 0, 1)
		return 0
	case 0x002B: // WM_DRAWITEM
		dis := (*drawItemStruct)(unsafe.Pointer(lParam))
		if dis.CtlID == idHideBtn {
			a.drawButton(dis)
			return 1
		}
	case 0x0014: // WM_ERASEBKGND
		return 1
	case wmPaint:
		a.paintQR(hwnd)
		return 0
	}
	r, _, _ := pDefWindowProc.Call(uintptr(hwnd), uintptr(m), wParam, lParam)
	return r
}

func (a *app) font(name string, size int, weight int, face string) uintptr {
	key := fmt.Sprintf("%s/%d/%d/%d", name, size, weight, a.dpi)
	if f, ok := a.fonts[key]; ok {
		return f
	}
	h := -uintptr(a.px(size))
	f, _, _ := pCreateFont.Call(h, 0, 0, 0, uintptr(weight), 0, 0, 0, 1 /*DEFAULT_CHARSET*/, 0, 0, 5 /*CLEARTYPE_QUALITY*/, 0,
		uintptr(unsafe.Pointer(utf16Ptr(face))))
	a.fonts[key] = f
	return f
}

func drawText(hdc uintptr, text string, rc rect, flags uintptr, font uintptr, color uintptr) {
	pSelectObject.Call(hdc, font)
	pSetTextColor.Call(hdc, color)
	u, _ := windows.UTF16FromString(text)
	n := len(u) - 1
	if n < 0 {
		n = 0
	}
	pDrawText.Call(hdc, uintptr(unsafe.Pointer(&u[0])), uintptr(n), uintptr(unsafe.Pointer(&rc)), flags|dtNoPrefix)
}

func fillRectColor(hdc uintptr, rc rect, color uintptr) {
	b, _, _ := pCreateSolidBrush.Call(color)
	pFillRect.Call(hdc, uintptr(unsafe.Pointer(&rc)), b)
	pDeleteObject.Call(b)
}

func roundRectColor(hdc uintptr, rc rect, radius int32, fill uintptr, border uintptr) {
	b, _, _ := pCreateSolidBrush.Call(fill)
	var pen uintptr
	if border == fill {
		pen, _, _ = pGetStockObject.Call(8) // NULL_PEN
	} else {
		pen, _, _ = pCreatePen.Call(0, 1, border)
	}
	ob, _, _ := pSelectObject.Call(hdc, b)
	op, _, _ := pSelectObject.Call(hdc, pen)
	pRoundRect.Call(hdc, uintptr(rc.Left), uintptr(rc.Top), uintptr(rc.Right), uintptr(rc.Bottom), uintptr(radius), uintptr(radius))
	pSelectObject.Call(hdc, ob)
	pSelectObject.Call(hdc, op)
	pDeleteObject.Call(b)
	if border != fill {
		pDeleteObject.Call(pen)
	}
}

func (a *app) drawButton(dis *drawItemStruct) {
	hdc := dis.HDC
	rc := dis.RcItem
	fillRectColor(hdc, rc, rgb(7, 11, 18))
	fill := rgb(18, 32, 48)
	border := rgb(56, 189, 248)
	if dis.ItemState&0x0001 != 0 { // ODS_SELECTED
		fill = rgb(28, 52, 74)
	}
	roundRectColor(hdc, rc, a.px(10), fill, border)
	drawText(hdc, "Свернуть в трей", rc, dtCenter|dtVCenter|dtSingleLine, a.font("btn", 15, 600, "Segoe UI"), rgb(214, 236, 250))
}

func (a *app) paintQR(hwnd windows.Handle) {
	var ps paintStruct
	hdcWin, _, _ := pBeginPaint.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&ps)))
	defer pEndPaint.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&ps)))
	var client rect
	pGetClientRect.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&client)))
	cw, ch := client.Right, client.Bottom

	// double buffer
	hdc, _, _ := pCreateCompatibleDC.Call(hdcWin)
	bmp, _, _ := pCreateCompatibleBitmap.Call(hdcWin, uintptr(cw), uintptr(ch))
	oldBmp, _, _ := pSelectObject.Call(hdc, bmp)
	defer func() {
		pSelectObject.Call(hdc, oldBmp)
		pDeleteObject.Call(bmp)
		pDeleteDC.Call(hdc)
	}()

	bg := rgb(7, 11, 18)
	fillRectColor(hdc, client, bg)
	pSetBkMode.Call(hdc, 1) // TRANSPARENT

	a.mu.Lock()
	st := a.status
	qr := a.qr
	problem := a.problem
	copied := time.Since(a.copiedAt) < 2*time.Second
	a.mu.Unlock()

	px := a.px
	W := qrClientW

	// Header
	drawText(hdc, "ORBITA Bridge", rect{0, px(18), px(W), px(52)}, dtCenter|dtSingleLine, a.font("title", 24, 700, "Segoe UI"), rgb(232, 244, 255))
	sub := "Star Citizen 5.0 · запуск…"
	subColor := rgb(125, 160, 190)
	if st != nil {
		if st.Mode == "demo" {
			sub = "DEMO · демо-симулятор"
			subColor = rgb(245, 180, 70)
		} else {
			sub = "SC 5.0 LIVE · " + gameStatusRU(*st)
			if st.GameConnected {
				subColor = rgb(61, 220, 151)
			}
		}
	} else if problem != "" {
		sub = problem
		subColor = rgb(255, 110, 110)
	}
	drawText(hdc, sub, rect{0, px(52), px(W), px(74)}, dtCenter|dtSingleLine, a.font("sub", 13, 500, "Segoe UI"), subColor)

	// White QR plate
	plate := rect{px(50), px(84), px(W - 50), px(84 + 300)}
	roundRectColor(hdc, plate, px(16), rgb(255, 255, 255), rgb(255, 255, 255))
	if qr != nil && qr.w > 0 {
		inner := int32(284)
		// integer scaling keeps QR modules crisp
		size := px(int(inner))
		if int(size) > qr.w {
			k := int(size) / qr.w
			if k < 1 {
				k = 1
			}
			size = int32(qr.w * k)
			if size > px(int(inner)) {
				size = px(int(inner))
			}
		}
		x := plate.Left + (plate.Right-plate.Left-size)/2
		y := plate.Top + (plate.Bottom-plate.Top-size)/2
		bih := bitmapInfoHeader{Width: int32(qr.w), Height: -int32(qr.h), Planes: 1, BitCount: 32}
		bih.Size = uint32(unsafe.Sizeof(bih))
		pSetStretchBltMode.Call(hdc, 3) // COLORONCOLOR: no interpolation blur
		pStretchDIBits.Call(hdc, uintptr(x), uintptr(y), uintptr(size), uintptr(size), 0, 0, uintptr(qr.w), uintptr(qr.h),
			uintptr(unsafe.Pointer(&qr.bgra[0])), uintptr(unsafe.Pointer(&bih)), 0, 0x00CC0020)
	} else {
		drawText(hdc, "QR-код загружается…", plate, dtCenter|dtVCenter|dtSingleLine, a.font("sub", 14, 500, "Segoe UI"), rgb(60, 80, 100))
	}

	// Session PIN — large and clear, right under the QR code
	drawText(hdc, "PIN СЕССИИ", rect{0, px(394), px(W), px(414)}, dtCenter|dtSingleLine, a.font("pinlbl", 12, 600, "Segoe UI"), rgb(125, 160, 190))
	pin := "——————"
	if st != nil && st.Pin != "" {
		pin = st.Pin
	}
	drawText(hdc, pin, rect{0, px(412), px(W), px(470)}, dtCenter|dtSingleLine, a.font("pin", 46, 700, "Consolas"), rgb(255, 255, 255))

	// Address line for manual entry
	line := "Адрес: —"
	if st != nil {
		line = "Адрес: " + st.Address + "   ·   PIN: " + st.Pin
	}
	if copied {
		line = "Ссылка скопирована"
	}
	drawText(hdc, line, rect{px(10), px(476), px(W - 10), px(500)}, dtCenter|dtSingleLine|dtEndEllipsis, a.font("addr", 14, 500, "Segoe UI"), rgb(120, 214, 245))
	hint := "Отсканируй QR камерой телефона в домашнем Wi-Fi"
	drawText(hdc, hint, rect{px(10), px(504), px(W - 10), px(526)}, dtCenter|dtSingleLine, a.font("hint", 12, 400, "Segoe UI"), rgb(110, 135, 160))
	btn := a.buttonRect()
	fill := rgb(18, 32, 48)
	if a.btnPressed {
		fill = rgb(28, 52, 74)
	}
	roundRectColor(hdc, btn, px(10), fill, rgb(56, 189, 248))
	drawText(hdc, "Свернуть в трей", btn, dtCenter|dtVCenter|dtSingleLine, a.font("btn", 15, 600, "Segoe UI"), rgb(214, 236, 250))

	foot := "Закрытие окна [X] сворачивает мост в трей"
	drawText(hdc, foot, rect{px(10), px(526), px(W - 10), px(546)}, dtCenter|dtSingleLine, a.font("hint", 12, 400, "Segoe UI"), rgb(80, 100, 122))

	pBitBlt.Call(hdcWin, 0, 0, uintptr(cw), uintptr(ch), hdc, 0, 0, 0x00CC0020)
}

var _ = filepath.Join

func (a *app) buttonRect() rect {
	return rect{a.px(90), a.px(556), a.px(310), a.px(596)}
}

func (a *app) hitButton(lParam uintptr) bool {
	x := int32(int16(lParam & 0xffff))
	y := int32(int16((lParam >> 16) & 0xffff))
	b := a.buttonRect()
	return x >= b.Left && x < b.Right && y >= b.Top && y < b.Bottom
}
