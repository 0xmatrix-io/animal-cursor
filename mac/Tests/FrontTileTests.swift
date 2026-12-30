import CoreGraphics
import Foundation
import Testing
@testable import AnimalCursor

@Test func frontSheetsCoverOnlyThreeForwardCatActions() {
    var names = Set<String>()
    var frames = 0
    for look in CatAppearance.allCases {
        for clip in Clip.allCases {
            for heading in 0..<8 {
                let pose = Pose(clip: clip, heading: heading, frame: clip.frameCount - 1)
                let tile = SpriteTile(pose, look: look, time: 2.59)
                let original = SpriteTile(pose, look: look)
                #expect(original.name == look.sheet(for: clip) && original.rows == 8)
                if heading == 2 && look.shape.voice == .cat && [Clip.idle, .walk, .run].contains(clip) {
                    #expect(tile.isFront && tile.row == 31)
                    #expect(tile.name == original.name + "-front")
                    #expect(tile.columns == (clip == .idle ? 1 : clip.frameCount))
                    #expect(tile.column == tile.columns - 1 && tile.rows == 32)
                    names.insert(tile.name)
                    frames += tile.rows * tile.columns
                } else {
                    #expect(tile == original)
                }
            }
        }
    }
    #expect(names.count == 12 && frames == 3712)
    #expect(names.contains("slim-black-walk-front") && names.contains("orange-idle-front"))
}

@Test func tailPhaseUsesUptimeAcrossAllStrideFrames() {
    let look = CatAppearance(coat: .orange, shape: .slim)
    for phase in 0..<32 {
        let uptime = (12_345 + (Double(phase) + 0.5) / 32) * 2.6
        for clip in [Clip.idle, .walk, .run] {
            for index in 0..<clip.frameCount {
                let pose = Pose(clip: clip, heading: 2, frame: index)
                let tile = SpriteTile(pose, look: look, time: uptime)
                #expect(tile.row == phase)
                #expect(tile.column == (clip == .idle ? 0 : index))
            }
        }
    }
    let still = Pose(clip: .idle, heading: 2, frame: 12)
    #expect(SpriteTile(still, look: look, time: 0) == SpriteTile(still, look: look, time: 2.6))
    #expect(SpriteTile(still, look: look, time: 0) != SpriteTile(still, look: look, time: 0.082))
}

// No bundle resources are needed to exercise real CGImage cropping.
private func blankSheet(columns: Int, rows: Int) -> CGImage? {
    let width = columns * 160
    return CGContext(data: nil, width: width, height: rows * 160, bitsPerComponent: 8,
                     bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                     bitmapInfo: CGImageAlphaInfo.none.rawValue)?.makeImage()
}

@MainActor @Test func phaseChangesReuseDecodedSheetAndReplaceCroppedFrame() throws {
    var decoded = 0
    let atlases = Atlases { _ in
        decoded += 1
        return blankSheet(columns: 1, rows: 32)
    }
    let pose = Pose(clip: .idle, heading: 2, frame: 14)
    let look = CatAppearance()
    let first = try #require(atlases.frame(for: pose, look: look, time: 0))
    let unchanged = atlases.frame(for: Pose(clip: .idle, heading: 2, frame: 0), look: look, time: 0.05)
    #expect(first === unchanged)
    let next = try #require(atlases.frame(for: pose, look: look, time: 0.09))
    #expect(first !== next && next.width == 160 && next.height == 160)
    #expect(decoded == 1)
}

@MainActor @Test(arguments: [0, 1, 2])
func runtimeFallsBackButStrictChecksRejectMissingOrWrongSheet(error: Int) throws {
    var requests = [String]()
    let atlases = Atlases { name in
        requests.append(name)
        if name == "black-idle" { return blankSheet(columns: 16, rows: 8) }
        if error == 1 { return blankSheet(columns: 1, rows: 31) }
        if error == 2 { return blankSheet(columns: 2, rows: 32) }
        return nil
    }
    let pose = Pose(clip: .idle, heading: 2, frame: 5)
    let front = SpriteTile(pose, look: CatAppearance(), time: 0.15)
    #expect(atlases.frame(front) == nil)
    for phase in 0..<32 {
        let image = atlases.frame(for: pose, look: CatAppearance(), time: 2.6 * Double(phase) / 32)
        #expect(image?.width == 160 && image?.height == 160)
    }
    #expect(requests == ["black-idle-front", "black-idle"])
}
