import ExpoModulesCore
import Vision
import AVFoundation
import CoreMedia

/// Reads a recorded clip on the phone after the swing.
/// 2D body pose on the clip. 240 fps keeps every 4th frame. 3D joints only on iOS 17.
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
    Task {
      do {
        let tracks = try await asset.loadTracks(withMediaType: .video)
        guard let track = tracks.first else {
          promise.reject("NO_VIDEO", "The clip has no video track.")
          return
        }
        let transform = try await track.load(.preferredTransform)
        let natural = try await track.load(.naturalSize)
        let nominal = try await track.load(.nominalFrameRate)
        let reader = try AVAssetReader(asset: asset)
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
        let orientation = Self.orientation(from: transform)
        let upright = Self.uprightSize(natural, orientation: orientation)
        let stride = Self.frameStride(fps: nominal)
        var frames: [[String: Any]] = []
        var index = 0
        while let sample = output.copyNextSampleBuffer() {
          let keep = stride <= 1 || index % stride == 0
          index += 1
          if !keep { continue }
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
      } catch {
        promise.reject("READER", "The clip could not be opened on this phone.")
      }
    }
  }

  /// Same angle buckets as orientationFromTransform. A near-90° matrix still counts.
  static func orientation(from transform: CGAffineTransform) -> CGImagePropertyOrientation {
    let degrees = atan2(transform.b, transform.a) * 180 / .pi
    let norm = (degrees.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360)
    if norm >= 45 && norm < 135 { return .right }
    if norm >= 135 && norm < 225 { return .down }
    if norm >= 225 && norm < 315 { return .left }
    return .up
  }

  /// 240 fps keeps every 4th frame. 120 fps keeps every 2nd. Slower clips keep each frame.
  static func frameStride(fps: Float) -> Int {
    if fps < 90 { return 1 }
    if fps >= 180 { return 4 }
    return 2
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
  private static func uprightSize(_ size: CGSize, orientation: CGImagePropertyOrientation) -> CGSize {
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
