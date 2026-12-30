import Foundation
import CoreGraphics

enum CompanionCat: String, CaseIterable {
    case off, black, orange

    init(preference: String?) {
        self = Self(rawValue: preference ?? "") ?? .off
    }

    var title: String {
        switch self {
        case .off: "关闭"
        case .black: "第二只黑猫"
        case .orange: "第二只橘猫"
        }
    }

    func appearance(beside first: CatAppearance) -> CatAppearance? {
        guard first.shape.voice == .cat, let coat = Coat(rawValue: rawValue) else { return nil }
        return CatAppearance(coat: coat, shape: first.shape)
    }
}

typealias CatFrame = (origin: CGPoint, pose: Pose)
typealias PairFrames = (first: CatFrame, second: CatFrame?)

/// The cats own separate positions and animation clocks. Only the first one
/// receives button events. Greeting frames never go through the input path.
struct CatPair {
    static let tailDelay = 1.13
    private let random: () -> Double
    private var first: Placement
    private var second = Placement(initialStride: 0.43)
    private var observer: CatMotion
    private var greeting: CatGreeting?
    private var nextGreeting: TimeInterval = .infinity
    private var greetingBag = CatGreeting.Kind.allCases
    private var lastGreeting: CatGreeting.Kind?
    private var lastPointer: CGPoint?
    private(set) var secondSleeping = true
    var isGreeting: Bool { greeting != nil }

    init(first: Placement = Placement(), random: @escaping () -> Double = { Double.random(in: 0..<1) }) {
        self.first = first
        self.random = random
        observer = CatMotion(companion: true, random: random)
    }

    var needsFastUpdates: Bool {
        first.needsFastUpdates || greeting != nil || (lastPointer != nil && (second.needsFastUpdates || observer.needsFastUpdates))
    }

    mutating func disableCompanion() {
        greeting = nil
        lastPointer = nil
        nextGreeting = .infinity
        secondSleeping = true
    }

    private mutating func drawGreeting() -> CatGreeting.Kind {
        if greetingBag.isEmpty { greetingBag = CatGreeting.Kind.allCases }
        let available = greetingBag.indices.filter { greetingBag[$0] != lastGreeting }
        let index = lastGreeting == nil ? 0 : min(available.count - 1, Int(random() * Double(available.count)))
        // Consume on entry. A click that cuts a greeting short must not restart it.
        let kind = greetingBag.remove(at: available[index])
        lastGreeting = kind
        return kind
    }

    /// Find room around the leader on the same display, including at corners.
    static func clearSpot(near point: CGPoint, avoiding leader: CGPoint, pointer: CGPoint,
                          area: CGRect, side: CGFloat) -> CGPoint {
        let start = atan2(point.y - leader.y, point.x - leader.x)
        let gap = side * 0.71
        var fallback: CGPoint?
        for step in 0...18 {
            let delta = CGFloat(step) * .pi / 18
            for angle in [start + delta, start - delta] {
                let p = CGPoint(x: leader.x + cos(angle) * gap, y: leader.y + sin(angle) * gap)
                guard area.contains(p) else { continue }
                if hypot(p.x - pointer.x, p.y - pointer.y) >= side * 0.50 { return p }
                if fallback == nil { fallback = p }
            }
        }
        return fallback ?? point
    }

    mutating func layout(_ input: Pose, pointer: CGPoint, buttons: Int, screen: CGRect,
                         side: CGFloat, shape: CatShape, distance: FollowDistance,
                         enabled: Bool, time: TimeInterval) -> PairFrames {
        let hit = input.clickTarget ?? pointer
        guard enabled, shape.voice == .cat else {
            if lastPointer != nil { disableCompanion() }
            return (first.layout(input, at: hit, in: screen, side: side, distance: distance, time: time), nil)
        }
        let moved = lastPointer.map { hypot($0.x - pointer.x, $0.y - pointer.y) >= 0.5 } ?? true
        let gesture = buttons != 0 || input.clickTarget != nil || input.clip.isScrolling ||
            [.stretch, .fall, .purr, .meow, .load].contains(input.clip)
        let starting = lastPointer == nil
        lastPointer = pointer
        if starting { observer = CatMotion(companion: true, random: random) }
        if gesture { observer.observeActivity(time: time) }
        let watch = observer.sample(pointer, buttons: 0, time: time, pauseRest: isGreeting)
        secondSleeping = watch.clip == .sleep
        let restClips: [Clip] = [.sleep, .lie, .wake]
        let resting = restClips.contains(input.clip) || restClips.contains(watch.clip)
        let resized = greeting.map { $0.screen != screen || $0.side != side || $0.shape != shape } ?? false
        if moved || gesture || resting || resized {
            greeting = nil
            nextGreeting = time + 2
        }

        let half = side / 2
        guard let active = greeting else {
            let lead = first.layout(input, at: hit, in: screen, side: side, distance: distance, time: time)
            let leader = CGPoint(x: lead.origin.x + half, y: lead.origin.y + half)
            if starting {
                let bearing = atan2(leader.y - pointer.y, leader.x - pointer.x)
                let angle = bearing + (random() < 0.5 ? 1 : -1) * .pi / 3
                second = Placement(initialAngle: angle, initialStride: 0.43, random: random)
            }
            let follower = second.layout(watch, at: pointer, in: screen, side: side,
                                         distance: distance, time: time, avoiding: leader)
            if time >= nextGreeting, !first.needsFastUpdates, !second.needsFastUpdates {
                let companion = CGPoint(x: follower.origin.x + half, y: follower.origin.y + half)
                let kind = drawGreeting()
                greeting = CatGreeting(first: leader, second: companion, pointer: pointer, screen: screen,
                                       side: side, shape: shape, kind: kind, start: time)
            }
            return (lead, follower)
        }
        let pair = active.frames(at: time)
        first.placeForGreeting(at: CGPoint(x: pair.0.origin.x + half, y: pair.0.origin.y + half), time: time)
        second.placeForGreeting(at: CGPoint(x: pair.1.origin.x + half, y: pair.1.origin.y + half), time: time)
        if time >= active.end {
            greeting = nil
            nextGreeting = time + 4 + random() * 3
        }
        return pair
    }
}

private struct CatGreeting {
    enum Kind: CaseIterable {
        case nuzzle, chase, roll, chat, highFive
    }
    let screen: CGRect
    let side: CGFloat
    let shape: CatShape
    let start: TimeInterval
    let kind: Kind
    let firstIsLeft: Bool
    let left: CGPoint
    let right: CGPoint
    let pointer: CGPoint
    let middle: CGPoint
    let area: CGRect

    private let approach = 0.7
    private let retreat = 0.42
    private var contact: TimeInterval {
        switch kind {
        case .nuzzle: 1
        case .highFive: 0.62
        case .chase: 1.44
        case .roll: 0.30 + Clip.roll.duration + 0.10
        case .chat: 0.95 + Clip.meow.duration + 0.05
        }
    }
    private var spacing: CGFloat {
        switch kind {
        case .nuzzle: shape == .slim ? 0.630 : 0.680
        case .highFive: 0.79
        case .chase: 0.92
        case .roll: 0.91
        case .chat: 1.00
        }
    }
    var end: TimeInterval { start + approach + contact + retreat }

    init(first: CGPoint, second: CGPoint, pointer: CGPoint, screen: CGRect, side: CGFloat,
         shape: CatShape, kind: Kind, start: TimeInterval) {
        self.screen = screen
        self.side = side
        self.shape = shape
        self.kind = kind
        self.start = start
        self.pointer = pointer
        firstIsLeft = first.x <= second.x
        left = firstIsLeft ? first : second
        right = firstIsLeft ? second : first
        area = screen.insetBy(dx: 0.39 * side, dy: 0.39 * side)
        let span = (kind == .chat ? 0.50 : 0.46) * side
        let x = min(area.maxX - span, max(area.minX + span, pointer.x))
        let arc = kind == .chase ? 0.40 * side : 0
        let above = pointer.y + 0.70 * side + arc
        let below = pointer.y - 0.70 * side - arc
        let preferAbove = (first.y + second.y) / 2 >= pointer.y
        let up = (preferAbove && above + arc <= area.maxY) || below - arc < area.minY
        middle = CGPoint(x: x, y: min(area.maxY - arc, max(area.minY + arc, up ? above : below)))
    }

    private func ease(_ t: Double) -> Double {
        let x = max(0, min(1, t))
        return x * x * (3 - 2 * x)
    }

    // If a direct approach would cross the pointer, walk around it instead.
    private func route(from a: CGPoint, to b: CGPoint, fraction: CGFloat) -> CGPoint {
        if fraction >= 1 { return b }
        let dx = b.x - a.x, dy = b.y - a.y
        let projection = ((pointer.x - a.x) * dx + (pointer.y - a.y) * dy) / max(0.001, dx * dx + dy * dy)
        let nearest = min(1, max(0, projection))
        if hypot(a.x + nearest * dx - pointer.x, a.y + nearest * dy - pointer.y) >= side * 0.48 {
            return CGPoint(x: a.x + fraction * dx, y: a.y + fraction * dy)
        }
        let start = atan2(a.y - pointer.y, a.x - pointer.x)
        let turn = atan2(b.y - pointer.y, b.x - pointer.x) - start
        let angle = start + fraction * atan2(sin(turn), cos(turn))
        let r0 = hypot(a.x - pointer.x, a.y - pointer.y)
        let radius = r0 + fraction * (hypot(b.x - pointer.x, b.y - pointer.y) - r0)
        return CGPoint(x: min(area.maxX, max(area.minX, pointer.x + radius * cos(angle))),
                       y: min(area.maxY, max(area.minY, pointer.y + radius * sin(angle))))
    }

    private func heading(_ dx: CGFloat, _ dy: CGFloat) -> Int {
        (Int((atan2(-dy, dx) * 4 / .pi).rounded()) + 8) % 8
    }

    func frames(at time: TimeInterval) -> (CatFrame, CatFrame) {
        let elapsed = max(0, time - start)
        let local = elapsed - approach
        let nose = shape == .slim ? 0.630 : 0.680
        let gap = side * (spacing + (0.92 - spacing) * ease((local - contact) / retreat))
        func frame(leftHand: Bool) -> CatFrame {
            var direction = leftHand ? 0 : 4
            let sign = leftHand ? -1.0 : 1.0
            let initial = leftHand ? left : right
            let dest = CGPoint(x: middle.x + sign * gap / 2, y: middle.y)
            var center = route(from: initial, to: dest, fraction: ease(elapsed / approach))
            let delay: TimeInterval = kind == .chat ? 0.95 : kind == .roll ? 0.30 : 0.06
            let turnTime = local - (leftHand ? 0 : delay)
            let turnClip: Clip = kind == .chat ? .meow : .roll
            let crossing = (local - 0.08) / 0.94
            let pose: Pose
            if local < 0 {
                let travel = hypot(center.x - initial.x, center.y - initial.y)
                let phase = Int(travel * 16 / (0.57 * side)) + (leftHand ? 0 : 7)
                if kind == .chase {
                    let ahead = route(from: initial, to: dest, fraction: ease((elapsed + 0.01) / approach))
                    direction = heading(ahead.x - center.x, ahead.y - center.y)
                }
                pose = Pose(clip: .walk, heading: direction, frame: phase % 16)
            } else if kind == .chase && crossing >= 0 && crossing < 1 {
                // Opposite points on the same ellipse. Keep identities attached
                // to their paths and use its tangent for the running direction.
                let angle = CGFloat.pi * ease(crossing)
                let ax = sign * 0.46 * side, ay = -sign * 0.40 * side
                center = CGPoint(x: middle.x + ax * cos(angle), y: middle.y + ay * sin(angle))
                let face = heading(-ax * sin(angle), ay * cos(angle))
                let clip: Clip = (0.13...0.87).contains(crossing) ? .run : .walk
                let steps = angle * 0.43 / (clip == .run ? 0.85 : 0.57) + (leftHand ? 0 : 0.43)
                let frame = Int(steps * Double(clip.frameCount)) % clip.frameCount
                pose = Pose(clip: clip, heading: face, frame: frame)
            } else if (kind == .roll || kind == .chat) && turnTime >= 0 && turnTime < turnClip.duration {
                // Visual reactions only. No duplicate sound or synthetic button event.
                let index = Int(turnTime / turnClip.duration * Double(turnClip.frameCount))
                pose = Pose(clip: turnClip, heading: direction, frame: index)
            } else if kind == .highFive && turnTime >= 0 && turnTime < Clip.left.duration {
                let clip: Clip = leftHand ? .left : .right
                // Briefly hold the first paw at full extension for the partner's
                // delayed contact, then finish the same half-second gesture.
                var progress = turnTime / clip.duration
                if leftHand && progress > 0.48 {
                    progress = 0.48 + max(0, progress - 0.60) * 1.3
                }
                let index = min(clip.frameCount - 1, Int(progress * Double(clip.frameCount)))
                pose = Pose(clip: clip, heading: direction, frame: index)
            } else {
                if kind == .chase && crossing >= 1 {
                    center.x = middle.x - sign * gap / 2
                    direction = leftHand ? 4 : 0
                } else if kind == .nuzzle && local < contact {
                    center.y += sign * 0.012 * side * sin(2 * .pi * local / contact)
                }
                pose = Pose(clip: .idle, heading: direction, frame: (Int(local * 8) + (leftHand ? 0 : 6)) % 16)
            }
            return (CGPoint(x: center.x - side / 2, y: center.y - side / 2), pose)
        }
        var l = frame(leftHand: true), r = frame(leftHand: false)
        if local < 0 {
            // The paths can converge at a display edge. Keep the left cat on its
            // own side and spread the two paths as they reach the same height.
            let dy = l.origin.y - r.origin.y
            let clearance = side * nose
            let width = sqrt(max(0, clearance * clearance - dy * dy))
            if r.origin.x - l.origin.x < width {
                let midpoint = (l.origin.x + r.origin.x + side) / 2
                let x = min(area.maxX - width / 2, max(area.minX + width / 2, midpoint))
                l.origin.x = x - (side + width) / 2
                r.origin.x = x - (side - width) / 2
            }
        }
        return firstIsLeft ? (l, r) : (r, l)
    }
}
