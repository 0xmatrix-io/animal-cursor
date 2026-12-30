import AppKit
import ImageIO

@MainActor
final class Atlases {
    private let images = NSCache<NSString, CGImage>()
    private let tile = 160

    init() {
        images.countLimit = 4
        images.totalCostLimit = 52 * 1024 * 1024
    }

    func frame(for pose: Pose, look: CatAppearance) -> CGImage? {
        let name = look.sheet(for: pose.clip)
        let sheet: CGImage
        if let cached = images.object(forKey: name as NSString) {
            sheet = cached
        } else {
            let options = [kCGImageSourceShouldCacheImmediately: true] as CFDictionary
            guard let url = Bundle.main.url(forResource: name, withExtension: "png"),
                  let source = CGImageSourceCreateWithURL(url as CFURL, nil),
                  let image = CGImageSourceCreateImageAtIndex(source, 0, options),
                  image.width == tile * pose.clip.frameCount, image.height == tile * 8 else { return nil }
            images.setObject(image, forKey: name as NSString, cost: image.bytesPerRow * image.height)
            sheet = image
        }
        return sheet.cropping(to: CGRect(x: pose.frame * tile, y: pose.heading * tile, width: tile, height: tile))
    }
}

@MainActor
final class CatView: NSView {
    private let atlases = Atlases()
    private var pose: Pose?
    private var look: CatAppearance?
    private var sprite: CGImage?
    private var offset = CGPoint.zero

    func show(_ newPose: Pose, look newLook: CatAppearance, offset newOffset: CGPoint) {
        guard pose != newPose || look != newLook || offset != newOffset else { return }
        offset = newOffset
        pose = newPose
        look = newLook
        sprite = atlases.frame(for: newPose, look: newLook)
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
    private var placement = Placement()
    var needsFastUpdates: Bool { placement.needsFastUpdates }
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

    func show(_ pose: Pose, at pointer: CGPoint, size: CatSize, look: CatAppearance,
              distance: FollowDistance, time: TimeInterval) {
        let point = pose.clickTarget ?? pointer
        guard let screen = frames.first(where: { NSMouseInRect(point, $0, false) })
                ?? frames.first(where: { $0.insetBy(dx: -1, dy: -1).contains(point) })
                ?? frames.first else { return }
        let side = CGFloat(size.rawValue)
        let layout = placement.layout(pose, at: point, in: screen, side: side, distance: distance, time: time)
        let origin = CGPoint(x: layout.origin.x.rounded(), y: layout.origin.y.rounded())
        if frame.width != side {
            setFrame(CGRect(origin: origin, size: CGSize(width: side, height: side)), display: false)
        } else if frame.origin != origin {
            setFrameOrigin(origin)
        }
        // Restore the sub-point remainder after AppKit aligns the panel to the display grid.
        let correction = CGPoint(x: layout.origin.x - frame.minX, y: layout.origin.y - frame.minY)
        cat.show(layout.pose, look: look, offset: correction)
        if !isVisible { orderFrontRegardless() }
    }
}
