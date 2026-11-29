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
    var frames: [[String: Any]] = []
    let timescale = track.naturalTimeScale
    while let sample = output.copyNextSampleBuffer() {
      guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
      let time = CMSampleBufferGetPresentationTimeStamp(sample)
      let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:])
      do {
        try handler.perform([pose])
      } catch {
        continue
      }
      guard let observation = pose.results?.first else { continue }
      var payload: [String: Any] = [
        "timeMs": CMTimeGetSeconds(time) * 1000,
        "joints": Self.joints2d(observation)
      ]
      if #available(iOS 17.0, *) {
        payload["joints3d"] = Self.joints3d(buffer: buffer)
      }
      _ = timescale
      frames.append(payload)
    }
    promise.resolve(frames)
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
        "confidence": point.confidence
      ]
    }
  }

  @available(iOS 17.0, *)
  private static func joints3d(buffer: CVPixelBuffer) -> [[String: Any]] {
    let request = VNDetectHumanBodyPose3DRequest()
    let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:])
    do {
      try handler.perform([request])
    } catch {
      return []
    }
    guard let observation = request.results?.first else { return [] }
    let names: [(VNHumanBodyPose3DObservation.JointName, String)] = [
      (.centerHead, "nose"),
      (.leftShoulder, "leftShoulder"),
      (.rightShoulder, "rightShoulder"),
      (.leftHip, "leftHip"),
      (.rightHip, "rightHip")
    ]
    return names.compactMap { pair in
      guard let point = try? observation.recognizedPoint(pair.0) else { return nil }
      return [
        "name": pair.1,
        "x": point.position.columns.3.x,
        "y": point.position.columns.3.y,
        "z": point.position.columns.3.z,
        "confidence": 1
      ]
    }
  }
}
