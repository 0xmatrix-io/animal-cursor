import AppKit
import SwiftUI

struct CursorTheme: Hashable, Sendable {
    let id: String
    let name: String
    let hotX: CGFloat
    let hotY: CGFloat
    let imageURL: URL
    var hotSpot: CGPoint { CGPoint(x: hotX, y: hotY) }

    private struct Entry: Decodable {
        let id, name: String
        let hotX, hotY: CGFloat
    }

    // Only direct, regular files in Resources. Do not accept URLs, paths or
    // symlinks from user preferences or the manifest.
    private static func resource(_ name: String) -> URL? {
        guard let root = Bundle.main.resourceURL, root.isFileURL else { return nil }
        let url = root.appendingPathComponent(name)
        guard url.deletingLastPathComponent().standardizedFileURL == root.standardizedFileURL,
              let attrs = try? url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey]),
              attrs.isRegularFile == true, attrs.isSymbolicLink != true else { return nil }
        return url
    }

    static let notices = resource("THIRD-PARTY-NOTICES.txt")
    static let all: [CursorTheme] = {
        guard let url = resource("themes.json"), let data = try? Data(contentsOf: url),
              let entries = try? JSONDecoder().decode([Entry].self, from: data) else { return [] }
        var seen = Set<String>()
        return entries.compactMap { entry in
            let id = entry.id
            let name = entry.name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard id.wholeMatch(of: /theme-[A-Za-z0-9_-]{1,64}/) != nil,
                  !name.isEmpty, name.count <= 64, !name.contains(where: { $0.isNewline }),
                  (0..<32).contains(entry.hotX), (0..<32).contains(entry.hotY),
                  let file = resource("cursor-\(id).png"),
                  let source = CGImageSourceCreateWithURL(file as CFURL, nil),
                  CGImageSourceGetType(source) as String? == "public.png",
                  CGImageSourceGetCount(source) == 1,
                  let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any],
                  let width = info[kCGImagePropertyPixelWidth as String] as? Int,
                  let height = info[kCGImagePropertyPixelHeight as String] as? Int,
                  width == height, (1...2048).contains(width),
                  seen.insert(id).inserted else { return nil }
            return CursorTheme(id: id, name: name, hotX: entry.hotX, hotY: entry.hotY, imageURL: file)
        }
    }()

    static func lookup(_ id: String) -> CursorTheme? { all.first { $0.id == id } }
}

struct PanelPointer: RawRepresentable, Hashable, CaseIterable {
    let rawValue: String
    let title: String
    let theme: CursorTheme?

    static let system = Self("system", "系统默认")
    static let laser = Self("laser", "激光红点")
    static let paw = Self("paw", "猫爪")
    static let yarn = Self("yarn", "毛线球")
    static let feather = Self("feather", "逗猫羽毛")
    static let custom = Self("custom", "自定义")
    static let basics: [Self] = [.system, .laser, .paw, .yarn, .feather, .custom]
    static let themes = CursorTheme.all.map { Self($0.id, $0.name, theme: $0) }
    static let allCases = basics + themes

    private init(_ id: String, _ name: String, theme: CursorTheme? = nil) {
        rawValue = id
        title = name
        self.theme = theme
    }

    init?(rawValue: String) {
        guard let style = Self.allCases.first(where: { $0.rawValue == rawValue }) else { return nil }
        self = style
    }
}

struct PanelSnapshot: Equatable {
    var look = CatAppearance()
    var companion = CompanionCat.off
    var size = CatSize.regular
    var distance = FollowDistance.medium
    var pointer = PanelPointer.system
    var sound = true
    var paused = false
    var version = ""
    var playground = true
    var automatic = true
    var busy = false
    var updateLabel = "检查更新…"
}

enum PanelAction {
    case shape(CatShape), coat(Coat), companion(CompanionCat), size(CatSize), distance(FollowDistance)
    case pointer(PanelPointer), editPointer, sound, pause, vocalize, playground, checkUpdate, toggleAutomatic, close, quit
}

@MainActor
final class SettingsModel: ObservableObject {
    @Published var settings: PanelSnapshot
    @Published var showingThemes = false
    @Published var themePageIndex = 0
    static let perPage = 8

    var themePageCount: Int { (PanelPointer.themes.count + Self.perPage - 1) / Self.perPage }
    var visibleThemes: ArraySlice<PanelPointer> {
        PanelPointer.themes.dropFirst(themePageIndex * Self.perPage).prefix(Self.perPage)
    }

    func openThemes() {
        themePageIndex = (PanelPointer.themes.firstIndex(of: settings.pointer) ?? 0) / Self.perPage
        showingThemes = true
    }
    let send: (PanelAction) -> Void
    let atlases: Atlases
    let resourceRoot: URL?
    let custom: NSImage?
    private var thumbnails: [String: CGImage] = [:]
    private var pointers: [PanelPointer: NSImage] = [:]

    init(_ state: PanelSnapshot, atlases: Atlases = Atlases(), resources: URL? = Bundle.main.resourceURL,
         custom: NSImage? = CustomCursorStore.load()?.image, send: @escaping (PanelAction) -> Void) {
        settings = state
        self.send = send
        self.atlases = atlases
        resourceRoot = resources
        self.custom = custom
    }

    func thumbnail(_ shape: CatShape) -> CGImage? {
        let coat: Coat = shape == .slim ? .orange : .black
        let pet = CatAppearance(coat: coat, shape: shape)
        let key = pet.sheet(for: .idle)
        if let image = thumbnails[key] { return image }
        let image = atlases.frame(for: Pose(clip: .idle, heading: 2, frame: 2), look: pet, time: 0.20)
        thumbnails[key] = image
        return image
    }

    func pointer(_ style: PanelPointer) -> NSImage {
        if style == .custom { return custom ?? NSCursor.arrow.image }
        if let image = pointers[style] { return image }
        let image: NSImage
        if style != .system, let file = style.theme?.imageURL ?? resourceRoot?.appending(path: "cursor-\(style.rawValue).png"),
           let icon = NSImage(contentsOf: file) {
            image = icon
        } else { image = NSCursor.arrow.image }
        pointers[style] = image
        return image
    }
}

@MainActor
final class AnimalSettings: NSObject, NSPopoverDelegate {
    private let popover = NSPopover()
    private var model: SettingsModel?
    var didClose: (() -> Void)?
    var visible: Bool { popover.isShown }

    override init() {
        super.init()
        popover.delegate = self
        popover.behavior = .transient
    }

    func show(at button: NSStatusBarButton, state: PanelSnapshot, send: @escaping (PanelAction) -> Void) {
        let model = SettingsModel(state, send: send)
        self.model = model
        let available = button.window?.screen?.visibleFrame.height ?? 800
        let height = min(SettingsContent.height, max(220, available - 36))
        let view = SettingsContent(model: model, height: height)
        let content = NSHostingController(rootView: view)
        content.sizingOptions = []
        popover.contentViewController = content
        popover.contentSize = NSSize(width: SettingsContent.width, height: height)
        popover.animates = !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        NSApp.activate()
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        content.view.window?.makeKey()
    }

    func refresh(_ state: PanelSnapshot) {
        if model?.settings != state { model?.settings = state }
    }

    func close() { popover.performClose(nil) }

    func popoverDidClose(_ notification: Notification) {
        popover.contentViewController = nil
        model = nil
        didClose?()
    }
}

private struct PressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.78 : 1)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.11), value: configuration.isPressed)
    }
}

private struct PanelColors {
    let dark: Bool
    let honey = Color(red: 1, green: 0.77, blue: 0.24)
    var surface: Color { dark ? Color(white: 0.125) : Color(white: 0.996) }
    var control: Color { dark ? Color(white: 0.205) : Color(red: 0.945, green: 0.944, blue: 0.936) }
    var active: Color { dark ? Color(white: 0.34) : .white }
    var tile: Color { dark ? Color(white: 0.17) : Color(red: 0.975, green: 0.974, blue: 0.966) }
    var tint: Color { dark ? Color(red: 0.30, green: 0.245, blue: 0.145) : Color(red: 1, green: 0.945, blue: 0.795) }
    var edge: Color { Color.primary.opacity(dark ? 0.11 : 0.065) }
}

private struct ChoiceStrip<Value: Hashable>: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var highlight
    let choices: [Value]
    let selected: Value
    let label: (Value) -> String
    var swatch: (Value) -> Color? = { _ in nil }
    let select: (Value) -> Void
    var body: some View {
        let palette = PanelColors(dark: scheme == .dark)
        HStack(spacing: 0) {
            ForEach(choices, id: \.self) { value in
                let active = selected == value
                Button { select(value) } label: {
                    HStack(spacing: 5) {
                        if let color = swatch(value) {
                            Circle().fill(color).frame(width: 10, height: 10)
                                .overlay(Circle().stroke(.primary.opacity(0.14), lineWidth: 0.7))
                        }
                        Text(label(value)).font(.system(size: 12.5, weight: active ? .medium : .regular))
                            .foregroundStyle(active ? Color.primary : Color.primary.opacity(0.76))
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .contentShape(Rectangle())
                    .background {
                        if active {
                            RoundedRectangle(cornerRadius: 6, style: .continuous).fill(palette.active)
                                .shadow(color: .black.opacity(0.13), radius: 1.4, y: 0.7)
                                .matchedGeometryEffect(id: "selected", in: highlight)
                        }
                    }
                }
                .buttonStyle(PressStyle())
                .accessibilityLabel(label(value))
                .accessibilityAddTraits(active ? .isSelected : [])
            }
        }
        .padding(2.5)
        .background(palette.control, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: selected)
        .onMoveCommand { direction in
            guard let index = choices.firstIndex(of: selected) else { return }
            if direction == .left && index > 0 { select(choices[index - 1]) }
            if direction == .right && index < choices.count - 1 { select(choices[index + 1]) }
        }
    }
}

struct SettingsContent: View {
    static let width: CGFloat = 354
    static let height: CGFloat = 556
    @ObservedObject var model: SettingsModel
    var height: CGFloat = Self.height
    var previewTime: TimeInterval?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var vocalized: Date?
    @State private var hovered: CatShape?
    @State private var hoveredPointer: PanelPointer?
    @FocusState private var focusedPointer: PanelPointer?
    private var state: PanelSnapshot { model.settings }
    private var palette: PanelColors { PanelColors(dark: scheme == .dark) }
    private var cats: Bool { state.look.shape.voice == .cat }

    var body: some View {
        Group {
            if height < Self.height {
                ScrollView { content }
            } else {
                content
            }
        }
        .frame(width: Self.width, height: height)
        .background(palette.surface.ignoresSafeArea())
        .font(.system(size: 13))
        .onExitCommand {
            if model.showingThemes { model.showingThemes = false }
            else { model.send(.close) }
        }
    }

    private var content: some View {
        VStack(spacing: 0) {
            header.frame(height: 28)
            stage.frame(height: 112).padding(.top, 10)
            if model.showingThemes {
                themePage.frame(height: 327)
            } else {
                partners.frame(height: 68).padding(.top, 10)
                controls.padding(.top, 12)
                pointerTitle.frame(height: 16).padding(.top, 12)
                pointerChoices.frame(height: 58).padding(.top, 6)
            }
            Rectangle().fill(palette.edge).frame(height: 1).padding(.top, 12)
            soundRow.frame(height: 26).padding(.top, 10)
        }
        .padding(16)
        .frame(width: Self.width, height: Self.height)
    }

    private var header: some View {
        HStack(spacing: 9) {
            Image(systemName: "pawprint.fill").font(.system(size: 14, weight: .semibold))
                .foregroundStyle(.black).frame(width: 26, height: 26)
                .background(palette.honey, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .accessibilityHidden(true)
            Text("动物光标").font(.system(size: 16, weight: .semibold))
            Spacer()
            Button { model.send(.pause) } label: {
                HStack(spacing: 5) {
                    Image(systemName: state.paused ? "play.fill" : "pause.fill").font(.system(size: 10))
                    Text(state.paused ? "继续" : "暂停").font(.system(size: 12, weight: .medium))
                }
                .padding(.horizontal, 11).frame(height: 26)
                .foregroundStyle(state.paused ? Color.black : .primary)
                .background(state.paused ? palette.honey : palette.control, in: Capsule())
            }
            .buttonStyle(PressStyle())
            .help(state.paused ? "继续追逐" : "暂停追逐")
            Menu {
                Text("动物光标 \(state.version)")
                Divider()
                if state.playground { Button("打开游乐场") { model.send(.playground) } }
                Button(state.updateLabel) { model.send(.checkUpdate) }.disabled(state.busy)
                Toggle("自动更新", isOn: Binding(get: { state.automatic }, set: { _ in model.send(.toggleAutomatic) }))
                Divider()
                Button("退出动物光标") { model.send(.quit) }.keyboardShortcut("q")
            } label: {
                Image(systemName: "ellipsis").font(.system(size: 14, weight: .bold))
                    .frame(width: 26, height: 26).background(palette.control, in: Circle())
            }
            .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
            .frame(width: 26, height: 26).background(palette.control, in: Circle())
            .accessibilityLabel("更多").help("更多")
        }
    }

    private var stage: some View {
        let dark = scheme == .dark
        let top = dark ? Color(red: 0.24, green: 0.213, blue: 0.17) : Color(red: 1, green: 0.972, blue: 0.902)
        let bottom = dark ? Color(red: 0.31, green: 0.266, blue: 0.195) : Color(red: 1, green: 0.919, blue: 0.758)
        return ZStack {
            LinearGradient(colors: [top, bottom], startPoint: .top, endPoint: .bottom)
            GeometryReader { proxy in
                let width = proxy.size.width, height = proxy.size.height
                let frozen = state.paused || reduceMotion || previewTime != nil
                TimelineView(.animation(minimumInterval: 1.0 / 15, paused: frozen)) { clock in
                    let time = previewTime ?? (frozen ? 0.5 : clock.date.timeIntervalSinceReferenceDate)
                    let other = state.companion.appearance(beside: state.look)
                    let side: CGFloat = state.size == .small ? 109 : state.size == .large ? 156 : 136
                    let x = width / 2 - (other == nil ? 9 : 0)
                    let y = height / 2 + 2
                    let shift: CGFloat = state.distance == .near ? 0 : state.distance == .far ? 26 : 12
                    let gap = side * 0.37 + 6 + shift * 0.40
                    let voiceAge = vocalized.map { clock.date.timeIntervalSince($0) } ?? 100
                    ZStack(alignment: .topLeading) {
                        sprite(state.look, time: time, side: side, heading: other == nil ? 2 : 1, voiceAge: voiceAge)
                            .position(x: x - (other == nil ? 0 : gap), y: y)
                        if let other {
                            sprite(other, time: time + 1.13, side: side, heading: 3, voiceAge: 100)
                                .position(x: x + gap, y: y)
                        }
                        let pointer = model.pointer(state.pointer)
                        let iconSize: CGFloat = state.pointer == .custom ? pointer.size.width : 32
                        Image(nsImage: pointer).resizable().interpolation(.high).scaledToFit()
                            .frame(width: iconSize, height: iconSize)
                            .position(x: other == nil ? x + side * 0.40 + shift : x,
                                      y: other == nil ? y - 9 : y + 14)
                    }
                    .frame(width: width, height: height)
                }
            }
            .opacity(state.paused ? 0.56 : 1)
            .accessibilityHidden(true)
        }
        .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(state.look.shape.title)预览")
    }

    @ViewBuilder private func sprite(_ look: CatAppearance, time: TimeInterval, side: CGFloat,
                                     heading: Int, voiceAge: TimeInterval) -> some View {
        let clip: Clip = voiceAge < Clip.meow.duration && !reduceMotion ? .meow : .idle
        let t = clip == .meow ? max(0, voiceAge) : time
        let pose = Pose(clip: clip, heading: heading, frame: Int(t / clip.duration * Double(clip.frameCount)) % clip.frameCount)
        if let image = model.atlases.frame(for: pose, look: look, time: time) {
            Image(decorative: image, scale: 1).resizable().interpolation(.high).frame(width: side, height: side)
        }
    }

    private var partners: some View {
        HStack(spacing: 6) {
            ForEach(CatShape.allCases, id: \.self) { shape in
                let active = state.look.shape == shape
                let box = RoundedRectangle(cornerRadius: 10, style: .continuous)
                Button { model.send(.shape(shape)) } label: {
                    VStack(spacing: 1) {
                        ZStack {
                            if let image = model.thumbnail(shape) {
                                Image(decorative: image, scale: 1).resizable().interpolation(.high)
                                    .frame(width: 56, height: 56)
                            }
                        }.frame(height: 36)
                        Text(shape.title).font(.system(size: 11.5, weight: active ? .semibold : .regular)).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(active ? palette.tint : (hovered == shape ? palette.control : palette.tile), in: box)
                    .overlay(box.strokeBorder(active ? palette.honey : palette.edge, lineWidth: active ? 1.5 : 0.8))
                    .contentShape(box)
                }
                .buttonStyle(PressStyle())
                .onHover { hovered = $0 ? shape : nil }
                .accessibilityLabel(shape.title)
                .accessibilityAddTraits(active ? .isSelected : [])
            }
        }
    }

    private func swatch(_ coat: Coat) -> Color {
        switch state.look.shape {
        case .round, .slim: coat == .black ? Color(white: 0.18) : Color(red: 0.96, green: 0.59, blue: 0.21)
        case .puppy: coat == .black ? Color(red: 0.31, green: 0.22, blue: 0.18) : Color(red: 1, green: 0.858, blue: 0.632)
        case .golden: coat == .black ? Color(red: 0.91, green: 0.61, blue: 0.195) : Color(red: 1, green: 0.876, blue: 0.57)
        }
    }

    private func row<Content: View>(_ title: String, @ViewBuilder _ options: () -> Content) -> some View {
        HStack(spacing: 10) {
            Text(title).font(.system(size: 13, weight: .medium)).frame(width: 74, alignment: .leading)
            options()
        }.frame(height: 29)
    }

    private var controls: some View {
        VStack(spacing: 9) {
            row("毛色") {
                ChoiceStrip(choices: Coat.allCases, selected: state.look.coat,
                            label: { $0.title(for: state.look.shape) }, swatch: swatch) { model.send(.coat($0)) }
            }
            row("双猫同行") {
                ChoiceStrip(choices: CompanionCat.allCases, selected: cats ? state.companion : .off,
                            label: { $0 == .off ? "关闭" : $0 == .orange ? "橘猫" : "黑猫" }) { model.send(.companion($0)) }
            }
            .opacity(cats ? 1 : 0.38).disabled(!cats)
            .help(cats ? "选择同行的第二只猫" : "切换到猫咪后可使用")
            row("大小") {
                ChoiceStrip(choices: CatSize.allCases, selected: state.size, label: { $0.title }) { model.send(.size($0)) }
            }
            row("停下距离") {
                ChoiceStrip(choices: FollowDistance.allCases, selected: state.distance, label: { $0.title }) { model.send(.distance($0)) }
            }
        }
    }

    private var pointerTitle: some View {
        HStack(spacing: 8) {
            Text("鼠标样式").font(.system(size: 13, weight: .medium)).fixedSize()
            if let theme = state.pointer.theme {
                HStack(spacing: 4) {
                    Image(nsImage: model.pointer(state.pointer)).resizable().frame(width: 15, height: 15)
                    Text(theme.name).font(.system(size: 11.5, weight: .medium)).lineLimit(1)
                }
                .padding(.horizontal, 6).frame(height: 20)
                .background(palette.tint, in: Capsule())
                .help(theme.name)
            }
            Spacer(minLength: 0)
            if model.custom != nil && state.pointer.theme == nil {
                Button { model.send(.editPointer) } label: {
                    Label("编辑自定义鼠标", systemImage: "pencil").font(.system(size: 11.5))
                        .foregroundStyle(.secondary)
                }.buttonStyle(PressStyle())
            }
            if !PanelPointer.themes.isEmpty {
                Button {
                    focusedPointer = nil
                    model.openThemes()
                } label: {
                    HStack(spacing: 3) {
                        Text("更多样式").font(.system(size: 12, weight: .medium))
                        Image(systemName: "chevron.right").font(.system(size: 10, weight: .semibold))
                    }.fixedSize().frame(height: 22).contentShape(Rectangle())
                }.buttonStyle(PressStyle())
            }
        }
    }

    private var themePage: some View {
        let themes = PanelPointer.themes
        let paging = model.themePageCount > 1
        let columns = 2
        return VStack(spacing: 10) {
            ZStack {
                Text("更多样式").font(.system(size: 14, weight: .semibold))
                HStack {
                    Button {
                        focusedPointer = nil
                        model.showingThemes = false
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "chevron.left").font(.system(size: 11, weight: .semibold))
                            Text("返回")
                        }.frame(height: 24).contentShape(Rectangle())
                    }.buttonStyle(PressStyle())
                    Spacer()
                    if let file = CursorTheme.notices {
                        Button { NSWorkspace.shared.open(file) } label: {
                            HStack(spacing: 3) {
                                Text("来源")
                                Image(systemName: "arrow.up.right").font(.system(size: 10, weight: .medium))
                            }.font(.system(size: 12)).foregroundStyle(.secondary)
                                .frame(height: 24).contentShape(Rectangle())
                        }.buttonStyle(PressStyle()).help("查看来源与授权")
                    }
                }
            }.frame(height: 24)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: columns), spacing: 8) {
                ForEach(model.visibleThemes, id: \.self) { theme in
                    themeTile(theme).frame(height: paging ? 55 : 64.5)
                }
            }
            .frame(maxHeight: .infinity, alignment: .top)
            .onMoveCommand { direction in
                let index = model.visibleThemes.firstIndex(of: focusedPointer ?? state.pointer)
                let delta: Int
                switch direction {
                case .up: delta = -columns
                case .down: delta = columns
                case .left: delta = -1
                case .right: delta = 1
                default: return
                }
                let next = index.map { $0 + delta } ?? model.visibleThemes.startIndex
                guard themes.indices.contains(next) else { return }
                model.themePageIndex = next / SettingsModel.perPage
                focusedPointer = themes[next]
                model.send(.pointer(themes[next]))
            }
            if paging {
                HStack(spacing: 8) {
                    pageButton(back: true)
                    Text("\(model.themePageIndex + 1) / \(model.themePageCount)")
                        .monospacedDigit().font(.system(size: 12, weight: .medium)).foregroundStyle(.secondary)
                    pageButton(back: false)
                }.frame(height: 28)
            }
        }.padding(.top, 11)
    }

    private func pageButton(back: Bool) -> some View {
        let next = model.themePageIndex + (back ? -1 : 1)
        let available = (0..<model.themePageCount).contains(next)
        return Button {
            focusedPointer = nil
            model.themePageIndex = next
        } label: {
            Image(systemName: back ? "chevron.left" : "chevron.right")
                .font(.system(size: 11, weight: .semibold))
                .frame(width: 34, height: 24)
                .background(palette.control, in: Capsule())
                .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .disabled(!available).opacity(available ? 1 : 0.36)
        .accessibilityLabel(back ? "上一页" : "下一页")
    }

    private func themeTile(_ style: PanelPointer) -> some View {
        let active = state.pointer == style
        let box = RoundedRectangle(cornerRadius: 11, style: .continuous)
        return Button { model.send(.pointer(style)) } label: {
            HStack(spacing: 9) {
                Image(nsImage: model.pointer(style)).resizable().interpolation(.high).scaledToFit()
                    .frame(width: 38, height: 38)
                Text(style.title).font(.system(size: 12.5, weight: active ? .semibold : .regular))
                    .lineLimit(2).minimumScaleFactor(0.85)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(active ? palette.tint : (hoveredPointer == style ? palette.control : palette.tile), in: box)
            .overlay(box.strokeBorder(active ? palette.honey : palette.edge, lineWidth: active ? 1.5 : 0.8))
            .contentShape(box)
        }
        .buttonStyle(PressStyle())
        .focused($focusedPointer, equals: style)
        .onHover { hoveredPointer = $0 ? style : nil }
        .accessibilityLabel(style.title)
        .accessibilityAddTraits(active ? .isSelected : [])
        .help(style.title)
    }

    private var pointerChoices: some View {
        let choices = PanelPointer.basics
        return HStack(spacing: 5) {
            ForEach(choices, id: \.self) { pointer in
                let active = state.pointer == pointer
                let box = RoundedRectangle(cornerRadius: 10, style: .continuous)
                Button { model.send(.pointer(pointer)) } label: {
                    VStack(spacing: 2) {
                        if pointer == .custom && model.custom == nil {
                            Image(systemName: "plus.circle").font(.system(size: 21, weight: .regular))
                                .frame(height: 29).foregroundStyle(.secondary)
                        } else {
                            let icon: CGFloat = pointer == .system ? 48 : 30
                            Image(nsImage: model.pointer(pointer)).resizable().interpolation(.high).scaledToFit()
                                .frame(width: icon, height: icon).frame(height: 29)
                                .offset(x: pointer == .system ? 6 : 0, y: pointer == .system ? 9 : 0)
                        }
                        Text(pointer.title).font(.system(size: 11, weight: active ? .semibold : .regular))
                            .lineLimit(1).minimumScaleFactor(0.9)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(active ? palette.tint : (hoveredPointer == pointer ? palette.control : palette.tile), in: box)
                    .overlay(box.strokeBorder(active ? palette.honey : palette.edge, lineWidth: active ? 1.5 : 0.8))
                    .contentShape(box)
                }
                .buttonStyle(PressStyle())
                .focused($focusedPointer, equals: pointer)
                .onHover { hoveredPointer = $0 ? pointer : nil }
                .accessibilityLabel(pointer.title)
                .accessibilityAddTraits(active ? .isSelected : [])
            }
        }
        .onMoveCommand { direction in
            guard direction == .left || direction == .right,
                  let index = choices.firstIndex(of: focusedPointer ?? state.pointer) else { return }
            let next = index + (direction == .left ? -1 : 1)
            guard choices.indices.contains(next) else { return }
            focusedPointer = choices[next]
            if choices[next] == .custom && (model.custom == nil || state.pointer == .custom) { return }
            model.send(.pointer(choices[next]))
        }
    }

    private var soundRow: some View {
        HStack(spacing: 12) {
            Text(state.look.shape.voice.soundTitle).font(.system(size: 13, weight: .medium))
            Spacer()
            Button {
                vocalized = Date()
                model.send(.vocalize)
            } label: {
                Label(state.look.shape.voice.previewTitle, systemImage: "speaker.wave.2.fill")
                    .font(.system(size: 12)).foregroundStyle(.secondary)
            }.buttonStyle(PressStyle()).disabled(!state.sound || state.paused)
            Toggle("音效", isOn: Binding(get: { state.sound }, set: { _ in model.send(.sound) }))
                .labelsHidden().toggleStyle(.switch).tint(palette.honey)
        }
    }
}
