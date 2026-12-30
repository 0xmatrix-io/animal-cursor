import CryptoKit
import Foundation
import Testing
@testable import AnimalCursor

private struct TestRelease {
    let signer = Curve25519.Signing.PrivateKey()
    let file = Data("simulated signed package".utf8)

    func envelope(version: String = "1.8.0", product: String = "animal-cursor", schema: Int = 1,
                  name: String = MacRelease.assetName, size: Int? = nil, digest: String? = nil,
                  modifyAfterSigning: Bool = false) throws -> Data {
        let hash = digest ?? SHA256.hash(data: file).map { String(format: "%02x", $0) }.joined()
        let doc: [String: Any] = [
            "product": product, "version": version, "schema": schema,
            "windows": ["name": "windows.exe"],
            "macos": ["name": name, "size": size ?? file.count, "sha256": hash] as [String: Any]
        ]
        var payload = try JSONSerialization.data(withJSONObject: doc, options: .prettyPrinted)
        let signature = try signer.signature(for: payload)
        if modifyAfterSigning { payload.append(32) }
        return try JSONEncoder().encode(["payload": payload.base64EncodedString(),
                                         "signature": signature.base64EncodedString()])
    }

    func release(_ data: Data) throws -> MacRelease? {
        try MacRelease.verified(data, key: signer.publicKey, current: "1.7.0")
    }
}

private func scratchFolder() throws -> URL {
    let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: false)
    return dir
}

@Test func verifiesExactSignedBytesAndOnlyAcceptsNewerNumericVersions() throws {
    let fixture = TestRelease()
    let data = try fixture.envelope(version: "1.10.0")
    let release = try #require(try fixture.release(data))
    #expect(release.version == "1.10.0")
    #expect(MacRelease.manifest.absoluteString == "https://github.com/0xmatrix-io/animal-cursor/releases/latest/download/animal-cursor-update.json")
    #expect(release.archive.absoluteString == "https://github.com/0xmatrix-io/animal-cursor/releases/download/v1.10.0/AnimalCursor-macOS-arm64.zip")
    for version in ["1.7.0", "1.6.99", "0.99.0"] {
        let result = try fixture.release(fixture.envelope(version: version))
        #expect(result == nil)
    }
    #expect(throws: UpdateError.manifest) { try TestRelease().release(data) }
    #expect(throws: UpdateError.manifest) { try fixture.release(fixture.envelope(modifyAfterSigning: true)) }
}

@Test(arguments: ["1.7", "2", "02.0.0", "1..0", "1.7.1-beta", "1.7.2.0", "1.7.-1",
                  "1.7.1/", "1.7.1\n", "+2.0.0", "1.7.4294967296", "1.7.２"])
func rejectsMalformedVersionsEvenWithValidSignatures(version: String) throws {
    let fixture = TestRelease()
    let data = try fixture.envelope(version: version)
    #expect(throws: UpdateError.manifest) { try fixture.release(data) }
}

@Test func rejectsWrongProductsAssetsAndMalformedEnvelopes() throws {
    let fixture = TestRelease()
    let cases = try [
        fixture.envelope(product: "other"), fixture.envelope(schema: 2),
        fixture.envelope(name: "../AnimalCursor-macOS-arm64.zip"), fixture.envelope(size: 0),
        fixture.envelope(size: MacRelease.maxBytes + 1), fixture.envelope(digest: "zz"),
        fixture.envelope(digest: String(repeating: "A", count: 64)),
        Data(#"{"payload":"AA==","signature":"AA=="}"#.utf8),
        Data(repeating: 32, count: MacRelease.manifestLimit + 1)
    ]
    for data in cases { #expect(throws: UpdateError.manifest) { try fixture.release(data) } }
    #expect(UpdateTransfer.allowed(MacRelease.manifest))
    #expect(UpdateTransfer.allowed(URL(string: "https://release-assets.githubusercontent.com/github-production-release-asset/test")))
    for rejected in ["http://github.com/a", "https://github.com.example.org/a",
                     "https://user@github.com/a", "https://github.com:9999/a", "file:///tmp/a"] {
        #expect(!UpdateTransfer.allowed(URL(string: rejected)))
    }
}

@Test func verifiesArchiveBeforeExtractionAndRejectsModification() throws {
    let fixture = TestRelease()
    let release = try #require(try fixture.release(fixture.envelope()))
    let dir = try scratchFolder()
    defer { try? FileManager.default.removeItem(at: dir) }
    let file = dir.appending(path: "archive")
    try fixture.file.write(to: file)
    try release.verifyArchive(file)
    for invalid in [Data(fixture.file.dropLast()), fixture.file + Data([1]), Data(repeating: 0, count: release.size)] {
        try invalid.write(to: file)
        #expect(throws: UpdateError.archive) { try release.verifyArchive(file) }
    }
}

@Test func refusesUnsignedOrMismatchedBundles() throws {
    let dir = try scratchFolder()
    defer { try? FileManager.default.removeItem(at: dir) }
    let live = dir.appending(path: "动物光标.app")
    let contents = live.appending(path: "Contents")
    try FileManager.default.createDirectory(at: contents, withIntermediateDirectories: true)
    for (identifier, version) in [(AppReplacement.identifier, "1.8.0"), ("other", "1.8.0"),
                                  (AppReplacement.identifier, "0.1.0")] {
        let info = ["CFBundleIdentifier": identifier, "CFBundleShortVersionString": version,
                    "CFBundleExecutable": "AnimalCursor", "CFBundlePackageType": "APPL"]
        let plist = try PropertyListSerialization.data(fromPropertyList: info, format: .xml, options: 0)
        try plist.write(to: contents.appending(path: "Info.plist"))
        #expect(throws: UpdateError.bundle) { try AppReplacement.verifyBundle(live, version: "1.8.0") }
    }
}

@Test(arguments: [false, true])
func atomicUpgradeRestoresOriginalOnLaunchFailure(failure: Bool) async throws {
    let dir = try scratchFolder()
    defer { try? FileManager.default.removeItem(at: dir) }
    let live = dir.appending(path: "动物光标.app")
    let staged = dir.appending(path: "new/动物光标.app")
    for (app, value) in [(live, "before"), (staged, "after")] {
        try FileManager.default.createDirectory(at: app, withIntermediateDirectories: true)
        try Data(value.utf8).write(to: app.appending(path: "version"))
    }
    do {
        try await AppReplacement.activate(live: live, staged: staged) { app in
            let version = try String(contentsOf: app.appending(path: "version"), encoding: .utf8)
            #expect(version == "after")
            if failure { throw UpdateError.restart }
        }
        #expect(!failure)
    } catch {
        #expect(failure && error as? UpdateError == .restart)
    }
    let installed = try String(contentsOf: live.appending(path: "version"), encoding: .utf8)
    let backup = try String(contentsOf: staged.appending(path: "version"), encoding: .utf8)
    #expect(installed == (failure ? "before" : "after"))
    #expect(backup == (failure ? "after" : "before"))
}

@Test func failedSwapPreservesOriginalAndDoesNotLaunch() async throws {
    let dir = try scratchFolder()
    defer { try? FileManager.default.removeItem(at: dir) }
    let live = dir.appending(path: "动物光标.app")
    try FileManager.default.createDirectory(at: live, withIntermediateDirectories: false)
    do {
        try await AppReplacement.activate(live: live, staged: dir.appending(path: "missing")) { _ in
            Issue.record("A failed swap must not launch anything")
        }
        Issue.record("Missing stage should fail")
    } catch { #expect(error as? UpdateError == .location) }
    #expect(FileManager.default.fileExists(atPath: live.path))
}
