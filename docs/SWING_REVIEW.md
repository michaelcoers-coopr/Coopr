# Swing review • WS05 • December 13, 2026

Open More → Swing review, Analysis → Swing review or Practice → Review a swing video. Review is disabled during a restricted round. No completed rounds required. No coaching appears until the golfer has marked and confirmed all three checkpoints.

## How to use it

Film one golfer with a fixed, level phone. Include the whole body and club in a normal-speed clip up to 12 s and 80 MB. Keep the angle and club consistent for comparisons. Use the timeline or half-speed playback to find first movement, the top and contact. The 1/60 s controls move the time cursor. A low-frame-rate clip can repeat frames. Check each overlay. Select a joint to correct or remove its dot. Tap the clubhead at each checkpoint for a dotted reference line. It does not measure ball flight.

The optional scale needs a standing frame in the same plane. Enter the player's height in inches and mark crown and ground at the feet. Without that reference, the change in nose position is a percentage of frame height. Different depth, camera movement and perspective distort these results. Torso tilt uses the shoulder and hip midpoints and the vertical image axis. Knee flexion is a projected angle. No 3D hip turn, ball speed, medical diagnosis, skill score or named-player match is inferred.

Tempo divides start-to-top time by top-to-impact time. The ±0.3 band is a COOPR practice cue. The reference is shared by different ability levels. A particular ratio does not establish swing quality. See [Garmin Tempo Training](https://support.garmin.com/en-US/?faq=NljA2uNqkv4XQCj9pB66A6&tab=topics), [Tour Tempo](https://tourtempo.com/pages/tour-tempo-app) and [the amateur full-swing study](https://pmc.ncbi.nlm.nih.gov/articles/PMC10200153/).

## Data flow

The selected club can display the median from its largest individual simulator carry profile. The clip does not establish a shot-to-reading match. Review never writes to Bag, training profiles, shared rounds or analysis. Up to six reviews are available for comparison while this screen is open. Leaving ends the session. Exports are initiated by the golfer. Reports include three annotated frames. The MP4 is silent, 1080 × 1350 at 24 fps with pose samples every third output frame. Pose can lag fast motion. A left wrist trail and manually marked club positions are separate. H.264 encoding depends on device WebCodecs support. The PDF remains available independently. The native share sheet uses a temporary cache file. A system interruption can leave cache data. Review retention, consent and minors before external testing.

## Model and dependencies

[Google MoveNet SinglePose Lightning v4](https://www.kaggle.com/models/google/movenet/tfJs/singlepose-lightning/4) runs locally in the Expo DOM component using TensorFlow.js. Archive SHA-256 is 28b9a96dde847d2c5dd0d44ddd131d6dfd388b8a014a4535dc31b4059ce61765. The graph is unchanged. Weights are the manifest shards concatenated in order, base64-encoded as a JSON string to bundle offline. Components, notices and third-party license text are under apps/mobile/src/swing. The confidence cutoff of 0.4 is a display heuristic. Review every landmark. A frame can be marked manually if inference is unavailable.

## Private device gate

Install a new binary containing React Native WebView. Never send this as an update to an incompatible client. Test both iPhone and Android in airplane mode on fresh launches. Verify the media chooser and cancellation, rotated phone footage, 30/60 fps, low light, front and side angles, obscured joints, replay, failed codec messaging, file sharing, one-page output, clean exit and restricted rounds. Check temperature, memory, cancellation and export playback on each phone. Compare frame choices and overlays with a coach on consented real swings before making accuracy claims.

## Build 5 · Swing Lab 2.0 · December 14

In practice, open More → Swing review. Choose a full, fixed-camera swing and tap Find checkpoints. Keep the phone still, with both shoulders, hips and hands visible. The scan uses the existing offline model, takes up to 100 initial samples, then samples around three candidate times. It looks for a rise, return and follow-through of the wrists relative to the shoulders. Start approximates takeaway, Top is a high-hand position, Impact estimates a return to address height, and optional Finish uses high hands after impact. Check contact visually before confirming. The scan cannot see actual ball contact. Manual marks take priority, including when scanning after a manual mark. A scan with insufficient evidence still supports manual timing.

Motion replay pairs sampled frames with a 2D skeleton. Choose Compare another swing, scan and confirm the next clip, then choose an earlier swing from the comparison menu. Play in sync uses equal playback time for each phase, so compare actual timing with the tempo values. If either review lacks motion samples, compare still checkpoints. Only show Finish in comparison when both clips have one. Sampled images can lag fast motion or show partial tracking. Replay stays on this device, in memory for this session only. Exports retain the original three checkpoint report and separate annotated movie.

Hip sway is the horizontal displacement of the hip midpoint. Chest lift uses the shoulder midpoint's upward displacement. Head shift is the distance the nose moves. All are relative to Start. A plus sign indicates screen right or up. Values use percent of frame height or estimated inches with a valid height reference. Compare the same club and view. Confirm estimates with real footage before relying on them. For device QA, test canceling the scan, camera roll orientation, re-marking impact, an obscured swing, two different tempos, clearing the session and the existing private device gate.

## Build 6 · Swing Lab 2.1 · December 14

Open More → Swing review. Choose the exact club, confirm your checkpoints and use Save swing summary if you want to keep the numbers. Saving is optional. Re-marking the current review gives you an update option. Mark one personal best per club yourself. Your next comparison uses that swing's tempo and timing for the practice plan. Select a new clip for another entry. Compare another swing still offers synchronized playback only within the current session.

Match a simulator shot lists unused, individual simulator carries for the exact unambiguous club in your local Bag. Import TrackMan shots through Bag first. Check the source, local shot number and carry before selecting a shot. The number refers to the local list, not an identifier from TrackMan. A link is a manual association only. It does not update the caddie, verify ball flight or import session averages. The Bag median remains separate. No online TrackMan connection is involved.

On the review landing screen, open Saved swings → Progress by club. Each entry includes review time, club, backswing and downswing durations, two-dimensional movement estimates from Start to Impact, personal best selection and any chosen local shot ID and carry. A chart appears with three entries and shows the latest ten ratios in order. An increasing ratio alone is not a measure of skill. Use Delete swing for one entry, or Clear saved swings for all clubs. Both ask for confirmation. Removing summaries leaves source records, exported files and original video untouched.

Summaries use a dedicated local key in native SQLite or browser storage. They exclude names, images, source video, body coordinates and audio. At 100 summaries a new save requires removing an existing entry. Read failure blocks updates until reload or explicit clearing. No cloud sync, additional permission or encryption layer was added. Native restart, deletion, backup behavior, device protection and restricted-round checks remain part of the release review. Privacy disclosures and retention require legal review before external testing.
