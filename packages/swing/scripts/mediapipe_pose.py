"""Run MediaPipe Pose Landmarker on local clips and write keypoint fixtures.

MediaPipe is Apache-2.0. This does not compare the points to a reference.
Videos are read from disk and are not copied into the repo.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

ROOT = Path(__file__).resolve().parents[1]
MODEL = Path("/tmp/swing-clips/pose_landmarker_lite.task")

JOINTS = {
    "nose": 0,
    "leftShoulder": 11,
    "rightShoulder": 12,
    "leftWrist": 15,
    "rightWrist": 16,
    "leftHip": 23,
    "rightHip": 24,
    "leftAnkle": 27,
    "rightAnkle": 28,
}

CLIPS = [
    {
        "id": "kanagawa-2023",
        "path": "/tmp/swing-clips/kanagawa.webm",
        "source": "Nesnad. Golf swing practice, Kanagawa, slow motion, 13 June 2023.",
        "url": "https://commons.wikimedia.org/wiki/File:Golf_swing_practice_-_Kanagawa_-_slow_motion_-_2023_June_13.webm",
        "license": "CC BY 4.0. Author Nesnad. Also offered under GFDL 1.2.",
    },
    {
        "id": "nesnad-2021",
        "path": "/tmp/swing-clips/nesnad-2021.webm",
        "source": "Nesnad. Man practicing golf swing, slow motion, 24 March 2021.",
        "url": "https://commons.wikimedia.org/wiki/File:Manpracticinggolfswing-slowmotion-2021-3-24.webm",
        "license": "CC BY 4.0. Author Nesnad. Also offered under GFDL 1.2.",
    },
]


def frames_for(path: str, landmarker: vision.PoseLandmarker) -> list[dict]:
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    width = cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1
    height = cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 1
    scale = 640 / width if width > 640 else 1
    out_w = width * scale
    out_h = height * scale
    frames = []
    index = 0
    while True:
        ok, image = cap.read()
        if not ok:
            break
        if index % 3 != 0:
            index += 1
            continue
        if scale != 1:
            image = cv2.resize(image, (int(out_w), int(out_h)))
        rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        time_ms = int(round(index * 1000 / fps))
        result = landmarker.detect_for_video(mp_image, time_ms)
        index += 1
        if not result.pose_landmarks:
            continue
        pose = result.pose_landmarks[0]
        joints = []
        for name, landmark_index in JOINTS.items():
            point = pose[landmark_index]
            joints.append(
                {
                    "name": name,
                    "x": round(point.x * out_w, 2),
                    "y": round(point.y * out_h, 2),
                    "confidence": round(float(point.visibility or 0), 3),
                }
            )
        left = pose[11]
        right = pose[12]
        joints.append(
            {
                "name": "neck",
                "x": round(((left.x + right.x) / 2) * out_w, 2),
                "y": round(((left.y + right.y) / 2) * out_h, 2),
                "confidence": round(min(float(left.visibility or 0), float(right.visibility or 0)), 3),
            }
        )
        frames.append({"timeMs": time_ms, "joints": joints})
    cap.release()
    return frames


def main() -> None:
    if not MODEL.exists():
        print("Pose model missing. Fixtures were not regenerated.", file=sys.stderr)
        sys.exit(0)
    options = vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(MODEL)),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
    )
    for clip in CLIPS:
        if not Path(clip["path"]).exists():
            print(f"Missing {clip['path']}. Skipped.")
            continue
        landmarker = vision.PoseLandmarker.create_from_options(options)
        frames = frames_for(clip["path"], landmarker)
        landmarker.close()
        payload = {
            "id": clip["id"],
            "source": clip["source"],
            "url": clip["url"],
            "license": clip["license"],
            "pose": "MediaPipe Pose Landmarker lite, Apache-2.0. Every third frame. Image y is down.",
            "accuracyClaim": None,
            "frames": frames,
        }
        dest = ROOT / "fixtures" / f"{clip['id']}.json"
        dest.write_text(json.dumps(payload) + "\n")
        print(f"Wrote {dest} ({len(frames)} frames). No accuracy claim.")


if __name__ == "__main__":
    main()
