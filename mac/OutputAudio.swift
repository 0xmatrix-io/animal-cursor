import AppKit
import CoreAudio
import AudioToolbox

struct OutputState: Equatable {
    let level: Float?
    let muted: Bool

    var audible: Bool { !muted && (level ?? 1) > 0.001 }

    func changedLevel(since old: OutputState) -> Bool {
        guard let level, let previous = old.level else { return false }
        return abs(level - previous) > 0.0001
    }
}

/// Read only the default output's volume / mute properties. No microphone access.
@MainActor
final class OutputAudio {
    private struct Watch {
        var object: AudioObjectID
        var address: AudioObjectPropertyAddress
        let callback: AudioObjectPropertyListenerBlock
    }

    private let system = AudioObjectID(kAudioObjectSystemObject)
    private let defaultOutput = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyDefaultOutputDevice,
        mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain
    )
    private let levels = [
        output(kAudioHardwareServiceDeviceProperty_VirtualMainVolume),
        output(kAudioDevicePropertyVolumeScalar),
        output(kAudioDevicePropertyVolumeScalar, channel: 1),
        output(kAudioDevicePropertyVolumeScalar, channel: 2)
    ]
    private let mute = output(kAudioDevicePropertyMute)
    private var device = AudioDeviceID(kAudioObjectUnknown)
    private var watches: [Watch] = []
    private(set) var state = OutputState(level: nil, muted: false)
    var onChange: ((OutputState, Bool) -> Void)?
    private var running = false

    func start() {
        guard !running else { return }
        running = true
        observe(system, address: defaultOutput) { [weak self] in self?.connect() }
        connect()
    }

    func stop() {
        running = false
        unwatch(all: true)
        device = AudioDeviceID(kAudioObjectUnknown)
    }

    private static func output(
        _ selector: AudioObjectPropertySelector, channel: AudioObjectPropertyElement = 0
    ) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeOutput, mElement: channel)
    }

    private func connect() {
        guard running else { return }
        unwatch(all: false)
        device = read(system, defaultOutput, initial: AudioDeviceID(0)) ?? 0
        state = current()
        guard device != kAudioObjectUnknown else { return }
        for address in levels + [mute] {
            observe(device, address: address) { [weak self] in self?.changed() }
        }
    }

    private func changed() {
        guard running else { return }
        let previous = state
        state = current()
        if state.muted != previous.muted || state.changedLevel(since: previous) {
            onChange?(state, (state.level ?? 1) >= (previous.level ?? 0))
        }
    }

    private func current() -> OutputState {
        guard device != kAudioObjectUnknown else { return OutputState(level: nil, muted: false) }
        let muted = read(device, mute, initial: UInt32(0)) == 1
        for address in levels {
            if let value = read(device, address, initial: Float(0)), value.isFinite {
                return OutputState(level: value, muted: muted)
            }
        }
        return OutputState(level: nil, muted: muted)
    }

    private func read<T: BitwiseCopyable>(
        _ object: AudioObjectID, _ property: AudioObjectPropertyAddress, initial: T
    ) -> T? {
        var address = property
        var value = initial
        var bytes = UInt32(MemoryLayout<T>.size)
        guard AudioObjectHasProperty(object, &address),
              AudioObjectGetPropertyData(object, &address, 0, nil, &bytes, &value) == noErr,
              bytes == MemoryLayout<T>.size else { return nil }
        return value
    }

    private func observe(
        _ object: AudioObjectID, address: AudioObjectPropertyAddress, change: @escaping @MainActor () -> Void
    ) {
        var address = address
        guard AudioObjectHasProperty(object, &address) else { return }
        let callback: AudioObjectPropertyListenerBlock = { _, _ in
            DispatchQueue.main.async { change() }
        }
        if AudioObjectAddPropertyListenerBlock(object, &address, .main, callback) == noErr {
            watches.append(Watch(object: object, address: address, callback: callback))
        }
    }

    private func unwatch(all: Bool) {
        for var watch in watches where all || watch.object != system {
            AudioObjectRemovePropertyListenerBlock(watch.object, &watch.address, .main, watch.callback)
        }
        watches.removeAll { all || $0.object != system }
    }
}

@MainActor
final class AnimalSounds {
    static let names = AnimalVoice.allCases.flatMap { [$0.resource(higher: false), $0.resource(higher: true)] }
    private var sounds: [String: NSSound] = [:]
    private var lastPlayed: TimeInterval = -.infinity

    init() {
        for name in Self.names {
            if let url = Bundle.main.url(forResource: name, withExtension: "wav"),
               let sound = NSSound(contentsOf: url, byReference: false), sound.duration > 0 {
                sounds[name] = sound
            }
        }
    }

    var missing: [String] { Self.names.filter { sounds[$0] == nil } }

    func play(_ voice: AnimalVoice, at now: TimeInterval, higher: Bool) {
        guard let sound = sounds[voice.resource(higher: higher)],
              now - lastPlayed > 0.55, !sounds.values.contains(where: { $0.isPlaying }) else { return }
        sound.volume = 0.65
        sound.currentTime = 0
        if sound.play() { lastPlayed = now }
    }

    func stop() {
        for sound in sounds.values where sound.isPlaying { sound.stop() }
        lastPlayed = -.infinity
    }
}
