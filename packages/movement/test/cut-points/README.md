# Sets cut off by the picture, as the phone's own pose model reads them

Made on 2026-12-30 (ROADMAP 53q-ii) from three of the videos kept in `../movement-points`: the video itself cropped with ffmpeg as a phone
standing too near would see it, then read by `measure-points`, as every kept video is. They show where the model puts a part of the body
that lies past the picture's edge, which no whole video can.

- `cut_floor_near`: the kettlebell floor press from 420 by 560 of its picture, a phone stood upright: his shoulders lie past the right side.
- `cut_burpee_near`: a bar-facing burpee from 480 by 640, a phone stood upright: his hips, knees and feet lie past the left side in the plank.
- `cut_thrust_below`: the dumbbell hip thrust from 1000 by 560: her feet lie under the picture, nothing of her past a side.
