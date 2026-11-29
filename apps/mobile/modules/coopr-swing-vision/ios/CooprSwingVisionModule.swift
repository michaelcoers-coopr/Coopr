import ExpoModulesCore
import Vision
import AVFoundation
import CoreMedia

/// Reads a recorded clip on the phone after the swing.
/// 2D body pose on every frame. 3D joints only when iOS 17 is present.
/// The file is not uploaded.
public class CooprSwingVisionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CooprSwingVision")

    AsyncFunction("readClip") { (uri: String, promise: Promise) in
      self.read(uri: uri, promise: promise)
    }
  }

  private func read(uri: String, promise: Promise) {
    let url = URL(string: uri) ?? URL(fileURLWithPath: uri)
    let asset = AVURLAsset(url: url)
    guard let track = asset.tracks(withMediaType: .video).first else {
      promise.reject("NO_VIDEO", "The clip has no video track.")
      return
    }
    let reader: AVAssetReader
    do {
      reader = try AVAssetReader(asset: asset)
    } catch {
      promise.reject("READER", "The clip could not be opened on this phone.")
      return
    }
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
    ])
    output.alwaysCopiesSampleData = false
    reader.add(output)
    guard reader.startReading() else {
      promise.reject("READER", "The clip could not be read.")
      return
    }
    let pose = VNDetectHumanBodyPoseRequest()
    let orientation = Self.orientation(from: track.preferredTransform)
    let upright = Self.uprightSize(track: track, orientation: orientation)
    var frames: [[String: Any]] = []
    while let sample = output.copyNextSampleBuffer() {
      guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
      let time = CMSampleBufferGetPresentationTimeStamp(sample)
      let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: orientation, options: [:])
      do {
        try handler.perform([pose])
      } catch {
        continue
      }
      guard let observation = pose.results?.first else { continue }
      let joints = Self.joints2d(observation)
      var payload: [String: Any] = [
        "timeMs": CMTimeGetSeconds(time) * 1000,
        "width": upright.width,
        "height": upright.height,
        "orientation": Self.orientationName(orientation),
        "joints": joints
      ]
      if #available(iOS 17.0, *) {
        payload["joints3d"] = Self.joints3d(buffer: buffer, orientation: orientation, flat: joints)
      }
      frames.append(payload)
    }
    promise.resolve(frames)
  }

  /// AVAssetTrack.preferredTransform, same branches as orientationFromTransform in the TypeScript package.
  static func orientation(from transform: CGAffineTransform) -> CGImagePropertyOrientation {
    let a = transform.a
    let b = transform.b
    let c = transform.c
    let d = transform.d
    if a == 0 && b == 1 && c == -1 && d == 0 { return .right }
    if a == 0 && b == -1 && c == 1 && d == 0 { return .left }
    if a == -1 && b == 0 && c == 0 && d == -1 { return .down }
    return .up
  }

  private static func orientationName(_ orientation: CGImagePropertyOrientation) -> String {
    switch orientation {
    case .down: return "down"
    case .left: return "left"
    case .right: return "right"
    default: return "up"
    }
  }

  /// Vision is given this orientation, so its points are already in the upright image.
  /// Width and height follow that upright frame for the aspect-ratio conversion.
  private static func uprightSize(track: AVAssetTrack, orientation: CGImagePropertyOrientation) -> CGSize {
    let size = track.naturalSize
    switch orientation {
    case .left, .right, .leftMirrored, .rightMirrored:
      return CGSize(width: size.height, height: size.width)
    default:
      return size
    }
  }

  private static func joints2d(_ observation: VNHumanBodyPoseObservation) -> [[String: Any]] {
    let names: [(VNHumanBodyPoseObservation.JointName, String)] = [
      (.nose, "nose"),
      (.neck, "neck"),
      (.leftShoulder, "leftShoulder"),
      (.rightShoulder, "rightShoulder"),
      (.leftHip, "leftHip"),
      (.rightHip, "rightHip"),
      (.leftWrist, "leftWrist"),
      (.rightWrist, "rightWrist"),
      (.leftAnkle, "leftAnkle"),
      (.rightAnkle, "rightAnkle")
    ]
    return names.compactMap { pair in
      guard let point = try? observation.recognizedPoint(pair.0), point.confidence > 0 else { return nil }
      // Vision's origin is the lower left. The analysis package uses image y-down.
      return [
        "name": pair.1,
        "x": point.location.x,
        "y": 1 - point.location.y,
        "confidence": Double(point.confidence)
      ]
    }
  }

  @available(iOS 17.0, *)
  private static func joints3d(buffer: CVPixelBuffer, orientation: CGImagePropertyOrientation, flat: [[String: Any]]) -> [[String: Any]] {
    let request = VNDetectHumanBodyPose3DRequest()
    let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: orientation, options: [:])
    do {
      try handler.perform([request])
    } catch {
      return []
    }
    guard let observation = request.results?.first else { return [] }
    let names: [(VNHumanBodyPose3DObservation.JointName, String)] = [
      (.centerHead, "centerHead"),
      (.leftShoulder, "leftShoulder"),
      (.rightShoulder, "rightShoulder"),
      (.leftHip, "leftHip"),
      (.rightHip, "rightHip")
    ]
    return names.compactMap { pair in
      guard let point = try? observation.recognizedPoint(pair.0) else { return nil }
      guard let confidence = Self.confidence2d(named: pair.1, in: flat) else { return nil }
      return [
        "name": pair.1,
        "x": point.position.columns.3.x,
        "y": point.position.columns.3.y,
        "z": point.position.columns.3.z,
        "confidence": confidence
      ]
    }
  }

  /// 3D points keep the 2D confidence of the same joint. centerHead uses the nose. No invented 1.
  private static func confidence2d(named name: String, in joints: [[String: Any]]) -> Double? {
    let wanted = name == "centerHead" ? "nose" : name
    for joint in joints {
      guard let jointName = joint["name"] as? String, jointName == wanted else { continue }
      if let number = joint["confidence"] as? NSNumber { return number.doubleValue }
      return nil
    }
    return nil
  }
}
