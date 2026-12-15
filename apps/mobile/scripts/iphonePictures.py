"""The very pictures Android's phone test read, made on any computer (ROADMAP Stage 5 41h).

Android's phone test read the laptop's own pictures of each proof video: OpenCV on the laptop, which decodes the video
and turns its YUV pixels into blue-green-red with FFmpeg's x86 SSSE3 code (libswscale/x86/yuv_2_rgb.asm, through
OpenCV's VideoCapture). A video's YUV pixels are the same on every computer (H.264 and AV1 decoding is exact), but that
last step is not: GitHub's Mac, with its own processor's code, makes other pixels. So this tool decodes the YUV pixels
(PyAV) and does the last step itself, with the x86 code's very integer arithmetic, which numpy does alike everywhere.
On the laptop it gave every one of Kd's 255 proof videos pixel for pixel (`check`).

  frames   --video V --frames LIST --out DIR   the frames LIST names (points.py frames' own list, by number), each written
                                               as its raw pixels, DIR/00000.bgr on, and prints the pixels' SHA-256
  check    --video V --frames LIST --pictures DIR   the same, compared pixel for pixel with the laptop's PNGs in DIR
"""
import argparse
import hashlib
import json
import os
import sys

import av
import numpy as np


def _round16(f):
    """libswscale/yuv2rgb.c roundToInt16."""
    r = (f + (1 << 15)) >> 16
    return -0x8000 if r < -0x7FFF else min(0x7FFF, r)


def coefficients():
    """libswscale/yuv2rgb.c ff_yuv2rgb_c_init_tables for OpenCV's conversion: ITU-R 601 (SWS_CS_DEFAULT; OpenCV sets no
    other), limited range (every proof video is yuv420p, tv or unknown), contrast, saturation and brightness as left."""
    crv, cbu, cgu, cgv = 104597, 132201, -25675, -53279
    cy = (1 << 16) * 255 // 219
    oy = 16 << 16
    return {
        "y": _round16(cy * 8192),
        "vr": _round16(crv * 8192),
        "ub": _round16(cbu * 8192),
        "vg": _round16(cgv * 8192),
        "ug": _round16(cgu * 8192),
        "y_offset": _round16(oy * 8),
        "uv_offset": 0x0400,
    }


C = coefficients()


def _high(a, b):
    """pmulhw: the high 16 bits of the signed product."""
    return (a * np.int32(b)) >> 16


# yuv_2_rgb.asm's arithmetic for each of the 256 values a sample can have, worked out once: Y, U and V times 8 less their
# offsets (psubw, psubsw), and each product's high 16 bits (pmulhw). A picture then needs only look-ups and sums.
_ALL = np.arange(256, dtype=np.int32)
_UV = np.clip(_ALL * 8 - C["uv_offset"], -32768, 32767)
_Y_TERM = _high(_ALL * 8 - C["y_offset"], C["y"]).astype(np.int16)
_UB_TERM = _high(_UV, C["ub"]).astype(np.int16)
_VR_TERM = _high(_UV, C["vr"]).astype(np.int16)
_UG_TERM = _high(_UV, C["ug"]).astype(np.int16)
_VG_TERM = _high(_UV, C["vg"]).astype(np.int16)


def bgr(y_plane, u_plane, v_plane):
    """yuv_2_rgb.asm's yuv420 to bgr24: every chroma sample for its 2 by 2 pixels, the luma's term and the chroma's
    terms added (paddsw; no sum here comes near 16 bits' limit), then held to 0 to 255 (packuswb)."""
    h, w = y_plane.shape

    def spread(a):
        return np.repeat(np.repeat(a, 2, axis=0), 2, axis=1)[:h, :w]

    green = _UG_TERM[u_plane] + _VG_TERM[v_plane]
    y = _Y_TERM[y_plane]
    out = np.empty((h, w, 3), np.uint8)
    out[:, :, 0] = np.clip(y + spread(_UB_TERM[u_plane]), 0, 255)
    out[:, :, 1] = np.clip(y + spread(green), 0, 255)
    out[:, :, 2] = np.clip(y + spread(_VR_TERM[v_plane]), 0, 255)
    return out


def pictures(video, numbers):
    """The frames numbered, counted from 0 in the order the video plays (as points.py numbers them), in order."""
    wanted = sorted(set(numbers))
    if wanted != list(numbers):
        sys.exit("The frame list is not in order.")
    with av.open(video) as container:
        stream = container.streams.video[0]
        if stream.format.name != "yuv420p":
            sys.exit(f"{os.path.basename(video)} is {stream.format.name}, not yuv420p.")
        at = 0
        k = 0
        for frame in container.decode(stream):
            if k < len(wanted) and at == wanted[k]:
                y_plane, u_plane, v_plane = (np.frombuffer(p, np.uint8).reshape(p.height, p.line_size)[:, : p.width] for p in frame.planes)
                yield bgr(y_plane, u_plane, v_plane)
                k += 1
            at += 1
        if k != len(wanted):
            sys.exit(f"{os.path.basename(video)} holds {at} frames; the list names frame {wanted[k] + 1}.")


def frame_numbers(path):
    with open(path, encoding="utf-8") as f:
        listed = json.load(f)
    return [int(n) for n, _t in listed["frames"]], listed["picture"]


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="job", required=True)
    for name in ("frames", "check"):
        p = sub.add_parser(name)
        p.add_argument("--video", required=True)
        p.add_argument("--frames", required=True)
        p.add_argument("--out" if name == "frames" else "--pictures", required=True)
    a = parser.parse_args()
    numbers, picture = frame_numbers(a.frames)
    digest = hashlib.sha256()
    if a.job == "frames":
        if not os.path.isdir(a.out) or os.listdir(a.out):
            sys.exit(f"{a.out} must be an empty folder.")
        for k, img in enumerate(pictures(a.video, numbers)):
            if img.shape[1] != picture["width"] or img.shape[0] != picture["height"]:
                sys.exit(f"Frame {k + 1} is {img.shape[1]} by {img.shape[0]}, not the list's {picture['width']} by {picture['height']}.")
            data = np.ascontiguousarray(img).tobytes()
            digest.update(data)
            with open(os.path.join(a.out, f"{k:05d}.bgr"), "wb") as f:
                f.write(data)
        print(digest.hexdigest())
        return
    import cv2  # the check alone reads the laptop's PNGs

    same = 0
    for k, img in enumerate(pictures(a.video, numbers)):
        theirs = cv2.imread(os.path.join(a.pictures, f"{k:05d}.png"))
        if theirs is None or theirs.shape != img.shape:
            sys.exit(f"Frame {k + 1}: no laptop picture of that size.")
        d = np.abs(theirs.astype(np.int16) - img.astype(np.int16))
        if d.max() == 0:
            same += 1
        else:
            print(f"Frame {k + 1}: {np.mean(d > 0):.5f} of the numbers differ, by up to {int(d.max())}.")
        digest.update(np.ascontiguousarray(theirs).tobytes())
    print(json.dumps({"frames": len(numbers), "same": same, "pixels": digest.hexdigest()}))


if __name__ == "__main__":
    main()
