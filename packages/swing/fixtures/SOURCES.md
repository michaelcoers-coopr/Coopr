# Swing fixture sources

Nothing here is a reference swing. `accuracyClaim` stays null. The TypeScript tests run the analyzer on these keypoints and do not score them against a coach or another model.

| Fixture | What it is | License |
| --- | --- | --- |
| `synthetic-face-on.json` | Stick-figure keypoints from `packages/swing/scripts/pose-benchmark.mjs` | Synthetic. No video. |
| `normalized-face-on.json` | The same stick figure written as 0–1 points in a 1080×1920 frame | Synthetic. No video. |
| `kanagawa-2023.json` | MediaPipe Pose Landmarker lite on Nesnad’s slow-motion practice clip, every third frame | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), author Nesnad. Also offered under GFDL 1.2. https://commons.wikimedia.org/wiki/File:Golf_swing_practice_-_Kanagawa_-_slow_motion_-_2023_June_13.webm |
| `nesnad-2021.json` | MediaPipe Pose Landmarker lite on Nesnad’s slow-motion practice clip, every third frame | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), author Nesnad. Also offered under GFDL 1.2. https://commons.wikimedia.org/wiki/File:Manpracticinggolfswing-slowmotion-2021-3-24.webm |

MediaPipe Pose Landmarker (the `pose_landmarker_lite` task model) is Apache-2.0: https://github.com/google-ai-edge/mediapipe

The clips were read locally and are not stored in this repo. Rebuild the two pose files with `python3 packages/swing/scripts/mediapipe_pose.py` after the model and the clips are on disk. Image y is down. Neck is the midpoint of the shoulders.

On both clips the wrist points do not travel a full swing (the hands leave the confident track). The analyzer refuses those files. That is not a score and not a comparison with another model.
