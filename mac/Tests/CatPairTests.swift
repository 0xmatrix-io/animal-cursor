import Foundation
import Testing
@testable import AnimalCursor

private struct TwoCats {
    var motion = CatMotion(random: { 0.99 })
    var pair: CatPair
    var screen = CGRect(x: 0, y: 0, width: 1800, height: 1050)
    var side: CGFloat = 82
    var shape: CatShape = .round
    var point = CGPoint(x: 720, y: 470)
    var enabled = true
    var distance: FollowDistance = .medium

    init(angle: CGFloat = .pi, random: @escaping () -> Double = { 0.99 }) {
        pair = CatPair(first: Placement(initialAngle: angle, random: random), random: random)
    }

    @discardableResult
    mutating func update(_ tick: Int, buttons: Int = 0) -> PairFrames {
        let time = Double(tick) / 60
        let input = motion.sample(point, buttons: buttons, time: time, pauseRest: pair.isGreeting)
        return pair.layout(input, pointer: point, buttons: buttons, screen: screen, side: side,
                           shape: shape, distance: distance, enabled: enabled, time: time)
    }

    func center(_ frame: CatFrame) -> CGPoint {
        CGPoint(x: frame.origin.x + side / 2, y: frame.origin.y + side / 2)
    }
}

private func gap(_ a: CGPoint, _ b: CGPoint) -> CGFloat { hypot(a.x - b.x, a.y - b.y) }

@Test func pairChoiceIsIndependentOfMainCoatAndSurvivesDogMode() {
    #expect(CompanionCat(preference: nil) == .off)
    #expect(CompanionCat(preference: "invalid") == .off)
    #expect(CompanionCat.allCases.map(\.title) == ["关闭", "第二只黑猫", "第二只橘猫"])
    for choice in CompanionCat.allCases {
        #expect(CompanionCat(preference: choice.rawValue) == choice)
        for look in CatAppearance.allCases {
            let second = choice.appearance(beside: look)
            if choice == .off || look.shape.voice == .dog {
                #expect(second == nil)
            } else {
                #expect(second?.shape == look.shape && second?.coat.rawValue == choice.rawValue)
            }
            let source = #"<html data-companion-cat="off" data-shape="round"><body data-companion-cat="off"></body></html>"#
            let html = look.playgroundHTML(source, soundEnabled: true, companionCat: choice)
            #expect(html.hasPrefix(#"<html data-companion-cat="\#(choice.rawValue)" data-native="true""#))
            #expect(html.hasSuffix(#"<body data-companion-cat="off"></body></html>"#))
        }
    }
    var cats = TwoCats()
    #expect(cats.update(0).second != nil)
    cats.shape = .golden
    #expect(cats.update(1).second == nil)
    cats.shape = .slim
    #expect(cats.update(2).second != nil)
    cats.enabled = false
    #expect(cats.update(3).second == nil)
}

@Test(arguments: [CatShape.round, .slim], [0.0, Double.pi])
func catsNuzzleThenHighFiveFacingEachOther(shape: CatShape, angle: Double) throws {
    var cats = TwoCats(angle: angle)
    cats.shape = shape
    let first = cats.update(0)
    let aIsLeft = first.first.origin.x < (try #require(first.second)).origin.x
    var noseTicks = 0, simultaneousHits = 0
    var firstPaw: Int?, secondPaw: Int?
    var finalGap: CGFloat = 0
    for tick in 1...850 {
        let result = cats.update(tick)
        let a = result.first, b = try #require(result.second)
        let l = aIsLeft ? a : b
        let r = aIsLeft ? b : a
        let spacing = (r.origin.x - l.origin.x) / cats.side
        if (163...221).contains(tick) {
            #expect(l.pose.heading == 0 && r.pose.heading == 4)
            #expect(l.pose.clip == .idle && r.pose.clip == .idle)
            #expect(abs(spacing - (shape == .round ? 0.680 : 0.630)) < 0.0001)
            #expect(gap(cats.center(l), cats.point) > 0.6 * cats.side)
            #expect(gap(cats.center(r), cats.point) > 0.6 * cats.side)
            noseTicks += 1
        }
        if tick == 248 { finalGap = spacing }
        if l.pose.clip == .left && firstPaw == nil { firstPaw = tick }
        if r.pose.clip == .right && secondPaw == nil { secondPaw = tick }
        if l.pose.clip == .left && r.pose.clip == .right {
            #expect(l.pose.heading == 0 && r.pose.heading == 4)
            #expect(abs(spacing - 0.79) < 0.0001)
            #expect(l.pose.clickTarget == nil && r.pose.clickTarget == nil)
            if (4...5).contains(l.pose.frame) && (4...5).contains(r.pose.frame) { simultaneousHits += 1 }
        }
        #expect(a.pose.clip != .meow && b.pose.clip != .meow)
    }
    #expect(noseTicks == 59 && abs(finalGap - 0.92) < 0.001)
    let left = try #require(firstPaw), right = try #require(secondPaw)
    #expect((3...5).contains(right - left))
    #expect(simultaneousHits >= 3)
}

@Test(arguments: [0, 1, 2])
func inputsImmediatelyInterruptGreetingWithoutTeleporting(action: Int) throws {
    var cats = TwoCats()
    for tick in 0...210 { cats.update(tick) }
    let prior = cats.update(211)
    if action == 0 { cats.point.x += 430 }
    if action == 1 { cats.motion.scroll(time: 212.0 / 60, deltaY: 1) }
    let next = cats.update(212, buttons: action == 2 ? 1 : 0)
    let b = try #require(next.second)
    let former = try #require(prior.second)
    #expect(gap(prior.first.origin, next.first.origin) < 19.17)
    #expect(gap(former.origin, b.origin) < 19.17)
    #expect(next.first.pose.clip == [Clip.run, .scrollUp, .left][action])
    #expect(b.pose.clickTarget == nil)
    if action == 2 {
        let tips = [(140,118), (138,132), (80,137), (22,132), (20,118), (22,28), (47,22), (138,28)]
        var hit = false
        for tick in 213...253 {
            let result = cats.update(tick)
            let main = result.first
            let second = try #require(result.second)
            #expect(second.pose.clickTarget == nil && second.pose.clip != .left)
            if main.pose.clip == .left && main.pose.frame == 4 {
                let tip = tips[main.pose.heading]
                let x = cats.center(main).x + Double(tip.0 - 80) * cats.side / 160
                let y = cats.center(main).y + Double(80 - tip.1) * cats.side / 160
                if hypot(x - cats.point.x, y - cats.point.y) < 0.001 { hit = true }
            }
        }
        #expect(hit)
    }
}

@Test(arguments: CatSize.allCases, FollowDistance.allCases)
func independentPursuitKeepsCatsApartAcrossDisplays(size: CatSize, distance: FollowDistance) throws {
    var cats = TwoCats()
    cats.side = CGFloat(size.rawValue)
    cats.distance = distance
    var bothRun = 0, distinctFrames = 0
    for tick in 0...150 {
        if tick == 1 { cats.point.x += 850 }
        let pair = cats.update(tick)
        let other = try #require(pair.second)
        if pair.first.pose.clip == .run && other.pose.clip == .run {
            bothRun += 1
            if pair.first.pose.frame != other.pose.frame { distinctFrames += 1 }
        }
        #expect(gap(pair.first.origin, other.origin) >= 0.65 * cats.side)
    }
    #expect(bothRun > 20 && distinctFrames > 20)
    cats.screen = CGRect(x: -1160, y: -240, width: 1160, height: 860)
    cats.point = CGPoint(x: -1159, y: -239)
    for tick in 151...400 {
        let result = cats.update(tick)
        if tick < 345 { continue }
        let other = try #require(result.second)
        #expect(cats.screen.contains(cats.center(result.first)) && cats.screen.contains(cats.center(other)))
        #expect(gap(result.first.origin, other.origin) >= 0.58 * cats.side)
    }
}

@Test func companionTailAndIdleAreOutOfPhaseAndLeaveSleepAlone() throws {
    let front = Pose(clip: .idle, heading: 2, frame: 0)
    let look = CatAppearance()
    #expect(SpriteTile(front, look: look, time: 7).row != SpriteTile(front, look: look, time: 7 + CatPair.tailDelay).row)
    var observer = CatMotion(companion: true, random: { 0 })
    let initial = observer.sample(.zero, buttons: 0, time: 0)
    #expect(initial.frame != 0)
    #expect(observer.sample(.zero, buttons: 0, time: 3.1).clip == .idle)
    #expect(observer.sample(.zero, buttons: 0, time: 3.8).clip == .sit)
    var cats = TwoCats()
    var sleeping = 0
    for tick in 0...3900 {
        let result = cats.update(tick)
        if result.first.pose.clip == .sleep || result.second?.pose.clip == .sleep {
            #expect(!cats.pair.isGreeting)
            if result.first.pose.clip == .sleep && result.second?.pose.clip == .sleep {
                sleeping += 1
                #expect(!cats.pair.needsFastUpdates)
            }
        }
    }
    #expect(sleeping >= 12 * 60)
}

@Test func approachAtEdgesPreservesOrderAndClearance() throws {
    var smallestGap = 1000.0
    var smallestPointer = 1000.0
    var maxStep = 0.0
    var minX = 1000.0
    for x in [1.0, 45, 720, 1799] {
        for y in [1.0, 35, 470, 1049] {
            for sector in 0..<24 {
                var cats = TwoCats(angle: .pi * Double(sector) / 12)
                cats.point = CGPoint(x: x, y: y)
                let start = cats.update(0)
                var left = cats.center(start.first), right = cats.center(try #require(start.second))
                let firstOnLeft = left.x <= right.x
                if !firstOnLeft { swap(&left, &right) }
                for tick in 120...248 {
                    let result = cats.update(tick)
                    var a = cats.center(result.first), b = cats.center(try #require(result.second))
                    if !firstOnLeft { swap(&a, &b) }
                    maxStep = max(maxStep, gap(a, left), gap(b, right))
                    minX = min(minX, b.x - a.x)
                    smallestGap = min(smallestGap, gap(a, b))
                    smallestPointer = min(smallestPointer, gap(a, cats.point), gap(b, cats.point))
                    left = a
                    right = b
                }
            }
        }
    }
    #expect(minX >= -0.001)
    #expect(smallestGap > 55.7)
    #expect(smallestPointer > 36)
    #expect(maxStep <= 19.17)
}

@Test func greetingPausesBothRestClocksBeforeSitting() {
    var cats = TwoCats()
    var firstSit: Int?, secondSit: Int?
    for tick in 0...430 {
        let result = cats.update(tick)
        if firstSit == nil && result.first.pose.clip == .sit {
            firstSit = tick
            #expect(result.first.pose.frame == 0)
        }
        if secondSit == nil && result.second?.pose.clip == .sit {
            secondSit = tick
            #expect(result.second?.pose.frame == 0)
        }
    }
    #expect((306...311).contains(firstSit ?? -1))
    #expect((349...354).contains(secondSit ?? -1))
}

private struct Meeting {
    let start: Int
    var frames: [(CatFrame, CatFrame)] = []
    var action: Clip {
        for (first, second) in frames {
            for clip in [first.pose.clip, second.pose.clip] {
                if clip == .roll || clip == .meow || clip == .run { return clip }
                if clip == .left || clip == .right { return .both }
            }
        }
        return .idle
    }
}

private func meetings(_ cats: inout TwoCats, ticks: Int) throws -> [Meeting] {
    var list = [Meeting]()
    var previous = false
    for tick in 0...ticks {
        let result = cats.update(tick)
        if cats.pair.isGreeting {
            if !previous { list.append(Meeting(start: tick)) }
            let other = try #require(result.second)
            list[list.count - 1].frames.append((result.first, other))
        }
        previous = cats.pair.isGreeting
    }
    return list
}

@Test func randomizedBagCoversAllFiveBeforeRepeatingAndPausesForSleep() throws {
    var cats = TwoCats()
    let list = try meetings(&cats, ticks: 120 * 60)
    #expect(list.count >= 10)
    #expect(list.first?.start == 120)
    #expect(list.first?.action == .idle)
    let expected: Set<Clip> = [.idle, .both, .run, .roll, .meow]
    for offset in stride(from: 0, to: list.count - 4, by: 5) {
        #expect(Set(list[offset..<(offset+5)].map(\.action)) == expected)
    }
    for (a, b) in zip(list, list.dropFirst()) {
        #expect(a.action != b.action)
        let pause = Double(b.start - a.start - a.frames.count) / 60
        #expect((4...7.03).contains(pause) || pause > 12)
    }
}

@Test(arguments: [-1.0, 1.0])
func chaseSwapsSidesWithoutSwappingIdentitiesOrCrossingCursor(sign: Double) throws {
    var cats = TwoCats(angle: sign > 0 ? .pi : 0)
    let list = try meetings(&cats, ticks: 2650)
    let chase = try #require(list.first { $0.action == .run })
    let firstOnLeft = chase.frames[0].0.origin.x <= chase.frames[0].1.origin.x
    let frames = chase.frames.map { firstOnLeft ? $0 : ($0.1, $0.0) }
    #expect(frames[43].0.origin.x < frames[43].1.origin.x)
    let last = try #require(frames.last)
    #expect(last.0.origin.x > last.1.origin.x)
    #expect(last.0.pose.heading == 4 && last.1.pose.heading == 0)
    let middle = frames[75]
    #expect(middle.0.pose.heading == 0 && middle.1.pose.heading == 4)
    #expect(middle.0.origin.y > middle.1.origin.y + 0.77 * cats.side)
    for tick in 47...103 {
        let (a, b) = frames[tick]
        #expect(gap(a.origin, b.origin) >= 0.79 * cats.side)
        #expect(gap(cats.center(a), cats.point) > 0.66 * cats.side)
        #expect(gap(cats.center(b), cats.point) > 0.66 * cats.side)
        for (cat, prior) in [(a, frames[tick-1].0), (b, frames[tick-1].1)] {
            let x = cat.origin.x - prior.origin.x, y = cat.origin.y - prior.origin.y
            let theta = -Double(cat.pose.heading) * .pi / 4
            #expect(hypot(x, y) < 6)
            #expect(x * cos(theta) + y * sin(theta) > 0.85 * hypot(x, y))
        }
    }
}

@Test func rollingAndChattingAreStaggeredAndOnlyAnimate() throws {
    var cats = TwoCats()
    let list = try meetings(&cats, ticks: 2500)
    for (action, delay, separation) in [(Clip.roll, 18, 0.91), (.meow, 57, 1.00)] {
        let pair = try #require(list.first { $0.action == action })
        let first = try #require(pair.frames.firstIndex { $0.0.pose.clip == action })
        let second = try #require(pair.frames.firstIndex { $0.1.pose.clip == action })
        #expect(abs(abs(first - second) - delay) <= 1)
        for (a, b) in pair.frames where a.pose.clip == action || b.pose.clip == action {
            #expect(a.pose.clickTarget == nil && b.pose.clickTarget == nil)
            #expect(abs(gap(a.origin, b.origin) / cats.side - separation) < 0.001)
            #expect(a.pose.heading == (a.origin.x < b.origin.x ? 0 : 4))
            #expect(b.pose.heading == (a.origin.x < b.origin.x ? 4 : 0))
        }
        #expect(pair.frames.contains { $0.0.pose.clip == action && $0.0.pose.frame == action.frameCount - 1 })
        #expect(pair.frames.contains { $0.1.pose.clip == action && $0.1.pose.frame == action.frameCount - 1 })
    }
}

@Test func interruptedMeetingsDoNotRestartAtNuzzle() throws {
    var cats = TwoCats()
    for tick in 0...179 { cats.update(tick) }
    #expect(cats.pair.isGreeting)
    cats.update(180, buttons: 1)
    #expect(!cats.pair.isGreeting)
    var sawPaw = false
    for tick in 181...410 {
        let frame = cats.update(tick)
        if cats.pair.isGreeting && (frame.first.pose.clip == .left || frame.second?.pose.clip == .left) {
            sawPaw = true
        }
    }
    #expect(sawPaw)
}

@Test(arguments: [CGPoint(x: 1, y: 1), CGPoint(x: 1799, y: 1049)])
func interruptingTheChaseInACornerPreservesSeparation(point: CGPoint) throws {
    var cats = TwoCats(random: { 0.20 })
    cats.side = 114
    cats.point = point
    var greeted = false, count = 0, firstTick = 0
    for tick in 0...920 {
        let pair = cats.update(tick)
        let other = try #require(pair.second)
        if !greeted && cats.pair.isGreeting { count += 1; firstTick = tick }
        greeted = cats.pair.isGreeting
        if count == 2 && tick - firstTick == 75 {
            #expect(pair.first.pose.clip == .run && other.pose.clip == .run)
            #expect(cats.screen.contains(cats.center(pair.first)) && cats.screen.contains(cats.center(other)))
            #expect(gap(cats.center(pair.first), point) > 0.64 * cats.side)
            #expect(gap(cats.center(other), point) > 0.64 * cats.side)
            cats.point = CGPoint(x: 900, y: 450)
            let next = cats.update(tick + 1)
            let nextOther = try #require(next.second)
            #expect(!cats.pair.isGreeting)
            #expect(gap(next.first.origin, pair.first.origin) < 2)
            #expect(gap(nextOther.origin, other.origin) < 2)
            #expect(gap(next.first.origin, nextOther.origin) >= 0.74 * cats.side)
            return
        }
    }
    Issue.record("Expected a chase after the first nuzzle")
}
