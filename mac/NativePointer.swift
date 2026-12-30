import AppKit

// Only the standard arrow aliases, never text selection, links or resize handles.
// No files in the OS are changed. The window server APIs are optional and
// private; a missing API or unreadable original must leave the arrow intact.
struct ArrowRegistry {
    typealias CopyImages = @convention(c) (UInt32, UnsafePointer<CChar>, UnsafeMutablePointer<CGSize>, UnsafeMutablePointer<CGPoint>, UnsafeMutablePointer<UInt>, UnsafeMutablePointer<CGFloat>, UnsafeMutablePointer<Unmanaged<CFArray>?>) -> Int32
    typealias Register = @convention(c) (UInt32, UnsafePointer<CChar>, Bool, Bool, CGSize, CGPoint, UInt, CGFloat, CFArray, UnsafeMutablePointer<Int32>) -> Int32
    static let names = ["com.apple.coregraphics.Arrow", "com.apple.coregraphics.ArrowS"]
    private let connection: UInt32
    private let copyImages: CopyImages
    private let register: Register
    init?() {
        guard let handle = dlopen(nil, RTLD_LAZY) else { return nil }
        defer { dlclose(handle) }
        guard let current = dlsym(handle, "CGSMainConnectionID"),
              let copy = dlsym(handle, "CGSCopyRegisteredCursorImages"),
              let set = dlsym(handle, "CGSRegisterCursorWithImages") else { return nil }
        connection = unsafeBitCast(current, to: (@convention(c) () -> UInt32).self)()
        guard connection != 0 else { return nil }
        copyImages = unsafeBitCast(copy, to: CopyImages.self)
        register = unsafeBitCast(set, to: Register.self)
    }

    func read(_ name: String) -> ArrowImage? {
        var size = CGSize.zero, spot = CGPoint.zero, frames: UInt = 0, duration: CGFloat = 0
        var ptr: Unmanaged<CFArray>?
        guard copyImages(connection, name, &size, &spot, &frames, &duration, &ptr) == 0,
              let ptr, let images = ptr.takeRetainedValue() as? [CGImage],
              frames == 1, !images.isEmpty, size.width > 0, size.height > 0 else { return nil }
        return ArrowImage(size: size, spot: spot, images: images, duration: duration)
    }

    func set(_ name: String, to shape: ArrowImage) -> Bool {
        var seed: Int32 = 0
        return register(connection, name, true, true, shape.size, shape.spot, 1,
                        shape.duration, shape.images as CFArray, &seed) == 0
    }
}

struct ArrowImage {
    let size: CGSize
    let spot: CGPoint
    let images: [CGImage]
    var duration: CGFloat = 0

    init(size: CGSize, spot: CGPoint, images: [CGImage], duration: CGFloat = 0) {
        self.size = size
        self.spot = spot
        self.images = images
        self.duration = duration
    }

    init?(image: NSImage, side: CGFloat, hotSpot: CGPoint) {
        guard (16...64).contains(side), let input = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        var images: [CGImage] = []
        for scale in [1, 2, 4] {
            let width = Int(side) * scale
            guard let canvas = CGContext(data: nil, width: width, height: width, bitsPerComponent: 8,
                bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            canvas.interpolationQuality = .high
            canvas.draw(input, in: CGRect(x: 0, y: 0, width: width, height: width))
            guard let frame = canvas.makeImage() else { return nil }
            images.append(frame)
        }
        func bound(_ value: CGFloat) -> CGFloat { min(side - 1, max(0, value.rounded())) }
        self.init(size: CGSize(width: side, height: side), spot: CGPoint(x: bound(hotSpot.x), y: bound(hotSpot.y)), images: images)
    }
}

extension ArrowImage {
    // CGS can change component order and colour space on registration. Compare
    // the actual pixels in a single format, not provider bytes or object IDs.
    func sameArt(as other: ArrowImage) -> Bool {
        guard spot == other.spot, size == other.size,
              let a = images.first, let b = other.images.first,
              let lhs = Self.pixels(a), let rhs = Self.pixels(b) else { return false }
        return lhs == rhs
    }

    static func pixels(_ image: CGImage) -> Data? {
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let canvas = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8,
                    bytesPerRow: image.width * 4, space: space,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue), let bytes = canvas.data else { return nil }
        canvas.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        return Data(bytes: bytes, count: canvas.bytesPerRow * canvas.height)
    }

    var isVisible: Bool {
        guard let image = images.first, let data = Self.pixels(image) else { return false }
        return stride(from: 3, to: data.count, by: 4).contains { data[$0] > 24 }
    }

    @MainActor static func load(_ style: String) -> ArrowImage? {
        if style == "custom" {
            guard let user = CustomCursorStore.load() else { return nil }
            return ArrowImage(image: user.image, side: user.side, hotSpot: user.hotSpot)
        }
        if let theme = CursorTheme.lookup(style), let image = NSImage(contentsOf: theme.imageURL) {
            return ArrowImage(image: image, side: 32, hotSpot: theme.hotSpot)
        }
        guard let spot = NativePointer.hotSpot(for: style),
              let url = Bundle.main.url(forResource: "cursor-" + style, withExtension: "png"),
              let image = NSImage(contentsOf: url) else { return nil }
        return ArrowImage(image: image, side: 32, hotSpot: spot)
    }
}

extension ArrowRegistry {
    // On newer systems both names can refer to the same underlying arrow.
    // Read all originals first, write the active alias first and skip duplicates.
    func withArrow(_ art: ArrowImage, during body: () -> Void) -> Bool {
        guard art.isVisible else { return false }
        let originals = Self.names.reversed().compactMap { name in read(name).map { (name, $0) } }
        guard originals.contains(where: { $0.0 == Self.names[0] }) else { return false }
        var changes: [(String, ArrowImage, ArrowImage)] = []
        defer {
            for (name, before, ours) in changes.reversed() {
                // Respect a new theme selected in another app while we were active.
                for _ in 0..<3 {
                    guard let now = read(name) else { usleep(10_000); continue }
                    if !now.sameArt(as: ours) { break }
                    _ = set(name, to: before)
                    if read(name)?.sameArt(as: before) == true { break }
                    usleep(10_000)
                }
            }
        }
        for (name, before) in originals {
            guard let current = read(name) else { return false }
            if current.sameArt(as: art) || changes.contains(where: { current.sameArt(as: $0.2) }) { continue }
            guard current.sameArt(as: before), set(name, to: art) else { return false }
            guard let installed = read(name) else {
                _ = set(name, to: before)
                return false
            }
            if installed.sameArt(as: before) { continue }
            changes.append((name, before, installed))
            guard installed.size == art.size, installed.spot == art.spot, installed.isVisible else { return false }
        }
        guard let effective = read(Self.names[0]), effective.sameArt(as: art) ||
                changes.contains(where: { effective.sameArt(as: $0.2) }) else { return false }
        body()
        return true
    }
}

// A short-lived child holds the exact originals in memory. EOF restores them
// even if the main application is killed and cannot run its termination handler.
// The helper has no window or event tap, no persistence and no network access.
@MainActor final class NativePointer {
    private var writer: FileHandle?
    private var session: Process?

    static func hotSpot(for name: String) -> CGPoint? {
        switch name {
        case "laser": CGPoint(x: 16, y: 16)
        case "paw", "yarn", "feather": CGPoint(x: 4, y: 4)
        default: nil
        }
    }

    func start(style selected: String) {
        guard session == nil, selected == "custom" || Self.hotSpot(for: selected) != nil || CursorTheme.lookup(selected) != nil,
              let executable = Bundle.main.executableURL else { return }
        let task = Process(), channel = Pipe()
        task.executableURL = executable
        task.arguments = ["--pointer-session", selected, String(getpid())]
        task.standardInput = channel
        do {
            try task.run()
            writer = channel.fileHandleForWriting
            session = task
        } catch {
            NSLog("动物光标无法启动鼠标样式，已保留系统箭头。")
        }
    }

    func stop() {
        try? writer?.close()
        writer = nil
        session = nil
    }

    static func runSession(_ args: [String]) {
        guard args.count == 4, let parent = Int32(args[3]), parent > 1, getppid() == parent,
              let arrow = ArrowImage.load(args[2]), let registry = ArrowRegistry() else { return }
        // Briefly serialize fast switches and avoid overwriting another copy's original.
        let lock = FileManager.default.temporaryDirectory.appendingPathComponent("local.miaobiao.CatCursor.arrow.lock")
        let fd = open(lock.path, O_CREAT | O_RDWR | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { return }
        defer { close(fd) }
        var retries = 0
        while flock(fd, LOCK_EX | LOCK_NB) != 0 {
            guard retries < 50, getppid() == parent else { return }
            retries += 1
            usleep(10_000)
        }
        var input = pollfd(fd: STDIN_FILENO, events: Int16(POLLIN | POLLHUP), revents: 0)
        guard poll(&input, 1, 0) == 0, getppid() == parent else { return }
        // Closing the read end wakes poll and unwinds the restoration block.
        signal(SIGTERM) { _ in _ = Darwin.close(STDIN_FILENO) }
        signal(SIGHUP) { _ in _ = Darwin.close(STDIN_FILENO) }
        let ok = registry.withArrow(arrow) {
            while getppid() == parent {
                let status = poll(&input, 1, 2000)
                if status > 0 || (status < 0 && errno != EINTR) { break }
            }
        }
        if !ok { NSLog("动物光标未能替换原生箭头，已保留系统样式。") }
    }
}
