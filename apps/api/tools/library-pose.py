"""The Python half of library-media.ts (53m-i): the body's points in an exercise's own clip, read by the phone's own pose
model, and the sheet's drawing of them. Four jobs, and no choosing of its own (library-media-lib.ts chooses):

  clip   every frame of Kd's final.mp4, the model run as over a video: each frame's 33 points as x, y, how sure it is the
         point is seen and that it is in the picture; none where it finds nobody.
  still  one picture (the frame the camera's question shows, as it was made): its 33 points, the model run as over a still.
  body   (62d) how sure the model is that each pixel is the person, 0 to 255, for every frame of a clip or for one picture, at the
         size asked for, one frame's bytes after another; all 0 where it finds nobody. --each reads each frame of a clip alone,
         as over a still, for the check of the made clip.
  draw   that picture with the points library-media.ts kept drawn on it, the camera's lines, rings and corners, for the
         terminal to look at before --write.

Laptop only: it needs mediapipe and cv2. library-media.ts names the model and has checked it is the phone's own.
"""
import argparse
import json
import sys

import cv2
import numpy

# The phone's own: SURE (0.5) in apps/mobile/src/camera/skeleton.ts, and the camera's own detection settings
# (packages/movement/scripts/points.py).
MIN_CONFIDENCE = 0.5
# The camera's lines and joints (apps/mobile/src/camera/skeleton.ts BODY_LINES, BODY_JOINTS).
LINES = [(15, 13), (13, 11), (11, 12), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24), (23, 25), (25, 27), (24, 26), (26, 28)]
JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]
NOSE = 0
ROOM = 0.06
# The look's colours, in cv2's blue, green, red: bodyLine, gold, bodyJoint.
LINE = (245, 253, 255)
GOLD = (107, 214, 255)
JOINT = (8, 9, 10)


def points_of(landmarks):
    return [[p.x, p.y, p.visibility, p.presence] for p in landmarks]


def model_options(vision, BaseOptions, model, mode, masks=False):
    with open(model, "rb") as f:
        buffer = f.read()
    return vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_buffer=buffer),
        running_mode=mode,
        num_poses=1,
        min_pose_detection_confidence=MIN_CONFIDENCE,
        min_pose_presence_confidence=MIN_CONFIDENCE,
        min_tracking_confidence=MIN_CONFIDENCE,
        output_segmentation_masks=masks,
    )


def clip(a):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    cap = cv2.VideoCapture(a.video)
    if not cap.isOpened():
        sys.exit("Cannot read the clip.")
    fps = cap.get(cv2.CAP_PROP_FPS)
    if not fps or fps <= 0:
        sys.exit("The clip does not say its frames a second.")
    frames, size, n = [], None, 0
    with vision.PoseLandmarker.create_from_options(model_options(vision, BaseOptions, a.model, vision.RunningMode.VIDEO)) as model:
        while True:
            ok, img = cap.read()
            if not ok:
                break
            size = size or [img.shape[1], img.shape[0]]
            rgb = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
            r = model.detect_for_video(rgb, int(round(n * 1000 / fps)))
            people = r.pose_landmarks or []
            frames.append({"n": n, "points": points_of(people[0]) if people else None})
            n += 1
    cap.release()
    if size is None:
        sys.exit("The clip has no frames.")
    with open(a.out, "w", encoding="utf8") as f:
        json.dump({"fps": fps, "width": size[0], "height": size[1], "frames": frames}, f)


def still(a):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    img = cv2.imread(a.picture)
    if img is None:
        sys.exit("Cannot read the picture.")
    rgb = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    with vision.PoseLandmarker.create_from_options(model_options(vision, BaseOptions, a.model, vision.RunningMode.IMAGE)) as model:
        r = model.detect(rgb)
    people = r.pose_landmarks or []
    with open(a.out, "w", encoding="utf8") as f:
        json.dump({"width": img.shape[1], "height": img.shape[0], "points": points_of(people[0]) if people else None}, f)


def body(a):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    size = (a.width, a.height)
    as_video = a.video is not None and not a.each

    def frames():
        if a.picture is not None:
            img = cv2.imread(a.picture)
            if img is None:
                sys.exit("Cannot read the picture.")
            yield img
            return
        cap = cv2.VideoCapture(a.video)
        if not cap.isOpened():
            sys.exit("Cannot read the clip.")
        while True:
            ok, img = cap.read()
            if not ok:
                break
            yield img
        cap.release()

    fps = 25.0
    if as_video:
        cap = cv2.VideoCapture(a.video)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        cap.release()
    n = nobody = 0
    mode = vision.RunningMode.VIDEO if as_video else vision.RunningMode.IMAGE
    with vision.PoseLandmarker.create_from_options(model_options(vision, BaseOptions, a.model, mode, True)) as model, open(a.out, "wb") as out:
        for img in frames():
            if (img.shape[1], img.shape[0]) != size:
                img = cv2.resize(img, size, interpolation=cv2.INTER_AREA)
            rgb = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
            r = model.detect_for_video(rgb, int(round(n * 1000 / fps))) if as_video else model.detect(rgb)
            if r.segmentation_masks:
                sure = numpy.squeeze(r.segmentation_masks[0].numpy_view())
                out.write(numpy.clip(numpy.rint(sure * 255), 0, 255).astype(numpy.uint8).tobytes())
            else:
                nobody += 1
                out.write(bytes(a.width * a.height))
            n += 1
    print(json.dumps({"frames": n, "nobody": nobody}))


def draw(a):
    img = cv2.imread(a.picture)
    if img is None:
        sys.exit("Cannot read the picture.")
    with open(a.points, encoding="utf8") as f:
        kept = json.load(f)
    h, w = img.shape[0], img.shape[1]
    s = w / 411  # the screen's points on a phone 411 wide, as the question shows it
    at = [None if p is None else (int(round(p[0] * w)), int(round(p[1] * h))) for p in kept]
    for i, j in LINES:
        if at[i] is not None and at[j] is not None:
            cv2.line(img, at[i], at[j], GOLD, max(1, int(7 * s)), cv2.LINE_AA)
            cv2.line(img, at[i], at[j], LINE, max(1, int(2.5 * s)), cv2.LINE_AA)
    seen = [at[k] for k in JOINTS if at[k] is not None]
    for p in seen:
        cv2.circle(img, p, int(7 * s), JOINT, -1, cv2.LINE_AA)
        cv2.circle(img, p, int(7 * s), LINE, max(1, int(2 * s)), cv2.LINE_AA)
        cv2.circle(img, p, int(2.5 * s), GOLD, -1, cv2.LINE_AA)
    if len(seen) >= 4:
        xs = [p[0] for p in seen]
        ys = [p[1] for p in seen] + ([at[NOSE][1]] if at[NOSE] is not None else [])
        room = (max(ys) - min(ys)) * ROOM
        left, top, right, bottom = min(xs) - room, min(ys) - room * 2, max(xs) + room, max(ys) + room
        arm = min(26 * s, (right - left) / 4)
        for x, y, dx, dy in ((left, top, 1, 1), (right, top, -1, 1), (right, bottom, -1, -1), (left, bottom, 1, -1)):
            corner = [(int(x), int(y + dy * arm)), (int(x), int(y)), (int(x + dx * arm), int(y))]
            cv2.polylines(img, [numpy.array(corner)], False, GOLD, max(1, int(3 * s)), cv2.LINE_AA)
    cv2.imwrite(a.out, img)


def main():
    p = argparse.ArgumentParser()
    jobs = p.add_subparsers(dest="job", required=True)
    c = jobs.add_parser("clip")
    c.add_argument("--video", required=True)
    c.add_argument("--model", required=True)
    c.add_argument("--out", required=True)
    st = jobs.add_parser("still")
    st.add_argument("--picture", required=True)
    st.add_argument("--model", required=True)
    st.add_argument("--out", required=True)
    b = jobs.add_parser("body")
    what = b.add_mutually_exclusive_group(required=True)
    what.add_argument("--video")
    what.add_argument("--picture")
    b.add_argument("--each", action="store_true")
    b.add_argument("--width", type=int, required=True)
    b.add_argument("--height", type=int, required=True)
    b.add_argument("--model", required=True)
    b.add_argument("--out", required=True)
    d = jobs.add_parser("draw")
    d.add_argument("--picture", required=True)
    d.add_argument("--points", required=True)
    d.add_argument("--out", required=True)
    a = p.parse_args()
    {"clip": clip, "still": still, "body": body, "draw": draw}[a.job](a)


if __name__ == "__main__":
    main()
