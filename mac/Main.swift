import AppKit

@main
enum AnimalCursor {
    @MainActor
    static func main() {
        let args = CommandLine.arguments
        if args.dropFirst().first == "--pointer-session" {
            NativePointer.runSession(args)
            return
        }
        let app = NSApplication.shared
        if args.contains("--check") || args.contains("--check-core") {
            app.setActivationPolicy(.prohibited)
            check(resources: args.contains("--check"))
            return
        }
        app.setActivationPolicy(.accessory)
        let companion = Companion()
        app.delegate = companion
        withExtendedLifetime(companion) { app.run() }
    }

    /// Quiet build check. Never orders a window, sends input events or plays a sound.
    @MainActor
    private static func check(resources: Bool) {
        let panel = CatPanel()
        precondition(panel.ignoresMouseEvents && !panel.canBecomeMain && !panel.canBecomeKey && !panel.isVisible)
        let audio = OutputAudio()
        audio.start()
        audio.stop()
        print("OK · non-activating mouse-transparent panel · output observer start/stop")
        guard resources else { return }
        for style in ["paw", "laser", "yarn", "feather"] {
            precondition(ArrowImage.load(style)?.isVisible == true, "Missing or invisible pointer " + style)
        }
        precondition(CursorTheme.all.count >= 8)
        for theme in CursorTheme.all {
            precondition(ArrowImage.load(theme.id)?.isVisible == true, "Invalid theme " + theme.id)
        }
        precondition(Bundle.main.url(forResource: "THIRD-PARTY-NOTICES", withExtension: "txt") != nil)
        print("OK · 4 native pointer styles + \(CursorTheme.all.count) themes at 1×, 2× and 4×")
        let atlases = Atlases()
        var errors = [String]()
        var frontSheets = 0
        var frontFrames = 0
        for look in CatAppearance.allCases {
            for clip in Clip.allCases {
                autoreleasepool {
                    for heading in 0..<8 {
                        let pose = Pose(clip: clip, heading: heading, frame: clip.frameCount - 1)
                        guard let tile = atlases.frame(SpriteTile(pose, look: look)),
                              tile.width == 160, tile.height == 160 else {
                            errors.append("\(look.sheet(for: clip)).png")
                            break
                        }
                    }
                    let pose = Pose(clip: clip, heading: 2, frame: clip.frameCount - 1)
                    let front = SpriteTile(pose, look: look, time: 0)
                    if front.isFront {
                        frontSheets += 1
                        frontFrames += front.columns * front.rows
                        for row in 0..<front.rows {
                            let time = (Double(row) + 0.5) * 2.6 / Double(front.rows)
                            let key = SpriteTile(pose, look: look, time: time)
                            guard key.row == row, let tile = atlases.frame(key),
                                  tile.width == 160, tile.height == 160 else {
                                errors.append("\(front.name).png")
                                break
                            }
                        }
                    }
                }
            }
        }
        errors += AnimalSounds().missing.map { $0 + ".wav" }
        if Bundle.main.url(forResource: "Playground", withExtension: "html") == nil { errors.append("Playground.html") }
        if Bundle.main.url(forResource: "AppIcon", withExtension: "icns") == nil { errors.append("AppIcon.icns") }
        if (try? MacRelease.signingKey()) == nil { errors.append("public.key") }
        if !errors.isEmpty {
            print("Missing or invalid resources:", errors.joined(separator: ", "))
            exit(1)
        }
        let frames = Clip.allCases.reduce(0) { $0 + $1.frameCount } * 8 * CatAppearance.allCases.count
        print("OK · \(CatAppearance.allCases.count * Clip.allCases.count) animation sheets × 8 directions · \(frontSheets) front sheets × 32 phases · \(frames + frontFrames) frames · \(AnimalSounds.names.count) sounds · playground · icon")
    }
}
