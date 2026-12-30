import Testing
import CoreGraphics
@testable import AnimalCursor

@Test func timedRestCycleSitsPerformsSleepsAndWakesSilently() {
    var firstDraw = true
    var cat = CatMotion(random: {
        if firstDraw { firstDraw = false; return 0.99 }
        return 0
    })
    func at(_ time: Double) -> Pose { cat.sample(.zero, buttons: 0, time: time) }
    #expect(at(0).clip == .idle)
    #expect(at(2.99).clip == .idle)
    #expect(at(3).clip == .sit)
    #expect(at(4.79).frame >= 8)
    #expect(at(4.8).clip == .groom)
    for (start, action) in [(4.8, Clip.groom), (9.4, .scratch), (13.2, .watch),
                            (18.2, .knead), (22.8, .yawn)] {
        let first = at(start + 0.001)
        let last = at(start + action.duration - 0.001)
        #expect(first.clip == action && first.frame == 0)
        #expect(last.clip == action && last.frame == action.frameCount - 1)
        let pause = at(start + action.duration + 0.01)
        #expect(pause.clip == .sit && pause.frame >= 8)
    }
    #expect(at(26.39).clip == .sit)
    #expect(at(26.41).clip == .lie)
    #expect(at(27.21).clip == .sleep)
    #expect(at(39.19).clip == .sleep)
    #expect(at(39.21).clip == .wake)
    #expect(at(39.55).clip == .idle)
    #expect(at(42.55).clip == .sit)
    #expect(at(44.35).clip == .groom)
}

@Test(arguments: [0.01, 0.21, 0.41, 0.61, 0.99])
func randomNapQuotaKeepsTheShuffleBagAcrossSleeps(unit: Double) {
    var cat = CatMotion(random: { unit })
    var actions = [Clip]()
    var bag = [Clip]()
    var previous = Clip.idle
    var lastEnd = 0.0
    var sleepAt = 0.0
    var wakes = 0
    for tick in 0...6400 {
        let now = Double(tick) / 50
        let pose = cat.sample(.zero, buttons: 0, time: now)
        if pose.clip == .sit && !actions.isEmpty { #expect(pose.frame >= 8) }
        #expect(pose.clip != .meow)
        if pose.clip == previous { continue }
        if Clip.seatedActions.contains(pose.clip) {
            if !actions.isEmpty { #expect((1.77...3.63).contains(now - lastEnd)) }
            actions.append(pose.clip)
            bag.append(pose.clip)
            if bag.count == 5 {
                #expect(Set(bag) == Set(Clip.seatedActions))
                bag.removeAll()
            }
            lastEnd = now + pose.clip.duration
        }
        if pose.clip == .lie {
            #expect(actions.count == 1 + Int(unit * 5))
            #expect(Set(actions).count == actions.count)
            #expect(abs(now - lastEnd - 1.2) < 0.03)
        }
        if pose.clip == .sleep { sleepAt = now }
        if pose.clip == .wake {
            #expect((11.97...20.03).contains(now - sleepAt))
            actions.removeAll()
            wakes += 1
        }
        previous = pose.clip
    }
    #expect(wakes >= 2)
}

@Test func interruptedRoundDrawsANewQuotaAndKeepsUnusedActions() {
    var firstDraw = true
    var cat = CatMotion(random: {
        if firstDraw { firstDraw = false; return 0.99 }
        return 0
    })
    let point = CGPoint(x: 12, y: 5)
    _ = cat.sample(.zero, buttons: 0, time: 0)
    #expect(cat.sample(.zero, buttons: 0, time: 5).clip == .groom)
    #expect(cat.sample(point, buttons: 0, time: 5.1).clip == .idle)
    #expect(cat.sample(point, buttons: 0, time: 10).clip == .scratch)
    #expect(cat.sample(point, buttons: 0, time: 13.2).clip == .lie)
    #expect(cat.sample(point, buttons: 0, time: 14).clip == .sleep)
    #expect(cat.sample(point, buttons: 0, time: 31.1).clip == .watch)
}

@Test func interactionsImmediatelyInterruptButPreserveUnusedActions() {
    var cat = CatMotion(random: { 0 })
    let p = CGPoint(x: 100, y: 200)
    let q = CGPoint(x: 108, y: 204)
    _ = cat.sample(p, buttons: 0, time: 0)
    #expect(cat.sample(p, buttons: 0, time: 5).clip == .groom)
    #expect(cat.sample(q, buttons: 0, time: 5.1).clip == .idle)
    #expect(cat.sample(q, buttons: 0, time: 10).clip == .scratch)
    cat.scroll(time: 10.2, deltaY: 2)
    #expect(cat.sample(q, buttons: 0, time: 10.2).clip == .scrollUp)
    #expect(cat.sample(q, buttons: 0, time: 15.1).clip == .watch)
    #expect(cat.sample(q, buttons: 2, time: 15.2).clip == .right)
    #expect(cat.sample(q, buttons: 0, time: 20.2).clip == .knead)
    cat.meow(time: 20.3)
    #expect(cat.sample(q, buttons: 0, time: 20.3).clip == .meow)
    #expect(cat.sample(q, buttons: 0, time: 25.2).clip == .yawn)
    #expect(cat.sample(q, buttons: 0, time: 30).clip == .sleep)
    #expect(cat.sample(p, buttons: 0, time: 30.1).clip == .wake)
}

private struct Chase {
    var motion = CatMotion(random: { 0.99 })
    var placement: Placement
    var size: CatSize = .regular
    var distance: FollowDistance = .medium
    var screen = CGRect(x: 0, y: 0, width: 1800, height: 1000)
    var center = CGPoint.zero
    var radius: CGFloat { 0.487 * CGFloat(size.rawValue) + CGFloat(distance.rawValue) }

    init(angle: Double = .pi, size: CatSize = .regular, distance: FollowDistance = .medium) {
        placement = Placement(initialAngle: angle, random: { 0.75 })
        self.size = size
        self.distance = distance
    }

    @discardableResult
    mutating func update(_ p: CGPoint, tick: Int, buttons: Int = 0) -> Pose {
        let time = Double(tick) / 60
        let pose = motion.sample(p, buttons: buttons, time: time)
        let side = CGFloat(size.rawValue)
        let layout = placement.layout(pose, at: pose.clickTarget ?? p, in: screen, side: side,
                                      distance: distance, time: time)
        center = CGPoint(x: layout.origin.x + side / 2, y: layout.origin.y + side / 2)
        return layout.pose
    }
}

@Test(arguments: CatSize.allCases, FollowDistance.allCases)
func movesIndependentlyAndCatchesStationaryPointer(size: CatSize, distance: FollowDistance) {
    var chase = Chase(size: size, distance: distance)
    let origin = CGPoint(x: 300, y: 400), goal = CGPoint(x: 1350, y: 400)
    chase.update(origin, tick: 0)
    var clips = [Clip]()
    var speed = 0.0
    for tick in 1...155 {
        let old = chase.center
        let pose = chase.update(goal, tick: tick)
        let step = chase.center.x - old.x
        clips.append(pose.clip)
        #expect(step >= 0 && step * 60 <= 1150.001)
        #expect(step * 60 - speed <= 5200.0 / 60 + 0.001)
        #expect(pose.heading == 0)
        #expect(goal.x - chase.center.x >= chase.radius - 0.0001)
        if tick == 1 { #expect(step < 1.5 && step > 0) }
        speed = step * 60
    }
    #expect(clips.first == .run && clips.contains(where: { $0.isBraking }) && !clips.contains(.walk) && clips.last == .idle)
    #expect(!chase.placement.needsFastUpdates)
    #expect(abs((goal.x - chase.center.x) - chase.radius) <= 0.5)
}

@Test func nearPointerDoesNotPushCatAwayAndHysteresisPreventsJitter() {
    var chase = Chase()
    chase.update(CGPoint(x: 400, y: 300), tick: 0)
    let home = chase.center
    for tick in 1...55 {
        let point = CGPoint(x: home.x + Double(tick), y: home.y)
        let pose = chase.update(point, tick: tick)
        #expect(chase.center == home && pose.clip == .idle)
    }
    chase.update(CGPoint(x: home.x + chase.radius + 3.9, y: home.y), tick: 56)
    #expect(chase.center == home)
    let walk = chase.update(CGPoint(x: home.x + chase.radius + 4.1, y: home.y), tick: 57)
    #expect(chase.center.x > home.x && walk.clip == .walk)
}

@Test func strideTracksActualCatTravel() {
    var chase = Chase()
    chase.update(CGPoint(x: 300, y: 400), tick: 0)
    let start = chase.center
    for tick in 1...24 {
        let prior = chase.center
        let pose = chase.update(CGPoint(x: 310, y: 400), tick: tick)
        let distance = chase.center.x - start.x
        if prior == chase.center {
            #expect(pose.clip == .idle && distance >= 9.5)
        } else {
            #expect(pose.clip == .walk && pose.frame == Int(16 * distance / (82 * 0.57)))
        }
    }
}

@Test(arguments: [120, 150, 200, 400, 600, 800, 1000, 1200, 1400, 1600], CatSize.allCases)
func flickShowsFullRunThenOneDeceleratingBrake(flick: Int, size: CatSize) {
    var chase = Chase(size: size)
    chase.screen.size.width = 2300
    let goal = CGPoint(x: 300 + flick, y: 400)
    chase.update(CGPoint(x: 300, y: 400), tick: 0)
    var run = [Int]()
    var brake = [Int]()
    var slide = 0.0
    var previousStep = 0.0
    var entryStep = 0.0
    var previousClip = Clip.idle
    for tick in 1...155 {
        let before = chase.center
        let pose = chase.update(goal, tick: tick)
        let step = chase.center.x - before.x
        #expect(step >= 0 && goal.x - chase.center.x >= chase.radius - 0.00001)
        #expect(pose.heading == 0)
        switch pose.clip {
        case .run:
            #expect(brake.isEmpty && step > 0)
            run.append(pose.frame)
        case .brake, .brakeRight:
            if brake.isEmpty {
                #expect(previousClip == .run)
                entryStep = previousStep
                #expect(step >= 0.8 * entryStep)
            } else { #expect(previousClip == pose.clip) }
            #expect(step <= previousStep + 0.0001)
            brake.append(pose.frame)
            // An initial hard brake gives way to sustained slipping, then the paws catch.
            if brake.count == 6 { #expect(step < 0.4 * entryStep) }
            if brake.count == 15 { #expect(step > 0.09 * entryStep) }
            if brake.count <= 29 { #expect(step > 0) }
            if brake.count > 29 { #expect(step == 0) }
            if brake.count < 44 { #expect(chase.placement.needsFastUpdates) }
            slide += step
        default:
            #expect(pose.clip == .idle && !brake.isEmpty && step == 0)
        }
        previousStep = step
        previousClip = pose.clip
    }
    #expect(run.count >= 17 && Set(run).count == 12)
    #expect(brake.count == 44 && Set(brake).count == 32)
    if flick >= 400 { #expect((49.999...60.001).contains(slide)) }
    else { #expect((18...50).contains(slide)) }
    #expect(abs(goal.x - chase.center.x - chase.radius) <= 0.001)
    #expect(previousClip == .idle && !chase.placement.needsFastUpdates)
}

@Test(arguments: [CGPoint(x: 1, y: 1), CGPoint(x: 1799, y: 999), CGPoint(x: 1520, y: 200)])
func diagonalSkidPreservesHeadingAndStopsOutsideThePointer(goal: CGPoint) {
    var chase = Chase()
    chase.update(CGPoint(x: 900, y: 615), tick: 0)
    var heading: Int?
    var slide = 0.0
    for tick in 1...140 {
        let before = chase.center
        let pose = chase.update(goal, tick: tick)
        let gap = hypot(goal.x - chase.center.x, goal.y - chase.center.y)
        #expect(gap >= chase.radius - 0.00001)
        #expect(gap <= hypot(goal.x - before.x, goal.y - before.y) + 0.00001)
        if pose.clip == .run { heading = pose.heading }
        if pose.clip.isBraking {
            let step = hypot(chase.center.x - before.x, chase.center.y - before.y)
            #expect(step <= 1150.001 / 60 && pose.heading == heading)
            slide += step
        }
    }
    #expect(slide > 49.999)
    #expect(abs(hypot(goal.x - chase.center.x, goal.y - chase.center.y) - chase.radius) <= 0.001)
}

@Test(arguments: [0.35, 0.85], CatSize.allCases)
func straightSkidSwingsEitherWayThenCenters(pick: Double, size: CatSize) {
    var chase = Chase(size: size)
    chase.placement = Placement(initialAngle: .pi, random: { pick })
    let origin = CGPoint(x: 280, y: 500)
    let goal = CGPoint(x: 1130, y: 500)
    let sign = pick < 0.5 ? 1.0 : -1.0
    chase.update(origin, tick: 0)
    var offsets = [Double]()
    for tick in 1...130 {
        let pose = chase.update(goal, tick: tick)
        let delta = (chase.center.y - goal.y) * sign
        #expect(goal.x - chase.center.x >= chase.radius - 0.00001)
        if pose.clip.isBraking {
            #expect(pose.clip == (sign > 0 ? .brake : .brakeRight))
            #expect(pose.heading == 0 && delta >= -0.00001)
            offsets.append(delta)
        } else {
            #expect(abs(delta) < 0.00001)
        }
    }
    #expect(offsets.count == 44)
    guard let peak = offsets.max(), let index = offsets.firstIndex(of: peak) else { return }
    #expect(abs(peak - 0.18 * Double(size.rawValue)) < 0.04)
    #expect(abs(Double(index + 1) / 60 - 0.29) < 0.01)
    #expect(offsets.dropFirst(32).allSatisfy { abs($0) < 0.00001 })
}

@Test(arguments: [true, false])
func straightSkidChoosesTheOpenSideOfTheScreen(top: Bool) {
    var chase = Chase()
    chase.placement = Placement(initialAngle: .pi, random: { top ? 0.35 : 0.85 })
    let margin = 0.39 * Double(chase.size.rawValue)
    let y = top ? chase.screen.maxY - margin - 1 : margin + 1
    chase.update(CGPoint(x: 300, y: y), tick: 0)
    var amplitude = 0.0
    for tick in 1...120 {
        let pose = chase.update(CGPoint(x: 1100, y: y), tick: tick)
        #expect(chase.screen.insetBy(dx: margin, dy: margin).contains(chase.center))
        if pose.clip.isBraking {
            #expect(pose.clip == (top ? .brakeRight : .brake))
            amplitude = max(amplitude, abs(chase.center.y - y))
        }
    }
    #expect(amplitude > 14.7)
}

@Test(arguments: [2, 3], [400, 800, 1200, 1600])
func slowerTimersStillLeaveRoomForTheSkid(interval: Int, flick: Int) {
    var chase = Chase()
    chase.screen.size.width = 2300
    let goal = CGPoint(x: 300 + flick, y: 400)
    chase.update(CGPoint(x: 300, y: 400), tick: 0)
    var distance = 0.0
    var movingTicks = 0
    var previousStep = 0.0
    for tick in stride(from: interval, through: 159, by: interval) {
        let before = chase.center
        let pose = chase.update(goal, tick: tick)
        let step = chase.center.x - before.x
        #expect(step >= 0 && goal.x - chase.center.x >= chase.radius - 0.00001)
        if pose.clip.isBraking {
            #expect(step <= previousStep + 0.0001)
            distance += step
            if step > 0 { movingTicks += interval }
        }
        previousStep = step
    }
    #expect((49.999...60.001).contains(distance))
    #expect(movingTicks == 30)
}

@Test(arguments: [0, 1, 2, 3, 4], [1, 10, 24, 38])
func freshInputCancelsTheBrakeImmediately(kind: Int, offset: Int) {
    var chase = Chase()
    let goal = CGPoint(x: 1100, y: 400)
    chase.update(CGPoint(x: 300, y: 400), tick: 0)
    var first = 0
    for tick in 1...80 {
        if chase.update(goal, tick: tick).clip.isBraking { first = tick; break }
    }
    #expect(first > 0)
    let next = first + offset
    for tick in first + 1 ..< next {
        #expect(chase.update(goal, tick: tick).clip.isBraking)
    }
    let prior = chase.center.x
    switch kind {
    case 0:
        let pose = chase.update(CGPoint(x: 1450, y: 400), tick: next)
        #expect(pose.clip == .run && chase.center.x > prior)
    case 1:
        #expect(chase.update(goal, tick: next, buttons: 1).clip == .left)
    case 2:
        chase.motion.scroll(time: Double(next) / 60, deltaY: 1)
        #expect(chase.update(goal, tick: next).clip == .scrollUp)
    case 3:
        chase.motion.meow(time: Double(next) / 60)
        #expect(chase.update(goal, tick: next).clip == .meow)
    default:
        let pose = chase.update(CGPoint(x: 350, y: 400), tick: next)
        #expect(pose.clip == .run && pose.heading == 4 && chase.center.x < prior)
    }
    #expect(abs(chase.center.x - prior) < 1.5)
}

@Test func draggingNeverInitiatesABrake() {
    var chase = Chase()
    let point = CGPoint(x: 400, y: 400)
    chase.update(point, tick: 0)
    chase.update(point, tick: 1, buttons: 1)
    for tick in 2...100 {
        let pose = chase.update(CGPoint(x: 700, y: 400), tick: tick, buttons: 1)
        #expect(pose.clip == .stretch)
    }
}

@Test func slowContinuousMotionNeverGallops() {
    var chase = Chase()
    var walked = false
    for tick in 0...180 {
        let pose = chase.update(CGPoint(x: 300 + tick * 2, y: 400), tick: tick)
        #expect(pose.clip != .run && !pose.clip.isBraking)
        if pose.clip == .walk { walked = true }
    }
    #expect(walked)
}

@Test func wakingCatImmediatelyPursuesDistantPointer() {
    var chase = Chase()
    let origin = CGPoint(x: 300, y: 400)
    chase.update(origin, tick: 0)
    #expect(chase.update(origin, tick: 2160).clip == .sleep)
    let asleep = chase.center
    let pose = chase.update(CGPoint(x: 490, y: 400), tick: 2161)
    #expect(pose.clip == .run && chase.center.x > asleep.x)
}

@Test func distantClickRunUpCanBeInterrupted() {
    var chase = Chase()
    let target = CGPoint(x: 1400, y: 400)
    chase.update(CGPoint(x: 350, y: 400), tick: 0)
    chase.update(target, tick: 1, buttons: 1)
    for tick in 2...18 { #expect(chase.update(target, tick: tick).clip == .run) }
    let before = chase.center
    for tick in 19...120 {
        let pose = chase.update(CGPoint(x: 120, y: 400), tick: tick)
        #expect(pose.clickTarget == nil && chase.center.x < before.x)
    }
}

@Test func aSprintStillAllowsDizziness() {
    var chase = Chase()
    chase.update(CGPoint(x: 410, y: 300), tick: 0)
    var seen = [Clip]()
    for tick in 1...50 {
        let t = Double(tick) / 60
        let p = CGPoint(x: 410 + 110 * sin(5 * .pi * t), y: 300 + 5 * sin(3 * .pi * t))
        seen.append(chase.update(p, tick: tick).clip)
    }
    #expect(seen.contains(.run) && seen.contains(.purr) && seen.last == .fall)
}

@Test func reverseAndLongFrameDoNotTeleport() {
    var chase = Chase()
    chase.update(CGPoint(x: 450, y: 400), tick: 0)
    for tick in 1...15 { chase.update(CGPoint(x: 1500, y: 400), tick: tick) }
    let before = chase.center
    let reverse = chase.update(CGPoint(x: 90, y: 400), tick: 16)
    #expect(reverse.heading == 4 && reverse.clip == .run)
    #expect(chase.center.x < before.x && before.x - chase.center.x < 1.5)
    let old = chase.center
    chase.update(CGPoint(x: 90, y: 400), tick: 120)
    #expect(old.x - chase.center.x <= 1150 * 0.05)
}

private func rightwardSprint(ticks: Int = 24) -> Chase {
    var chase = Chase()
    chase.update(CGPoint(x: 300, y: 500), tick: 0)
    for tick in 1...ticks { chase.update(CGPoint(x: 1500, y: 500), tick: tick) }
    return chase
}

@Test(arguments: [-1.0, 1.0])
func rightAngleTurnSlidesOutwardAndThenBrakes(sign: Double) {
    var chase = rightwardSprint()
    let turn = chase.center
    let target = CGPoint(x: turn.x, y: turn.y + 475 * sign)
    let direction = sign > 0 ? Clip.driftLeft : .driftRight
    var frames = [Int]()
    var peak = 0.0
    var braked = false
    for tick in 25...124 {
        let prior = chase.center
        let pose = chase.update(target, tick: tick)
        let gap = hypot(chase.center.x - target.x, chase.center.y - target.y)
        let travel = hypot(chase.center.x - prior.x, chase.center.y - prior.y)
        #expect(travel <= 1150.001 / 60)
        #expect(gap >= chase.radius - 0.00001)
        #expect(gap <= hypot(prior.x - target.x, prior.y - target.y) + 0.00001)
        if tick == 25 {
            #expect(pose.clip == direction && pose.frame == 0)
            #expect(chase.center.x > turn.x + 10)
        }
        if pose.clip.isDrifting {
            #expect(pose.clip == direction && pose.heading == (sign > 0 ? 6 : 2))
            #expect((chase.center.y - prior.y) * sign > 0)
            #expect(chase.placement.needsFastUpdates)
            frames.append(pose.frame)
        }
        if pose.clip.isBraking {
            #expect(pose.clip == (sign > 0 ? .brakeRight : .brake))
            braked = true
        }
        peak = max(peak, chase.center.x - turn.x)
        if tick == 29 {
            #expect(chase.center.x - turn.x > 70)
            #expect((chase.center.y - turn.y) * sign < 18)
        }
        if tick == 48 { #expect((chase.center.y - turn.y) * sign > 225) }
    }
    #expect((110...140).contains(peak))
    #expect(frames.count == 24 && Set(frames).count == 16)
    #expect(braked && !chase.placement.needsFastUpdates)
    #expect(abs(hypot(chase.center.x - target.x, chase.center.y - target.y) - chase.radius) < 0.001)
}

@Test(arguments: [-1.0, 1.0])
func smoothFastBendFollowsTheMovingTargetWithoutRetriggering(sign: Double) {
    var chase = rightwardSprint()
    chase.screen = CGRect(x: 0, y: -500, width: 1800, height: 2000)
    let expected = sign > 0 ? Clip.driftLeft : .driftRight
    var frames = [Int]()
    var aims = Set<Int>()
    for step in 1...30 {
        let prior = chase.center
        let angle = sign * CGFloat.pi * Double(min(15, step)) / 30
        let target = CGPoint(x: prior.x + cos(angle) * 230, y: prior.y + sin(angle) * 230)
        let pose = chase.update(target, tick: 24 + step)
        let travel = hypot(chase.center.x - prior.x, chase.center.y - prior.y)
        #expect(travel <= 1150.001 / 60)
        #expect(hypot(chase.center.x - target.x, chase.center.y - target.y) < 230)
        if step < 6 { #expect(pose.clip == .run) }
        if step == 6 { #expect(pose.clip == expected && pose.frame == 0) }
        if pose.clip.isDrifting {
            #expect(pose.clip == expected)
            #expect(pose.heading == (8 - Int((angle * 4 / .pi).rounded())) % 8)
            frames.append(pose.frame)
            aims.insert(pose.heading)
        }
    }
    #expect(frames.count == 24 && Set(frames).count == 16)
    #expect(aims.count == 2)
}

@Test(arguments: [-1.0, 1.0], [12, 18, 24])
func continuousLShapedPointerPathThrowsCatOutward(sign: Double, pointsPerFrame: Int) {
    var chase = Chase()
    chase.screen = CGRect(x: 0, y: -500, width: 2200, height: 2000)
    let step = Double(pointsPerFrame)
    for tick in 0...36 {
        chase.update(CGPoint(x: 280 + Double(tick) * step, y: 500), tick: tick)
    }
    let corner = chase.center.x
    let x = 280 + 36 * step
    var first = 0
    var peak = 0.0
    var startX = 0.0
    var brake: Clip?
    for tick in 1...123 {
        let target = CGPoint(x: x, y: 500 + sign * step * Double(min(32, tick)))
        let prior = chase.center
        let pose = chase.update(target, tick: 36 + tick)
        #expect(hypot(chase.center.x - prior.x, chase.center.y - prior.y) <= 1150.001 / 60)
        if pose.clip.isDrifting {
            #expect(pose.clip == (sign > 0 ? .driftLeft : .driftRight))
            if first == 0 { first = tick; startX = prior.x }
        }
        if pose.clip.isBraking { brake = pose.clip }
        #expect(pose.clip != .fall && pose.clip != .purr)
        peak = max(peak, chase.center.x - corner)
    }
    #expect((1...12).contains(first))
    #expect(peak - (startX - corner) > 100)
    #expect(peak + corner - x > 10)
    #expect(brake == (sign > 0 ? .brakeRight : .brake))
}

@Test(arguments: [1, 2, 3], [2.0, 10.0, 250.0])
func turnsByDisplayEdgeStayVisibleAndApproachTarget(interval: Int, clearance: Double) {
    var chase = rightwardSprint()
    let margin = 0.39 * CGFloat(chase.size.rawValue)
    // Crossing back from a right-hand monitor puts the cat close to the new edge.
    let edge = chase.center.x + margin + clearance
    chase.screen.size.width = edge
    let target = CGPoint(x: min(edge - 1, chase.center.x + 35), y: 674)
    var drifted = false
    for tick in stride(from: 24 + interval, through: 130, by: interval) {
        let prior = chase.center
        let pose = chase.update(target, tick: tick)
        let gap = hypot(target.x - chase.center.x, target.y - chase.center.y)
        if pose.clip.isDrifting { drifted = true }
        #expect(gap >= chase.radius - 0.00001)
        #expect(gap <= hypot(target.x - prior.x, target.y - prior.y) + 0.00001)
        #expect(chase.center.x <= edge - margin + 0.00001)
        #expect(hypot(chase.center.x - prior.x, chase.center.y - prior.y) <= Double(interval) * 1150.001 / 60)
    }
    #expect(drifted && !chase.placement.needsFastUpdates)
}

@Test(arguments: [0, 1, 2, 3])
func driftYieldsToOtherGesturesImmediately(kind: Int) {
    var chase = rightwardSprint()
    let target = CGPoint(x: chase.center.x, y: 930)
    for tick in 25...32 { #expect(chase.update(target, tick: tick).clip == .driftLeft) }
    let here = chase.center
    switch kind {
    case 0:
        let pose = chase.update(CGPoint(x: here.x, y: 100), tick: 33)
        #expect(pose.clip == .run && pose.heading == 2 && chase.center.y < here.y)
        #expect(abs(chase.center.x - here.x) < 0.00001)
    case 1:
        let point = CGPoint(x: here.x + 80, y: here.y)
        let pose = chase.update(point, tick: 33, buttons: 1)
        #expect(pose.clip == .left && pose.clickTarget == point)
        #expect(chase.update(target, tick: 34, buttons: 1).clip == .stretch)
    case 2:
        chase.motion.scroll(time: 0.55, deltaY: -1)
        #expect(chase.update(target, tick: 33).clip == .scrollDown)
    default:
        chase.motion.meow(time: 0.55)
        #expect(chase.update(target, tick: 33).clip == .meow)
    }
}

@Test func driftsRequireSpeedAndRoomAndCanEndEarly() {
    var slow = rightwardSprint(ticks: 3)
    #expect(!slow.update(CGPoint(x: slow.center.x, y: 900), tick: 4).clip.isDrifting)
    var close = rightwardSprint()
    #expect(!close.update(CGPoint(x: close.center.x, y: 500 + close.radius + 54), tick: 25).clip.isDrifting)
    var chase = rightwardSprint()
    let near = CGPoint(x: chase.center.x, y: 500 + chase.radius + 61)
    #expect(chase.update(near, tick: 25).clip == .driftLeft)
    var brakeAt = 0
    for tick in 26...90 {
        let pose = chase.update(near, tick: tick)
        if pose.clip.isBraking && brakeAt == 0 { brakeAt = tick }
        #expect(hypot(chase.center.x - near.x, chase.center.y - near.y) >= chase.radius - 0.00001)
    }
    #expect(brakeAt > 25 && brakeAt < 44)
}

@Test func scrollGesturesPlayOncePerCycleAndReverseImmediately() {
    var cat = CatMotion()
    cat.scroll(time: 0, deltaY: 0)
    #expect(cat.sample(.zero, buttons: 0, time: 0).clip == .idle)
    for time in [0.0, 0.1, 0.2, 0.55] {
        cat.scroll(time: time, deltaY: -1)
        let down = cat.sample(.zero, buttons: 0, time: time)
        #expect(down.clip == .scrollDown)
        #expect(down.frame == Int(time * 16 / 0.58))
    }
    cat.scroll(time: 0.59, deltaY: -1)
    #expect(cat.sample(.zero, buttons: 0, time: 0.59).frame == 0)
    cat.scroll(time: 0.75, deltaY: 1)
    let up = cat.sample(.zero, buttons: 0, time: 0.75)
    #expect(up.clip == .scrollUp && up.frame == 0)
    cat.scroll(time: 0.95, deltaY: 2)
    #expect(cat.sample(.zero, buttons: 0, time: 0.95).frame == 5)
    #expect(cat.sample(.zero, buttons: 0, time: 1.34).clip == .idle)
}

@Test(arguments: [Clip.scrollUp, .scrollDown])
func scrollFacesInwardAndYieldsToMotionAndClicks(action: Clip) {
    let screen = CGRect(x: 0, y: 0, width: 1000, height: 600)
    let pose = Pose(clip: action, heading: 6, frame: 5)
    for y in [100, 599] {
        var placement = Placement(initialAngle: 0)
        let right = placement.layout(pose, at: CGPoint(x: 500, y: y), in: screen, side: 82, time: 0)
        let left = placement.layout(pose, at: CGPoint(x: 999, y: y), in: screen, side: 82, time: 0)
        #expect(right.pose.heading == 3 && left.pose.heading == 1)
        #expect(right.pose.clip == action && left.pose.frame == 5)
    }
    var cat = CatMotion()
    let delta: CGFloat = action == .scrollUp ? 2 : -2
    cat.scroll(time: 0, deltaY: delta)
    #expect(cat.sample(.zero, buttons: 0, time: 0).clip == action)
    let point = CGPoint(x: 7, y: 0)
    #expect(!cat.sample(point, buttons: 0, time: 0.06).clip.isScrolling)
    cat.scroll(time: 0.07, deltaY: delta)
    #expect(!cat.sample(point, buttons: 0, time: 0.07).clip.isScrolling)
    cat.scroll(time: 0.20, deltaY: delta)
    #expect(cat.sample(point, buttons: 0, time: 0.20).clip == action)
    #expect(cat.sample(point, buttons: 1, time: 0.25).clip == .left)
    cat.scroll(time: 0.27, deltaY: delta)
    #expect(cat.sample(point, buttons: 0, time: 0.27).clip == .left)
}

@Test func clickDragScrollAndVolume() {
    var cat = CatMotion()
    let p = CGPoint.zero
    let q = CGPoint(x: 14, y: 0)
    #expect(cat.sample(p, buttons: 1, time: 0).clip == .left)
    let dragging = cat.sample(q, buttons: 1, time: 0.15)
    #expect(dragging.clip == .stretch && (9...15).contains(dragging.frame))
    #expect(cat.sample(q, buttons: 0, time: 0.3).clip == .idle)
    #expect(cat.sample(q, buttons: 2, time: 0.4).clip == .right)
    #expect(cat.sample(q, buttons: 4, time: 0.5).clip == .both)
    cat.scroll(time: 1.17)
    #expect(cat.sample(q, buttons: 0, time: 1.17).clip == .scrollDown)
    cat.scroll(time: 1.25)
    #expect(cat.sample(q, buttons: 0, time: 1.25).frame > 0)
    cat.meow(time: 1.28)
    cat.meow(time: 1.31)
    let meow = cat.sample(q, buttons: 0, time: 1.38)
    #expect(meow.clip == .meow && meow.frame > 0)
    #expect(cat.sample(q, buttons: 0, time: 2.5).clip == .idle)
    cat.waiting(time: 3)
    #expect(cat.sample(q, buttons: 0, time: 3).clip == .load)
    #expect(cat.sample(q, buttons: 0, time: 5).clip == .idle)
}

@Test func detectsReversalsAndFacesViewerWhileDizzy() {
    var cat = CatMotion()
    var poses = [Pose]()
    for tick in 0...6 {
        let point = CGPoint(x: tick % 2 == 0 ? 0 : 125, y: 30)
        poses.append(cat.sample(point, buttons: 0, time: Double(tick) * 0.08))
    }
    #expect(poses[3].clip == .purr)
    #expect(poses[4].clip == .fall && poses[4].heading == 2)
    let end = cat.sample(CGPoint(x: 0, y: 30), buttons: 0, time: 2.21)
    #expect(end.clip == .fall && end.frame == 31 && end.heading == 2)
    #expect(cat.sample(CGPoint(x: 0, y: 30), buttons: 0, time: 2.23).clip == .idle)
}

@Test(arguments: [0.0, 0.8, Double.pi / 2], [false, true])
func naturalShakeEscalatesToDizzinessEvenDuringWake(angle: Double, waking: Bool) {
    var cat = CatMotion(random: { 0.99 })
    let center = CGPoint(x: 400, y: 300)
    _ = cat.sample(center, buttons: 0, time: 0)
    if waking { _ = cat.sample(center, buttons: 0, time: 36) }
    var seen = [Clip]()
    for tick in 1...48 {
        let t = Double(tick) / 60
        let x = 62 * sin(t * 5 * .pi)
        let y = 5 * sin(t * 3 * .pi) + 1.2 * sin(t * 14 * .pi)
        let point = CGPoint(x: center.x + x * cos(angle) - y * sin(angle),
                            y: center.y + x * sin(angle) + y * cos(angle))
        let pose = cat.sample(point, buttons: 0, time: (waking ? 36 : 0) + t)
        seen.append(pose.clip)
    }
    if waking { #expect(seen.first == .wake) }
    #expect(seen.contains(.purr))
    #expect(seen.last == .fall)
}

@Test func slightShakePurrsButTinyJitterDoesNothing() {
    for amplitude in [2.0, 19.0] {
        var cat = CatMotion()
        var clips = [Clip]()
        for tick in 0...48 {
            let t = Double(tick) / 60
            let point = CGPoint(x: amplitude * sin(5 * .pi * t), y: 2.5 * sin(3 * .pi * t))
            clips.append(cat.sample(point, buttons: 0, time: t).clip)
        }
        #expect(clips.contains(.purr) == (amplitude > 10))
        #expect(!clips.contains(.fall))
    }
}

@Test func aClickClearsAnyPartialShake() {
    var cat = CatMotion()
    for tick in 0...3 {
        let p = CGPoint(x: tick % 2 == 0 ? 0 : 86, y: 0)
        _ = cat.sample(p, buttons: 0, time: 0.08 * Double(tick))
    }
    let point = CGPoint(x: 86, y: 0)
    cat.press(1, at: point, time: 0.26)
    for step in 0...10 {
        let p = CGPoint(x: 86 + (step % 2 == 0 ? 2 : -2), y: 1)
        let pose = cat.sample(p, buttons: 0, time: 0.27 + 0.04 * Double(step))
        #expect(pose.clip == .left && pose.clickTarget == point)
    }
}

@Test(arguments: [-1.0, 1.0], [36, 72, 150])
func circlesDoNotTriggerShaking(sign: Double, samples: Int) {
    var chase = Chase()
    for step in 0...(2 * samples) {
        let angle = sign * 2 * .pi * Double(step) / Double(samples)
        let point = CGPoint(x: 600 + 140 * cos(angle), y: 400 + 140 * sin(angle))
        let prior = chase.center
        let pose = chase.update(point, tick: step)
        #expect(pose.clip != .purr && pose.clip != .fall)
        if step > 0 {
            let travel = hypot(chase.center.x - prior.x, chase.center.y - prior.y)
            #expect(travel < 19.17)
        }
    }
}

@Test(arguments: CatSize.allCases, FollowDistance.allCases)
func edgeAndMonitorChangesAvoidTeleporting(size: CatSize, distance: FollowDistance) {
    var chase = Chase(size: size, distance: distance)
    let p = CGPoint(x: 50, y: 450)
    chase.update(p, tick: 0)
    let previous = chase.center
    chase.screen = CGRect(x: -1100, y: -300, width: 1100, height: 920)
    let edge = CGPoint(x: -1099, y: -299)
    chase.update(edge, tick: 1)
    #expect(hypot(chase.center.x - previous.x, chase.center.y - previous.y) < 1.5)
    for tick in 2...175 { chase.update(edge, tick: tick) }
    let safe = CGFloat(size.rawValue) * 0.35
    #expect(chase.screen.insetBy(dx: safe, dy: safe).contains(chase.center))
    #expect(abs(hypot(chase.center.x - edge.x, chase.center.y - edge.y) - chase.radius) <= 0.5)
}

@Test(arguments: [0.0, Double.pi])
func idleStrollFinishesBeforeSittingAndMaintainsHeading(angle: Double) {
    var chase = Chase(angle: angle)
    chase.placement = Placement(initialAngle: angle, random: { 0.1 })
    let p = CGPoint(x: 400, y: 300)
    chase.update(p, tick: 0)
    let start = chase.center
    for tick in 1...54 { chase.update(p, tick: tick) }
    #expect(chase.center == start)
    for tick in 55...167 {
        let pose = chase.update(p, tick: tick)
        #expect(pose.clip != .run && !pose.clip.isBraking)
    }
    #expect(chase.center != start)
    let settled = chase.center
    let heading = angle == 0 ? 3 : 1
    for tick in 180...2160 {
        let pose = chase.update(p, tick: tick)
        #expect(chase.center == settled)
        #expect(pose.heading == heading)
        #expect(pose.clip.seated || pose.clip == .lie || pose.clip == .sleep)
    }
}

@Test func movementCancelsEarlyStroll() {
    var chase = Chase(angle: 0)
    chase.placement = Placement(initialAngle: 0, random: { 0.1 })
    let p = CGPoint(x: 400, y: 300)
    for tick in 0...90 { chase.update(p, tick: tick) }
    #expect(chase.placement.needsFastUpdates)
    let last = chase.center
    chase.update(CGPoint(x: p.x + 1, y: p.y), tick: 91)
    #expect(chase.center == last && !chase.placement.needsFastUpdates)
}

@Test(arguments: [1, 2, 4])
func pouncesFromRealPositionAndLandsNearDistantClick(mask: Int) {
    var chase = Chase()
    let target = CGPoint(x: 1400, y: 400)
    chase.update(CGPoint(x: 350, y: 400), tick: 0)
    let before = chase.center
    chase.update(target, tick: 1, buttons: mask)
    #expect(chase.center == before)
    var madeContact = false
    var sprintFrames = 0
    var pawSeen = false
    for tick in 2...150 {
        let prior = chase.center
        let pose = chase.update(target, tick: tick)
        let travel = hypot(chase.center.x - prior.x, chase.center.y - prior.y)
        #expect(travel < 19.17)
        #expect(!pose.clip.isBraking)
        if pose.clip == .run && !pawSeen { sprintFrames += 1 }
        if pose.clickTarget != nil { pawSeen = true }
        if abs(chase.center.x + 60 * 82.0 / 160 - target.x) < 0.0001 {
            #expect(abs(chase.center.y - 38 * 82.0 / 160 - target.y) < 0.0001)
            #expect(pose.heading == 0)
            madeContact = true
        }
    }
    #expect(madeContact && pawSeen && sprintFrames > 25)
    #expect(abs(hypot(chase.center.x - target.x, chase.center.y - target.y) - chase.radius) < 0.51)
}

@Test func allBearingsReachHotspotAndDragInterruptsLeap() {
    let point = CGPoint(x: 700, y: 400)
    let tips = [(140,118), (138,132), (80,137), (22,132), (20,118), (22,28), (47,22), (138,28)]
    for bearing in 0..<8 {
        var chase = Chase(angle: .pi - Double(bearing) * .pi / 4)
        chase.update(point, tick: 0)
        var hit = false
        for tick in 1...45 {
            let pose = chase.update(point, tick: tick, buttons: tick == 1 ? 1 : 0)
            if pose.clip == .left && pose.frame == 4 {
                let x = chase.center.x + CGFloat(tips[bearing].0 - 80) * 82 / 160
                let y = chase.center.y + CGFloat(80 - tips[bearing].1) * 82 / 160
                #expect(abs(x - point.x) < 0.0001 && abs(y - point.y) < 0.0001)
                #expect(pose.heading == bearing)
                hit = true
            }
        }
        #expect(hit)
    }
    var chase = Chase()
    chase.update(point, tick: 0)
    chase.update(CGPoint(x: 1600, y: 900), tick: 1, buttons: 1)
    let prior = chase.center
    let pose = chase.update(CGPoint(x: 1670, y: 900), tick: 2, buttons: 1)
    #expect(pose.clip == .stretch && hypot(chase.center.x - prior.x, chase.center.y - prior.y) < 1.5)
}

@Test(arguments: [1, 2, 4])
func fixedClickTargetReleasesToWalkingOrDragging(mask: Int) {
    let point = CGPoint(x: 100, y: 100)
    let near = CGPoint(x: 103, y: 104)
    let far = CGPoint(x: 115, y: 104)
    var cat = CatMotion()
    cat.press(mask, at: point, time: 0)
    let hit = cat.sample(near, buttons: 0, time: 0.06)
    #expect(hit.clickTarget == point)
    let following = cat.sample(far, buttons: 0, time: 0.1)
    #expect(following.clickTarget == nil && following.clip == .idle && following.heading == 0)
    let again = cat.sample(point, buttons: mask, time: 0.2)
    #expect(again.clickTarget == point)
    let drag = cat.sample(far, buttons: mask, time: 0.23)
    #expect(drag.clip == .stretch && drag.clickTarget == nil)
    let release = cat.sample(far, buttons: 0, time: 0.24)
    #expect(release.clip == .idle && release.clickTarget == nil)
}

@Test func ignoresSilentAndDuplicateVolume() {
    let active = OutputState(level: 0.3, muted: false)
    #expect(active.audible)
    #expect(!OutputState(level: 0, muted: false).audible)
    #expect(!OutputState(level: 0.7, muted: true).audible)
    #expect(!active.changedLevel(since: active))
    #expect(OutputState(level: 0.4, muted: false).changedLevel(since: active))
    #expect(!OutputState(level: nil, muted: false).changedLevel(since: active))
}

@Test func allPartnersHaveIndependentCoatsAndCompleteAtlasNames() {
    #expect(CatAppearance().shape == .round)
    #expect(Clip.brake.frameCount == 32 && Clip.brake.duration == 0.72)
    let keys = CatAppearance.allCases.flatMap { look in Clip.allCases.map { look.sheet(for: $0) } }
    #expect(Set(keys).count == 216)
    let columns = Clip.allCases.reduce(0) { $0 + $1.frameCount }
    #expect(columns * 8 * CatAppearance.allCases.count == 37_120)
    #expect(Clip.brakeRight.duration == 0.72 && Clip.brakeRight.frameCount == 32)
    #expect(keys.contains("orange-brakeRight"))
    #expect(keys.contains("slim-orange-driftLeft") && keys.contains("black-driftRight"))
    #expect(keys.contains("slim-black-brake"))
    #expect(keys.contains("slim-orange-scrollUp"))
    #expect(keys.contains("black-scrollDown"))
    #expect(keys.contains("orange-roll"))
    #expect(CatAppearance().sheet(for: .run) == "black-run")
    #expect(CatAppearance(coat: .orange).sheet(for: .idle) == "orange-idle")
    #expect(CatAppearance(shape: .slim).sheet(for: .walk) == "slim-black-walk")
    #expect(CatAppearance(coat: .orange, shape: .slim).sheet(for: .purr) == "slim-orange-purr")
    for coat in Coat.allCases {
        let puppy = CatAppearance(coat: coat, shape: .puppy)
        let golden = CatAppearance(coat: coat, shape: .golden)
        for clip in Clip.allCases {
            #expect(puppy.sheet(for: clip) == "puppy-\(coat.rawValue)-\(clip.rawValue)")
            #expect(golden.sheet(for: clip) == "golden-\(coat.rawValue)-\(clip.rawValue)")
        }
    }
}

@MainActor @Test func partnerSwitchPreservesCoatAndChangesVoice() {
    #expect(CatShape.allCases.map(\.title) == ["圆润幼猫", "轻巧小猫", "垂耳小狗", "金毛"])
    #expect(AnimalSounds.names == ["meow", "meow2", "bark", "bark2"])
    for oldShape in ["round", "slim"] {
        for oldColor in ["black", "orange"] {
            let old = CatAppearance(coat: Coat(rawValue: oldColor) ?? .black,
                                    shape: CatShape(rawValue: oldShape) ?? .round)
            var look = old
            look.shape = .puppy
            #expect(look.coat.rawValue == oldColor && look.shape.rawValue == "puppy")
            #expect(look.coat.title(for: look.shape) == (oldColor == "black" ? "黑棕" : "奶油"))
            #expect(look.shape.voice.previewTitle == "汪一声" && look.shape.voice.soundTitle == "狗叫音效")
            #expect(look.shape.voice.resource(higher: true) == "bark2")
            #expect(look.shape.voice.resource(higher: false) == "bark")
            look.shape = .golden
            #expect(look.coat.rawValue == oldColor && look.shape.rawValue == "golden")
            #expect(look.coat.title(for: look.shape) == (oldColor == "black" ? "蜜金" : "浅金"))
            #expect(look.shape.voice == CatShape.puppy.voice)
            look.shape = old.shape
            #expect(look == old && look.shape.rawValue == oldShape)
            #expect(look.coat.title(for: look.shape) == (oldColor == "black" ? "黑猫" : "橘猫"))
            #expect(look.shape.voice.previewTitle == "喵一声")
            #expect(look.shape.voice.resource(higher: true) == "meow2")
            #expect(look.shape.voice.resource(higher: false) == "meow")
        }
    }
}

@Test(arguments: CatAppearance.allCases, [true, false])
func playgroundInheritsTheMenuSettings(look: CatAppearance, sound: Bool) {
    let content = #"<body><button data-shape="round" data-coat="black" data-sound="on"></button></body></html>"#
    let source = #"<html lang="zh-CN" data-shape="round" data-coat="black" data-sound="on">"# + content
    let result = look.playgroundHTML(source, soundEnabled: sound)
    let expected = #"<html lang="zh-CN" data-shape="\#(look.shape.rawValue)" data-coat="\#(look.coat.rawValue)" data-sound="\#(sound ? "on" : "off")">"#
    #expect(result == expected + content)
}
