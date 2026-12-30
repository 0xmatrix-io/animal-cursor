import AppKit
import CryptoKit
import Security

enum UpdateError: Error, Equatable {
    case manifest, download, archive, bundle, location, restart, rollback
}

struct ReleaseVersion: Comparable {
    let numbers: [UInt32]

    init(_ text: String) throws {
        let parts = text.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { throw UpdateError.manifest }
        numbers = try parts.map { part in
            guard let n = UInt32(part), part == String(n) else { throw UpdateError.manifest }
            return n
        }
    }

    static func < (a: Self, b: Self) -> Bool { a.numbers.lexicographicallyPrecedes(b.numbers) }
}

struct MacRelease: Sendable {
    private struct Envelope: Decodable { let payload: String; let signature: String }
    private struct Payload: Decodable {
        struct Asset: Decodable { let name: String; let size: Int; let sha256: String }
        let product: String
        let schema: Int
        let version: String
        let macos: Asset
    }

    static let releases = URL(string: "https://github.com/0xmatrix-io/animal-cursor/releases/")!
    static let latest = releases.appending(path: "latest")
    static let manifest = latest.appending(path: "download/animal-cursor-update.json")
    static let assetName = "AnimalCursor-macOS-arm64.zip"
    static let maxBytes = 320 * 1024 * 1024
    static let manifestLimit = 64 * 1024
    let version: String
    let size: Int
    let digest: String
    var archive: URL { Self.releases.appending(path: "download/v\(version)/\(Self.assetName)") }

    static func signingKey(bundle: Bundle = .main) throws -> Curve25519.Signing.PublicKey {
        guard let file = bundle.url(forResource: "public", withExtension: "key"),
              let text = try? String(contentsOf: file, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines),
              let bytes = Data(base64Encoded: text), bytes.count == 32 else { throw UpdateError.manifest }
        return try Curve25519.Signing.PublicKey(rawRepresentation: bytes)
    }

    static func verified(_ data: Data, key: Curve25519.Signing.PublicKey, current: String) throws -> Self? {
        let decoder = JSONDecoder()
        guard data.count <= manifestLimit,
              let envelope = try? decoder.decode(Envelope.self, from: data),
              let bytes = Data(base64Encoded: envelope.payload),
              let signature = Data(base64Encoded: envelope.signature), signature.count == 64,
              key.isValidSignature(signature, for: bytes),
              let payload = try? decoder.decode(Payload.self, from: bytes),
              payload.schema == 1, payload.product == "animal-cursor",
              payload.macos.name == assetName, (1...maxBytes).contains(payload.macos.size),
              payload.macos.sha256.utf8.count == 64,
              payload.macos.sha256.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
        else { throw UpdateError.manifest }
        guard try ReleaseVersion(payload.version) > ReleaseVersion(current) else { return nil }
        return MacRelease(version: payload.version, size: payload.macos.size, digest: payload.macos.sha256)
    }

    func verifyArchive(_ file: URL) throws {
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        var hash = SHA256()
        var count = 0
        while let block = try handle.read(upToCount: 512 * 1024), !block.isEmpty {
            try Task.checkCancellation()
            count += block.count
            guard count <= size else { throw UpdateError.archive }
            hash.update(data: block)
        }
        let actual = hash.finalize().map { String(format: "%02x", $0) }.joined()
        guard count == size, actual == digest else { throw UpdateError.archive }
    }

    static func check(current: String) async throws -> Self? {
        let key = try signingKey()
        let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: file) }
        try await UpdateTransfer.fetch(manifest, to: file, limit: manifestLimit, timeout: 30)
        return try verified(Data(contentsOf: file), key: key, current: current)
    }
}

// URLSession serializes all delegate calls on its private operation queue.
// Count bytes before writing each block, even when a server omits Content-Length.
final class UpdateTransfer: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let output: FileHandle
    private let limit: Int
    private let completion: AsyncThrowingStream<Void, Error>.Continuation
    private var received = 0
    private var failed = false

    private init(output: FileHandle, limit: Int, completion: AsyncThrowingStream<Void, Error>.Continuation) {
        self.output = output
        self.limit = limit
        self.completion = completion
    }

    static func allowed(_ url: URL?) -> Bool {
        guard let url, url.scheme == "https", url.port == nil || url.port == 443,
              url.user == nil, url.password == nil, let host = url.host else { return false }
        return ["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com",
                "github-releases.githubusercontent.com"].contains(host)
    }

    static func fetch(_ url: URL, to file: URL, limit: Int, timeout: TimeInterval) async throws {
        guard allowed(url) else { throw UpdateError.download }
        try Data().write(to: file, options: .withoutOverwriting)
        let (stream, completion) = AsyncThrowingStream<Void, Error>.makeStream()
        let delegate = try UpdateTransfer(output: FileHandle(forWritingTo: file), limit: limit, completion: completion)
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 20
        configuration.timeoutIntervalForResource = timeout
        configuration.urlCache = nil
        configuration.httpCookieStorage = nil
        configuration.urlCredentialStorage = nil
        let session = URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: url)
        request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        session.dataTask(with: request).resume()
        for try await _ in stream {}
        try Task.checkCancellation()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(Self.allowed(request.url) ? request : nil)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void) {
        failed = !Self.allowed(response.url) || (response as? HTTPURLResponse)?.statusCode != 200 ||
            response.expectedContentLength > limit
        completionHandler(failed ? .cancel : .allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard !failed, data.count <= limit - received else { failed = true; dataTask.cancel(); return }
        do {
            try output.write(contentsOf: data)
            received += data.count
        } catch { failed = true; dataTask.cancel() }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        do { try output.close() } catch { failed = true }
        if failed || error != nil || received == 0 { completion.finish(throwing: UpdateError.download) }
        else { completion.finish() }
    }
}

enum AppReplacement {
    static let identifier = "local.miaobiao.CatCursor"

    static func verifyBundle(_ app: URL, version: String) throws {
        let plist = app.appending(path: "Contents/Info.plist")
        guard try app.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink != true,
              let data = try? Data(contentsOf: plist),
              let info = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
              info["CFBundleIdentifier"] as? String == identifier,
              info["CFBundleExecutable"] as? String == "AnimalCursor",
              info["CFBundleShortVersionString"] as? String == version,
              info["CFBundlePackageType"] as? String == "APPL" else { throw UpdateError.bundle }
        var code: SecStaticCode?
        let flags = SecCSFlags(rawValue: kSecCSStrictValidate | kSecCSCheckAllArchitectures | kSecCSCheckNestedCode)
        guard SecStaticCodeCreateWithPath(app as CFURL, [], &code) == errSecSuccess, let code,
              SecStaticCodeCheckValidity(code, flags, nil) == errSecSuccess else { throw UpdateError.bundle }
    }

    private static func exchange(_ live: URL, _ staged: URL) throws {
        let result = live.withUnsafeFileSystemRepresentation { a in
            staged.withUnsafeFileSystemRepresentation { b in
                guard let a, let b else { return Int32(-1) }
                return renamex_np(a, b, UInt32(RENAME_SWAP))
            }
        }
        guard result == 0 else { throw UpdateError.location }
    }

    // Both directories must be on the same volume. The old bundle stays at
    // the staged path until Launch Services reports a healthy new instance.
    static func activate(live: URL, staged: URL, launch: @Sendable (URL) async throws -> Void) async throws {
        try Task.checkCancellation()
        try exchange(live, staged)
        do {
            try await launch(live)
        } catch {
            do { try exchange(live, staged) } catch { throw UpdateError.rollback }
            throw UpdateError.restart
        }
    }

    static func install(_ release: MacRelease, current: String, live: URL,
                        launch: @Sendable (URL) async throws -> Void) async throws {
        let manager = FileManager.default
        guard try ReleaseVersion(release.version) > ReleaseVersion(current),
              live.pathExtension == "app", manager.isWritableFile(atPath: live.deletingLastPathComponent().path),
              (try? live.resourceValues(forKeys: [.volumeIsReadOnlyKey]).volumeIsReadOnly) == false
        else { throw UpdateError.location }
        let dir = try manager.url(for: .itemReplacementDirectory, in: .userDomainMask,
                                  appropriateFor: live, create: true)
        var keepBackup = false
        defer { if !keepBackup { try? manager.removeItem(at: dir) } }
        let archive = dir.appending(path: MacRelease.assetName)
        try await UpdateTransfer.fetch(release.archive, to: archive, limit: release.size, timeout: 360)
        try release.verifyArchive(archive)
        let expanded = dir.appending(path: "expanded", directoryHint: .isDirectory)
        try manager.createDirectory(at: expanded, withIntermediateDirectories: false)
        let ditto = Process()
        ditto.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        ditto.arguments = ["-x", "-k", archive.path, expanded.path]
        ditto.standardInput = FileHandle.nullDevice
        ditto.standardOutput = FileHandle.nullDevice
        ditto.standardError = FileHandle.nullDevice
        try ditto.run()
        ditto.waitUntilExit()
        guard ditto.terminationStatus == 0 else { throw UpdateError.archive }
        let staged = expanded.appending(path: "动物光标.app", directoryHint: .isDirectory)
        try verifyBundle(staged, version: release.version)
        // Serialize concurrent copies and re-read the on-disk version before swapping.
        let lock = try FileHandle(forReadingFrom: live.appending(path: "Contents/Info.plist"))
        defer { try? lock.close() }
        guard flock(lock.fileDescriptor, LOCK_EX | LOCK_NB) == 0 else { throw UpdateError.location }
        try verifyBundle(live, version: current)
        do { try await activate(live: live, staged: staged, launch: launch) }
        catch UpdateError.rollback { keepBackup = true; throw UpdateError.rollback }
    }
}

@MainActor
final class UpdateController: NSObject {
    var onChange: (() -> Void)?
    private var timer: Timer?
    private var operation: Task<Void, Never>?
    private var checkingAutomatically = false
    private(set) var relaunching = false
    private(set) var label = "检查更新…"
    let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "开发版"
    var busy: Bool { operation != nil }
    var automatic: Bool { UserDefaults.standard.object(forKey: "automaticUpdates") as? Bool ?? true }

    func schedule() {
        timer?.invalidate()
        guard automatic else { return }
        let timer = Timer(fireAt: Date(timeIntervalSinceNow: 8), interval: 6 * 3600,
                          target: self, selector: #selector(periodicCheck), userInfo: nil, repeats: true)
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    func stop() {
        timer?.invalidate()
        operation?.cancel()
    }

    func toggle() {
        UserDefaults.standard.set(!automatic, forKey: "automaticUpdates")
        if !automatic, checkingAutomatically, !relaunching { operation?.cancel() }
        schedule()
        onChange?()
    }

    @objc private func periodicCheck() {
        if automatic { check(manual: false) }
    }

    func check(manual: Bool) {
        guard !busy else { return }
        checkingAutomatically = !manual
        label = "正在检查更新…"
        operation = Task {
            defer {
                operation = nil
                checkingAutomatically = false
                onChange?()
            }
            await performCheck(manual: manual)
        }
        onChange?()
    }

    private func performCheck(manual: Bool) async {
        var found: MacRelease?
        defer { if label.hasPrefix("正在") { label = "检查更新…" } }
        do {
            guard let release = try await MacRelease.check(current: version) else {
                if manual { _ = alert("已是最新版本", "当前版本为动物光标 \(version)。") }
                return
            }
            found = release
            try Task.checkCancellation()
            if manual && !alert("发现动物光标 \(release.version)", "安装后会自动重启动物光标。", action: "立即更新") { return }
            label = "正在更新至 \(release.version)…"
            onChange?()
            try await AppReplacement.install(release, current: version, live: Bundle.main.bundleURL) { url in
                try await self.relaunch(url)
            }
            relaunching = false
            NSApp.terminate(nil)
        } catch {
            relaunching = false
            guard !Task.isCancelled else { return }
            if let found { label = "更新 \(found.version) 未完成，重试…" }
            guard manual else { return }
            let message: String
            switch error as? UpdateError {
            case .manifest, .archive, .bundle:
                message = "未能验证更新的签名、文件或版本，已停止安装。"
            case .location:
                message = "无法替换当前位置的动物光标。请下载新版，退出动物光标后将新版拖到“应用程序”文件夹。"
            case .restart:
                message = "新版未能启动，已恢复旧版。"
            case .rollback:
                message = "新版未能启动，原版本保留在备份中。请从发布页重新安装。"
            default:
                message = "请检查网络连接和磁盘空间，稍后重试或从发布页下载安装。"
            }
            let title = found == nil ? "检查更新失败" : "更新未完成"
            if alert(title, message, action: "打开发行页") { NSWorkspace.shared.open(MacRelease.latest) }
        }
    }

    private func relaunch(_ url: URL) async throws {
        relaunching = true
        let configuration = NSWorkspace.OpenConfiguration()
        configuration.createsNewApplicationInstance = true
        configuration.activates = false
        let app = try await NSWorkspace.shared.openApplication(at: url, configuration: configuration)
        guard app.processIdentifier != ProcessInfo.processInfo.processIdentifier,
              app.bundleIdentifier == AppReplacement.identifier else { throw UpdateError.restart }
        for _ in 0..<50 {
            if app.isTerminated { throw UpdateError.restart }
            try await Task.sleep(for: .milliseconds(100))
            if app.isFinishedLaunching { break }
        }
        guard !app.isTerminated, app.isFinishedLaunching else { throw UpdateError.restart }
    }

    private func alert(_ title: String, _ detail: String, action: String? = nil) -> Bool {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = detail
        box.addButton(withTitle: action ?? "好")
        if action != nil { box.addButton(withTitle: "取消") }
        NSApp.activate()
        return box.runModal() == .alertFirstButtonReturn
    }
}
