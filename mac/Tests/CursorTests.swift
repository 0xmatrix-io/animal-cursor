import AppKit
import Foundation
import Testing
@testable import AnimalCursor

@MainActor @Test func customCursorImportsOnlyPixelsAndRestoresHotspot() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: root) }
    let raw = root.appendingPathComponent("original-filename.png")
    let saved = root.appendingPathComponent("private/selection.plist")
    let bitmap = try #require(CGContext(data: nil, width: 400, height: 200, bitsPerComponent: 8,
        bytesPerRow: 400 * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
    func encode() throws {
        let image = try #require(bitmap.makeImage())
        let data = try #require(NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]))
        try data.write(to: raw)
    }
    try Data([1, 2, 3]).write(to: raw)
    #expect(throws: CustomCursorStore.Failure.self) { try CustomCursorStore.imported(from: raw) }
    try encode()
    #expect(throws: CustomCursorStore.Failure.self) { try CustomCursorStore.imported(from: raw) }
    bitmap.setFillColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1))
    bitmap.fill(CGRect(x: 0, y: 0, width: 400, height: 200))
    try encode()
    var item = try CustomCursorStore.imported(from: raw)
    #expect(item.side == 32)
    item.side = 44
    item.point = CGPoint(x: 0.25, y: 0.75)
    try CustomCursorStore.save(item, at: saved)
    try FileManager.default.removeItem(at: raw)
    let restored = try #require(CustomCursorStore.read(at: saved))
    let image = try #require(CustomCursorStore.image(restored))
    #expect(image.size == CGSize(width: 44, height: 44))
    #expect(restored.hotSpot == CGPoint(x: 11, y: 33))
    let art = try #require(ArrowImage(image: image, side: restored.side, hotSpot: restored.hotSpot))
    #expect(art.images.map(\.width) == [44, 88, 176])
    #expect(art.spot == CGPoint(x: 11, y: 33))
    #expect(art.isVisible)
    #expect(art.sameArt(as: art))
    #expect(ArrowImage(image: image, side: 64, hotSpot: CGPoint(x: 64, y: 64))?.spot == CGPoint(x: 63, y: 63))
    #expect(ArrowImage(image: image, side: 15, hotSpot: .zero) == nil)
    item.side = 65
    #expect(throws: CustomCursorStore.Failure.self) { try CustomCursorStore.save(item, at: saved) }
    #expect(CustomCursorStore.read(at: saved)?.side == 44)
}

@MainActor @Test func untrustedPointerNamesDoNotResolveToPaths() {
    #expect(NativePointer.hotSpot(for: "laser") == CGPoint(x: 16, y: 16))
    #expect(NativePointer.hotSpot(for: "paw") == CGPoint(x: 4, y: 4))
    #expect(PanelPointer(rawValue: "theme-../../fake") == nil)
    #expect(ArrowImage.load("theme-../../fake") == nil)
    #expect(ArrowImage.load("system") == nil)
    #expect(ArrowRegistry.names == ["com.apple.coregraphics.Arrow", "com.apple.coregraphics.ArrowS"])
}
