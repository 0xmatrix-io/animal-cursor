import AppKit
import ImageIO
import SwiftUI
import UniformTypeIdentifiers

@MainActor
enum CustomCursorStore {
    struct Item: Codable {
        let png: Data
        var side: CGFloat = 32
        // The SwiftUI editor and the system cursor both use the top left as the origin.
        var point = CGPoint(x: 0.5, y: 0.5)

        var valid: Bool {
            (16...64).contains(side) && (0...1).contains(point.x) && (0...1).contains(point.y)
        }

        var hotSpot: CGPoint { CGPoint(x: point.x * side, y: point.y * side) }
    }

    enum Failure: LocalizedError {
        case invalid, oversized, invisible

        var errorDescription: String? {
            switch self {
            case .invalid: "请选择完整的单帧 PNG 图片。"
            case .oversized: "图片不能超过 8 MiB，宽高各不超过 4096 像素。"
            case .invisible: "图片缩小后看不清，请选择更清晰的图案。"
            }
        }
    }

    private static let maxBytes = 8 * 1024 * 1024
    static let location = URL.applicationSupportDirectory
        .appending(path: "local.miaobiao.CatCursor/CustomCursor/selection.plist")

    private static func boundedData(_ url: URL) throws -> Data {
        guard url.isFileURL else { throw Failure.invalid }
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard values.isRegularFile == true else { throw Failure.invalid }
        guard (values.fileSize ?? 0) <= maxBytes else { throw Failure.oversized }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        guard let data = try handle.read(upToCount: maxBytes + 1), !data.isEmpty else { throw Failure.invalid }
        guard data.count <= maxBytes else { throw Failure.oversized }
        return data
    }

    private static func decoded(_ data: Data) throws -> CGImage {
        // ImageIO tolerates a truncated PNG that is missing the final IEND.
        guard data.count <= maxBytes, data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]),
              data.suffix(12).elementsEqual([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]),
              let source = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetType(source) as String? == UTType.png.identifier,
              CGImageSourceGetStatus(source) == .statusComplete,
              CGImageSourceGetCount(source) == 1,
              let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any],
              let w = props[kCGImagePropertyPixelWidth as String] as? Int,
              let h = props[kCGImagePropertyPixelHeight as String] as? Int else { throw Failure.invalid }
        guard (1...4096).contains(w), (1...4096).contains(h) else { throw Failure.oversized }
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
                                        kCGImageSourceCreateThumbnailWithTransform: true,
                                        kCGImageSourceThumbnailMaxPixelSize: 256]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              CGImageSourceGetStatusAtIndex(source, 0) == .statusComplete else { throw Failure.invalid }
        return image
    }

    static func imported(from url: URL) throws -> Item {
        // Keep only the rendered pixels. Never retain the source URL, EXIF or other metadata.
        let image = try decoded(boundedData(url))
        let n = max(image.width, image.height)
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(data: nil, width: n, height: n, bitsPerComponent: 8,
                                      bytesPerRow: n * 4, space: space,
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue |
                                        CGBitmapInfo.byteOrder32Big.rawValue),
              let bytes = context.data?.assumingMemoryBound(to: UInt8.self) else { throw Failure.invalid }
        context.clear(CGRect(x: 0, y: 0, width: n, height: n))
        context.draw(image, in: CGRect(x: (n - image.width) / 2, y: (n - image.height) / 2,
                                        width: image.width, height: image.height))
        guard stride(from: 3, to: n * n * 4, by: 4).contains(where: { bytes[$0] > 0 }) else {
            throw Failure.invisible
        }
        guard let square = context.makeImage(),
              let png = NSBitmapImageRep(cgImage: square).representation(using: .png, properties: [:])
        else { throw Failure.invalid }
        let item = Item(png: png)
        guard let visible = Self.image(item),
              ArrowImage(image: visible, side: 16, hotSpot: .zero)?.isVisible == true else { throw Failure.invisible }
        return item
    }

    static func image(_ item: Item) -> NSImage? {
        guard item.valid, let image = try? decoded(item.png), image.width == image.height else { return nil }
        return NSImage(cgImage: image, size: NSSize(width: item.side, height: item.side))
    }

    static func save(_ item: Item, at url: URL = location) throws {
        guard image(item) != nil else { throw Failure.invalid }
        let directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        let encoder = PropertyListEncoder()
        encoder.outputFormat = .binary
        try encoder.encode(item).write(to: url, options: .atomic)
    }

    static func read(at url: URL = location) -> Item? {
        guard let data = try? boundedData(url),
              let item = try? PropertyListDecoder().decode(Item.self, from: data), item.valid else { return nil }
        return item
    }

    static func load() -> (image: NSImage, side: CGFloat, hotSpot: CGPoint)? {
        guard let item = read(), let image = image(item) else { return nil }
        return (image, item.side, item.hotSpot)
    }
}

// A retained window owns the sheet so dismissing the transient status popover
// cannot invalidate an in-progress file selection.
@MainActor
final class CustomCursorEditor: NSObject, NSWindowDelegate, ObservableObject {
    @Published var item: CustomCursorStore.Item?
    @Published var preview: NSImage?
    @Published var failure: String?
    var didClose: ((Bool) -> Void)?
    private var window: NSPanel?
    private var picker: NSOpenPanel?
    private var saved = false

    init(item: CustomCursorStore.Item? = CustomCursorStore.read()) {
        if let item, let image = CustomCursorStore.image(item) {
            self.item = item
            preview = image
        }
        super.init()
    }

    func show() {
        if let window {
            NSApp.activate()
            window.makeKeyAndOrderFront(nil)
            return
        }
        let panel = NSPanel(contentRect: .zero, styleMask: [.titled, .closable],
                            backing: .buffered, defer: false)
        panel.title = "自定义鼠标"
        panel.isReleasedWhenClosed = false
        panel.hidesOnDeactivate = false
        panel.delegate = self
        panel.contentViewController = NSHostingController(rootView: CustomCursorContent(editor: self))
        panel.setContentSize(CustomCursorContent.size)
        panel.center()
        window = panel
        NSApp.activate()
        panel.makeKeyAndOrderFront(nil)
        if item == nil { choose() }
    }

    func choose() {
        guard let window, picker == nil else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.png]
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.prompt = "选择"
        panel.message = "选择 PNG 图片，最大 8 MiB，宽高各不超过 4096 像素。"
        picker = panel
        panel.beginSheetModal(for: window) { [weak self, weak panel] response in
            guard let self, let panel, self.picker === panel else { return }
            self.picker = nil
            guard response == .OK, let url = panel.url else { return }
            do {
                var next = try CustomCursorStore.imported(from: url)
                next.side = self.item?.side ?? 32
                self.preview = CustomCursorStore.image(next)
                self.item = next
                self.failure = nil
            } catch {
                self.failure = error.localizedDescription
            }
        }
    }

    func setPoint(_ point: CGPoint) {
        item?.point = CGPoint(x: min(1, max(0, point.x)), y: min(1, max(0, point.y)))
    }

    func commit() {
        guard let item else { return }
        do {
            try CustomCursorStore.save(item)
            saved = true
            close()
        } catch {
            failure = "无法保存，请检查本机存储空间和权限。"
        }
    }

    func close() {
        let sheet = picker
        picker = nil
        sheet?.cancel(nil)
        window?.close()
    }

    func windowWillClose(_ notification: Notification) {
        window?.contentViewController = nil
        window = nil
        didClose?(saved)
    }
}

struct CustomCursorContent: View {
    static let size = NSSize(width: 376, height: 366)
    @ObservedObject var editor: CustomCursorEditor
    @Environment(\.colorScheme) private var scheme
    private let honey = Color(red: 1, green: 0.77, blue: 0.24)
    private let edge: CGFloat = 208
    private var side: CGFloat { editor.item?.side ?? 32 }
    private var point: CGPoint { editor.item?.point ?? CGPoint(x: 0.5, y: 0.5) }

    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 20) {
                canvas
                VStack(spacing: 10) {
                    Text("实际大小").font(.system(size: 12, weight: .medium)).foregroundStyle(.secondary)
                    ZStack {
                        RoundedRectangle(cornerRadius: 14).fill(honey.opacity(0.17))
                        if let image = editor.preview {
                            Image(nsImage: image).resizable().interpolation(.high)
                                .frame(width: side, height: side)
                        }
                    }.frame(width: 88, height: 80)
                    Button(editor.preview == nil ? "选择 PNG…" : "更换图片…") { editor.choose() }
                    Button("热点居中") { editor.setPoint(CGPoint(x: 0.5, y: 0.5)) }
                        .buttonStyle(.link).disabled(editor.preview == nil)
                }.frame(maxWidth: .infinity)
            }
            if let error = editor.failure {
                Text(error).font(.system(size: 12)).lineLimit(1).truncationMode(.middle)
                    .foregroundStyle(.red).help(error)
            } else {
                Text("点按或拖动图片上的圆点，设置点击热点。")
                    .font(.system(size: 12)).foregroundStyle(.secondary)
            }
            HStack(spacing: 10) {
                Text("大小")
                Slider(value: Binding(get: { side }, set: { editor.item?.side = $0 }), in: 16...64, step: 1)
                    .tint(honey).accessibilityLabel("鼠标大小").disabled(editor.preview == nil)
                Text("\(Int(side)) pt").monospacedDigit().frame(width: 43, alignment: .trailing)
            }
            Divider()
            HStack {
                Label("仅保存在本机", systemImage: "lock").font(.system(size: 11)).foregroundStyle(.secondary)
                Spacer()
                Button("取消") { editor.close() }.keyboardShortcut(.cancelAction)
                Button("使用") { editor.commit() }.keyboardShortcut(.defaultAction)
                    .disabled(editor.preview == nil)
            }
        }
        .padding(18)
        .frame(width: Self.size.width, height: Self.size.height)
        .background(scheme == .dark ? Color(white: 0.125) : Color(white: 0.996))
    }

    private var canvas: some View {
        ZStack {
            Canvas { context, size in
                for row in 0..<16 {
                    for column in stride(from: row % 2, to: 16, by: 2) {
                        let cell = size.width / 16
                        let rect = CGRect(x: CGFloat(column) * cell, y: CGFloat(row) * cell, width: cell, height: cell)
                        context.fill(Path(rect), with: .color(.primary.opacity(0.06)))
                    }
                }
            }
            if let image = editor.preview {
                Image(nsImage: image).resizable().interpolation(.high)
            } else {
                Button { editor.choose() } label: {
                    Label("选择 PNG", systemImage: "plus.circle")
                }
            }
        }
        .frame(width: edge, height: edge)
        .background(.primary.opacity(0.035))
        .contentShape(Rectangle())
        .overlay {
            if editor.preview != nil {
                Circle().fill(honey).frame(width: 10, height: 10)
                    .overlay(Circle().stroke(.black, lineWidth: 1.5))
                    .background(Circle().fill(.white).padding(-2))
                    .shadow(color: .black.opacity(0.32), radius: 2, y: 1)
                    .position(x: point.x * edge, y: point.y * edge)
                    .allowsHitTesting(false)
            }
        }
        .gesture(DragGesture(minimumDistance: 0).onChanged { event in
            editor.setPoint(CGPoint(x: event.location.x / edge, y: event.location.y / edge))
        }, including: editor.preview != nil ? .gesture : .subviews)
        .focusable(editor.preview != nil)
        .accessibilityLabel("点击热点")
        .accessibilityValue("横向 \(Int(point.x * 100))%，纵向 \(Int(point.y * 100))%")
        .onMoveCommand { direction in
            var next = point
            switch direction {
            case .left: next.x -= 1 / side
            case .right: next.x += 1 / side
            case .up: next.y -= 1 / side
            case .down: next.y += 1 / side
            default: return
            }
            editor.setPoint(next)
        }
    }
}
