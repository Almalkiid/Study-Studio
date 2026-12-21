// swift-tools-version:5.9
// Lets the engine and its tests build with `swift test` on any machine, Linux included.
// The app itself is built from StudyStudio.xcodeproj.
import PackageDescription

let package = Package(
    name: "StudyCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    targets: [
        .target(name: "StudyCore", path: "StudyStudio/Core"),
        .testTarget(name: "StudyCoreTests", dependencies: ["StudyCore"], path: "StudyStudioTests"),
    ]
)
