// What each movement that counts reps must hold under every replay that must hold (scripts/replays.ts): nearer, farther,
// tilted, fewer and uneven pictures, shaky points, the phone's own chip gap, a passer-by, the reps done faster or slower. Its
// own videos count what a person counts by eye (the fewest a passer-by leaves), with every person's numbers and with their
// own left out; every other movement Kd's folders hold counts 0 and is told nothing, but the rows written here, each in plain
// sight. Until 54x each movement had a proof file of its own (movementKindsReplays<Movement>.test.ts) that read every video
// again for itself; now every movement here is counted on one reading of each replayed video (helpers/replayProofs.ts).
// A new movement is added here, or replayProofParts.test.ts is red.

export interface HeldCase {
  /** The movement's name. */
  readonly name: string;
  /** How many of its own videos it has at least, each tried under every held replay. */
  readonly videos: number;
  /** The rows of another movement's video written as known cases under this movement (`replayOpen`), "<replay>: <label>". */
  readonly open?: readonly string[];
  /** Where given: its own videos are exactly `videos`, and these, "<replay>: <label>", are exactly the rows of them a replay
   *  leaves unchanged (`Replay.tried`), so no other row can stop being tried unseen. */
  readonly untried?: readonly string[];
  /** The rows of another movement's video written as told this movement's words (`told`, under it), "<replay>: <label>". */
  readonly told?: readonly string[];
  /** Each row written in `open` still counts, so that none stays written once it no longer does (the curl's, since its round one). */
  readonly stillCounted?: boolean;
}

export const HELD_CASES: readonly HeldCase[] = [
  // The squat jump (ROADMAP 52c-i). One row written on another movement's video: Kd's second squat jack with a passer-by
  // hiding his feet as they come together (scripts/movementVideos.ts says why), counted 1. Until 54b both his jacks were
  // counted 3 and 2 as filmed.
  // A split jerk played slowly (54t-ii), its arms overhead only after the squat jump has judged the rep: written on its video.
  { name: "squat-jump", videos: 4, open: ["passer-by: squat_jack_2 1.3-7.4 s", "slower: split_jerk_barbell_3 0-5.2 s", "twice as slow: split_jerk_barbell_3 0-5.2 s"] },
  // The squat jack (ROADMAP 54b). A split jerk's landing (54s-i), a wide squat to it: told "Go lower to count." under eight
  // replays, and counted 1 under two, each written on its video for 54t-ii. The cleans (54t-ii): a catch, the feet jumping apart
  // as the lifter drops under the bar, counted 1 under some replays on three of them, and two told "Go lower to count." (a
  // dumbbell clean's feet stepping apart as she sets them down, a split jerk's landing), each written on its video. Kd ruled
  // 2026-12-22 that a clean's catch counts as a squat.
  {
    name: "squat-jack",
    videos: 2,
    open: [
      "15 a second: split_jerk_barbell_5",
      "uneven: split_jerk_barbell_5",
      "15 a second: hang_power_clean_barbell_4", "8 a second: hang_power_clean_barbell_4", "uneven: hang_power_clean_barbell_4", "shaky: power_clean_dumbbell_3", "chip's gap: power_clean_dumbbell_3", "passer-by at the bottom: clean_and_jerk_barbell_4 0-11.9 s", "faster: hang_power_clean_barbell_4", "slower: power_clean_dumbbell_3", "twice as slow: power_clean_dumbbell_3",
    ],
    told: [
      "farther: split_jerk_barbell_5",
      "tilted right: split_jerk_barbell_5",
      "8 a second: split_jerk_barbell_5",
      "uneven: split_jerk_barbell_5",
      "shaky: split_jerk_barbell_5",
      "chip's gap: split_jerk_barbell_5",
      "passer-by: split_jerk_barbell_5",
      "faster: split_jerk_barbell_5",
      "nearer: power_clean_dumbbell_3", "nearer: clean_and_jerk_barbell_5 0-13.85 s", "farther: power_clean_dumbbell_3", "farther: clean_and_jerk_barbell_5 0-13.85 s", "tilted left: power_clean_dumbbell_3", "tilted left: clean_and_jerk_barbell_5 0-13.85 s", "tilted right: power_clean_dumbbell_3", "tilted right: clean_and_jerk_barbell_5 0-13.85 s", "15 a second: power_clean_dumbbell_3", "15 a second: clean_and_jerk_barbell_5 0-13.85 s", "8 a second: power_clean_dumbbell_3", "8 a second: clean_and_jerk_barbell_1 0-10.15 s", "8 a second: clean_and_jerk_barbell_5 0-13.85 s", "uneven: power_clean_dumbbell_3", "uneven: clean_and_jerk_barbell_1 0-10.15 s", "uneven: clean_and_jerk_barbell_5 0-13.85 s", "shaky: power_clean_dumbbell_3", "shaky: clean_and_jerk_barbell_1 0-10.15 s", "shaky: clean_and_jerk_barbell_5 0-13.85 s", "chip's gap: clean_and_jerk_barbell_5 0-13.85 s", "passer-by: power_clean_dumbbell_3", "passer-by: clean_and_jerk_barbell_5 0-13.85 s", "passer-by at the bottom: clean_and_jerk_barbell_5 0-13.85 s", "faster: power_clean_dumbbell_3", "faster: clean_and_jerk_barbell_1 0-10.15 s", "faster: clean_and_jerk_barbell_5 0-13.85 s", "slower: power_clean_dumbbell_3", "slower: clean_and_jerk_barbell_5 0-13.85 s", "twice as slow: clean_and_jerk_barbell_5 0-13.85 s",
    ],
  },
  // The lunge (ROADMAP 52c-i); every lunge counted is given the leg the pictures show in front. A split jerk's landing
  // (54s-i), the front knee bent and the back leg long, was a lunge to it, told "Go lower to count." under every replay and
  // counted under five, until 54t-ii read the arms: its arms stay low, and a bar overhead is no lunge (counted 0, told nothing).
  // A thruster's squat (54s-ii), its shins read up to 25.2 degrees apart beside a caption on the floor, set "legs split" at 31,
  // its standard since 54t-ii, and counts 0 under all of them.
  { name: "lunge", videos: 4 },
  // The step-up (ROADMAP 54k-iii): Kd's two step-up women. The second woman fills the picture, head to feet, and cannot be
  // drawn nearer (the replay grows a body only while it stays whole).
  { name: "step-up", videos: 2, untried: ["nearer: step_up_dumbbell"] },
  // The calf raise (ROADMAP 54h): Kd's six calf raises judged by eye, but the cases written on their videos. Three of the six
  // fill the picture, head to feet, and cannot be drawn nearer. A man rising onto his toes as he turns, done twice as slowly,
  // is told to rise higher (its video's `told`); so are two pressers coming up onto their toes at the top of a press, one
  // drawn farther, one under the chip's gap (54k-ii).
  {
    name: "calf-raise",
    videos: 6,
    untried: ["nearer: calf_raise_smith_2 0-11.5 s", "nearer: calf_raise", "nearer: fresh_calf_raise_2 0-10.8 s"],
    told: ["farther: strict_press_barbell_1 0-7.33 s", "chip's gap: strict_press_dumbbell_1 0-3.1 s", "twice as slow: usual_v14", "15 a second: sumo_deadlift_high_pull_7", "8 a second: sumo_deadlift_high_pull_7", "chip's gap: hang_power_clean_barbell_1",
      // The phone sliding beside a woman as her band comes back over her head (54p), written on her video.
      "nearer: pass_through_4 0-12.25 s", "farther: pass_through_4 0-12.25 s", "tilted left: pass_through_4 0-12.25 s", "tilted right: pass_through_4 0-12.25 s", "15 a second: pass_through_4 0-12.25 s", "uneven: pass_through_4 0-12.25 s", "chip's gap: pass_through_4 0-12.25 s", "passer-by: pass_through_4 0-12.25 s", "passer-by at the bottom: pass_through_4 0-12.25 s", "faster: pass_through_4 0-12.25 s"],
    // A sumo deadlift high pull's finish rising onto the toes (54t-ii), with a passer-by in front between her pulls: written on its video.
    open: ["passer-by: sumo_deadlift_high_pull_7", "shaky: pass_through_4 0-12.25 s", "slower: pass_through_4 0-12.25 s"],
  },
  // The front raise (ROADMAP 54d): Kd's three videos. Every replay changes each of them (42 of 42 rows tried): none is left untried.
  { name: "front-raise", videos: 3, untried: [] },
  // The overhead press (ROADMAP 54d and 54k-ii): its 18 judged sets (Kd's plate, barbell, kettlebell and dumbbell presses),
  // but the case written on one (a facing dumbbell take, pictures dropped unevenly); every other movement counts 0 and is told
  // nothing, the front raise, the halos, the push presses and the push jerk among them, but the facing push press at 8
  // pictures a second, written on its video. Every set is tried under 13 of the 14 replays, and ten under "nearer": the other
  // eight, the arms overhead, already fill the picture, so drawing them nearer changes nothing and proves nothing (244 of 252
  // rows), named here so no other row can stop being tried unseen. The Smith machine calf raise's reference (54h), done 1.5
  // times and twice as slowly, his hands at the bar at the top of the picture, is told to straighten his arms (its video's `told`).
  {
    name: "overhead-press",
    videos: 18,
    open: ["8 a second: push_press_barbell_3"],
    untried: [
      "nearer: overhead_press_plate_2",
      "nearer: overhead_press_kettlebell",
      "nearer: fresh_overhead_press_barbell",
      "nearer: strict_press_barbell_3 0-11 s",
      "nearer: strict_press_barbell_4_front",
      "nearer: strict_press_barbell_4_side 1.5-7.83 s",
      "nearer: overhead_press_kettlebell_2",
      "nearer: shoulder_press_dumbbell_4 0-6.5 s",
    ],
    told: ["slower: calf_raise_smith_2 0-11.5 s", "twice as slow: calf_raise_smith_2 0-11.5 s"],
  },
  // The deadlift (ROADMAP 54l-i): Kd's deadlift sets of his seven folders. Three men fill the picture, head to feet, and
  // cannot be drawn nearer (the replay grows a body only while it stays whole).
  // A sumo deadlift high pull done twice as slowly (54t-ii), its hands coming up after the deadlift has judged it: written on its video.
  {
    name: "deadlift",
    videos: 20,
    untried: ["nearer: deadlift_sumo_3 1-8.1 s", "nearer: fresh_deadlift_kettlebell_2", "nearer: romanian_deadlift_dumbbell"],
    open: ["twice as slow: sumo_deadlift_high_pull_7"],
    // A high pull a passer-by hides at the bottom (54t-ii): the rep lost, told "Keep your whole body in view.", written on its video.
    told: ["passer-by at the bottom: sumo_deadlift_high_pull_6"],
  },
  // The good morning (ROADMAP 54l-ii): Kd's three good mornings; the hip extensions among the others that count 0.
  { name: "good-morning", videos: 3, untried: [] },
  // The 45-degree hip extension (ROADMAP 54l-ii): Kd's four; the good mornings among the others that count 0. Three fill the
  // picture, the bench and the man head to feet, and cannot be drawn nearer.
  { name: "hip-extension", videos: 4, untried: ["nearer: hip_extension_1 0.53-6.37 s", "nearer: hip_extension_3", "nearer: hip_extension_4"] },
  // The curl (ROADMAP 54m-i): Kd's curl sets of his eight folders. Written on their videos (`replayOpen` under the curl):
  // curl-shaped arm movements with no weight that last a curl's time only played slower, with fewer or uneven pictures,
  // shaken, moved by the chip's gap or passed in front of: the hands on a barbell behind the neck or across the back, an arm
  // swung while turning round or getting up. The camera cannot see a weight; no job yet.
  {
    name: "curl",
    videos: 17,
    open: [
      "shaky: back_squat_barbell_3",
      // A dumbbell clean with a passer-by hiding her trunk (54t-ii).
      "passer-by: power_clean_dumbbell_3",
      "chip's gap: fresh_lunge_forward_barbell_2 4.33-11.3 s",
      "passer-by: fresh_lunge_forward_barbell_2 4.33-11.3 s",
      "slower: fresh_lunge_forward_barbell_2 4.33-11.3 s",
      "slower: usual_v03",
      "twice as slow: usual_v11 8.3-14.2 s",
      "twice as slow: fresh_lunge_forward_barbell_2 4.33-11.3 s",
      "twice as slow: usual_v03",
      // A sumo deadlift high pull done twice as slowly, her hips unread (54t-ii).
      "twice as slow: sumo_deadlift_high_pull_7",
      "twice as slow: usual_v07",
    ],
    told: [
      // Told the curl's own words, each written on its video (`told` under the curl), never as filmed: getting up from a chair or
      // sitting up on a bed, an arm rising part way ("Curl all the way up to count."), and turning round, an arm rising and going out
      // of sight ("Keep your upper body in view.").
      "tilted left: usual_v14",
      // A hang clean with a passer-by in front as the bar comes up (54t-ii).
      "passer-by at the bottom: hang_power_clean_barbell_5 0-2.6 s",
      "15 a second: usual_v08",
      "8 a second: usual_v08",
      "uneven: usual_v08",
      "uneven: usual_v10",
      "uneven: usual_v14",
      "chip's gap: usual_v08",
      "slower: usual_v08",
      "slower: usual_v10",
      "twice as slow: usual_v08",
      "twice as slow: usual_v10",
      "twice as slow: usual_v14",
      // A bar lowered from overhead to behind the head after a snatch balance (54t-iii).
      "slower: snatch_balance_barbell_4 0-13.6 s",
      // A machine press done twice as slowly (54n-iii), one forearm rising from beside his chest, written on its video.
      "twice as slow: chest_press_machine_2",
      // A rope row done twice as slowly (54o-i), written on its video.
      "twice as slow: row_cable_rope",
      "twice as slow: snatch_balance_barbell_4 0-13.6 s",
    ],
    stillCounted: true,
  },
  // The triceps extension (ROADMAP 54m-ii): Kd's triceps sets of his three folders. Its seven judged sets, 98 rows under the
  // 14 held replays: exactly these six are left untried, "nearer" on a body that already fills its picture (measured
  // 2026-12-12, round one's re-check, L3), and every other row is tried.
  {
    name: "triceps-extension",
    videos: 7,
    untried: [
      "nearer: triceps_overhead_dumbbell_2",
      "nearer: triceps_incline_dumbbell_1 0.4-7.98 s",
      "nearer: triceps_incline_dumbbell_3 0-9.27 s",
      "nearer: triceps_incline_dumbbell_4",
      "nearer: triceps_lying_ez_wrong",
      "nearer: triceps_lying_ez_1 0-4.47 s",
    ],
    // The bench presses (54n-i), played slower, told a word and never counted, each written on its video: the flat bench's hands
    // sliding out along the bar ("Go lower to count."), the decline dumbbell press's upper arms unread ("Keep your upper body in view.").
    // The decline fly (54n-ii): one forearm opening out reads as lowered as far as the triceps extension's line, 43: counted one done
    // 1.5 times as slowly, told "Go lower to count." at 15 pictures a second and twice as slowly, written on its video.
    open: ["slower: fly_decline_3 0-5 s"],
    told: [
      "15 a second: fly_decline_3 0-5 s",
      "slower: bench_decline_dumbbell_2 0-3.17 s",
      "twice as slow: bench_flat_barbell 0-6.13 s",
      "twice as slow: bench_decline_dumbbell_2 0-3.17 s",
      "twice as slow: fly_decline_3 0-5 s",
    ],
    stillCounted: true,
  },
  // The bench press (ROADMAP 54n-i): Kd's bench sets of his six folders and his two bench clips, 14 judged. Two fill the picture
  // already and cannot be drawn nearer (measured 2026-12-12). Kd's slowest incline triceps extension, done 1.5 times and twice as
  // slowly, its forearms upright as a press's (30.3 against the line's 30), counts 1 each: written on its video (`replayOpen`).
  {
    name: "bench-press",
    videos: 14,
    open: ["slower: triceps_incline_dumbbell_4", "twice as slow: triceps_incline_dumbbell_4"],
    untried: ["nearer: bench_incline_barbell_2", "nearer: bench_decline_barbell_3_side"],
    stillCounted: true,
  },
  // The chest fly (ROADMAP 54n-ii): Kd's decline and incline dumbbell flies, 6 judged. Three fill the picture already and cannot
  // be drawn nearer: 81 of 84 rows tried.
  { name: "chest-fly", videos: 6, untried: ["nearer: fly_decline_1", "nearer: fly_incline_1 0-6.93 s", "nearer: fly_incline_wrong 6.47-13.6 s"] },
  // The machine chest fly and the machine chest press (ROADMAP 54n-iii): the one fly filmed from in front, the three presses filmed from
  // in front and to one side; the two flies side on and the press almost straight in front are open cases, written on their videos.
  // Three of the four fill the picture already and cannot be drawn nearer (measured 2026-12-28): 13 of 14 rows tried, and 40 of 42.
  { name: "machine-fly", videos: 1, untried: ["nearer: fly_machine_5"] },
  { name: "machine-press", videos: 3, untried: ["nearer: chest_press_machine_2", "nearer: chest_press_machine_3 6-15.15 s"] },
  // The rows (ROADMAP 54o-i): Kd's five row folders, two movements. A moment of a floor video and one of a burpee are told a word under one replay each,
  // each written on its video. Seven of the rows' own videos fill the picture already and cannot be drawn nearer (measured 2026-12-28):
  // 111 of 112 rows tried, and 120 of 126.
  { name: "bent-over-row", videos: 8, told: ["tilted right: usual_v06", "twice as slow: burpee_bar_facing_1 2.95-15.2 s"], untried: ["nearer: row_barbell"] },
  {
    name: "seated-row",
    videos: 9,
    untried: ["nearer: row_cable_3", "nearer: row_cable_wide_bar", "nearer: row_cable_close_grip", "nearer: row_cable_two_handles", "nearer: row_plate_3", "nearer: row_plate_4 0-16.2 s"],
  },
  // The leg machines (ROADMAP 54r): Kd's leg extension, lying leg curl, standing leg curl and leg press folders, four movements. The leg
  // extension filmed from half in front is an open case, written on its video. Six of the sets fill the picture already, the person and
  // the machine, and cannot be drawn nearer. A man standing on one leg, his other knee put on a chair, played slower,
  // is told "Keep your whole body in view." by the standing leg curl, written on his video.
  { name: "leg-extension", videos: 2, untried: [] },
  { name: "lying-leg-curl", videos: 3, untried: ["nearer: leg_curl_lying_1 0.2-10.3 s", "nearer: leg_curl_lying_2 0.3-7.8 s", "nearer: leg_curl_lying_3 0-6.95 s"] },
  { name: "standing-leg-curl", videos: 2, untried: ["nearer: leg_curl_standing_1", "nearer: leg_curl_standing_2 0-9.4 s"], told: ["slower: usual_v12"] },
  { name: "leg-press", videos: 3, untried: ["nearer: leg_press_2 5.5-15.4 s"] },
  // The pulls from above (ROADMAP 54o-ii): Kd's two lat pulldown folders on one movement, his straight-arm pulldown's and his cable face
  // pull's, whose video from straight behind is an open case and the one from behind and to one side a known one, each written on its video.
  // Seven of them fill the picture already and cannot be drawn nearer (measured 2027-01-02).
  {
    name: "lat-pulldown",
    videos: 6,
    untried: ["nearer: lat_pulldown_1 0-11.9 s", "nearer: lat_pulldown_2", "nearer: lat_pulldown_3 0.5-5.7 s", "nearer: reverse_pulldown_1 0-11.5 s", "nearer: reverse_pulldown_2 0-4.45 s"],
  },
  { name: "straight-arm-pulldown", videos: 3, untried: ["nearer: straight_arm_pulldown_4"] },
  // The straight arms (ROADMAP 54p): Kd's two halo folders on one movement, his pass-through's and his chest-supported reverse fly's.
  { name: "halo", videos: 6, untried: [] },
  { name: "pass-through", videos: 4, untried: ["nearer: pass_through_2 0-11.65 s"] },
  { name: "reverse-fly", videos: 3, untried: [] },
  {
    name: "face-pull",
    videos: 2,
    untried: ["nearer: face_pull_1 0.5-10.6 s"],
    told: ["8 a second: clean_and_jerk_barbell_5 0-13.85 s", "15 a second: halo_kettlebell_2", "8 a second: halo_kettlebell_2", "slower: halo_kettlebell_2", "twice as slow: halo_kettlebell_2", "twice as slow: pass_through_1"],
  },
  // The dip (ROADMAP 54q-ii): Kd's parallel-bar, band-assisted and weighted dip folders.
  { name: "dip", videos: 4, untried: [] },
  // The leg raises and the reverse crunch (ROADMAP 54q-i): Kd's captain's chair and parallel-bar folders, and his decline-bench reverse crunch.
  // A man seated at a preacher bench, one leg hidden and the other guessed, is told to lift his legs at half speed, written on his video. And
  // the two videos whose hips stay on the bench are told to curl them, under every replay: that is the exercise's own named mistake.
  // A man at an incline triceps extension is told so once, somebody passing in front of him, written on his video.
  {
    name: "leg-raise",
    videos: 14,
    untried: ["nearer: captains_chair_knee_raise_2 1-5.84 s", "nearer: parallel_bar_knee_raise_3 0.6-6.4 s", "nearer: parallel_bar_leg_raise_3 3.2-12.27 s"],
    told: ["twice as slow: preacher_curl_ez_bar_3 0-4.2 s"],
  },
  {
    name: "reverse-crunch",
    videos: 3,
    untried: ["nearer: reverse_crunch_decline_1 0.6-12.27 s", "nearer: reverse_crunch_decline_2 1.7-6.6 s", "nearer: decline_reverse_crunch_variation_1"],
    told: [
      "passer-by: triceps_incline_dumbbell_1 0.4-7.98 s",
      "farther: decline_reverse_crunch_wrong 0.9-6 s",
      "farther: decline_reverse_crunch_2 0-2.97 s",
      "tilted left: decline_reverse_crunch_wrong 0.9-6 s",
      "tilted left: decline_reverse_crunch_2 0-2.97 s",
      "tilted right: decline_reverse_crunch_wrong 0.9-6 s",
      "tilted right: decline_reverse_crunch_2 0-2.97 s",
      "15 a second: decline_reverse_crunch_wrong 0.9-6 s",
      "15 a second: decline_reverse_crunch_2 0-2.97 s",
      "8 a second: decline_reverse_crunch_wrong 0.9-6 s",
      "8 a second: decline_reverse_crunch_2 0-2.97 s",
      "uneven: decline_reverse_crunch_wrong 0.9-6 s",
      "uneven: decline_reverse_crunch_2 0-2.97 s",
      "shaky: decline_reverse_crunch_wrong 0.9-6 s",
      "shaky: decline_reverse_crunch_2 0-2.97 s",
      "chip's gap: decline_reverse_crunch_wrong 0.9-6 s",
      "chip's gap: decline_reverse_crunch_2 0-2.97 s",
      "passer-by: decline_reverse_crunch_wrong 0.9-6 s",
      "passer-by: decline_reverse_crunch_2 0-2.97 s",
      "passer-by at the bottom: decline_reverse_crunch_wrong 0.9-6 s",
      "passer-by at the bottom: decline_reverse_crunch_2 0-2.97 s",
      "faster: decline_reverse_crunch_wrong 0.9-6 s",
      "faster: decline_reverse_crunch_2 0-2.97 s",
      "slower: decline_reverse_crunch_wrong 0.9-6 s",
      "slower: decline_reverse_crunch_2 0-2.97 s",
      "twice as slow: decline_reverse_crunch_wrong 0.9-6 s",
      "twice as slow: decline_reverse_crunch_2 0-2.97 s",
    ],
  },
  // The push press (ROADMAP 54s-i): Kd's push presses and jerks of his four folders. Seven of its videos fill the picture
  // already: the nearer replay cannot bring them nearer, and leaves them as filmed.
  {
    name: "push-press",
    videos: 16,
    untried: [
      "nearer: push_press_barbell_1 2.1-8.73 s",
      "nearer: push_press_barbell_3",
      "nearer: push_press_barbell_4",
      "nearer: push_press_barbell_5 2.3-8.6 s",
      "nearer: overhead_press_kettlebell_1",
      "nearer: split_jerk_barbell_1",
      "nearer: split_jerk_barbell_5",
    ],
  },
  // The thruster (ROADMAP 54s-ii): Kd's barbell and kettlebell thrusters. One of its videos fills the picture already: the
  // nearer replay cannot bring it nearer, and leaves it as filmed.
  // A sumo deadlift high pull facing the phone (54t-ii), the bar coming down from his chin read as racked for a moment, his dip
  // short of the thruster's squat: told "Go lower to count." under every replay, never counted, written on its video.
  {
    name: "thruster",
    videos: 8,
    untried: ["nearer: thruster_barbell_4 0.3-7.2 s"],
    // A power snatch's first pull from the floor and the bar's way overhead after it, read as one squat into a press (54t-iii).
    open: ["uneven: snatch_power_barbell_2", "faster: snatch_power_barbell_2"],
    told: ["nearer: sumo_deadlift_high_pull_5 1.45-7.7 s", "farther: sumo_deadlift_high_pull_5 1.45-7.7 s", "tilted left: sumo_deadlift_high_pull_5 1.45-7.7 s", "tilted right: sumo_deadlift_high_pull_5 1.45-7.7 s", "15 a second: sumo_deadlift_high_pull_5 1.45-7.7 s", "8 a second: sumo_deadlift_high_pull_5 1.45-7.7 s", "uneven: sumo_deadlift_high_pull_5 1.45-7.7 s", "shaky: sumo_deadlift_high_pull_5 1.45-7.7 s", "chip's gap: sumo_deadlift_high_pull_5 1.45-7.7 s", "passer-by: sumo_deadlift_high_pull_5 1.45-7.7 s", "passer-by at the bottom: sumo_deadlift_high_pull_5 1.45-7.7 s", "faster: sumo_deadlift_high_pull_5 1.45-7.7 s", "slower: sumo_deadlift_high_pull_5 1.45-7.7 s", "twice as slow: sumo_deadlift_high_pull_5 1.45-7.7 s"],
  },
  // The Sots press (ROADMAP 54s-ii): Kd's two Sots press videos.
  { name: "sots-press", videos: 2 },
  // The swing (ROADMAP 54t-i): Kd's two-handed and one-handed swings, six people. One row written on another movement's video:
  // the bearded man's kettlebell snatch done twice as slowly, his bell locking out after the swing's one second's look, counted
  // two (scripts/movementVideos.ts says why).
  // A dumbbell snatch swung from between the legs (54t-iii), its arm overhead read at the swing's own line or after its one second's look.
  { name: "swing", videos: 6, open: ["faster: snatch_squat_dumbbell_4 0-5.9 s", "twice as slow: fresh_snatch_kettlebell", "twice as slow: snatch_squat_dumbbell_4 0-5.9 s"] },
  // The kettlebell snatch (ROADMAP 54t-i): the bearded man's four snatches, side on; the woman facing the phone is written on
  // her video, never judged as filmed by the replays. His snatches fill the picture, his feet and his bell beyond it, and cannot
  // be drawn nearer (the replay grows a body only while it stays whole).
  // Kd's own floor video ending as he comes to the phone, the body out of the picture in the middle of a rep the snatch had begun
  // (its standing reads the knees and hips only where seen), told "Keep your whole body in view." under five replays, written on it.
  {
    name: "kettlebell-snatch",
    videos: 1,
    untried: ["nearer: fresh_snatch_kettlebell"],
    told: ["farther: usual_v10", "tilted left: usual_v10", "uneven: usual_v10", "passer-by: usual_v10", "passer-by at the bottom: usual_v10"],
  },
  // The clean (ROADMAP 54t-ii): Kd's hang power cleans and dumbbell power cleans, eight people. The woman in the orange top
  // fills the picture, the bar's plates beyond it, and cannot be drawn nearer.
  { name: "clean", videos: 8, untried: ["nearer: hang_power_clean_barbell_3 0-7.75 s"] },
  // The high pull (ROADMAP 54t-ii): Kd's sumo deadlift high pulls, five people; the two that pull only to the chest or the belly
  // are reported, never judged. A clean and jerk played slowly, past the high pull's 15 s for one rep: written on its video.
  // With a passer-by hiding the shoulders, whose shrug keeps a raise or a curl out (read where seen): two plate front raises
  // and an EZ-bar curl counted 1, each written on its video.
  {
    name: "high-pull",
    videos: 5,
    open: [
      "slower: clean_and_jerk_barbell_5 0-13.85 s",
      "twice as slow: clean_and_jerk_barbell_5 0-13.85 s",
      "passer-by: front_raise_plate",
      "passer-by: front_raise_plate_3 1.65-7 s",
      "passer-by at the bottom: front_raise_plate_3 1.65-7 s",
      "passer-by at the bottom: fresh_curl_ez_bar_1",
    ],
  },
  // The clean and jerk (ROADMAP 54t-ii): Kd's three judged clean and jerks; two whose camera moves are reported, never judged.
  { name: "clean-and-jerk", videos: 3 },
  // The snatches (ROADMAP 54t-iii): Kd's two power snatch sets; his four barbell and three dumbbell squat snatch sets, two more with
  // the dumbbell in the far hand reported, never judged; and his four snatch balance sets.
  // A woman's kettlebell snatches facing the phone, a power snatch with one hand: written on her video.
  {
    name: "snatch",
    videos: 2,
    open: ["tilted left: snatch_kettlebell_2", "tilted right: snatch_kettlebell_2", "15 a second: snatch_kettlebell_2", "uneven: snatch_kettlebell_2", "shaky: snatch_kettlebell_2", "slower: snatch_kettlebell_2", "twice as slow: snatch_kettlebell_2"],
  },
  // A power snatch short of a full squat, told "Catch it in a full squat to count.": written on his video.
  {
    name: "squat-snatch",
    videos: 7,
    // Three fill the picture already, the weight overhead, and cannot be drawn nearer.
    untried: ["nearer: snatch_squat_barbell_4 3.6-7.2 s", "nearer: snatch_squat_dumbbell_1 0.4-3.2 s", "nearer: snatch_squat_dumbbell_4 0-5.9 s"],
    told: [
      "nearer: snatch_power_barbell_2", "farther: snatch_power_barbell_2", "tilted left: snatch_power_barbell_2", "tilted right: snatch_power_barbell_2", "15 a second: snatch_power_barbell_2", "uneven: snatch_power_barbell_2", "shaky: snatch_power_barbell_2", "chip's gap: snatch_power_barbell_2", "passer-by: snatch_power_barbell_2", "passer-by at the bottom: snatch_power_barbell_2", "faster: snatch_power_barbell_2", "slower: snatch_power_barbell_2", "twice as slow: snatch_power_barbell_2",
    ],
  },
  { name: "snatch-balance", videos: 4 },
  // The burpee (ROADMAP 54u): no other movement lies down face first and jumps, so nothing of any other's is written.
  { name: "burpee", videos: 4, untried: ["nearer: burpee_bar_facing_1 2.95-15.2 s", "nearer: burpee_bar_facing_2 1.9-10.15 s", "nearer: burpee_bar_facing_4 0-9.3 s"] },
];

/** The squat on every other movement's video (helpers/replayProofs.ts): the rows written on them, "<replay>: <label>".
 *  54l's review (H1): a sumo deadlift filmed facing the phone, its hips low, moves as a sumo squat holding a weight between the
 *  legs does, and with pictures dropped unevenly the squat counts its first pull; written on the video until such a squat is
 *  filmed (54). None other since 54b: Kd's second squat jack, done 1.5 or 2 times as slowly, was counted two and one squats
 *  until the squat's "feet stay in line" read its feet jumping out. His sit-and-stand on a chair (usual_v08), open under every
 *  replay since 52d-i, is out of this table: onePerson.test.ts. Three cleans (54t-ii), a clean's catch counted as a squat under
 *  some replays, each written on its video: Kd ruled 2026-12-22 that it counts, as a thruster's squat does (54s-ii). */
export const SQUAT_OTHERS_OPEN: readonly string[] = [
  "uneven: deadlift_sumo_3 1-8.1 s",
  // With the snatches' catches and snatch balances' squats (54t-iii), written on their videos as the cleans' are.
  "15 a second: hang_power_clean_barbell_3 0-7.75 s", "8 a second: hang_power_clean_barbell_3 0-7.75 s", "8 a second: snatch_balance_barbell_4 0-13.6 s", "uneven: hang_power_clean_barbell_3 0-7.75 s", "uneven: snatch_squat_dumbbell_3 0-6.2 s",
  "faster: snatch_squat_dumbbell_3 0-6.2 s", "slower: snatch_squat_dumbbell_3 0-6.2 s", "slower: snatch_balance_barbell_4 0-13.6 s",
  "twice as slow: hang_power_clean_barbell_3 0-7.75 s", "twice as slow: clean_and_jerk_barbell_1 0-10.15 s", "twice as slow: clean_and_jerk_barbell_5 0-13.85 s", "twice as slow: snatch_squat_dumbbell_3 0-6.2 s", "twice as slow: snatch_balance_barbell_3 0-14.5 s", "twice as slow: snatch_balance_barbell_4 0-13.6 s",
];

/** Floor work (ROADMAP 52c-ii), the same replays: helpers/floorWorkReplays.ts says what each must hold. */
export const FLOOR_CASES: readonly string[] = ["sit-up", "hip-thrust"];
