import AppKit

@MainActor
final class Companion: NSObject, NSApplicationDelegate {
    private let panel = CatPanel()
    private let nativePointer = NativePointer()
    private let settings = AnimalSettings()
    private var cursorEditor: CustomCursorEditor?
    private var menuForSecondaryClick: NSMenu?
    private var controlsOpen = false
    private var pointerStyle = PanelPointer.system
    private let speaker = AnimalSounds()
    private let audio = OutputAudio()
    private let updater = UpdateController()
    private var status: NSStatusItem?
    private var timer: Timer?
    private var monitor: Any?
    private var motion = CatMotion()
    private let defaults = UserDefaults.standard
    private var look = CatAppearance()
    private var companionCat = CompanionCat.off
    private var size = CatSize.regular
    private var distance = FollowDistance.medium
    private var soundEnabled = true
    private var paused = false
    private var sleeping = false
    private var hideForBrowser: pid_t?
    private var hidden: Bool { paused || sleeping || hideForBrowser != nil }
    private var playground: URL? { Bundle.main.url(forResource: "Playground", withExtension: "html") }
    private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    func applicationDidFinishLaunching(_ notification: Notification) {
        look.coat = Coat(rawValue: defaults.string(forKey: "coat") ?? "") ?? .black
        look.shape = CatShape(rawValue: defaults.string(forKey: "shape") ?? "") ?? .round
        companionCat = CompanionCat(preference: defaults.string(forKey: "companionCat"))
        size = CatSize(rawValue: defaults.integer(forKey: "size")) ?? .regular
        distance = FollowDistance(rawValue: defaults.integer(forKey: "distance")) ?? .medium
        soundEnabled = defaults.object(forKey: "sound") as? Bool ?? true
        pointerStyle = PanelPointer(rawValue: defaults.string(forKey: "cursorStyle") ?? "") ?? .system
        if pointerStyle == .custom && CustomCursorStore.load() == nil { setPointer(.system) }
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        status?.button?.image = Self.statusIcon()
        status?.button?.setAccessibilityLabel("动物光标")
        status?.button?.target = self
        status?.button?.action = #selector(openControls(_:))
        status?.button?.sendAction(on: [.leftMouseDown, .rightMouseDown])
        settings.didClose = { [weak self] in self?.controlsDidClose() }
        let center = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.willSleepNotification, NSWorkspace.screensDidSleepNotification,
                     NSWorkspace.sessionDidResignActiveNotification] {
            center.addObserver(self, selector: #selector(sleep(_:)), name: name, object: nil)
        }
        for name in [NSWorkspace.didWakeNotification, NSWorkspace.screensDidWakeNotification,
                     NSWorkspace.sessionDidBecomeActiveNotification] {
            center.addObserver(self, selector: #selector(wake(_:)), name: name, object: nil)
        }
        center.addObserver(self, selector: #selector(activeAppChanged), name: NSWorkspace.didActivateApplicationNotification, object: nil)
        center.addObserver(self, selector: #selector(activeAppChanged), name: NSWorkspace.didTerminateApplicationNotification, object: nil)
        audio.onChange = { [weak self] output, higher in
            guard let self, !self.hidden else { return }
            if output.audible { self.vocalize(higher: higher) } else { self.speaker.stop() }
        }
        updater.onChange = { [weak self] in self?.updateMenu() }
        updater.schedule()
        refreshVisibility()
    }

    func applicationDidChangeScreenParameters(_ notification: Notification) { panel.updateScreens() }

    func applicationWillTerminate(_ notification: Notification) {
        settings.didClose = nil
        cursorEditor?.didClose = nil
        cursorEditor?.close()
        settings.close()
        updater.stop()
        suspend()
        NSWorkspace.shared.notificationCenter.removeObserver(self)
        if let status { NSStatusBar.system.removeStatusItem(status) }
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        updater.relaunching ? .terminateCancel : .terminateNow
    }

    @objc private func sleep(_ notification: Notification) {
        sleeping = true
        cursorEditor?.close()
        settings.close()
        refreshVisibility()
    }

    @objc private func wake(_ notification: Notification) {
        sleeping = false
        panel.updateScreens()
        refreshVisibility()
    }

    @objc private func activeAppChanged(_ notification: Notification) {
        guard let browser = hideForBrowser,
              let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else { return }
        let isBrowser = app.processIdentifier == browser
        let terminated = notification.name == NSWorkspace.didTerminateApplicationNotification
        if (terminated && isBrowser) || (!terminated && !isBrowser) {
            hideForBrowser = nil
            refreshVisibility()
        }
    }

    private func suspend() {
        nativePointer.stop()
        timer?.invalidate()
        timer = nil
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
        speaker.stop()
        audio.stop()
        panel.hideBoth()
    }

    private func refreshVisibility() {
        updateMenu()
        if hidden || controlsOpen {
            suspend()
            return
        }
        guard timer == nil else { return }
        nativePointer.start(style: pointerStyle.rawValue)
        motion = CatMotion()
        audio.start()
        // Observe only mouse buttons and scrolling. Window Server retains all input routing.
        monitor = NSEvent.addGlobalMonitorForEvents(
            matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown, .scrollWheel]
        ) { [weak self] event in
            guard let self, !self.hidden else { return }
            if event.type == .scrollWheel {
                let delta = event.scrollingDeltaY == 0 ? event.scrollingDeltaX : event.scrollingDeltaY
                self.motion.scroll(time: self.now, deltaY: delta)
            } else if (0...2).contains(event.buttonNumber) {
                let hit = event.cgEvent?.unflippedLocation ?? NSEvent.mouseLocation
                self.motion.press(1 << event.buttonNumber, at: hit, time: self.now)
            }
            self.tick()
        }
        tick()
    }

    @objc private func timerFired(_ timer: Timer) { tick() }

    private func tick() {
        guard !hidden, !controlsOpen else { return }
        let point = NSEvent.mouseLocation
        let time = now
        let buttons = NSEvent.pressedMouseButtons & 7
        let pose = motion.sample(point, buttons: buttons, time: time, pauseRest: panel.isGreeting)
        panel.show(pose, at: point, buttons: buttons, size: size, look: look, companion: companionCat,
                   distance: distance, time: time)
        let sleeping = pose.clip == .sleep && panel.companionSleeping
        let fps = (motion.needsFastUpdates || panel.needsFastUpdates) ? 60.0 : (sleeping ? 8.0 : 20.0)
        let interval = 1.0 / fps
        if let timer, abs(timer.timeInterval - interval) < 0.0001 { return }
        timer?.invalidate()
        let next = Timer(timeInterval: interval, target: self, selector: #selector(timerFired(_:)), userInfo: nil, repeats: true)
        next.tolerance = interval * 0.12
        RunLoop.main.add(next, forMode: .common)
        timer = next
    }

    @objc private func previewSound() { vocalize(higher: true) }

    private func vocalize(higher: Bool) {
        guard !hidden else { return }
        motion.meow(time: now)
        if soundEnabled && audio.state.audible { speaker.play(look.shape.voice, at: now, higher: higher) }
        tick()
    }

    @objc private func togglePause() {
        if hideForBrowser != nil { hideForBrowser = nil; paused = false }
        else { paused.toggle() }
        refreshVisibility()
    }

    @objc private func toggleSound() {
        soundEnabled.toggle()
        if !soundEnabled { speaker.stop() }
        defaults.set(soundEnabled, forKey: "sound")
        updateMenu()
    }

    @objc private func selectCoat(_ item: NSMenuItem) {
        if let value = Coat(rawValue: item.representedObject as? String ?? "") { apply(.coat(value)) }
    }

    @objc private func selectShape(_ item: NSMenuItem) {
        if let value = CatShape(rawValue: item.representedObject as? String ?? "") { apply(.shape(value)) }
    }

    @objc private func selectCompanion(_ item: NSMenuItem) {
        if let value = CompanionCat(rawValue: item.representedObject as? String ?? "") { apply(.companion(value)) }
    }

    @objc private func selectSize(_ item: NSMenuItem) {
        if let value = CatSize(rawValue: item.tag) { apply(.size(value)) }
    }

    @objc private func selectDistance(_ item: NSMenuItem) {
        if let value = FollowDistance(rawValue: item.tag) { apply(.distance(value)) }
    }

    @objc private func selectPointer(_ item: NSMenuItem) {
        if let value = PanelPointer(rawValue: item.representedObject as? String ?? "") { apply(.pointer(value)) }
    }

    private var panelState: PanelSnapshot {
        PanelSnapshot(look: look, companion: companionCat, size: size, distance: distance, pointer: pointerStyle,
                      sound: soundEnabled, paused: hidden, version: updater.version, playground: playground != nil,
                      automatic: updater.automatic, busy: updater.busy, updateLabel: updater.label)
    }

    @objc private func openControls(_ sender: NSStatusBarButton) {
        if let cursorEditor { cursorEditor.show(); return }
        if settings.visible { settings.close(); return }
        guard !controlsOpen else { return }
        controlsOpen = true
        suspend()
        let event = NSApp.currentEvent
        if event?.type == .rightMouseDown || event?.modifierFlags.contains(.control) == true {
            let edge = sender.isFlipped ? sender.bounds.maxY + 4 : sender.bounds.minY - 4
            menuForSecondaryClick?.popUp(positioning: nil, at: NSPoint(x: 0, y: edge), in: sender)
            controlsDidClose()
        } else {
            settings.show(at: sender, state: panelState) { [weak self] in self?.apply($0) }
            if !settings.visible { controlsDidClose() }
        }
    }

    private func controlsDidClose() {
        guard cursorEditor == nil else { return }
        controlsOpen = false
        refreshVisibility()
    }

    private func setPointer(_ value: PanelPointer) {
        pointerStyle = value
        defaults.set(value.rawValue, forKey: "cursorStyle")
    }

    @objc private func editPointer() {
        guard cursorEditor == nil else { return }
        let editor = CustomCursorEditor()
        cursorEditor = editor
        editor.didClose = { [weak self] saved in
            guard let self else { return }
            self.cursorEditor = nil
            if saved { self.setPointer(.custom) }
            self.controlsDidClose()
        }
        settings.close()
        // Let status menu tracking end before attaching the system file picker.
        Task { @MainActor [weak self] in self?.cursorEditor?.show() }
    }

    // The popover and the secondary-click menu share a single settings path.
    private func apply(_ action: PanelAction) {
        switch action {
        case .shape(let value):
            if look.shape.voice != value.voice { speaker.stop() }
            look.shape = value
            defaults.set(value.rawValue, forKey: "shape")
        case .coat(let value):
            look.coat = value
            defaults.set(value.rawValue, forKey: "coat")
        case .companion(let value):
            companionCat = value
            defaults.set(value.rawValue, forKey: "companionCat")
        case .size(let value):
            size = value
            defaults.set(value.rawValue, forKey: "size")
        case .distance(let value):
            distance = value
            defaults.set(value.rawValue, forKey: "distance")
        case .pointer(let value):
            if value == .custom && (pointerStyle == .custom || CustomCursorStore.load() == nil) {
                editPointer()
                return
            }
            setPointer(value)
        case .editPointer: editPointer(); return
        case .pause: togglePause(); return
        case .sound: toggleSound(); return
        case .vocalize: previewSound(); return
        case .toggleAutomatic: toggleAutomaticUpdates(); return
        case .playground: settings.close(); openPlayground(); return
        case .checkUpdate: settings.close(); checkForUpdates(); return
        case .close: settings.close(); return
        case .quit: quit(); return
        }
        updateMenu()
        tick()
    }

    private func playgroundCopy(_ original: URL) -> URL {
        // A standalone copy can inherit the menu settings without changing the signed bundle.
        do {
            let manager = FileManager.default
            let base = try manager.url(for: .cachesDirectory, in: .userDomainMask,
                                       appropriateFor: nil, create: true)
            let folder = base.appendingPathComponent("local.miaobiao.CatCursor", isDirectory: true)
            try manager.createDirectory(at: folder, withIntermediateDirectories: true)
            let copy = folder.appendingPathComponent("Playground.html")
            let source = try String(contentsOf: original, encoding: .utf8)
            let html = look.playgroundHTML(source, soundEnabled: soundEnabled, companionCat: companionCat)
                .replacingOccurrences(of: #"data-distance="22""#, with: #"data-distance="\#(distance.rawValue)""#)
                .replacingOccurrences(of: #"data-cursor-style="system""#,
                                      with: #"data-cursor-style="\#(pointerStyle == .custom ? "system" : pointerStyle.rawValue)""#)
            try html.write(to: copy, atomically: true, encoding: .utf8)
            return copy
        } catch {
            return original
        }
    }

    @objc private func openPlayground() {
        guard let original = playground else { return }
        let url = playgroundCopy(original)
        if !hidden {
            motion.waiting(time: now)
            tick()
        }
        let completion: @Sendable (NSRunningApplication?, (any Error)?) -> Void = { [weak self] app, error in
            let pid = app?.processIdentifier
            DispatchQueue.main.async {
                if let error { NSApp.presentError(error); return }
                guard let self, !self.paused, let pid else { return }
                self.hideForBrowser = pid
                self.refreshVisibility()
            }
        }
        // Query the HTTPS handler locally in case .html is associated with an editor.
        // The browser receives only the file URL inside this app.
        let workspace = NSWorkspace.shared
        if let probe = URL(string: "https://localhost/"),
           let browser = workspace.urlForApplication(toOpen: probe) {
            workspace.open([url], withApplicationAt: browser, configuration: .init(), completionHandler: completion)
        } else {
            workspace.open(url, configuration: .init(), completionHandler: completion)
        }
    }

    @objc private func quit() { NSApp.terminate(nil) }
    @objc private func toggleAutomaticUpdates() { updater.toggle() }
    @objc private func checkForUpdates() { updater.check(manual: true) }

    private func updateMenu() {
        status?.button?.toolTip = hidden ? "动物光标 · 已暂停" : "动物光标 · \(look.shape.title) · \(look.coat.title(for: look.shape))"
        status?.button?.alphaValue = hidden ? 0.6 : 1
        let menu = NSMenu()
        menu.autoenablesItems = false
        func command(_ title: String, _ selector: Selector, symbol: String? = nil, in parent: NSMenu? = nil) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: selector, keyEquivalent: "")
            item.target = self
            if let symbol { item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil) }
            (parent ?? menu).addItem(item)
            return item
        }

        let version = "动物光标 \(updater.version)"
        let title = NSMenuItem(title: hideForBrowser == nil ? version : "\(version) · 切换应用后恢复", action: nil, keyEquivalent: "")
        title.isEnabled = false
        menu.addItem(title)
        _ = command(hidden ? "继续追逐" : "暂停追逐", #selector(togglePause), symbol: hidden ? "play.fill" : "pause.fill")
        command(look.shape.voice.previewTitle, #selector(previewSound), symbol: "waveform").isEnabled = !hidden
        menu.addItem(.separator())
        let shapes = NSMenu()
        let shapeItem = NSMenuItem(title: "伙伴 · \(look.shape.title)", action: nil, keyEquivalent: "")
        shapeItem.submenu = shapes
        shapeItem.image = NSImage(systemSymbolName: look.shape.voice == .dog ? "dog.fill" : "cat.fill", accessibilityDescription: nil)
        menu.addItem(shapeItem)
        for candidate in CatShape.allCases {
            let option = command(candidate.title, #selector(selectShape), in: shapes)
            option.representedObject = candidate.rawValue
            option.state = look.shape == candidate ? .on : .off
        }
        for candidate in Coat.allCases {
            let option = command(candidate.title(for: look.shape), #selector(selectCoat))
            option.representedObject = candidate.rawValue
            option.state = look.coat == candidate ? .on : .off
        }
        if look.shape.voice == .cat {
            let companions = NSMenu()
            companions.autoenablesItems = false
            let pair = NSMenuItem(title: "双猫同行", action: nil, keyEquivalent: "")
            pair.submenu = companions
            pair.image = NSImage(systemSymbolName: "pawprint.fill", accessibilityDescription: nil)
            menu.addItem(pair)
            for candidate in CompanionCat.allCases {
                let option = command(candidate.title, #selector(selectCompanion), in: companions)
                option.representedObject = candidate.rawValue
                option.state = companionCat == candidate ? .on : .off
            }
        }
        let dimensions = NSMenu()
        let dimensionsItem = NSMenuItem(title: "大小 · \(size.title)", action: nil, keyEquivalent: "")
        dimensionsItem.submenu = dimensions
        dimensionsItem.image = NSImage(systemSymbolName: "arrow.up.left.and.arrow.down.right", accessibilityDescription: nil)
        menu.addItem(dimensionsItem)
        for candidate in CatSize.allCases {
            let option = command(candidate.title, #selector(selectSize), in: dimensions)
            option.tag = candidate.rawValue
            option.state = size == candidate ? .on : .off
        }
        let distances = NSMenu()
        let distanceItem = NSMenuItem(title: "停下距离 · \(distance.title)", action: nil, keyEquivalent: "")
        distanceItem.submenu = distances
        distanceItem.image = NSImage(systemSymbolName: "arrow.left.and.right", accessibilityDescription: nil)
        menu.addItem(distanceItem)
        for candidate in FollowDistance.allCases {
            let option = command(candidate.title, #selector(selectDistance), in: distances)
            option.tag = candidate.rawValue
            option.state = distance == candidate ? .on : .off
        }
        let pointers = NSMenu()
        let pointerItem = NSMenuItem(title: "鼠标样式 · \(pointerStyle.title)", action: nil, keyEquivalent: "")
        pointerItem.submenu = pointers
        pointerItem.image = NSImage(systemSymbolName: "cursorarrow", accessibilityDescription: nil)
        menu.addItem(pointerItem)
        for style in PanelPointer.basics {
            let item = command(style.title, #selector(selectPointer), in: pointers)
            item.representedObject = style.rawValue
            item.state = pointerStyle == style ? .on : .off
        }
        if !PanelPointer.themes.isEmpty {
            let choices = NSMenu()
            let more = NSMenuItem(title: "更多样式", action: nil, keyEquivalent: "")
            more.submenu = choices
            more.state = pointerStyle.theme == nil ? .off : .on
            pointers.addItem(more)
            for style in PanelPointer.themes {
                let item = command(style.title, #selector(selectPointer), in: choices)
                item.representedObject = style.rawValue
                item.state = pointerStyle == style ? .on : .off
                if let file = style.theme?.imageURL, let icon = NSImage(contentsOf: file) {
                    icon.size = NSSize(width: 20, height: 20)
                    item.image = icon
                }
            }
        }
        if pointerStyle == .custom {
            pointers.addItem(.separator())
            _ = command("编辑自定义鼠标…", #selector(editPointer), in: pointers)
        }
        command(look.shape.voice.soundTitle, #selector(toggleSound)).state = soundEnabled ? .on : .off
        menu.addItem(.separator())
        if playground != nil {
            _ = command("打开游乐场", #selector(openPlayground), symbol: "safari")
        }
        command(updater.label, #selector(checkForUpdates), symbol: "arrow.triangle.2.circlepath").isEnabled = !updater.busy
        command("自动更新", #selector(toggleAutomaticUpdates)).state = updater.automatic ? .on : .off
        menu.addItem(.separator())
        command("退出动物光标", #selector(quit), symbol: "power").keyEquivalent = "q"
        menuForSecondaryClick = menu
        settings.refresh(panelState)
    }

    private static func statusIcon() -> NSImage {
        let icon = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { _ in
            let face = NSBezierPath()
            face.move(to: NSPoint(x: 1, y: 8))
            face.curve(to: NSPoint(x: 2, y: 16), controlPoint1: NSPoint(x: 1, y: 10), controlPoint2: NSPoint(x: 1, y: 17))
            face.line(to: NSPoint(x: 6.5, y: 13.2))
            face.curve(to: NSPoint(x: 11.5, y: 13.2), controlPoint1: NSPoint(x: 8, y: 13.6), controlPoint2: NSPoint(x: 10, y: 13.6))
            face.line(to: NSPoint(x: 16, y: 16))
            face.curve(to: NSPoint(x: 17, y: 8), controlPoint1: NSPoint(x: 17, y: 17), controlPoint2: NSPoint(x: 17, y: 10))
            face.curve(to: NSPoint(x: 9, y: 2), controlPoint1: NSPoint(x: 17, y: 4), controlPoint2: NSPoint(x: 14, y: 2))
            face.curve(to: NSPoint(x: 1, y: 8), controlPoint1: NSPoint(x: 4, y: 2), controlPoint2: NSPoint(x: 1, y: 4))
            face.close()
            face.windingRule = .evenOdd
            for x in [4.0, 10.0] {
                face.appendOval(in: NSRect(x: x, y: 6.4, width: 4, height: 4.4))
                face.appendOval(in: NSRect(x: x + 1.3, y: 6.9, width: 1.5, height: 3.3))
            }
            NSColor.black.setFill()
            face.fill()
            return true
        }
        icon.isTemplate = true
        return icon
    }
}
