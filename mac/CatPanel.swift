import AppKit
import ImageIO

/// Front-facing cats have a separate tail clock. Row and column together
/// identify a complete frame, so a new tail phase can redraw a stationary cat.
struct SpriteTile: Equatable {
    static let side = 160
    static let phases = 32
    let name: String
    let columns: Int
    let rows: Int
    let column: Int
    let row: Int
    var isFront: Bool { rows == Self.phases }

    // Omitting time deliberately selects the original eight-direction sheet.
    init(_ pose: Pose, look: CatAppearance, time: TimeInterval? = nil) {
        let base = look.sheet(for: pose.clip)
        if let time, pose.heading == 2, look.shape == .round || look.shape == .slim,
           pose.clip == .idle || pose.clip == .walk || pose.clip == .run {
            name = base + "-front"
            columns = pose.clip == .idle ? 1 : pose.clip.frameCount
            column = pose.clip == .idle ? 0 : pose.frame
            rows = Self.phases
            row = Int(floor(time / 2.6 * Double(Self.phases))) % Self.phases
        } else {
            name = base
            columns = pose.clip.frameCount
            column = pose.frame
            rows = 8
            row = pose.heading
        }
    }
}

@MainActor
final class Atlases {
    private let images: NSCache<NSString, CGImage>
    private var unavailable = Set<String>()
    private let decode: (String) -> CGImage?
    private var currentSheet: (name: String, image: CGImage)?
    private var currentFrame: (tile: SpriteTile, image: CGImage)?

    init(images: NSCache<NSString, CGImage> = NSCache(), decode: @escaping (String) -> CGImage? = Atlases.load) {
        self.images = images
        self.decode = decode
        images.countLimit = 4
        images.totalCostLimit = 52 * 1024 * 1024
    }

    private nonisolated static func load(_ name: String) -> CGImage? {
        let options = [kCGImageSourceShouldCacheImmediately: true] as CFDictionary
        guard let url = Bundle.main.url(forResource: name, withExtension: "png"),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, options)
    }

    func frame(for pose: Pose, look: CatAppearance, time: TimeInterval) -> CGImage? {
        let tile = SpriteTile(pose, look: look, time: time)
        if let image = frame(tile) { return image }
        return tile.isFront ? frame(SpriteTile(pose, look: look)) : nil
    }

    // No fallback here. Build checks must fail for missing or malformed front sheets.
    func frame(_ tile: SpriteTile) -> CGImage? {
        if let currentFrame, currentFrame.tile == tile { return currentFrame.image }
        guard !unavailable.contains(tile.name) else { return nil }
        let sheet: CGImage
        let side = SpriteTile.side
        if let currentSheet, currentSheet.name == tile.name {
            sheet = currentSheet.image
        } else if let cached = images.object(forKey: tile.name as NSString) {
            sheet = cached
        } else {
            guard let image = decode(tile.name), image.width == side * tile.columns,
                  image.height == side * tile.rows else {
                unavailable.insert(tile.name)
                return nil
            }
            images.setObject(image, forKey: tile.name as NSString, cost: image.bytesPerRow * image.height)
            sheet = image
        }
        // Keep the active image even if the large walk sheet is evicted by NSCache.
        currentSheet = (tile.name, sheet)
        let rect = CGRect(x: tile.column * side, y: tile.row * side, width: side, height: side)
        guard let sprite = sheet.cropping(to: rect) else { return nil }
        currentFrame = (tile, sprite)
        return sprite
    }
}

@MainActor
final class CatView: NSView {
    // Identical coats can share a decoded sheet while displaying different frames.
    private static let sheets = NSCache<NSString, CGImage>()
    private let atlases = Atlases(images: CatView.sheets)
    private var sprite: CGImage?
    private var offset = CGPoint.zero

    func show(_ pose: Pose, look: CatAppearance, offset newOffset: CGPoint, time: TimeInterval) {
        let image = atlases.frame(for: pose, look: look, time: time)
        guard sprite !== image || offset != newOffset else { return }
        offset = newOffset
        sprite = image
        needsDisplay = true
    }

    override func draw(_ dirtyRect: NSRect) {
        guard let context = NSGraphicsContext.current?.cgContext else { return }
        context.clear(bounds)
        guard let sprite else { return }
        context.interpolationQuality = .high
        context.draw(sprite, in: bounds.offsetBy(dx: offset.x, dy: offset.y))
    }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

@MainActor
final class CatPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    private var pair = CatPair()
    private var follower: CatPanel?
    var needsFastUpdates: Bool { pair.needsFastUpdates }
    var companionSleeping: Bool { pair.secondSleeping }
    var isGreeting: Bool { pair.isGreeting }
    private let cat = CatView()
    private var frames = [CGRect]()

    init() {
        super.init(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
                   backing: .buffered, defer: true)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        ignoresMouseEvents = true
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        isMovable = false
        animationBehavior = .none
        level = .statusBar
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        contentView = cat
        updateScreens()
    }

    func updateScreens() { frames = NSScreen.screens.map(\.frame) }

    // The transparent margin may span a display boundary. Do not shift the paw off target.
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }

    private func dismissFollower() {
        follower?.close()
        follower = nil
    }

    func hideBoth() {
        dismissFollower()
        pair.disableCompanion()
        orderOut(nil)
    }

    func show(_ pose: Pose, at pointer: CGPoint, buttons: Int, size: CatSize, look: CatAppearance,
              companion: CompanionCat, distance: FollowDistance, time: TimeInterval) {
        let point = pose.clickTarget ?? pointer
        guard let screen = frames.first(where: { NSMouseInRect(point, $0, false) })
                ?? frames.first(where: { $0.insetBy(dx: -1, dy: -1).contains(point) })
                ?? frames.first else { return }
        let side = CGFloat(size.rawValue)
        let other = companion.appearance(beside: look)
        let layout = pair.layout(pose, pointer: pointer, buttons: buttons, screen: screen, side: side,
                                 shape: look.shape, distance: distance, enabled: other != nil, time: time)
        present(layout.first, side: side, look: look, time: time)
        if !isVisible { orderFrontRegardless() }
        if let other, let second = layout.second {
            let child = follower ?? CatPanel()
            follower = child
            child.present(second, side: side, look: other, time: time + CatPair.tailDelay)
            if !child.isVisible { child.order(.below, relativeTo: windowNumber) }
        } else if follower != nil {
            dismissFollower()
        }
    }

    private func present(_ layout: CatFrame, side: CGFloat, look: CatAppearance, time: TimeInterval) {
        let origin = CGPoint(x: layout.origin.x.rounded(), y: layout.origin.y.rounded())
        if frame.width != side {
            setFrame(CGRect(origin: origin, size: CGSize(width: side, height: side)), display: false)
        } else if frame.origin != origin {
            setFrameOrigin(origin)
        }
        // Restore the sub-point remainder after AppKit aligns the panel to the display grid.
        let correction = CGPoint(x: layout.origin.x - frame.minX, y: layout.origin.y - frame.minY)
        cat.show(layout.pose, look: look, offset: correction, time: time)
    }
}
