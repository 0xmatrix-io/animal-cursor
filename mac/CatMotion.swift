import Foundation
import CoreGraphics

enum Coat: String, CaseIterable {
    case black, orange
    func title(for shape: CatShape) -> String {
        switch shape {
        case .round, .slim: self == .orange ? "橘猫" : "黑猫"
        case .puppy: self == .orange ? "奶油" : "黑棕"
        case .golden: self == .orange ? "浅金" : "蜜金"
        }
    }
}

enum AnimalVoice: String, CaseIterable {
    case cat = "meow", dog = "bark"
    var previewTitle: String { self == .dog ? "汪一声" : "喵一声" }
    var soundTitle: String { self == .dog ? "狗叫音效" : "猫叫音效" }
    func resource(higher: Bool) -> String { higher ? rawValue + "2" : rawValue }
}

enum CatShape: String, CaseIterable {
    case round, slim, puppy, golden
    var title: String {
        switch self {
        case .round: "圆润幼猫"
        case .slim: "轻巧小猫"
        case .puppy: "垂耳小狗"
        case .golden: "金毛"
        }
    }
    var voice: AnimalVoice {
        switch self {
        case .round, .slim: .cat
        case .puppy, .golden: .dog
        }
    }
}

struct CatAppearance: Equatable, CaseIterable {
    var coat: Coat = .black
    var shape: CatShape = .round

    static let allCases = CatShape.allCases.flatMap { shape in
        Coat.allCases.map { CatAppearance(coat: $0, shape: shape) }
    }

    func sheet(for clip: Clip) -> String {
        let prefix = shape == .round ? "" : shape.rawValue + "-"
        return "\(prefix)\(coat.rawValue)-\(clip.rawValue)"
    }

    func playgroundHTML(_ original: String, soundEnabled: Bool, companionCat: CompanionCat = .off) -> String {
        // Change only the root tag, leaving controls and stylesheet selectors intact.
        guard let start = original.range(of: "<html ")?.lowerBound,
              let end = original[start...].firstIndex(of: ">") else { return original }
        let tag = original[start..<end]
            .replacingOccurrences(of: #"data-coat="black""#, with: #"data-coat="\#(coat.rawValue)""#)
            .replacingOccurrences(of: #"data-shape="round""#, with: #"data-shape="\#(shape.rawValue)""#)
            .replacingOccurrences(of: #"data-companion-cat="off""#, with: #"data-companion-cat="\#(companionCat.rawValue)" data-native="true""#)
            .replacingOccurrences(of: #"data-sound="on""#, with: soundEnabled ? #"data-sound="on""# : #"data-sound="off""#)
        return original.replacingCharacters(in: start..<end, with: tag)
    }
}

enum FollowDistance: Int, CaseIterable {
    case near = 7, medium = 22, far = 40

    var title: String {
        switch self {
        case .near: "近"
        case .medium: "中"
        case .far: "远"
        }
    }
}

enum CatSize: Int, CaseIterable {
    case small = 58, regular = 82, large = 114
    var title: String {
        switch self {
        case .small: "小"
        case .regular: "中"
        case .large: "大"
        }
    }
}

enum Clip: String, CaseIterable {
    case idle, walk, run, sit, load, sleep, wake, left, right, both, fall, purr, meow, roll, stretch, lie

    case scrollUp, scrollDown, brake, brakeRight, driftLeft, driftRight
    case groom, scratch, watch, knead, yawn

    static let seatedActions: [Clip] = [.groom, .scratch, .watch, .knead, .yawn]
    var seated: Bool { self == .sit || Self.seatedActions.contains(self) }
    var isScrolling: Bool { self == .scrollUp || self == .scrollDown }
    var isDrifting: Bool { self == .driftLeft || self == .driftRight }
    var isBraking: Bool { self == .brake || self == .brakeRight }

    var frameCount: Int {
        switch self {
        case .left, .right, .run: 12
        case .load: 20
        case .fall, .groom, .watch, .knead, .brake, .brakeRight: 32
        case .purr: 40
        case .meow: 28
        case .stretch, .scratch, .yawn: 24
        default: 16
        }
    }

    var duration: TimeInterval {
        switch self {
        case .idle: 2
        case .walk: 0.68
        case .run: 0.28
        case .brake, .brakeRight: 0.72
        case .driftLeft, .driftRight: 0.40
        case .sit: 1.6
        case .load: 1.35
        case .sleep: 2.5
        case .wake: 0.34
        case .left, .right: 0.5
        case .both: 0.66
        case .fall: 1.9
        case .purr: 1.6
        case .meow: 1.2
        case .roll: 0.62
        case .scrollUp, .scrollDown: 0.58
        case .stretch: 1.25
        case .lie: 0.8
        case .groom, .knead: 2.8
        case .scratch: 2
        case .watch: 3.2
        case .yawn: 2.4
        }
    }
}

struct Pose: Equatable {
    let clip: Clip
    let heading: Int
    let frame: Int
    var clickTarget: CGPoint? = nil
    var clickBegan: TimeInterval? = nil
    var idleBegan: TimeInterval? = nil
}

/// Track the farthest point on each stroke, not individual frames near the turn.
/// This lets the hand slow to a stop, round the end and then come back.
private struct Shake {
    private var start = CGPoint.zero
    private var peak = CGPoint.zero
    private var axis = CGPoint.zero
    private var turns = [(time: TimeInterval, distance: CGFloat)]()
    private var cooldown: TimeInterval = 0

    mutating func reset(at point: CGPoint) {
        start = point
        peak = point
        axis = .zero
        turns.removeAll(keepingCapacity: true)
    }

    mutating func sample(_ point: CGPoint, time: TimeInterval) -> Clip? {
        guard time >= cooldown else {
            reset(at: point)
            return nil
        }
        let dx = point.x - start.x, dy = point.y - start.y
        if axis == .zero {
            let length = hypot(dx, dy)
            guard length >= 16 else { return nil }
            axis = CGPoint(x: dx / length, y: dy / length)
        }
        let progress = dx * axis.x + dy * axis.y
        let cross = abs(dx * axis.y - dy * axis.x)
        let reach = (peak.x - start.x) * axis.x + (peak.y - start.y) * axis.y
        // An arc leaves the corridor of the original stroke. Discard it before
        // its projection alone can masquerade as a series of reversals.
        if cross > max(12, max(reach, progress) * 0.46) {
            reset(at: point)
            return nil
        }
        if progress > reach {
            peak = point
            return nil
        }
        guard reach >= 16, reach - progress >= 5 else { return nil }
        let backDrift = abs((point.x - peak.x) * axis.y - (point.y - peak.y) * axis.x)
        guard backDrift <= max(10, (reach - progress) * 0.75) else {
            reset(at: point)
            return nil
        }
        // Use the completed stroke to refine the axis for the return leg.
        let length = hypot(peak.x - start.x, peak.y - start.y)
        axis = CGPoint(x: (start.x - peak.x) / length, y: (start.y - peak.y) / length)
        start = peak
        peak = point
        turns.removeAll { time - $0.time > 0.85 }
        turns.append((time, length))
        let travel = turns.reduce(0) { $0 + $1.distance }
        if turns.count >= 3 && travel > 160 {
            cooldown = time + Clip.fall.duration
            return .fall
        }
        if turns.count == 2 { return .purr }
        return nil
    }
}

/// Seated actions are drawn without replacement. An interruption resets the timing
/// but keeps the remaining actions so short pauses still reveal different behavior.
private struct IdleCycle {
    private enum Stage {
        case standing, sitDown, action(Clip), seated, lieDown, sleep, wake
    }

    private let random: () -> Double
    private var bag: [Clip] = []
    private var lastAction: Clip?
    private var seenThisRound = Set<Clip>()
    private var remaining = 0
    private var stage = Stage.standing
    private var anchor: TimeInterval?
    private var start: TimeInterval = 0
    private var end: TimeInterval = 0

    init(random: @escaping () -> Double) { self.random = random }

    mutating func pause(for duration: TimeInterval) {
        guard duration > 0, anchor != nil else { return }
        start += duration
        end += duration
    }

    private mutating func drawAction() {
        if bag.isEmpty { bag = Clip.seatedActions }
        // A round can span two bags. Don't immediately repeat an action drawn
        // from the old bag when the next bag is opened.
        let choices = bag.indices.filter { !seenThisRound.contains(bag[$0]) &&
            (bag.count == 1 || bag[$0] != lastAction) }
        let index = choices[min(choices.count - 1, Int(random() * Double(choices.count)))]
        let action = bag.remove(at: index)
        lastAction = action
        seenThisRound.insert(action)
        remaining -= 1
        stage = .action(action)
        end = start + action.duration
    }

    mutating func sample(time: TimeInterval, lastActivity: TimeInterval) -> (Clip, TimeInterval) {
        if anchor != lastActivity {
            anchor = lastActivity
            stage = .standing
            start = lastActivity
            end = start + 3
        }
        // Keep stage boundaries independent of timer cadence, including the slower sleep timer.
        while time >= end {
            start = end
            switch stage {
            case .standing:
                // A new nap budget is independent of how many unused actions remain.
                seenThisRound.removeAll(keepingCapacity: true)
                remaining = 1 + min(4, Int(random() * 5))
                stage = .sitDown
                end = start + 1.8
            case .sitDown:
                drawAction()
            case .action:
                stage = .seated
                end = start + (remaining == 0 ? 1.2 : 1.8 + random() * 1.8)
            case .seated:
                if remaining == 0 {
                    stage = .lieDown
                    end = start + Clip.lie.duration
                } else {
                    drawAction()
                }
            case .lieDown:
                stage = .sleep
                end = start + 12 + random() * 8
            case .sleep:
                stage = .wake
                end = start + Clip.wake.duration
            case .wake:
                stage = .standing
                end = start + 3
            }
        }
        switch stage {
        case .standing: return (.idle, start)
        case .sitDown: return (.sit, start)
        case .action(let action): return (action, start)
        case .seated: return (.sit, start - Clip.sit.duration)
        case .lieDown: return (.lie, start)
        case .sleep: return (.sleep, start)
        case .wake: return (.wake, start)
        }
    }
}

/// All times are monotonic. No event history is written to disk.
struct CatMotion {
    private let companion: Bool
    private var previous = CGPoint.zero
    private var lastTime: TimeInterval?
    private var lastActivity: TimeInterval = 0
    private var lastMove: TimeInterval = -.infinity
    private var heading = 3
    private var shake = Shake()
    private var clip = Clip.idle
    private var began: TimeInterval = 0
    private var isPlayingOnce = false
    private var previousButtons = 0
    private var pressPoint: CGPoint?
    private var dragging = false
    private var idle: IdleCycle

    init(companion: Bool = false, random: @escaping () -> Double = { Double.random(in: 0..<1) }) {
        self.companion = companion
        idle = IdleCycle(random: random)
    }

    mutating func observeActivity(time: TimeInterval) {
        lastActivity = time
        if clip == .sleep || clip == .lie { play(.wake, time: time) }
    }

    var needsFastUpdates: Bool {
        (lastTime ?? 0) - lastMove < 0.105 || isPlayingOnce || dragging || previousButtons != 0
    }

    mutating func press(_ mask: Int, at point: CGPoint, time: TimeInterval) {
        lastActivity = time
        pressPoint = point
        shake.reset(at: point)
        dragging = false
        let paw: Clip = mask & 4 != 0 || (mask & 3 == 3) ? .both : (mask & 2 != 0 ? .right : .left)
        play(paw, time: time)
        previousButtons |= mask
    }

    mutating func scroll(time: TimeInterval, deltaY: CGFloat = -1) {
        guard deltaY != 0 else { return }
        lastActivity = time
        // Ignore momentum from an earlier scroll once the pointer starts moving or tapping.
        guard !dragging, time - lastMove >= 0.105 else { return }
        let next: Clip = deltaY > 0 ? .scrollUp : .scrollDown
        if isPlayingOnce && time - began < clip.duration {
            guard clip.isScrolling && clip != next else { return }
        }
        play(next, time: time)
    }

    mutating func waiting(time: TimeInterval) {
        lastActivity = time
        play(.load, time: time)
    }

    mutating func meow(time: TimeInterval) {
        lastActivity = time
        if clip != .meow || time - began >= 0.75 { play(.meow, time: time) }
    }

    mutating func sample(_ point: CGPoint, buttons: Int, time: TimeInterval, pauseRest: Bool = false) -> Pose {
        defer { previous = point; lastTime = time; previousButtons = buttons }
        if pauseRest, let lastTime { idle.pause(for: time - lastTime) }
        if lastTime == nil {
            previous = point
            lastActivity = time
            shake.reset(at: point)
            if !isPlayingOnce { began = time }
        }
        if buttons & ~previousButtons != 0 { press(buttons, at: point, time: time) }
        if buttons == 0 { dragging = false }
        if let origin = pressPoint, hypot(origin.x - point.x, origin.y - point.y) > 5 {
            if clip == .left || clip == .right || clip == .both { isPlayingOnce = false }
            if buttons != 0 { dragging = true }
            pressPoint = nil
        }
        if buttons != 0 { lastActivity = time }

        let dx = point.x - previous.x, dy = point.y - previous.y
        let distance = hypot(dx, dy)
        if distance >= 0.5 {
            if clip.isScrolling { isPlayingOnce = false }
            let wasResting = clip == .sleep || clip == .lie
            if !isPlayingOnce || dragging {
                heading = (Int((atan2(-dy, dx) * 4 / .pi).rounded()) + 8) % 8
            }
            let canShake = !companion && buttons == 0 && distance <= 450 &&
                (!isPlayingOnce || clip == .wake || clip == .purr)
            if !canShake {
                shake.reset(at: point)
            } else if time - lastMove > 0.17 {
                shake.reset(at: previous)
            }
            if canShake, let reaction = shake.sample(point, time: time),
               clip != .purr || reaction == .fall {
                play(reaction, time: time)
            } else if wasResting {
                play(.wake, time: time)
            }
            lastMove = time
            lastActivity = time
        }

        if isPlayingOnce && time - began >= clip.duration { isPlayingOnce = false }
        if dragging && (clip != .meow || !isPlayingOnce) {
            isPlayingOnce = false
            transition(to: .stretch, time: time)
            let hold = 12 + Int((sin((time - began) * 6) * 3).rounded())
            return Pose(clip: .stretch, heading: heading, frame: hold)
        }
        if !isPlayingOnce {
            (clip, began) = idle.sample(time: time, lastActivity: lastActivity + (companion ? 0.72 : 0))
        }
        let gaze: Int
        switch clip {
        case .meow, .fall: gaze = 2
        case .purr, .sit, .load, .sleep, .lie: gaze = 3
        default: gaze = heading
        }
        let frame = Int(max(0, time - began) * Double(clip.frameCount) / clip.duration)
        // Stay seated after the initial sit-down. Repeat only its breathing and tail movement.
        if clip == .sit && frame >= clip.frameCount {
            return Pose(clip: clip, heading: gaze, frame: 15 - abs(7 - ((frame - 9) % 14)))
        }
        let index = (frame + (companion && clip == .idle ? 6 : 0)) % clip.frameCount
        if clip == .left || clip == .right || clip == .both {
            return Pose(clip: clip, heading: gaze, frame: index, clickTarget: pressPoint, clickBegan: began)
        }
        return Pose(clip: clip, heading: gaze, frame: index, idleBegan: clip == .idle ? began : nil)
    }

    private mutating func transition(to next: Clip, time: TimeInterval) {
        if next != clip {
            clip = next
            began = time
        }
    }

    private mutating func play(_ action: Clip, time: TimeInterval) {
        clip = action
        began = time
        isPlayingOnce = true
    }
}

/// The paw contact point uses top-left sprite coordinates. AppKit uses a bottom-left origin.
struct Placement {
    private struct Stroll {
        let target: CGPoint
        let radius: CGFloat
        let start: CGFloat
        let turn: CGFloat
        let duration: TimeInterval
        var age: TimeInterval = 0
    }

    private struct Brake {
        static let slideTime: TimeInterval = 0.48
        static let peak: TimeInterval = 0.29
        static let centerTime: TimeInterval = 0.55
        let start: CGPoint
        let finish: CGPoint
        let target: CGPoint
        let area: CGRect
        let heading: Int
        let entrySpeed: CGFloat
        let amplitude: CGFloat
        var clip: Clip
        var age: TimeInterval = 0

        func progress(at age: TimeInterval) -> CGFloat {
            guard age < Self.slideTime else { return 1 }
            let t = age / Self.slideTime
            let length = hypot(finish.x - start.x, finish.y - start.y)
            // Match the last running speed, then let the paws slip until they grip.
            // Both velocity terms decay monotonically. Their integrals cover exactly
            // one slide, so even a shortened skid can't reverse or overshoot.
            let speedRatio = min(12, max(1.25, entrySpeed * Self.slideTime / max(length, 0.001)))
            let glide = (1 - speedRatio / 12) / (0.8 - 1.0 / 12)
            let bite = speedRatio - glide
            return bite * (1 - pow(1 - t, 12)) / 12 + glide * t * (1 - pow(t, 4) / 5)
        }

        // Point the normal across the line of sight, even at a clipped screen corner.
        // A displacement along it can never push the cat inside its stopping radius.
        func normal(from base: CGPoint, for clip: Clip) -> CGPoint {
            let dx = target.x - base.x, dy = target.y - base.y
            let scale = (clip == .brake ? 1.0 : -1.0) / max(0.001, hypot(dx, dy))
            return CGPoint(x: -dy * scale, y: dx * scale)
        }

        func room(from point: CGPoint, along vector: CGPoint) -> CGFloat {
            var available = amplitude
            if vector.x > 0 { available = min(available, (area.maxX - point.x) / vector.x) }
            if vector.x < 0 { available = min(available, (area.minX - point.x) / vector.x) }
            if vector.y > 0 { available = min(available, (area.maxY - point.y) / vector.y) }
            if vector.y < 0 { available = min(available, (area.minY - point.y) / vector.y) }
            return max(0, available)
        }

        mutating func chooseClearSide() {
            let fraction = progress(at: Self.peak)
            let peak = CGPoint(x: start.x + (finish.x - start.x) * fraction,
                               y: start.y + (finish.y - start.y) * fraction)
            let other: Clip = clip == .brake ? .brakeRight : .brake
            if room(from: peak, along: normal(from: peak, for: other)) >
                room(from: peak, along: normal(from: peak, for: clip)) {
                clip = other
            }
        }
    }

    private struct Drift {
        static let slideTime: TimeInterval = 0.30
        let clip: Clip
        let offset: CGFloat
        let exponent: CGFloat
        var aim: CGPoint
        var age: TimeInterval = 0

        init(lateralSpeed: CGFloat, aim: CGPoint) {
            // AppKit's y axis points up. On a clockwise turn the previous velocity
            // has a positive projection onto the new direction's left normal.
            clip = lateralSpeed > 0 ? .driftRight : .driftLeft
            let distance = min(145, max(40, abs(lateralSpeed) * 0.168))
            offset = lateralSpeed > 0 ? distance : -distance
            exponent = max(1.35, abs(lateralSpeed) * Self.slideTime / distance)
            self.aim = aim
        }

        func step(dt: TimeInterval) -> CGFloat {
            // Integrate the fading side velocity over this timer interval.
            guard age < Self.slideTime else { return 0 }
            let before = 1 - age / Self.slideTime
            let after = max(0, 1 - (age + dt) / Self.slideTime)
            return offset * (pow(before, exponent) - pow(after, exponent))
        }
    }

    private struct Pounce {
        let action: Clip
        let heading: Int
        let target: CGPoint
        let start: CGPoint
        let touch: CGPoint
        let finish: CGPoint
        let runUp: Bool
        let duration: TimeInterval
        var age: TimeInterval = 0
    }

    // Directions are atlas rows. The contact points are measured in the original 160px tile.
    private static let tips: [CGPoint] = [
        CGPoint(x: 140, y: 118), CGPoint(x: 138, y: 132),
        CGPoint(x: 80, y: 137), CGPoint(x: 22, y: 132),
        CGPoint(x: 20, y: 118), CGPoint(x: 22, y: 28),
        CGPoint(x: 47, y: 22), CGPoint(x: 138, y: 28)
    ]

    private let random: () -> Double
    private let initialAngle: CGFloat
    private let topSpeed: CGFloat = 1150
    private let acceleration: CGFloat = 5200

    private var center: CGPoint?
    private var velocity = CGPoint.zero
    private var chasing = false
    private var running = false
    private var runAge: CGFloat = 0
    private var previousRunHeading: Int?
    private var stillTime: TimeInterval = 0
    private var brake: Brake?
    private var drift: Drift?
    private var outsideBrake: (clip: Clip, until: TimeInterval)?
    private var recentRun: [(time: TimeInterval, velocity: CGPoint)] = []
    private var nextDrift: TimeInterval = 0
    private var stride: CGFloat = 0
    private var lastPointer: CGPoint?
    private var lastTime: TimeInterval?
    private var stroll: Stroll?
    private var nextStroll: TimeInterval?
    private var pounce: Pounce?
    private var previousClick: TimeInterval?

    var needsFastUpdates: Bool { chasing || stroll != nil || pounce != nil || brake != nil }

    init(initialAngle: CGFloat? = nil, initialStride: CGFloat = 0,
         random: @escaping () -> Double = { Double.random(in: 0..<1) }) {
        self.random = random
        self.initialAngle = initialAngle ?? CGFloat(random()) * 2 * .pi
        self.stride = initialStride
    }

    // A gesture interrupting a greeting starts from the last visible position.
    mutating func placeForGreeting(at point: CGPoint, time: TimeInterval) {
        stop()
        center = point
        lastTime = time
        previousRunHeading = nil
        brake = nil
        pounce = nil
        stroll = nil
        nextStroll = .infinity
    }

    private func smooth(_ value: CGFloat) -> CGFloat {
        let t = min(1, max(0, value))
        return t * t * (3 - 2 * t)
    }

    private func lerp(_ a: CGPoint, _ b: CGPoint, _ t: CGFloat) -> CGPoint {
        CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t)
    }

    private func heading(from a: CGPoint, to b: CGPoint) -> Int {
        (Int((atan2(a.y - b.y, b.x - a.x) * 4 / .pi).rounded()) + 8) % 8
    }

    private func around(_ target: CGPoint, angle: CGFloat, radius: CGFloat) -> CGPoint {
        CGPoint(x: target.x + cos(angle) * radius, y: target.y + sin(angle) * radius)
    }

    /// Only used for the first appearance and the landing after a tap.
    private func landing(near target: CGPoint, angle: CGFloat, radius: CGFloat, in area: CGRect) -> CGPoint {
        for degree in 0...180 {
            let step = CGFloat(degree) * .pi / 180
            for a in [angle + step, angle - step] {
                let candidate = around(target, angle: a, radius: radius)
                if area.contains(candidate) { return candidate }
            }
        }
        return target
    }

    private mutating func stop() {
        velocity = .zero
        chasing = false
        running = false
        runAge = 0
        drift = nil
        outsideBrake = nil
        recentRun.removeAll(keepingCapacity: true)
    }

    /// Compare the new line of sight with a short window of actual running velocities.
    /// This catches a sweeping bend even when each frame turns only a few degrees.
    private mutating func updateDrift(from here: CGPoint, to target: CGPoint, excess: CGFloat,
                                      pointerMoved: Bool, time: TimeInterval) {
        let dx = target.x - here.x, dy = target.y - here.y
        let length = max(0.001, hypot(dx, dy))
        let aim = CGPoint(x: dx / length, y: dy / length)
        if let active = drift {
            if excess <= 6 || active.aim.x * aim.x + active.aim.y * aim.y < -0.25 {
                drift = nil
                outsideBrake = nil
            } else {
                drift?.aim = aim
            }
            return
        }
        recentRun.removeAll { time - $0.time > 0.150001 }
        guard pointerMoved, excess > 55, let last = recentRun.last else { return }
        let reverse = cos(155 * CGFloat.pi / 180)
        func alignment(_ v: CGPoint) -> CGFloat {
            (v.x * aim.x + v.y * aim.y) / hypot(v.x, v.y)
        }
        // Going straight back along the path must turn immediately.
        if alignment(last.velocity) < reverse {
            outsideBrake = nil
            recentRun.removeAll(keepingCapacity: true)
            return
        }
        guard time >= nextDrift else { return }
        let corner = cos(35 * CGFloat.pi / 180)
        guard let prior = recentRun.first(where: {
            let dot = alignment($0.velocity)
            return dot <= corner && dot >= reverse
        }) else { return }
        let lateral = aim.x * prior.velocity.y - aim.y * prior.velocity.x
        drift = Drift(lateralSpeed: lateral, aim: aim)
        outsideBrake = (lateral > 0 ? .brake : .brakeRight, time + 1.2)
        nextDrift = time + 0.46
        recentRun.removeAll(keepingCapacity: true)
    }

    /// Advance the cat in screen space. Never project an existing position onto a ring
    /// around the mouse. The pointer can pass right through the cat without pushing it.
    private mutating func pursue(from here: CGPoint, to target: CGPoint, radius: CGFloat,
                                 area: CGRect, dt: CGFloat, reserve: CGFloat = 0) -> CGPoint {
        let dx = target.x - here.x, dy = target.y - here.y
        let separation = hypot(dx, dy)
        let excess = separation - radius
        guard excess > (chasing ? 0.5 : 4) else {
            stop()
            return here
        }
        chasing = true
        let desiredSpeed = min(topSpeed, 7.5 * excess, sqrt(2 * acceleration * excess))
        // Preserve only forward momentum. A reversal brakes before accelerating
        // in the new direction rather than overshooting or crossing the pointer.
        let ux = dx / separation, uy = dy / separation
        let forward = max(0, velocity.x * ux + velocity.y * uy)
        // The paws need a moment to regain forward traction after a hard turn.
        let traction = drift.map { 0.60 + 0.40 * smooth(($0.age - 0.08) / 0.09) } ?? 1
        let limit = acceleration * dt * traction
        let speed = forward + min(limit, max(-limit, desiredSpeed - forward))
        // Leave room for the slide even if a delayed timer tick straddles its start.
        var step = min(speed * dt, excess - reserve)
        var sideways = drift?.step(dt: dt) ?? 0
        if sideways != 0 {
            // Reserve forward motion even on a tight corner. Limit the combined
            // velocity and keep each step strictly closer to the current target.
            let speedLimit = min(topSpeed * dt, excess)
            let lateralLimit = min(0.95 * speedLimit, sqrt(step * (separation - 0.5 * step)))
            sideways = min(lateralLimit, max(-lateralLimit, sideways))
            step = min(step, sqrt(max(0, speedLimit * speedLimit - sideways * sideways)))
        }
        // Never snap across monitors. If we are outside the destination display,
        // let the cat travel into its safe area before constraining that axis.
        func constrainedStep(_ lateral: CGFloat) -> CGPoint {
            var p = CGPoint(x: here.x + ux * step - uy * lateral,
                            y: here.y + uy * step + ux * lateral)
            if (area.minX...area.maxX).contains(here.x) {
                p.x = min(area.maxX, max(area.minX, p.x))
            }
            if (area.minY...area.maxY).contains(here.y) {
                p.y = min(area.maxY, max(area.minY, p.y))
            }
            return p
        }
        var next = constrainedStep(sideways)
        // At an edge the clipped lateral component may point away from the target.
        if sideways != 0 && hypot(next.x - target.x, next.y - target.y) > separation {
            next = constrainedStep(0)
        }
        if dt > 0 { velocity = CGPoint(x: (next.x - here.x) / dt, y: (next.y - here.y) / dt) }
        return next
    }

    private mutating func gait(from here: CGPoint, to next: CGPoint, side: CGFloat,
                               excess: CGFloat, dt: CGFloat) -> Pose {
        // This is called only when the cat has moved. A distant target starts a
        // visible gallop during acceleration. An idle stroll always uses a walk.
        let travelled = hypot(next.x - here.x, next.y - here.y)
        let speed = travelled / max(0.0001, dt)
        let sustain = running && (speed >= 110 || runAge < Clip.run.duration)
        running = chasing && (excess >= 85 || speed >= 235 || sustain)
        let clip: Clip = running ? .run : .walk
        let length = side * (running ? 0.85 : 0.57)
        let firstCycle = running && runAge < Clip.run.duration
        let advance = min(max(travelled / length, firstCycle ? dt / Clip.run.duration : 0),
                          dt * (running ? 4.2 : 2.25))
        runAge = running ? runAge + dt : 0
        stride = (stride + advance).truncatingRemainder(dividingBy: 1)
        return Pose(clip: clip, heading: heading(from: here, to: next),
                    frame: Int(stride * CGFloat(clip.frameCount)))
    }

    /// Find the last point on the inward path that respects both the stopping
    /// distance and the display edge. At a corner one coordinate can hit the edge first.
    private func brakeFinish(from here: CGPoint, to target: CGPoint, radius: CGFloat, area: CGRect) -> CGPoint {
        var lo: CGFloat = 0, hi: CGFloat = 1
        var finish = here
        for _ in 0..<18 {
            let t = (lo + hi) / 2
            var sample = lerp(here, target, t)
            if (area.minX...area.maxX).contains(here.x) {
                sample.x = min(area.maxX, max(area.minX, sample.x))
            }
            if (area.minY...area.maxY).contains(here.y) {
                sample.y = min(area.maxY, max(area.minY, sample.y))
            }
            if hypot(target.x - sample.x, target.y - sample.y) >= radius {
                finish = sample
                lo = t
            } else {
                hi = t
            }
        }
        return finish
    }

    private mutating func slide(_ current: Brake, dt: CGFloat) -> (CGPoint, Pose) {
        var active = current
        let frame = Int(active.age / Clip.brake.duration * Double(Clip.brake.frameCount))
        active.age += dt
        let point = lerp(active.start, active.finish, active.progress(at: active.age))
        let normal = active.normal(from: point, for: active.clip)
        let ramp = active.age < Brake.peak ? active.age / Brake.peak :
            (Brake.centerTime - active.age) / (Brake.centerTime - Brake.peak)
        let offset = min(active.room(from: point, along: normal), active.amplitude * smooth(ramp))
        let position = CGPoint(x: point.x + normal.x * offset, y: point.y + normal.y * offset)
        brake = active.age < Clip.brake.duration ? active : nil
        return (position, Pose(clip: active.clip, heading: active.heading, frame: frame))
    }

    private mutating func wander(from here: CGPoint, near point: CGPoint, in area: CGRect,
                                 dt: CGFloat, time: TimeInterval, idleBegan: TimeInterval) -> CGPoint {
        // Only an occasional short stroll fits into the three seconds before sitting down.
        if nextStroll == nil {
            nextStroll = random() < 0.30 ? idleBegan + 0.90 + random() * 0.15 : .infinity
        }
        if let deadline = nextStroll, time >= deadline, stroll == nil {
            nextStroll = .infinity
            let r = hypot(here.x - point.x, here.y - point.y)
            guard r > 6 else { return here }
            let angle = atan2(here.y - point.y, here.x - point.x)
            for _ in 0..<24 {
                let turn = (2 * CGFloat(random()) - 1) * .pi * 0.35
                let duration = 1.05 + 1.35 * Double(abs(turn)) / .pi
                guard time + duration <= idleBegan + 2.95 else { return here }
                guard (1...16).allSatisfy({ index in
                    area.contains(around(point, angle: angle + turn * CGFloat(index) / 16, radius: r))
                }) else { continue }
                stroll = Stroll(target: point, radius: r, start: angle, turn: turn,
                                duration: duration)
                break
            }
            return here
        }
        guard var walk = stroll else { return here }
        walk.age += dt
        let t = smooth(walk.age / walk.duration)
        stroll = t < 1 ? walk : nil
        return around(walk.target, angle: walk.start + walk.turn * t, radius: walk.radius)
    }

    private func leap(from here: CGPoint, to point: CGPoint, action: Clip, side: CGFloat,
                      radius: CGFloat, area: CGRect) -> Pounce {
        let angle = atan2(here.y - point.y, here.x - point.x)
        let finish = landing(near: point, angle: angle, radius: radius, in: area)
        let facing = heading(from: finish, to: point)
        let tip = Self.tips[facing]
        let touch = CGPoint(x: point.x + (80 - tip.x) * side / 160,
                            y: point.y + (tip.y - 80) * side / 160)
        let travel = hypot(here.x - touch.x, here.y - touch.y)
        // A distant click starts with a normal chase, followed by a short leap.
        let runUp = hypot(here.x - point.x, here.y - point.y) > radius + 55
        let duration = max(action.duration / 3, 1.5 * travel / topSpeed, sqrt(6 * travel / acceleration))
        return Pounce(action: action, heading: facing, target: point, start: here,
                       touch: touch, finish: finish, runUp: runUp, duration: duration)
    }

    private mutating func animateLeap(_ jump: Pounce, dt: CGFloat) -> (CGPoint, Pose) {
        var active = jump
        active.age += dt
        let phase: CGFloat
        let next: CGPoint
        if active.age < active.duration {
            let progress = active.age / active.duration
            phase = progress / 3
            next = lerp(active.start, active.touch, smooth(progress))
        } else {
            phase = 1.0 / 3 + (active.age - active.duration) / active.action.duration
            next = lerp(active.touch, active.finish, smooth((phase - 0.48) / 0.48))
        }
        pounce = phase < 1 ? active : nil
        let frame = min(active.action.frameCount - 1, Int(phase * CGFloat(active.action.frameCount)))
        return (next, Pose(clip: active.action, heading: active.heading, frame: frame, clickTarget: active.target))
    }

    mutating func layout(_ input: Pose, at target: CGPoint, in screen: CGRect, side: CGFloat,
                         distance: FollowDistance = .medium, time: TimeInterval,
                         avoiding leader: CGPoint? = nil) -> (origin: CGPoint, pose: Pose) {
        let stopDistance = side * 0.487 + CGFloat(distance.rawValue)
        let radius = stopDistance + (leader == nil ? 0 : 0.73 * side)
        let margin = min(0.39 * side, 0.68 * stopDistance)
        let area = screen.insetBy(dx: margin, dy: margin)
        let here = center ?? landing(near: target, angle: initialAngle, radius: radius, in: area)
        let dt = min(0.05, max(0, time - (lastTime ?? time)))
        let pointerMoved = lastPointer.map { hypot($0.x - target.x, $0.y - target.y) >= 0.5 } ?? false
        stillTime = pointerMoved ? 0 : stillTime + dt
        lastPointer = target
        lastTime = time
        let excess = hypot(target.x - here.x, target.y - here.y) - radius
        let free = input.clip == .idle || input.clip == .sit || input.clip == .walk || input.clip == .run ||
            (input.clip == .wake && (chasing || excess > 4))
        let click = input.clickTarget != nil
        let newClick = click && (pounce == nil || input.clickBegan != previousClick || pounce?.target != target)
        if newClick {
            stop()
            pounce = leap(from: here, to: target, action: input.clip, side: side, radius: radius, area: area)
            previousClick = input.clickBegan
        } else if let jump = pounce, !click &&
                    (!free || hypot(target.x - jump.target.x, target.y - jump.target.y) > 5) {
            pounce = nil
        }

        let readyToSkid = running && runAge >= Clip.run.duration && previousRunHeading != nil &&
            stillTime >= 0.05 && free && pounce == nil
        if pointerMoved || !free || pounce != nil {
            brake = nil
        } else if brake == nil, readyToSkid, let facing = previousRunHeading, excess > 6, excess <= 60 {
            let finish = brakeFinish(from: here, to: target, radius: radius, area: area)
            let clip: Clip
            if let preferred = outsideBrake, time <= preferred.until {
                clip = preferred.clip
            } else {
                clip = random() < 0.5 ? .brake : .brakeRight
            }
            brake = Brake(start: here, finish: finish, target: target, area: area, heading: facing,
                          entrySpeed: hypot(velocity.x, velocity.y), amplitude: 0.18 * side, clip: clip)
            brake?.chooseClearSide()
            stop()
        }

        var next = here
        var visible = input
        if let active = brake {
            (next, visible) = slide(active, dt: dt)
        } else if let jump = pounce {
            if jump.runUp && hypot(jump.target.x - here.x, jump.target.y - here.y) > radius + 55 {
                next = pursue(from: here, to: jump.target, radius: radius, area: area, dt: newClick ? 0 : dt)
                if next != here {
                    visible = gait(from: here, to: next, side: side, excess: excess, dt: dt)
                } else {
                    visible = Pose(clip: .idle, heading: heading(from: here, to: jump.target), frame: 0)
                }
            } else {
                // Recompute the takeoff position after the run-up so no frame
                // can send the cat back to the original starting point.
                if jump.runUp { stop() }
                let launch = jump.runUp
                    ? leap(from: here, to: jump.target, action: jump.action, side: side, radius: radius, area: area)
                    : jump
                (next, visible) = animateLeap(launch, dt: newClick ? 0 : dt)
            }
        } else if free || input.clip == .stretch {
            if free {
                updateDrift(from: here, to: target, excess: excess, pointerMoved: pointerMoved, time: time)
            } else {
                drift = nil
                outsideBrake = nil
            }
            next = pursue(from: here, to: target, radius: radius, area: area, dt: dt,
                          reserve: readyToSkid && excess > 60 ? 50 : 0)
            if !chasing && !pointerMoved && input.clip == .idle {
                next = wander(from: here, near: target, in: area, dt: dt, time: time,
                              idleBegan: input.idleBegan ?? time)
            }
            if free && hypot(next.x - here.x, next.y - here.y) > 0.0001 {
                visible = gait(from: here, to: next, side: side, excess: excess, dt: dt)
                if var active = drift, running {
                    let frame = Int(active.age / active.clip.duration * Double(active.clip.frameCount))
                    visible = Pose(clip: active.clip, heading: heading(from: here, to: target), frame: frame)
                    active.age += dt
                    drift = active.age + 1e-9 < active.clip.duration ? active : nil
                } else {
                    drift = nil
                }
            } else if free {
                let rest = input.clip == .sit ? Clip.sit : .idle
                visible = Pose(clip: rest, heading: heading(from: here, to: target), frame: input.frame % rest.frameCount)
            }
        } else {
            stop()
            if input.clip.isScrolling {
                visible = Pose(clip: input.clip, heading: here.x < target.x ? 1 : 3, frame: input.frame)
            }
        }
        if let leader, hypot(next.x - leader.x, next.y - leader.y) < 0.68 * side {
            let station = CatPair.clearSpot(near: next, avoiding: leader, pointer: target, area: area, side: side)
            let length = hypot(station.x - here.x, station.y - here.y)
            let fraction = center == nil ? 1 : min(1, topSpeed * dt / max(0.001, length))
            next = lerp(here, station, fraction)
        }
        if visible.clip.seated || visible.clip == .lie || visible.clip == .sleep || visible.clip == .wake {
            // All rest poses share the same three-quarter angle, turned toward the pointer.
            visible = Pose(clip: visible.clip, heading: next.x < target.x ? 1 : 3, frame: visible.frame)
        }
        if chasing || input.clip != .idle || pointerMoved || pounce != nil {
            stroll = nil
            nextStroll = nil
        }
        let sprint = free && pounce == nil && (visible.clip == .run || visible.clip.isDrifting)
        previousRunHeading = sprint ? visible.heading : nil
        if sprint && visible.clip == .run && hypot(velocity.x, velocity.y) >= 340 {
            recentRun.append((time, velocity))
        } else {
            recentRun.removeAll(keepingCapacity: true)
        }
        center = next
        return (CGPoint(x: next.x - side / 2, y: next.y - side / 2), visible)
    }
}
