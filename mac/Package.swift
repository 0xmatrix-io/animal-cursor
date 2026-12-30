// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "AnimalCursor",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(name: "AnimalCursor", path: ".",
                          exclude: ["Tests", "build", "build.sh", "Info.plist", "public.key"]),
        .testTarget(name: "CatTests", dependencies: ["AnimalCursor"], path: "Tests")
    ]
)
