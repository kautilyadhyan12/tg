# 2026-12-29 · The camera follows the phone, upright or on its side: the plan (exercise folder 1; branch `phone-on-its-side-plan`)

- **Why:** Kd asked how the camera works for an exercise that needs the phone on its side, since an upright phone does not get
  the whole of a lying body, and asked for a plan before any building. A plan only: no code, on Fable 5.2 at his go.
- **Read, 2026-12-29:** on a phone the app is held upright (`apps/mobile/plugins/screenTurn.js`, `modules/screen-turn`); only a
  tablet or an opened folding phone turns, and the camera is set up again when one does (`PoseCameraView.kt`, `turns`). The
  picture the model reads on a phone is 480 by 640. No exercise's data asks for a phone on its side. Which way is down is
  already read from the phone's own sensor with every answer (`apps/mobile/src/camera/poseFrame.ts`, `downOf`).
- **Measured, 2026-12-29:** of the 320 readings of Kd's real videos in `packages/movement/test/movement-points`, 91 are wider
  than tall, 227 taller than wide and 2 square (each file's own `picture` width and height, read by a script). The proof passes on
  all of them, so the count holds on a wide picture today; what is missing is the phone's camera screen.
- **Not tried:** a phone laid on its side today. Its picture reaches the model a quarter turn round; whether a count holds so is
  unverified.
- **Planned (ROADMAP 53q), Kd's go:** 53q-i, the camera screen turns with the phone, Android and iPhone, the wide screen drawn and
  shown to him first; 53q-ii, each exercise's own way from its real videos, the one line before the set, and the new line in the
  list of spec Part 2 §12.4. Both **Ordinary**; **Opus xhigh** (53q-ii's rule that picks an exercise's way is a threshold).
- **Worst thing, for 53q-i's first test:** a member's proper reps not counted after the phone is turned. The same set counts the
  same upright and on its side, and a turn in the middle of a set keeps its count.
- **Kd's click-through, 53q-i:** the phone in his hand, sitting: open the camera, turn the phone, watch it turn. He is never asked
  to stand the phone or to exercise; the count on wide pictures is the laptop's proof on his real wide videos.
- **Open, for 53q-i's own plan:** a member whose phone has its screen's turning switched off still gets the turn on the camera
  screen (the camera reads the phone's sensor itself); a phone lying nearly flat keeps the way it last had.
- **53q-i's guards, told to Kd on 2026-12-29 when he asked whether this could harm the camera's work** (*"will it damage camer
  awork and exercise not detecting ?"*): (1) nothing in `packages/movement` changes, so every exercise's proof stands as it is;
  (2) a phone stood upright gets today's picture and today's setup exactly, held by a test; (3) the way is fixed once a set
  begins, and turns only before the set or after the phone was picked up and moved, which stops the count today already, so a
  phone leaning on the floor never flips in a set; (4) unsure (no sensor reading, a phone nearly flat) means upright, as today;
  (5) before its merge the same real videos are read on the phone both ways and count the same, and the camera's lag is measured
  before and after. Read that day: the phone's own model has read 92 wide videos of the 330 in `test/phone-points` (236 tall, 2
  square), and `cameraRules.test.ts` already holds which way is down for a picture turned 90 and 270.
- **Added to 53q-ii the same day, Kd's own:** the phone shown turning, a small moving picture with its line, in three places (the
  exercise's page before Start; before a camera exercise in a workout; between two exercises of a workout when the way changes,
  spoken by the coach too, and nothing said when it stays the same). The coach's new lines are recorded by Kd, as every line is.
- **Next in this folder:** 53q-i.
