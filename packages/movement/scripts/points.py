"""The Python half of measure-points.ts. Four jobs, and no judging of its own:

  measure  a video to the body points of every person the pose model finds, every
           number as the model gave it (measure-points rounds them, once).
  frames   which frames measure keeps, by their number in the video, for the phone test.
  draw     the pictures: each person the file holds, drawn on the video's own frame;
           for body-check, the points the possible-body check refused in red.
  check    for video-check (ROADMAP 54j), what the picture itself does between two
           measured frames, away from the person: how much it changed, and how far the
           room moved. videoCheck.ts judges it.

Laptop only: it needs mediapipe and cv2. Start it through measure-points, which checks
the output folder first.
"""
import argparse
import json
import math
import os
import sys
import textwrap

import cv2

POINTS = 33
# The phone's own confidence, SURE (0.5), in
# apps/mobile/modules/pose-camera/android/src/main/java/expo/modules/posecamera/PoseCameraView.kt;
# the number of people is the run's own --people.
MIN_CONFIDENCE = 0.5
# A point the model is less than half sure of is drawn thin and grey.
SURE_ENOUGH_TO_DRAW = 0.5
MARKER = ".measure-points.json"
LONG_SIDE = 900

BONES = [(11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24),
         (23, 25), (25, 27), (27, 29), (29, 31), (27, 31),
         (24, 26), (26, 28), (28, 30), (30, 32), (28, 32)]
# One colour for each place in a frame's list (blue, green, red, in cv2's order).
COLOURS = [(0, 230, 120), (0, 150, 255), (255, 220, 0), (255, 0, 255), (0, 230, 230), (255, 255, 255)]
# A point the possible-body check refused for a broken bone, a jump or a swap.
REFUSED = (40, 40, 255)


def picture_shape(cap, img):
    """(width, height) of the picture as a person sees it, from the decoded picture, so a
    phone video stored sideways is right. Refuses stretched pixels: every angle would lie."""
    sar_n, sar_d = cap.get(cv2.CAP_PROP_SAR_NUM), cap.get(cv2.CAP_PROP_SAR_DEN)
    if sar_n > 0 and sar_d > 0 and abs(sar_n / sar_d - 1) > 0.01:
        sys.exit(f"This video's pixels are not square ({sar_n:g}:{sar_d:g}), so its angles would be wrong.")
    h, w = img.shape[:2]
    return w, h


def sampled_frames(cap, fps):
    """(t in ms from the first frame, picture), at most `fps` a second, by the video's own
    clock so uneven timing stays true. For each moment a `1/fps` apart it keeps the video
    frame nearest to it, so the gaps stay even. The draw step finds its frames by this
    same order."""
    for _, t, img in numbered_frames(cap, fps):
        yield t, img


def numbered_frames(cap, fps):
    """sampled_frames with each kept frame's number in the video, counted from 0 in the
    order it plays: the phone test (ROADMAP 51a) asks the phone for these same frames."""
    video_fps = cap.get(cv2.CAP_PROP_FPS) or fps
    step = 1000.0 / fps
    half_frame = 500.0 / max(video_fps, fps)
    due = 0.0
    first = None
    last = -1.0
    number = -1
    while True:
        ok, img = cap.read()
        if not ok:
            return
        number += 1
        at = cap.get(cv2.CAP_PROP_POS_MSEC)
        if first is None:
            first = at
        raw = at - first
        t = round(raw, 1)
        if raw < due - half_frame or t <= last:
            continue
        due = (math.floor((raw + half_frame) / step) + 1) * step
        last = t
        yield number, t, img


def sure(value, what):
    """Visibility and presence as the model gives them. A model that gives none is not
    guessed for: the whole measurement stops."""
    if value is None:
        sys.exit(f"The pose model gave no {what} for a point; this tool needs it.")
    return min(1.0, max(0.0, value))


def person_entry(landmarks, world):
    """One person as the engine's frame holds it, or None when a number is broken."""
    if len(landmarks) != POINTS or (world is not None and len(world) != POINTS):
        return None
    points = [[l.x, l.y, l.z, sure(l.visibility, "visibility"), sure(l.presence, "presence")] for l in landmarks]
    world_points = None if world is None else [[l.x, l.y, l.z] for l in world]
    numbers = [v for p in points for v in p] + ([v for p in world_points for v in p] if world_points else [])
    if not all(math.isfinite(v) for v in numbers):
        return None
    return {"points": points, "world": world_points}


def measure(a):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    cap = cv2.VideoCapture(a.video)
    if not cap.isOpened():
        sys.exit(f"Cannot read the video {os.path.basename(a.video)}.")
    video_fps = cap.get(cv2.CAP_PROP_FPS)
    if not video_fps or video_fps <= 0:
        sys.exit("The video does not say its frames a second.")
    fps = min(a.fps, video_fps)
    options = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=a.model),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=a.people,
        min_pose_detection_confidence=MIN_CONFIDENCE,
        min_pose_presence_confidence=MIN_CONFIDENCE,
        min_tracking_confidence=MIN_CONFIDENCE,
    )
    frames, size, left_out = [], None, 0
    with vision.PoseLandmarker.create_from_options(options) as model:
        for t, img in sampled_frames(cap, fps):
            size = size or picture_shape(cap, img)
            rgb = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
            r = model.detect_for_video(rgb, int(t))
            people = []
            for n, landmarks in enumerate(r.pose_landmarks or []):
                world = r.pose_world_landmarks[n] if r.pose_world_landmarks and n < len(r.pose_world_landmarks) else None
                entry = person_entry(landmarks, world)
                if entry is None:
                    left_out += 1
                else:
                    people.append(entry)
            # A reference video is taken as upright (spec Part 2 §12.2).
            frames.append({"t": t, "aspect": size[0] / size[1], "down": [0, 1, 0], "people": people})
    cap.release()
    if len(frames) < 2:
        sys.exit("The video has too few frames to measure.")
    header = {
        "label": a.label,
        "source": "video",
        "picture": {"width": size[0], "height": size[1]},
        "videoFps": round(video_fps, 3),
        "fps": round(fps, 3),
        "model": {
            "file": os.path.splitext(os.path.basename(a.model))[0],
            "people": a.people,
            "minDetection": MIN_CONFIDENCE,
            "minPresence": MIN_CONFIDENCE,
            "minTracking": MIN_CONFIDENCE,
        },
        "madeWith": {"tool": "measure-points", "version": a.tool_version},
    }
    with open(a.out, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(header) + "\n")
        for frame in frames:
            f.write(json.dumps(frame, allow_nan=False) + "\n")
    if left_out:
        print(f"{left_out} people were left out of their frames: the model gave a broken number for them.")


def frames(a):
    """The frames measure keeps, each with its number in the video and its time, the
    picture's shape and how many frames the video has: what the phone test hands the
    phone, so that it reads the very pictures the laptop read. No model runs here. With
    --pictures, each kept picture is also written there as the laptop decoded it, losslessly
    (a PNG named by its place in the list), so the phone can read the laptop's own pixels."""
    if a.pictures and (not os.path.isdir(a.pictures) or os.listdir(a.pictures)):
        sys.exit(f"{a.pictures} must be an empty folder.")
    cap = cv2.VideoCapture(a.video)
    if not cap.isOpened():
        sys.exit(f"Cannot read the video {os.path.basename(a.video)}.")
    video_fps = cap.get(cv2.CAP_PROP_FPS)
    if not video_fps or video_fps <= 0:
        sys.exit("The video does not say its frames a second.")
    fps = min(a.fps, video_fps)
    kept, size = [], None
    for number, t, img in numbered_frames(cap, fps):
        size = size or picture_shape(cap, img)
        if a.pictures and not cv2.imwrite(os.path.join(a.pictures, f"{len(kept):05d}.png"), img):
            sys.exit(f"Could not write a picture into {a.pictures}.")
        kept.append([number, t])
    cap.release()
    if size is None:
        sys.exit("The video has no frames.")
    # Every frame, kept or not, read once more from the start: the phone's own count is checked against it.
    cap = cv2.VideoCapture(a.video)
    read = 0
    while cap.grab():
        read += 1
    cap.release()
    with open(a.out, "w", encoding="utf-8", newline="\n") as out:
        json.dump({"picture": {"width": size[0], "height": size[1]}, "videoFps": round(video_fps, 3), "fps": round(fps, 3),
                   "read": read, "frames": kept}, out)


# ── check: the picture around the person (ROADMAP 54j) ─────────────────────────────────
# The picture is read small, grey, the person's box (from the measured points, grown on
# every side) left out, so what is read is the room: a cut or another take changes it all
# at once, a fade changes it over a second, a camera that pans, tilts or zooms moves it.
# No threshold here: videoCheck.ts judges.
CHECK_WIDTH = 320
# The person's box is grown by this share of its size on every side: the model's points sit
# inside the body's outline, and a moving arm or a plate reaches past them.
BOX_GROW = 0.15
# Corners followed in the room from a picture to the one a second later, and the fewest that
# make a move: a plain studio with a caption and a logo gives 9 to 35, too few to read.
CORNERS = 300
FEWEST_CORNERS = 20
# A move over a second is the camera's only when the room, lined up by it, matches the
# picture a second before better than the room left where it stood, by this share: a caption
# sliding over a plain wall fits a "zoom" that leaves the wall worse lined up, and is refused.
BETTER_LINED_UP = 0.9
# The room is read in a grid of this many cells a side; a cell changed from the frame before
# when its mean grey moved by this much (of 255). Another take changes nearly every cell; a
# caption, a title or a logo changes the few it covers.
GRID = 8
CELL_CHANGE = 4
# A move is read only from corners not bunched in one place: those that agree on it reach, from
# their 5th to their 95th in a hundred, at least this share of the picture's height and of its
# width. A channel's logo or one word laid over the picture is a bunch, and moves or stands
# still whatever the camera does; a room seen beside the person may be a band of racks no
# taller than a caption (12 to 33 in a hundred of the picture, the barbell back squat).
SPREAD = 0.1
# and at least this share of the corners followed agree on it: a few corners of a caption and a
# few of a logo can be spread, and agree on a move by chance.
AGREE = 0.25


def person_box(frame):
    """The first person's points' box, as shares of the picture, or None with nobody."""
    people = frame.get("people") or []
    if not people:
        return None
    pts = people[0]["points"]
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def room_mask(shape, box):
    """255 where the room is, 0 on the person's grown box."""
    import numpy as np

    h, w = shape
    m = np.full((h, w), 255, np.uint8)
    if box is None:
        return m
    x0, y0, x1, y1 = box
    gx, gy = (x1 - x0) * BOX_GROW, (y1 - y0) * BOX_GROW
    left, right = max(0, int((x0 - gx) * w)), min(w, int(math.ceil((x1 + gx) * w)))
    top, bottom = max(0, int((y0 - gy) * h)), min(h, int(math.ceil((y1 + gy) * h)))
    if left < right and top < bottom:
        m[top:bottom, left:right] = 0
    return m


# A corner that moved less than this many pixels of the small picture in a second stood still.
STOOD_STILL = 1.0


def readable(points, inliers, followed, shape):
    """Whether a move agreed by these of the points followed can be read: enough of them
    (AGREE), spread over the picture (SPREAD)."""
    keep = inliers.reshape(-1) == 1
    return keep.sum() >= max(FEWEST_CORNERS, AGREE * followed) and spread(points[keep], shape) >= SPREAD


def spread(points, shape):
    """How far the points reach, from their 5th to their 95th in a hundred, as a share of the
    picture: the less of across and down; 0 for none."""
    import numpy as np

    xy = points.reshape(-1, 2)
    if len(xy) == 0:
        return 0.0
    h, w = shape
    lo, hi = np.percentile(xy, 5, axis=0), np.percentile(xy, 95, axis=0)
    return float(min((hi[0] - lo[0]) / w, (hi[1] - lo[1]) / h))


def room_moves(before, after, mask):
    """The moves the room may have made from one picture to another, as 2 by 3 matrices on
    the small picture, each with the corners that agree: the one most corners agree on, and
    the one fitted to the corners that moved. Writing laid over the picture (a channel's
    name, a title) stands still while the camera moves, and can outnumber the room's own
    corners; check() keeps whichever lines the room up best. A move whose corners are not
    agreed by too few of the corners followed, or by corners not spread over the picture, is
    left out (readable). [] when too few corners."""
    pts = cv2.goodFeaturesToTrack(before, CORNERS, 0.01, 6, mask=mask)
    if pts is None or len(pts) < FEWEST_CORNERS:
        return []
    nxt, status, _ = cv2.calcOpticalFlowPyrLK(before, after, pts, None, winSize=(31, 31), maxLevel=4)
    good = status.reshape(-1) == 1
    a, b = pts[good], nxt[good]
    if len(a) < FEWEST_CORNERS:
        return []
    out = []
    m, inliers = cv2.estimateAffinePartial2D(a, b, method=cv2.RANSAC, ransacReprojThreshold=1.0)
    if m is not None and readable(a, inliers, len(a), before.shape):
        out.append((m, int(inliers.sum())))
    moved = (((b - a) ** 2).sum(axis=-1) ** 0.5).reshape(-1) >= STOOD_STILL
    if moved.sum() >= FEWEST_CORNERS:
        m, inliers = cv2.estimateAffinePartial2D(a[moved], b[moved], method=cv2.RANSAC, ransacReprojThreshold=1.0)
        if m is not None and readable(a[moved], inliers, len(a), before.shape):
            out.append((m, int(inliers.sum())))
    return out


def cells_changed(change, room):
    """The share of the room's cells (those at least half room) whose mean change reaches
    CELL_CHANGE; None with no such cell."""
    h, w = change.shape
    changed = seen = 0
    for i in range(GRID):
        for j in range(GRID):
            box = (slice(i * h // GRID, (i + 1) * h // GRID), slice(j * w // GRID, (j + 1) * w // GRID))
            keep = room[box] > 0
            if keep.mean() < 0.5:
                continue
            seen += 1
            changed += change[box][keep].mean() >= CELL_CHANGE
    return changed / seen if seen else None


def room_change_since(before, after, room):
    """How different the room is from a picture some time before, each picture taken in its
    own brightness and contrast (so a camera's exposure settling is no change): the mean
    difference in standard deviations of the room's grey; None with no room left."""
    import numpy as np

    keep = room > 0
    if keep.sum() < 2:
        return None
    a = before[keep].astype(np.float64)
    b = after[keep].astype(np.float64)
    sa, sb = a.std(), b.std()
    if sa < 1 or sb < 1:
        # a picture with nothing in it (black, or one flat colour) against one with something
        return float(abs((a.mean() - b.mean()) / 255)) if sa < 1 and sb < 1 else 2.0
    return float(np.abs((a - a.mean()) / sa - (b - b.mean()) / sb).mean())


def frame_move(before, after, mask):
    """How the room moved from one frame to the next, as a 2 by 3 matrix with the corners that
    agree; None when too few corners, or when the move cannot be read (readable). Each is a fraction of a pixel on a slow camera: added up over a second they are
    one more candidate move, judged like the others by how well it lines the room up."""
    pts = cv2.goodFeaturesToTrack(before, CORNERS, 0.01, 6, mask=mask)
    if pts is None or len(pts) < FEWEST_CORNERS:
        return None
    nxt, status, _ = cv2.calcOpticalFlowPyrLK(before, after, pts, None, winSize=(21, 21), maxLevel=3)
    good = status.reshape(-1) == 1
    if good.sum() < FEWEST_CORNERS:
        return None
    m, inliers = cv2.estimateAffinePartial2D(pts[good], nxt[good], method=cv2.RANSAC, ransacReprojThreshold=1.0)
    if m is None or not readable(pts[good], inliers, int(good.sum()), before.shape):
        return None
    return m, int(inliers.sum())


def chained(moves):
    """Several frames' moves one after another, as one 2 by 3 matrix."""
    import numpy as np

    total = np.eye(3)
    for m in moves:
        total = np.vstack([m, [0, 0, 1]]) @ total
    return total[:2]


def lined_up(before, before_room, m, shape):
    """The picture a second before and its room, moved by m."""
    hh, ww = shape
    return (cv2.warpAffine(before, m, (ww, hh), flags=cv2.INTER_LINEAR, borderValue=0),
            cv2.warpAffine(before_room, m, (ww, hh), flags=cv2.INTER_NEAREST, borderValue=0))


def check(a):
    """One line a measured frame: [t, room change, person change, whole change, brightness,
    contrast, dx, dy, scale, turn, corners, change since a second, the same not lined up,
    the share of the room's cells that changed from the frame before].
    The first three changes are from the frame before, shares of full white; brightness and
    contrast are shares of full white. dx, dy (picture heights), scale and turn (degrees)
    are how the room moved since the picture a second before, with the corners that agree:
    no move (0, 0, 1, 0) when lining the room up by it does not match better than leaving it
    (BETTER_LINED_UP). The last two are the room's change since a second before, lined up by
    that move and not, in the room's own standard deviations. The last is cells_changed. The
    first frame has no change,
    the first second no move and no change since; a move too few corners agree on is null."""
    import numpy as np
    from collections import deque

    with open(a.measured, encoding="utf-8") as f:
        header = json.loads(f.readline())
        measured = [json.loads(line) for line in f if line.strip()]
    cap = cv2.VideoCapture(a.video)
    if not cap.isOpened():
        sys.exit(f"Cannot read the video {os.path.basename(a.video)}.")
    step = max(1, round(header["fps"]))
    still = np.array([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]])
    rows, before, size, back, steps = [], None, None, deque(maxlen=step), deque(maxlen=step)
    for n, (t, img) in enumerate(sampled_frames(cap, header["fps"])):
        if n >= len(measured) or abs(measured[n]["t"] - t) > 0.05:
            sys.exit(f"Frame {n + 1} of the video is not the measured one: is it the same video at the same rate?")
        size = size or picture_shape(cap, img)
        h0, w0 = img.shape[:2]
        grey = cv2.cvtColor(cv2.resize(img, (CHECK_WIDTH, max(1, round(h0 * CHECK_WIDTH / w0))), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        mask = room_mask(grey.shape, person_box(measured[n]))
        row = [t, None, None, None, float(grey.mean() / 255), float(grey.std() / 255), None, None, None, None, None, None, None, None]
        if before is not None:
            g0, m0 = before
            room = cv2.bitwise_and(mask, m0)
            d = cv2.absdiff(grey, g0)
            row[1] = float(d[room > 0].mean() / 255) if (room > 0).any() else None
            row[2] = float(d[room == 0].mean() / 255) if (room == 0).any() else None
            row[3] = float(d.mean() / 255)
            row[13] = cells_changed(d, room)
            steps.append(frame_move(g0, grey, room))
        if len(back) == step:
            g1, m1 = back[0]
            plain = room_change_since(g1, grey, cv2.bitwise_and(mask, m1))
            moves = room_moves(g1, grey, m1)
            # The second's frame-by-frame moves added up, when the second's own move can be read
            # and every frame's was.
            if moves and all(s is not None for s in steps):
                moves.append((chained([s[0] for s in steps]), min(s[1] for s in steps)))
            since = plain
            if moves:
                m, corners = still, max(c for _, c in moves)
                for candidate, agree in moves:
                    moved, moved_room = lined_up(g1, m1, candidate, grey.shape)
                    lined = room_change_since(moved, grey, cv2.bitwise_and(mask, moved_room))
                    if lined is not None and plain is not None and lined < plain * BETTER_LINED_UP and lined < since:
                        m, corners, since = candidate, agree, lined
                h = grey.shape[0]
                row[6:11] = [float(m[0, 2] / h), float(m[1, 2] / h), float(math.hypot(m[0, 0], m[1, 0])), float(math.degrees(math.atan2(m[1, 0], m[0, 0]))), corners]
            row[11] = since
            row[12] = plain
        rows.append(row)
        before = (grey, mask)
        back.append((grey, mask))
    cap.release()
    if len(rows) != len(measured):
        sys.exit(f"The video gave {len(rows)} frames and the measurement holds {len(measured)}: is it the same video?")
    with open(a.out, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"label": header["label"], "picture": {"width": size[0], "height": size[1]}, "fps": header["fps"], "frames": rows}, f, allow_nan=False)


def draw_frame(img, people, lines):
    h, w = img.shape[:2]
    scale = LONG_SIDE / max(h, w)
    img = cv2.resize(img, (round(w * scale), round(h * scale)))
    h, w = img.shape[:2]
    for n, person in enumerate(people):
        colour = COLOURS[n % len(COLOURS)]
        pts = [(int(p[0] * w), int(p[1] * h), p[3]) for p in person["points"]]
        # body-check's: for each point, null or why it was refused; only these are drawn red.
        refused = [r in ("bone", "jump", "swap") for r in person.get("refused") or [None] * len(pts)]
        for a, b in BONES:
            seen = pts[a][2] >= SURE_ENOUGH_TO_DRAW and pts[b][2] >= SURE_ENOUGH_TO_DRAW
            line = REFUSED if refused[a] or refused[b] else colour if seen else (120, 120, 120)
            cv2.line(img, pts[a][:2], pts[b][:2], line, 3 if seen else 1, cv2.LINE_AA)
        for i, (x, y, vis) in enumerate(pts):
            if i < 11 and not refused[i]:
                continue
            if refused[i]:
                cv2.circle(img, (x, y), 8, REFUSED, 2, cv2.LINE_AA)
            cv2.circle(img, (x, y), 4, colour if vis >= SURE_ENOUGH_TO_DRAW else (120, 120, 120), -1, cv2.LINE_AA)
        sx = (pts[11][0] + pts[12][0]) // 2
        sy = min(pts[11][1], pts[12][1]) - 12
        cv2.putText(img, str(n + 1), (sx, sy), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 5, cv2.LINE_AA)
        cv2.putText(img, str(n + 1), (sx, sy), cv2.FONT_HERSHEY_SIMPLEX, 1.0, colour, 2, cv2.LINE_AA)
    font, size, tall = cv2.FONT_HERSHEY_SIMPLEX, 0.5, 20
    lines = [part for text in lines for part in textwrap.wrap(text, width=max(20, (w - 16) // 9))]
    wide = min(w, max(cv2.getTextSize(t, font, size, 1)[0][0] for t in lines) + 16)
    panel = img[0:tall * len(lines) + 10, 0:wide]
    panel[:] = (panel * 0.25).astype(panel.dtype)
    for n, text in enumerate(lines):
        cv2.putText(img, text, (8, tall * (n + 1)), font, size, (255, 255, 255), 1, cv2.LINE_AA)
    return img


def sheet(pictures, path, across=4, tall=420):
    import numpy as np

    thumbs = [cv2.resize(p, (round(p.shape[1] * tall / p.shape[0]), tall)) for p in pictures]
    wide = max(t.shape[1] for t in thumbs)
    rows = []
    for start in range(0, len(thumbs), across):
        row = thumbs[start:start + across]
        row = [cv2.copyMakeBorder(t, 0, 0, 0, wide - t.shape[1], cv2.BORDER_CONSTANT) for t in row]
        row += [np.zeros((tall, wide, 3), np.uint8)] * (across - len(row))
        rows.append(cv2.hconcat(row))
    cv2.imwrite(path, cv2.vconcat(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])


def draw(a):
    with open(a.look, encoding="utf-8") as f:
        look = json.load(f)
    marker_path = os.path.join(a.out, MARKER)
    if not os.path.exists(marker_path):
        sys.exit(f"{a.out} is not this tool's folder. Start through measure-points.")
    with open(marker_path, encoding="utf-8") as f:
        marker = json.load(f)
    wanted = {m["index"]: m for m in look["frames"]}
    pictures = {}
    cap = cv2.VideoCapture(a.video)
    for i, (t, img) in enumerate(sampled_frames(cap, a.fps)):
        m = wanted.get(i)
        if m is not None:
            if abs(m["t"] - t) > 0.05:
                sys.exit(f"Frame {i + 1} of the file is at {m['t']} ms and the video's at {t} ms: is it the same video?")
            pictures[i] = img
    cap.release()
    if set(pictures) != set(wanted):
        sys.exit(f"{len(set(wanted) - set(pictures))} frames of the file are not in the video: is it the same video?")
    # Only what this folder's last run wrote: nothing else here is ours to remove.
    for old in marker["pictures"]:
        old_path = os.path.join(a.out, os.path.basename(old))
        if os.path.exists(old_path):
            os.remove(old_path)
    drawn, names = [], []
    for n, m in enumerate(sorted(look["frames"], key=lambda x: x["index"])):
        lines = m.get("lines") or [f"{m['t'] / 1000:.2f} s  frame {m['index'] + 1}", m["why"], f"people in the file: {len(m['people'])}"]
        img = draw_frame(pictures[m["index"]].copy(), m["people"], lines)
        word = "".join(c if c.isalnum() else "_" for c in m["why"])[:28].strip("_")
        name = f"{n + 1:02d}_{word}.jpg"
        names.append(name)
        cv2.imwrite(os.path.join(a.out, name), img, [cv2.IMWRITE_JPEG_QUALITY, 85])
        drawn.append(img)
    if drawn:
        sheet(drawn, os.path.join(a.out, "all.jpg"))
    marker["pictures"] = names + (["all.jpg"] if drawn else [])
    with open(marker_path, "w", encoding="utf-8") as f:
        json.dump(marker, f)


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="job", required=True)
    m = sub.add_parser("measure")
    m.add_argument("--video", required=True)
    m.add_argument("--out", required=True)
    m.add_argument("--label", required=True)
    m.add_argument("--fps", type=float, required=True)
    m.add_argument("--people", type=int, required=True)
    m.add_argument("--model", required=True)
    m.add_argument("--tool-version", type=int, required=True)
    f = sub.add_parser("frames")
    f.add_argument("--video", required=True)
    f.add_argument("--fps", type=float, required=True)
    f.add_argument("--out", required=True)
    f.add_argument("--pictures")
    d = sub.add_parser("draw")
    d.add_argument("--look", required=True)
    d.add_argument("--video", required=True)
    d.add_argument("--fps", type=float, required=True)
    d.add_argument("--out", required=True)
    c = sub.add_parser("check")
    c.add_argument("--video", required=True)
    c.add_argument("--measured", required=True)
    c.add_argument("--out", required=True)
    a = p.parse_args()
    if a.job == "measure":
        measure(a)
    elif a.job == "frames":
        frames(a)
    elif a.job == "check":
        check(a)
    else:
        draw(a)


if __name__ == "__main__":
    main()
