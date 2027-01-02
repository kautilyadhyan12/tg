import { parseExercise, parseMovementFile, type CameraCounts } from "@app/movement";
import barbellCurlCamera from "@app/movement/exercises/barbell_curl.json";
import barbellBackSquatCamera from "@app/movement/exercises/barbell_back_squat.json";
import barbellForwardLungeCamera from "@app/movement/exercises/barbell_forward_lunge.json";
import barbellHipThrustCamera from "@app/movement/exercises/barbell_hip_thrust.json";
import barbellFrontSquatCamera from "@app/movement/exercises/barbell_front_squat.json";
import barbellGoodMorningCamera from "@app/movement/exercises/barbell_good_morning.json";
import barbellOverheadPressCamera from "@app/movement/exercises/barbell_overhead_press.json";
import barbellOverheadSquatCamera from "@app/movement/exercises/barbell_overhead_squat.json";
import barbellPushJerkCamera from "@app/movement/exercises/barbell_push_jerk.json";
import barbellPushPressCamera from "@app/movement/exercises/barbell_push_press.json";
import barbellRackPullCamera from "@app/movement/exercises/barbell_rack_pull.json";
import barbellRomanianDeadliftCamera from "@app/movement/exercises/barbell_romanian_deadlift.json";
import barbellSotsPressCamera from "@app/movement/exercises/barbell_sots_press.json";
import barbellSplitJerkCamera from "@app/movement/exercises/barbell_split_jerk.json";
import barbellThrusterCamera from "@app/movement/exercises/barbell_thruster.json";
import zercherSquatCamera from "@app/movement/exercises/barbell_zercher_squat.json";
import cablePreacherCurlCamera from "@app/movement/exercises/cable_preacher_curl.json";
import calfRaiseCamera from "@app/movement/exercises/calf_raise.json";
import closeGripKettlebellFloorPressCamera from "@app/movement/exercises/close_grip_kettlebell_floor_press.json";
import declineDumbbellChestFlyCamera from "@app/movement/exercises/decline_dumbbell_chest_fly.json";
import inclineDumbbellChestFlyCamera from "@app/movement/exercises/incline_dumbbell_chest_fly.json";
import conventionalDeadliftCamera from "@app/movement/exercises/conventional_barbell_deadlift.json";
import declineBarbellBenchPressCamera from "@app/movement/exercises/decline_barbell_bench_press.json";
import declineDumbbellBenchPressCamera from "@app/movement/exercises/decline_dumbbell_bench_press.json";
import declineSitUpCamera from "@app/movement/exercises/decline_sit_up.json";
import dumbbellHammerPreacherCurlCamera from "@app/movement/exercises/dumbbell_hammer_preacher_curl.json";
import dumbbellHipThrustCamera from "@app/movement/exercises/dumbbell_hip_thrust.json";
import dumbbellOverheadTricepsCamera from "@app/movement/exercises/dumbbell_overhead_triceps_extension.json";
import dumbbellPreacherCurlCamera from "@app/movement/exercises/dumbbell_preacher_curl.json";
import dumbbellReverseLungeCamera from "@app/movement/exercises/dumbbell_reverse_lunge.json";
import dumbbellRomanianDeadliftCamera from "@app/movement/exercises/dumbbell_romanian_deadlift.json";
import dumbbellShoulderPressCamera from "@app/movement/exercises/dumbbell_shoulder_press.json";
import dumbbellStepUpCamera from "@app/movement/exercises/dumbbell_step_up.json";
import ezBarPreacherCurlCamera from "@app/movement/exercises/ez_bar_preacher_curl.json";
import flatBenchPressCloseGripCamera from "@app/movement/exercises/flat_bench_press_close_grip.json";
import flatBenchPressMediumGripCamera from "@app/movement/exercises/flat_bench_press_medium_grip.json";
import flatBenchPressWideGripCamera from "@app/movement/exercises/flat_bench_press_wide_grip.json";
import hipExtensionCamera from "@app/movement/exercises/hip_extension_45_degree.json";
import inclineBarbellBenchPressCamera from "@app/movement/exercises/incline_barbell_bench_press.json";
import inclineDumbbellCurlCamera from "@app/movement/exercises/incline_dumbbell_curl.json";
import inclineDumbbellTricepsCamera from "@app/movement/exercises/incline_dumbbell_triceps_extension.json";
import kettlebellDeadliftCamera from "@app/movement/exercises/kettlebell_deadlift.json";
import kettlebellForwardLungeCamera from "@app/movement/exercises/kettlebell_forward_lunge.json";
import kettlebellFrontSquatCamera from "@app/movement/exercises/kettlebell_front_squat.json";
import kettlebellGobletCamera from "@app/movement/exercises/kettlebell_goblet_squat.json";
import kettlebellOverheadPressCamera from "@app/movement/exercises/kettlebell_overhead_press.json";
import kettlebellPushPressCamera from "@app/movement/exercises/kettlebell_push_press.json";
import kettlebellSnatchCamera from "@app/movement/exercises/kettlebell_snatch.json";
import barFacingBurpeeCamera from "@app/movement/exercises/bar_facing_burpee.json";
import barbellPowerSnatchCamera from "@app/movement/exercises/barbell_power_snatch.json";
import barbellSnatchBalanceCamera from "@app/movement/exercises/barbell_snatch_balance.json";
import barbellSquatSnatchCamera from "@app/movement/exercises/barbell_squat_snatch.json";
import dumbbellSquatSnatchCamera from "@app/movement/exercises/dumbbell_squat_snatch.json";
import barbellCleanAndJerkCamera from "@app/movement/exercises/barbell_clean_and_jerk.json";
import barbellHangPowerCleanCamera from "@app/movement/exercises/barbell_hang_power_clean.json";
import barbellSumoDeadliftHighPullCamera from "@app/movement/exercises/barbell_sumo_deadlift_high_pull.json";
import dumbbellPowerCleanCamera from "@app/movement/exercises/dumbbell_power_clean.json";
import kettlebellThrusterCamera from "@app/movement/exercises/kettlebell_thruster.json";
import oneHandedSwingCamera from "@app/movement/exercises/one_handed_kettlebell_swing.json";
import prisonerSquatCamera from "@app/movement/exercises/prisoner_squat.json";
import pvcFrontSquatCamera from "@app/movement/exercises/pvc_front_squat.json";
import pvcOverheadSquatCamera from "@app/movement/exercises/pvc_overhead_squat.json";
import pvcSnatchGripDeadliftCamera from "@app/movement/exercises/pvc_snatch_grip_deadlift.json";
import seatedDumbbellCurlCamera from "@app/movement/exercises/seated_dumbbell_curl.json";
import smithHipThrustCamera from "@app/movement/exercises/smith_machine_hip_thrust.json";
import smithSplitSquatCamera from "@app/movement/exercises/smith_machine_split_squat.json";
import machineChestFlyCamera from "@app/movement/exercises/machine_chest_fly.json";
import machineChestPressCamera from "@app/movement/exercises/machine_chest_press.json";
import bentOverBarbellRowCamera from "@app/movement/exercises/bent_over_barbell_row.json";
import oneArmKettlebellRowCamera from "@app/movement/exercises/one_arm_kettlebell_row.json";
import seatedCableRowCamera from "@app/movement/exercises/seated_cable_row.json";
import plateLoadedLowRowCamera from "@app/movement/exercises/plate_loaded_low_row.json";
import legExtensionCamera from "@app/movement/exercises/leg_extension.json";
import lyingLegCurlCamera from "@app/movement/exercises/lying_leg_curl.json";
import standingLegCurlCamera from "@app/movement/exercises/standing_leg_curl.json";
import horizontalLegPressCamera from "@app/movement/exercises/horizontal_leg_press.json";
import latPulldownCamera from "@app/movement/exercises/lat_pulldown.json";
import reverseGripLatPulldownCamera from "@app/movement/exercises/reverse_grip_lat_pulldown.json";
import straightArmLatPulldownCamera from "@app/movement/exercises/straight_arm_lat_pulldown.json";
import cableFacePullCamera from "@app/movement/exercises/cable_face_pull.json";
import weightPlateHaloCamera from "@app/movement/exercises/weight_plate_halo.json";
import kettlebellHaloCamera from "@app/movement/exercises/kettlebell_halo.json";
import pvcShoulderPassThroughCamera from "@app/movement/exercises/pvc_shoulder_pass_through.json";
import chestSupportedReverseFlyCamera from "@app/movement/exercises/chest_supported_dumbbell_reverse_fly.json";
import parallelBarDipCamera from "@app/movement/exercises/parallel_bar_dip.json";
import bandAssistedParallelBarDipCamera from "@app/movement/exercises/band_assisted_parallel_bar_dip.json";
import weightedParallelBarDipCamera from "@app/movement/exercises/weighted_parallel_bar_dip.json";
import captainsChairKneeRaiseCamera from "@app/movement/exercises/captains_chair_knee_raise.json";
import captainsChairObliqueKneeRaiseCamera from "@app/movement/exercises/captains_chair_oblique_knee_raise.json";
import captainsChairStraightLegRaiseCamera from "@app/movement/exercises/captains_chair_straight_leg_raise.json";
import parallelBarKneeRaiseCamera from "@app/movement/exercises/parallel_bar_knee_raise.json";
import parallelBarLegRaiseCamera from "@app/movement/exercises/parallel_bar_leg_raise.json";
import declineBenchReverseCrunchCamera from "@app/movement/exercises/decline_bench_reverse_crunch.json";
import smithSquatCamera from "@app/movement/exercises/smith_machine_squat.json";
import smithCalfRaiseCamera from "@app/movement/exercises/smith_machine_standing_calf_raise.json";
import squatCamera from "@app/movement/exercises/squat.json";
import standingEzBarCurlCamera from "@app/movement/exercises/standing_ez_bar_curl.json";
import squatJackCamera from "@app/movement/exercises/squat_jack.json";
import squatJumpCamera from "@app/movement/exercises/squat_jump.json";
import dumbbellCalfRaiseCamera from "@app/movement/exercises/standing_dumbbell_calf_raise.json";
import sumoDeadliftCamera from "@app/movement/exercises/sumo_barbell_deadlift.json";
import sumoSquatCamera from "@app/movement/exercises/sumo_squat.json";
import twoHandedSwingCamera from "@app/movement/exercises/two_handed_kettlebell_swing.json";
import plateLungeCamera from "@app/movement/exercises/weight_plate_forward_lunge.json";
import plateFrontRaiseCamera from "@app/movement/exercises/weight_plate_front_raise.json";
import plateGobletCamera from "@app/movement/exercises/weight_plate_goblet_squat.json";
import plateOverheadPressCamera from "@app/movement/exercises/weight_plate_overhead_press.json";
import plateSitUpCamera from "@app/movement/exercises/weight_plate_sit_up.json";
import benchPress from "@app/movement/movements/bench-press.json";
import chestFly from "@app/movement/movements/chest-fly.json";
import machineFly from "@app/movement/movements/machine-fly.json";
import machinePress from "@app/movement/movements/machine-press.json";
import bentOverRow from "@app/movement/movements/bent-over-row.json";
import seatedRow from "@app/movement/movements/seated-row.json";
import legExtension from "@app/movement/movements/leg-extension.json";
import legPress from "@app/movement/movements/leg-press.json";
import lyingLegCurl from "@app/movement/movements/lying-leg-curl.json";
import standingLegCurl from "@app/movement/movements/standing-leg-curl.json";
import latPulldown from "@app/movement/movements/lat-pulldown.json";
import straightArmPulldown from "@app/movement/movements/straight-arm-pulldown.json";
import facePull from "@app/movement/movements/face-pull.json";
import halo from "@app/movement/movements/halo.json";
import passThrough from "@app/movement/movements/pass-through.json";
import reverseFly from "@app/movement/movements/reverse-fly.json";
import dip from "@app/movement/movements/dip.json";
import legRaise from "@app/movement/movements/leg-raise.json";
import reverseCrunch from "@app/movement/movements/reverse-crunch.json";
import calfRaise from "@app/movement/movements/calf-raise.json";
import curl from "@app/movement/movements/curl.json";
import deadlift from "@app/movement/movements/deadlift.json";
import frontRaise from "@app/movement/movements/front-raise.json";
import goodMorning from "@app/movement/movements/good-morning.json";
import burpee from "@app/movement/movements/burpee.json";
import hipExtension from "@app/movement/movements/hip-extension.json";
import hipThrust from "@app/movement/movements/hip-thrust.json";
import kettlebellSnatch from "@app/movement/movements/kettlebell-snatch.json";
import snatch from "@app/movement/movements/snatch.json";
import snatchBalance from "@app/movement/movements/snatch-balance.json";
import squatSnatch from "@app/movement/movements/squat-snatch.json";
import clean from "@app/movement/movements/clean.json";
import cleanAndJerk from "@app/movement/movements/clean-and-jerk.json";
import highPull from "@app/movement/movements/high-pull.json";
import lSit from "@app/movement/movements/l-sit.json";
import lunge from "@app/movement/movements/lunge.json";
import overheadPress from "@app/movement/movements/overhead-press.json";
import pushPress from "@app/movement/movements/push-press.json";
import sotsPress from "@app/movement/movements/sots-press.json";
import sitUp from "@app/movement/movements/sit-up.json";
import squatJack from "@app/movement/movements/squat-jack.json";
import squatJump from "@app/movement/movements/squat-jump.json";
import thruster from "@app/movement/movements/thruster.json";
import tricepsExtension from "@app/movement/movements/triceps-extension.json";
import stepUp from "@app/movement/movements/step-up.json";
import swing from "@app/movement/movements/swing.json";
import squat from "@app/movement/movements/squat.json";
import wideJson from "@app/movement/wide-exercises.json";
import { wideExercisesSchema, type ExerciseCamera, type Movement } from "@app/shared";
import type { PictureName } from "../look/pictures";
import type { Place } from "./setUpGuide";

// What the camera can count today (ROADMAP Stage 5 53a): the movements exercise folder 1 has built and proven (spec Part 2
// §12.5), carried in the app and checked by the engine's own code before they are used. Until the Library's download
// carries each exercise's camera files (§13.3), this list is what a folder's copy offers under "Try the camera". An
// exercise is data: adding one here adds no code.

export interface CameraExercise {
  readonly key: string;
  readonly name: string;
  readonly counts: CameraCounts;
  /** Its camera file, where it has one: its mistakes, judged in each rep, and its set's summary. */
  readonly camera: ExerciseCamera | null;
  /** The Library's exercise whose picture and clip are the reference, where the Library has one. */
  readonly libraryId: string | null;
  /** The app's own picture of it, the reference until the Library has a picture of its own (as the Library's cards show). */
  readonly picture: PictureName | null;
  readonly measuredIn: "reps" | "time";
  /** The set's target to start from: reps, or seconds. */
  readonly target: number;
  /** What of the body the camera needs to see for it, and whether the person can step back, or the phone is moved (53l): every
   *  exercise says both. `needs` is its movement's: "upper" where its counting reads the arms and the trunk alone. `spot` is
   *  "fixed" at a bench, a machine, a box, a rack or a loaded bar, or lying on the floor; "free" with nothing, or a weight in
   *  the hands that goes wherever they go. */
  readonly needs: Place["needs"];
  readonly spot: Place["spot"];
  /** Where the phone goes, said where the exercise has no picture: side on, or side on with the weight in the hand nearer the
   *  phone (54t-i); or, said with a picture too, in front of the bench (54n-ii; `Place.side`). Left out: a few steps away. */
  readonly side?: Place["side"];
  /** `side` is said with its picture too, which shows it from where the camera counts nothing (54r; `Place.overPicture`). */
  readonly overPicture?: Place["overPicture"];
}

function counted(json: unknown): CameraCounts {
  const file = parseMovementFile(json);
  if (file.counting === "timed only") throw new Error(`${file.name} is timed only: the camera does not count it.`);
  return file.counting === "hold" ? { hold: file } : { movement: file, exercise: null };
}

function withCamera(json: unknown, cameraJson: unknown): { counts: CameraCounts; camera: ExerciseCamera } {
  const counts = counted(json);
  if (!("movement" in counts)) throw new Error("A camera file's mistakes are judged in reps.");
  const camera = parseExercise(cameraJson, counts.movement);
  return { counts: { movement: counts.movement, exercise: camera }, camera };
}

const squatWithCamera = withCamera(squat, squatCamera);
// The squat's family (54a): each on its movement, with its own camera file (its research file's mistakes, each checked by the
// camera or marked not checked, with why). Each is the Library's own exercise of the same id (65a), whose picture and clip
// are its reference.
const prisonerWithCamera = withCamera(squat, prisonerSquatCamera);
const sumoWithCamera = withCamera(squat, sumoSquatCamera);
const squatJumpWithCamera = withCamera(squatJump, squatJumpCamera);
// The squat jack (54b): its own movement, counted facing the phone or half turned, its feet seen jumping out and in.
const squatJackWithCamera = withCamera(squatJack, squatJackCamera);
// Kd's weight-plate exercises on movements already proven (54c): each with its own camera file. The goblet squat checks what
// the squat checks; the lunge, its lean side on; the sit-up, nothing yet, so the camera counts it only.
const plateGobletWithCamera = withCamera(squat, plateGobletCamera);
const plateLungeWithCamera = withCamera(lunge, plateLungeCamera);
const plateSitUpWithCamera = withCamera(sitUp, plateSitUpCamera);
// The arms do the rep while the legs stay still (54d): each its own movement, counted from both upper arms, side on as their
// reference videos are filmed; neither checks a mistake yet, so the camera counts them only.
const plateFrontRaiseWithCamera = withCamera(frontRaise, plateFrontRaiseCamera);
const plateOverheadPressWithCamera = withCamera(overheadPress, plateOverheadPressCamera);
// The overhead presses (54k-ii), on the press's movement, each with its own camera file: the barbell's and the dumbbell's each
// one exercise of Kd's two folders (his "a", 2026-12-08).
const barbellOverheadPressWithCamera = withCamera(overheadPress, barbellOverheadPressCamera);
const kettlebellOverheadPressWithCamera = withCamera(overheadPress, kettlebellOverheadPressCamera);
const dumbbellShoulderPressWithCamera = withCamera(overheadPress, dumbbellShoulderPressCamera);
// Kd's Smith machine exercises (54f) on movements already proven, each with its own camera file: the squat checks what the
// squat checks; the hip thrust, counted by its hips opening since 54f, checks nothing yet, so the camera counts it only. Each
// is the Library's own exercise of the same id (65b), as are the Smith machine and plain calf raises below.
const smithSquatWithCamera = withCamera(squat, smithSquatCamera);
const smithHipThrustWithCamera = withCamera(hipThrust, smithHipThrustCamera);
// The split squat (54g) is the lunge, staying split between reps: a rep starts from the split stance too, the front leg
// nearly straight. It checks the lunge's lean side on.
const smithSplitSquatWithCamera = withCamera(lunge, smithSplitSquatCamera);
// The calf raise (54h): its own movement, told by the heels lifting over the toes while the body rises up the picture, the
// knees straight; the Smith machine, plain and dumbbell calf raises on it, each checking nothing yet, so the camera counts
// them only.
const smithCalfRaiseWithCamera = withCamera(calfRaise, smithCalfRaiseCamera);
const calfRaiseWithCamera = withCamera(calfRaise, calfRaiseCamera);
const dumbbellCalfRaiseWithCamera = withCamera(calfRaise, dumbbellCalfRaiseCamera);
// The squats with a weight (54k-i), on the squat's movement, each with its own camera file: each checks what the squat checks,
// to the squat's lines, wherever its phone place shows it. The kettlebell goblet squat, the squat's twin since 53a, is the
// Library's own exercise of the same id.
const kettlebellGobletWithCamera = withCamera(squat, kettlebellGobletCamera);
const backSquatWithCamera = withCamera(squat, barbellBackSquatCamera);
const frontSquatWithCamera = withCamera(squat, barbellFrontSquatCamera);
const kettlebellFrontSquatWithCamera = withCamera(squat, kettlebellFrontSquatCamera);
const zercherSquatWithCamera = withCamera(squat, zercherSquatCamera);
const pvcFrontSquatWithCamera = withCamera(squat, pvcFrontSquatCamera);
const overheadSquatWithCamera = withCamera(squat, barbellOverheadSquatCamera);
const pvcOverheadSquatWithCamera = withCamera(squat, pvcOverheadSquatCamera);
// The lunges (54k-iii), on the lunge's movement, each with its own camera file: each checks the lunge's lean side on, to the
// plate lunge's line. The step-up, a movement of its own, counted from one foot up on the box to standing on it; it checks
// nothing yet, so the camera counts it only.
const kettlebellForwardLungeWithCamera = withCamera(lunge, kettlebellForwardLungeCamera);
const barbellForwardLungeWithCamera = withCamera(lunge, barbellForwardLungeCamera);
const dumbbellReverseLungeWithCamera = withCamera(lunge, dumbbellReverseLungeCamera);
const dumbbellStepUpWithCamera = withCamera(stepUp, dumbbellStepUpCamera);
// The hip thrusts and the decline sit-up (54k-iv), on the hip thrust's and the sit-up's movements, each with its own camera file:
// none checks a mistake yet (the thrust's lockout is its count's own rule), so the camera counts them only.
const barbellHipThrustWithCamera = withCamera(hipThrust, barbellHipThrustCamera);
const dumbbellHipThrustWithCamera = withCamera(hipThrust, dumbbellHipThrustCamera);
const declineSitUpWithCamera = withCamera(sitUp, declineSitUpCamera);
// The deadlifts and the Romanian deadlifts (54l), a movement of their own: from standing tall, the shoulders sink as the
// trunk bends forward at the hips, the arms hanging, and back up. None checks a mistake yet, so the camera counts them only.
const conventionalDeadliftWithCamera = withCamera(deadlift, conventionalDeadliftCamera);
const sumoDeadliftWithCamera = withCamera(deadlift, sumoDeadliftCamera);
const kettlebellDeadliftWithCamera = withCamera(deadlift, kettlebellDeadliftCamera);
const rackPullWithCamera = withCamera(deadlift, barbellRackPullCamera);
const pvcSnatchGripDeadliftWithCamera = withCamera(deadlift, pvcSnatchGripDeadliftCamera);
const barbellRomanianDeadliftWithCamera = withCamera(deadlift, barbellRomanianDeadliftCamera);
const dumbbellRomanianDeadliftWithCamera = withCamera(deadlift, dumbbellRomanianDeadliftCamera);
// The good morning and the 45-degree hip extension (54l-ii), a movement each: standing with a bar across the upper back,
// the shoulders sink as the hips bend; on a 45-degree bench, the trunk turns down from the thighs' line. The good morning
// checks no mistake yet, so the camera counts it only; the hip extension checks one, leaning back at the top.
const goodMorningWithCamera = withCamera(goodMorning, barbellGoodMorningCamera);
const hipExtensionWithCamera = withCamera(hipExtension, hipExtensionCamera);
// The push press and the jerks (54s-i), a movement of their own: from the rack, the knees dip and drive and the arms finish
// straight overhead, read on the arm raised higher, so a one-arm kettlebell push press counts as a barbell one does. None
// checks a mistake yet, so the camera counts them only.
const barbellPushPressWithCamera = withCamera(pushPress, barbellPushPressCamera);
const kettlebellPushPressWithCamera = withCamera(pushPress, kettlebellPushPressCamera);
const barbellPushJerkWithCamera = withCamera(pushPress, barbellPushJerkCamera);
const barbellSplitJerkWithCamera = withCamera(pushPress, barbellSplitJerkCamera);
// The squat into a press (54s-ii), two movements of their own: the thruster, a front squat whose drive carries the weight
// straight overhead, counted from the hips as the squat is and judged about a second after the squat stands, once the press
// has locked out; and the Sots press, a press made sitting still at the bottom of a deep squat.
const barbellThrusterWithCamera = withCamera(thruster, barbellThrusterCamera);
const kettlebellThrusterWithCamera = withCamera(thruster, kettlebellThrusterCamera);
const barbellSotsPressWithCamera = withCamera(sotsPress, barbellSotsPressCamera);
// The kettlebell swing and snatch (54t-i), two movements of their own, each counted from the trunk bending forward at the hips
// and standing tall again: the swing, its bell low between the legs at the bottom and floating to the chest or the eyes, one hand
// or two; the snatch, the same swing carried on to a straight arm overhead.
const twoHandedSwingWithCamera = withCamera(swing, twoHandedSwingCamera);
const oneHandedSwingWithCamera = withCamera(swing, oneHandedSwingCamera);
const kettlebellSnatchWithCamera = withCamera(kettlebellSnatch, kettlebellSnatchCamera);
// The cleans (54t-ii), three movements of their own, each counted from both hands rising from the thighs or the floor: the clean,
// caught on the shoulders as the knees bend again and stood up from; the high pull, pulled to the chin with no catch; the clean
// and jerk, the clean driven on overhead.
const barbellHangPowerCleanWithCamera = withCamera(clean, barbellHangPowerCleanCamera);
const dumbbellPowerCleanWithCamera = withCamera(clean, dumbbellPowerCleanCamera);
const barbellSumoDeadliftHighPullWithCamera = withCamera(highPull, barbellSumoDeadliftHighPullCamera);
const barbellCleanAndJerkWithCamera = withCamera(cleanAndJerk, barbellCleanAndJerkCamera);
// The snatches (54t-iii), three movements of their own: the snatch, the weight lifted from the thighs or the floor to straight arms
// overhead in one lift, never resting on the shoulders, and caught as the hips drop under it; the squat snatch, the same caught in a
// full squat, with a bar or one dumbbell, each arm read by itself; and the snatch balance, begun with the bar on the upper back and
// caught overhead at the bottom of a full squat, counted from the hips as the squat is.
const barbellPowerSnatchWithCamera = withCamera(snatch, barbellPowerSnatchCamera);
const barbellSquatSnatchWithCamera = withCamera(squatSnatch, barbellSquatSnatchCamera);
const dumbbellSquatSnatchWithCamera = withCamera(squatSnatch, dumbbellSquatSnatchCamera);
const barbellSnatchBalanceWithCamera = withCamera(snatchBalance, barbellSnatchBalanceCamera);
// The burpee (54u), a movement of its own: the chest to the floor, back up, and a jump over the bar, with no still moment between
// two. Seen side on, from the end of the bar; the bar stays where it lies, so it is the phone that moves back.
const barFacingBurpeeWithCamera = withCamera(burpee, barFacingBurpeeCamera);

// The curls (54m-i), a movement of their own read on each arm by itself: from the arm extended, the forearm rises as the elbow
// bends, the upper arm staying where it is, and back down; standing, seated, on an incline bench or at a preacher bench, both
// arms or one. Each is the Library's own exercise of the same id (65f).
const barbellCurlWithCamera = withCamera(curl, barbellCurlCamera);
const standingEzBarCurlWithCamera = withCamera(curl, standingEzBarCurlCamera);
const seatedDumbbellCurlWithCamera = withCamera(curl, seatedDumbbellCurlCamera);
const inclineDumbbellCurlWithCamera = withCamera(curl, inclineDumbbellCurlCamera);
const ezBarPreacherCurlWithCamera = withCamera(curl, ezBarPreacherCurlCamera);
const dumbbellPreacherCurlWithCamera = withCamera(curl, dumbbellPreacherCurlCamera);
const dumbbellHammerPreacherCurlWithCamera = withCamera(curl, dumbbellHammerPreacherCurlCamera);
const cablePreacherCurlWithCamera = withCamera(curl, cablePreacherCurlCamera);

// The triceps extensions (54m-ii), a movement of their own read on each arm by itself: from the arm extended, the upper arm
// raised, the forearm lowers behind the head or towards the forehead as the elbow bends, the upper arm staying raised, and
// back up; overhead (seated or standing) or on an incline bench. None checks a mistake yet, so the camera counts them. The lying
// EZ-bar extension is counted by hand for now (Kd, 2026-12-12): the pose model loses the man of its clip's source at each bottom.
const dumbbellOverheadTricepsWithCamera = withCamera(tricepsExtension, dumbbellOverheadTricepsCamera);
const inclineDumbbellTricepsWithCamera = withCamera(tricepsExtension, inclineDumbbellTricepsCamera);

// The bench presses (54n-i), a movement of their own: lying back on a flat, incline or decline bench or on the floor, the upper
// arms lower from pointing up as the elbows bend, the forearms upright under the weight, and press back up. The flat bench press
// in three grips, each its own exercise with its own clip. None checks a mistake yet, so the camera counts them.
const flatBenchPressCloseGripWithCamera = withCamera(benchPress, flatBenchPressCloseGripCamera);
const flatBenchPressMediumGripWithCamera = withCamera(benchPress, flatBenchPressMediumGripCamera);
const flatBenchPressWideGripWithCamera = withCamera(benchPress, flatBenchPressWideGripCamera);
const inclineBarbellBenchPressWithCamera = withCamera(benchPress, inclineBarbellBenchPressCamera);
const declineBarbellBenchPressWithCamera = withCamera(benchPress, declineBarbellBenchPressCamera);
const declineDumbbellBenchPressWithCamera = withCamera(benchPress, declineDumbbellBenchPressCamera);
const closeGripKettlebellFloorPressWithCamera = withCamera(benchPress, closeGripKettlebellFloorPressCamera);
// The dumbbell chest flies (54n-ii), a movement of their own: the arms open wide from close together over the chest and close
// again. The camera counts them. The incline fly's phone goes in front of the bench, though its picture shows the man from behind.
const declineDumbbellChestFlyWithCamera = withCamera(chestFly, declineDumbbellChestFlyCamera);
const inclineDumbbellChestFlyWithCamera = withCamera(chestFly, inclineDumbbellChestFlyCamera);
// The machine chest fly and the machine chest press (54n-iii), two movements of their own, sat at a machine: the fly's hands come
// together from wide open, seen from in front; the press's elbows straighten from the chest, seen from in front and a little to one
// side. Each picture shows where its phone stands. The camera counts them.
const machineChestFlyWithCamera = withCamera(machineFly, machineChestFlyCamera);
const machineChestPressWithCamera = withCamera(machinePress, machineChestPressCamera);
const bentOverBarbellRowWithCamera = withCamera(bentOverRow, bentOverBarbellRowCamera);
const oneArmKettlebellRowWithCamera = withCamera(bentOverRow, oneArmKettlebellRowCamera);
const seatedCableRowWithCamera = withCamera(seatedRow, seatedCableRowCamera);
const plateLoadedLowRowWithCamera = withCamera(seatedRow, plateLoadedLowRowCamera);
const legExtensionWithCamera = withCamera(legExtension, legExtensionCamera);
const lyingLegCurlWithCamera = withCamera(lyingLegCurl, lyingLegCurlCamera);
const standingLegCurlWithCamera = withCamera(standingLegCurl, standingLegCurlCamera);
const horizontalLegPressWithCamera = withCamera(legPress, horizontalLegPressCamera);
const latPulldownWithCamera = withCamera(latPulldown, latPulldownCamera);
const reverseGripLatPulldownWithCamera = withCamera(latPulldown, reverseGripLatPulldownCamera);
const straightArmLatPulldownWithCamera = withCamera(straightArmPulldown, straightArmLatPulldownCamera);
const cableFacePullWithCamera = withCamera(facePull, cableFacePullCamera);
// The straight arms (54p), three movements: a weight circled round the head (the plate's and the kettlebell's halo, one movement), a pipe
// taken on straight arms over the head to behind the back and returned, and the arms raised out wide lying chest down on a bench.
const weightPlateHaloWithCamera = withCamera(halo, weightPlateHaloCamera);
const kettlebellHaloWithCamera = withCamera(halo, kettlebellHaloCamera);
const pvcShoulderPassThroughWithCamera = withCamera(passThrough, pvcShoulderPassThroughCamera);
const chestSupportedReverseFlyWithCamera = withCamera(reverseFly, chestSupportedReverseFlyCamera);
// The dips (54q-ii), one movement: the body sinks between the hands and comes back up.
const parallelBarDipWithCamera = withCamera(dip, parallelBarDipCamera);
const bandAssistedParallelBarDipWithCamera = withCamera(dip, bandAssistedParallelBarDipCamera);
const weightedParallelBarDipWithCamera = withCamera(dip, weightedParallelBarDipCamera);
// The leg raises and the reverse crunch (54q-i), two movements: the legs come up to a body held still on the pads or the bars, and the hips curl
// up off a bench. The two knee raises on the captain's chair count from in front or from the side, so no place line of their own is said.
const captainsChairKneeRaiseWithCamera = withCamera(legRaise, captainsChairKneeRaiseCamera);
const captainsChairObliqueKneeRaiseWithCamera = withCamera(legRaise, captainsChairObliqueKneeRaiseCamera);
const captainsChairStraightLegRaiseWithCamera = withCamera(legRaise, captainsChairStraightLegRaiseCamera);
const parallelBarKneeRaiseWithCamera = withCamera(legRaise, parallelBarKneeRaiseCamera);
const parallelBarLegRaiseWithCamera = withCamera(legRaise, parallelBarLegRaiseCamera);
const declineBenchReverseCrunchWithCamera = withCamera(reverseCrunch, declineBenchReverseCrunchCamera);

export const CAMERA_EXERCISES: readonly CameraExercise[] = [
  { key: "squat", name: "Squat", ...squatWithCamera, libraryId: "squat", picture: "squat", measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  // The squat's twins by declaration (§12.3), the squats with a weight (54k-i), each with its own camera file.
  { key: "goblet", name: "Kettlebell Goblet Squat", ...kettlebellGobletWithCamera, libraryId: "kettlebell_goblet_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "back-squat", name: "Barbell Back Squat", ...backSquatWithCamera, libraryId: "barbell_back_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "front-squat", name: "Barbell Front Squat", ...frontSquatWithCamera, libraryId: "barbell_front_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "kettlebell-front-squat", name: "Kettlebell Front Squat", ...kettlebellFrontSquatWithCamera, libraryId: "kettlebell_front_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "zercher-squat", name: "Barbell Zercher Squat", ...zercherSquatWithCamera, libraryId: "barbell_zercher_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "pvc-front-squat", name: "PVC Front Squat", ...pvcFrontSquatWithCamera, libraryId: "pvc_front_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "overhead-squat", name: "Barbell Overhead Squat", ...overheadSquatWithCamera, libraryId: "barbell_overhead_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "pvc-overhead-squat", name: "PVC Overhead Squat", ...pvcOverheadSquatWithCamera, libraryId: "pvc_overhead_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "plate-goblet-squat", name: "Plate Goblet Squat", ...plateGobletWithCamera, libraryId: "weight_plate_goblet_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "smith-squat", name: "Smith Machine Squat", ...smithSquatWithCamera, libraryId: "smith_machine_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "prisoner-squat", name: "Prisoner Squat", ...prisonerWithCamera, libraryId: "prisoner_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "sumo-squat", name: "Sumo Squat", ...sumoWithCamera, libraryId: "sumo_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "squat-jump", name: "Squat Jump", ...squatJumpWithCamera, libraryId: "squat_jump", picture: "jumpsquat", measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "squat-jack", name: "Squat Jack", ...squatJackWithCamera, libraryId: "squat_jack", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "lunge", name: "Lunge", counts: counted(lunge), camera: null, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "plate-lunge", name: "Plate Forward Lunge", ...plateLungeWithCamera, libraryId: "weight_plate_forward_lunge", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "kettlebell-forward-lunge", name: "Kettlebell Forward Lunge", ...kettlebellForwardLungeWithCamera, libraryId: "kettlebell_forward_lunge", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "barbell-forward-lunge", name: "Barbell Forward Lunge", ...barbellForwardLungeWithCamera, libraryId: "barbell_forward_lunge", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "dumbbell-reverse-lunge", name: "Dumbbell Reverse Lunge", ...dumbbellReverseLungeWithCamera, libraryId: "dumbbell_reverse_lunge", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "smith-split-squat", name: "Smith Machine Split Squat", ...smithSplitSquatWithCamera, libraryId: "smith_machine_split_squat", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "dumbbell-step-up", name: "Dumbbell Step-Up", ...dumbbellStepUpWithCamera, libraryId: "dumbbell_step_up", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "sit-up", name: "Sit-up", counts: counted(sitUp), camera: null, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "weighted-sit-up", name: "Weighted Sit-Up", ...plateSitUpWithCamera, libraryId: "weight_plate_sit_up", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "decline-sit-up", name: "Decline Sit-Up", ...declineSitUpWithCamera, libraryId: "decline_sit_up", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "plate-front-raise", name: "Plate Front Raise", ...plateFrontRaiseWithCamera, libraryId: "weight_plate_front_raise", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "plate-overhead-press", name: "Plate Overhead Press", ...plateOverheadPressWithCamera, libraryId: "weight_plate_overhead_press", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "barbell-overhead-press", name: "Barbell Overhead Press", ...barbellOverheadPressWithCamera, libraryId: "barbell_overhead_press", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "kettlebell-overhead-press", name: "Kettlebell Overhead Press", ...kettlebellOverheadPressWithCamera, libraryId: "kettlebell_overhead_press", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "dumbbell-shoulder-press", name: "Dumbbell Shoulder Press", ...dumbbellShoulderPressWithCamera, libraryId: "dumbbell_shoulder_press", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "hip-thrust", name: "Hip Thrust", counts: counted(hipThrust), camera: null, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "barbell-hip-thrust", name: "Barbell Hip Thrust", ...barbellHipThrustWithCamera, libraryId: "barbell_hip_thrust", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "dumbbell-hip-thrust", name: "Dumbbell Hip Thrust", ...dumbbellHipThrustWithCamera, libraryId: "dumbbell_hip_thrust", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "smith-hip-thrust", name: "Smith Machine Hip Thrust", ...smithHipThrustWithCamera, libraryId: "smith_machine_hip_thrust", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "smith-calf-raise", name: "Smith Machine Standing Calf Raise", ...smithCalfRaiseWithCamera, libraryId: "smith_machine_standing_calf_raise", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "calf-raise", name: "Calf Raise", ...calfRaiseWithCamera, libraryId: "calf_raise", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "dumbbell-calf-raise", name: "Standing Dumbbell Calf Raise", ...dumbbellCalfRaiseWithCamera, libraryId: "standing_dumbbell_calf_raise", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "conventional-deadlift", name: "Conventional Barbell Deadlift", ...conventionalDeadliftWithCamera, libraryId: "conventional_barbell_deadlift", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "sumo-deadlift", name: "Sumo Barbell Deadlift", ...sumoDeadliftWithCamera, libraryId: "sumo_barbell_deadlift", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "kettlebell-deadlift", name: "Kettlebell Deadlift", ...kettlebellDeadliftWithCamera, libraryId: "kettlebell_deadlift", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "rack-pull", name: "Barbell Rack Pull", ...rackPullWithCamera, libraryId: "barbell_rack_pull", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "pvc-snatch-grip-deadlift", name: "PVC Snatch-Grip Deadlift", ...pvcSnatchGripDeadliftWithCamera, libraryId: "pvc_snatch_grip_deadlift", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "barbell-romanian-deadlift", name: "Barbell Romanian Deadlift", ...barbellRomanianDeadliftWithCamera, libraryId: "barbell_romanian_deadlift", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "dumbbell-romanian-deadlift", name: "Dumbbell Romanian Deadlift", ...dumbbellRomanianDeadliftWithCamera, libraryId: "dumbbell_romanian_deadlift", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "good-morning", name: "Barbell Good Morning", ...goodMorningWithCamera, libraryId: "barbell_good_morning", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "hip-extension", name: "45-Degree Hip Extension", ...hipExtensionWithCamera, libraryId: "hip_extension_45_degree", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "barbell-curl", name: "Barbell Curl", ...barbellCurlWithCamera, libraryId: "barbell_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "free" },
  { key: "standing-ez-bar-curl", name: "Standing EZ-Bar Curl", ...standingEzBarCurlWithCamera, libraryId: "standing_ez_bar_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "free" },
  { key: "seated-dumbbell-curl", name: "Seated Dumbbell Curl", ...seatedDumbbellCurlWithCamera, libraryId: "seated_dumbbell_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "incline-dumbbell-curl", name: "Incline Dumbbell Curl", ...inclineDumbbellCurlWithCamera, libraryId: "incline_dumbbell_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "ez-bar-preacher-curl", name: "EZ-Bar Preacher Curl", ...ezBarPreacherCurlWithCamera, libraryId: "ez_bar_preacher_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "dumbbell-preacher-curl", name: "Dumbbell Preacher Curl", ...dumbbellPreacherCurlWithCamera, libraryId: "dumbbell_preacher_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "hammer-preacher-curl", name: "Dumbbell Hammer Preacher Curl", ...dumbbellHammerPreacherCurlWithCamera, libraryId: "dumbbell_hammer_preacher_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "cable-preacher-curl", name: "Cable Preacher Curl", ...cablePreacherCurlWithCamera, libraryId: "cable_preacher_curl", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "overhead-triceps-extension", name: "Dumbbell Overhead Triceps Extension", ...dumbbellOverheadTricepsWithCamera, libraryId: "dumbbell_overhead_triceps_extension", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "free" },
  { key: "incline-triceps-extension", name: "Incline Dumbbell Triceps Extension", ...inclineDumbbellTricepsWithCamera, libraryId: "incline_dumbbell_triceps_extension", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "flat-bench-press-close-grip", name: "Flat Bench Press, Close Grip", ...flatBenchPressCloseGripWithCamera, libraryId: "flat_bench_press_close_grip", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "flat-bench-press-medium-grip", name: "Flat Bench Press, Medium Grip", ...flatBenchPressMediumGripWithCamera, libraryId: "flat_bench_press_medium_grip", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "flat-bench-press-wide-grip", name: "Flat Bench Press, Wide Grip", ...flatBenchPressWideGripWithCamera, libraryId: "flat_bench_press_wide_grip", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "incline-barbell-bench-press", name: "Incline Barbell Bench Press", ...inclineBarbellBenchPressWithCamera, libraryId: "incline_barbell_bench_press", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "decline-barbell-bench-press", name: "Decline Barbell Bench Press", ...declineBarbellBenchPressWithCamera, libraryId: "decline_barbell_bench_press", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "decline-dumbbell-bench-press", name: "Decline Dumbbell Bench Press", ...declineDumbbellBenchPressWithCamera, libraryId: "decline_dumbbell_bench_press", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "kettlebell-floor-press", name: "Close-Grip Kettlebell Floor Press", ...closeGripKettlebellFloorPressWithCamera, libraryId: "close_grip_kettlebell_floor_press", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "decline-dumbbell-chest-fly", name: "Decline Dumbbell Chest Fly", ...declineDumbbellChestFlyWithCamera, libraryId: "decline_dumbbell_chest_fly", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "incline-dumbbell-chest-fly", name: "Incline Dumbbell Chest Fly", ...inclineDumbbellChestFlyWithCamera, libraryId: "incline_dumbbell_chest_fly", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "in front" },
  { key: "machine-chest-fly", name: "Machine Chest Fly", ...machineChestFlyWithCamera, libraryId: "machine_chest_fly", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "machine-chest-press", name: "Machine Chest Press", ...machineChestPressWithCamera, libraryId: "machine_chest_press", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed" },
  { key: "bent-over-barbell-row", name: "Bent-Over Barbell Row", ...bentOverBarbellRowWithCamera, libraryId: "bent_over_barbell_row", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "side on" },
  { key: "one-arm-kettlebell-row", name: "One-Arm Kettlebell Row", ...oneArmKettlebellRowWithCamera, libraryId: "one_arm_kettlebell_row", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "near hand" },
  { key: "seated-cable-row", name: "Seated Cable Row", ...seatedCableRowWithCamera, libraryId: "seated_cable_row", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "side on" },
  { key: "plate-loaded-low-row", name: "Plate-Loaded Low Row", ...plateLoadedLowRowWithCamera, libraryId: "plate_loaded_low_row", picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "side on" },
  // The lat pulldowns need the legs in view (54o-ii): sat down is what tells them from an overhead press lowered from the top.
  { key: "lat-pulldown", name: "Lat Pulldown", ...latPulldownWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "reverse-grip-lat-pulldown", name: "Reverse-Grip Lat Pulldown", ...reverseGripLatPulldownWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "straight-arm-lat-pulldown", name: "Straight-Arm Lat Pulldown", ...straightArmLatPulldownWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "side on" },
  // Its clip is drawn from behind, where the camera guesses the elbow: the phone goes at the side, said with that picture too (Kd, 2027-01-01).
  { key: "cable-face-pull", name: "Cable Face Pull", ...cableFacePullWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "side on", overPicture: true },
  { key: "weight-plate-halo", name: "Weight-Plate Halo", ...weightPlateHaloWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "free" },
  { key: "kettlebell-halo", name: "Kettlebell Halo", ...kettlebellHaloWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "free" },
  { key: "pvc-shoulder-pass-through", name: "PVC Shoulder Pass-Through", ...pvcShoulderPassThroughWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "free", side: "side on" },
  { key: "chest-supported-reverse-fly", name: "Chest-Supported Dumbbell Reverse Fly", ...chestSupportedReverseFlyWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "upper", spot: "fixed", side: "head end" },
  { key: "barbell-push-press", name: "Barbell Push Press", ...barbellPushPressWithCamera, libraryId: "barbell_push_press", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "kettlebell-push-press", name: "Kettlebell Push Press", ...kettlebellPushPressWithCamera, libraryId: "kettlebell_push_press", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "barbell-push-jerk", name: "Barbell Push Jerk", ...barbellPushJerkWithCamera, libraryId: "barbell_push_jerk", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "barbell-split-jerk", name: "Barbell Split Jerk", ...barbellSplitJerkWithCamera, libraryId: "barbell_split_jerk", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "barbell-thruster", name: "Barbell Thruster", ...barbellThrusterWithCamera, libraryId: "barbell_thruster", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "kettlebell-thruster", name: "Kettlebell Thruster", ...kettlebellThrusterWithCamera, libraryId: "kettlebell_thruster", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free" },
  { key: "barbell-sots-press", name: "Barbell Sots Press", ...barbellSotsPressWithCamera, libraryId: "barbell_sots_press", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "two-handed-kettlebell-swing", name: "Two-Handed Kettlebell Swing", ...twoHandedSwingWithCamera, libraryId: "two_handed_kettlebell_swing", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free", side: "side on" },
  { key: "one-handed-kettlebell-swing", name: "One-Handed Kettlebell Swing", ...oneHandedSwingWithCamera, libraryId: "one_handed_kettlebell_swing", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free", side: "near hand" },
  { key: "kettlebell-snatch", name: "Kettlebell Snatch", ...kettlebellSnatchWithCamera, libraryId: "kettlebell_snatch", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "free", side: "near hand" },
  { key: "barbell-hang-power-clean", name: "Barbell Hang Power Clean", ...barbellHangPowerCleanWithCamera, libraryId: "barbell_hang_power_clean", picture: null, measuredIn: "reps", target: 5, needs: "whole", spot: "fixed" },
  { key: "dumbbell-power-clean", name: "Dumbbell Power Clean", ...dumbbellPowerCleanWithCamera, libraryId: "dumbbell_power_clean", picture: null, measuredIn: "reps", target: 5, needs: "whole", spot: "free" },
  { key: "barbell-sumo-deadlift-high-pull", name: "Barbell Sumo Deadlift High Pull", ...barbellSumoDeadliftHighPullWithCamera, libraryId: "barbell_sumo_deadlift_high_pull", picture: null, measuredIn: "reps", target: 5, needs: "whole", spot: "fixed" },
  { key: "barbell-clean-and-jerk", name: "Barbell Clean and Jerk", ...barbellCleanAndJerkWithCamera, libraryId: "barbell_clean_and_jerk", picture: null, measuredIn: "reps", target: 3, needs: "whole", spot: "fixed" },
  { key: "barbell-power-snatch", name: "Barbell Power Snatch", ...barbellPowerSnatchWithCamera, libraryId: "barbell_power_snatch", picture: null, measuredIn: "reps", target: 5, needs: "whole", spot: "fixed" },
  { key: "barbell-squat-snatch", name: "Barbell Squat Snatch", ...barbellSquatSnatchWithCamera, libraryId: "barbell_squat_snatch", picture: null, measuredIn: "reps", target: 3, needs: "whole", spot: "fixed" },
  { key: "dumbbell-squat-snatch", name: "Dumbbell Squat Snatch", ...dumbbellSquatSnatchWithCamera, libraryId: "dumbbell_squat_snatch", picture: null, measuredIn: "reps", target: 5, needs: "whole", spot: "free", side: "near hand, dumbbell" },
  { key: "barbell-snatch-balance", name: "Barbell Snatch Balance", ...barbellSnatchBalanceWithCamera, libraryId: "barbell_snatch_balance", picture: null, measuredIn: "reps", target: 3, needs: "whole", spot: "fixed" },
  { key: "bar-facing-burpee", name: "Bar-Facing Burpee", ...barFacingBurpeeWithCamera, libraryId: "bar_facing_burpee", picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed", side: "side on" },
  { key: "leg-extension", name: "Leg Extension", ...legExtensionWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed", side: "side on", overPicture: true },
  { key: "lying-leg-curl", name: "Lying Leg Curl", ...lyingLegCurlWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed", side: "side on" },
  { key: "standing-leg-curl", name: "Standing Leg Curl", ...standingLegCurlWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed", side: "near leg" },
  { key: "horizontal-leg-press", name: "Horizontal Leg Press", ...horizontalLegPressWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed", side: "side on" },
  { key: "parallel-bar-dip", name: "Parallel-Bar Dip", ...parallelBarDipWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 8, needs: "upper", spot: "fixed", side: "side on" },
  { key: "band-assisted-parallel-bar-dip", name: "Band-Assisted Parallel-Bar Dip", ...bandAssistedParallelBarDipWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 8, needs: "upper", spot: "fixed", side: "side on" },
  { key: "weighted-parallel-bar-dip", name: "Weighted Parallel-Bar Dip", ...weightedParallelBarDipWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 6, needs: "upper", spot: "fixed", side: "side on" },
  { key: "captains-chair-knee-raise", name: "Captain's Chair Knee Raise", ...captainsChairKneeRaiseWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "captains-chair-oblique-knee-raise", name: "Captain's Chair Oblique Knee Raise", ...captainsChairObliqueKneeRaiseWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed" },
  { key: "captains-chair-straight-leg-raise", name: "Captain's Chair Straight-Leg Raise", ...captainsChairStraightLegRaiseWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 8, needs: "whole", spot: "fixed", side: "side on" },
  { key: "parallel-bar-knee-raise", name: "Parallel-Bar Knee Raise", ...parallelBarKneeRaiseWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed", side: "side on" },
  { key: "parallel-bar-leg-raise", name: "Parallel-Bar Leg Raise", ...parallelBarLegRaiseWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 8, needs: "whole", spot: "fixed", side: "side on" },
  { key: "decline-bench-reverse-crunch", name: "Decline-Bench Reverse Crunch", ...declineBenchReverseCrunchWithCamera, libraryId: null, picture: null, measuredIn: "reps", target: 10, needs: "whole", spot: "fixed", side: "side on" },
  { key: "l-sit", name: "L-Sit", counts: counted(lSit), camera: null, libraryId: null, picture: null, measuredIn: "time", target: 20, needs: "whole", spot: "fixed", side: "side on" },
];

/** Whether the camera gives this exercise a form score as well as counting it (Kd, 2026-12-25: "once an exercise gives a score its
 *  label is the long one"): since 65i-a every exercise counted in reps with a camera file of its own, whether or not it checks a
 *  mistake (spec §13.10.3). A hold is timed and has none, nor has an exercise with no file. */
export function coaches(e: CameraExercise): boolean {
  return e.camera !== null && e.measuredIn === "reps";
}

/** The camera's own reading of a Library exercise in a workout (64b-ii): the one it counts the same way (reps, or time held),
 *  or null, counted by hand as every other. */
export function cameraFor(libraryId: string, measuredIn: string): CameraExercise | null {
  return CAMERA_EXERCISES.find((e) => e.libraryId === libraryId && e.measuredIn === measuredIn) ?? null;
}

/** The exercises whose body lies clearly wider than it is tall, by their camera files' ids (a hold's by its line's key), as worked out
 *  from their real videos (`corepack pnpm --filter @app/movement body-shape --write`; 53q-ii). */
const WIDE: ReadonlySet<string> = new Set(wideExercisesSchema.parse(wideJson));

/** What the camera screen's set-up knows of this exercise's place (`Place`), its one reading of it for every host. */
export const setUpOf = (e: CameraExercise): Place => ({ needs: e.needs, spot: e.spot, ...(e.side === undefined ? {} : { side: e.side }), ...(e.overPicture === undefined ? {} : { overPicture: e.overPicture }), wide: WIDE.has(e.camera?.id ?? e.key) });

/** The camera question's picture of a Library exercise (53m-i), to be asked for ahead: only where the camera counts it, the rule
 *  the workout asks by, as no other exercise ever opens the question (53m-i's review, D3: at 2000 exercises a count-by-hand
 *  exercise's 11 to 42 KB would be kept on the phone for nothing). */
export function questionPictureOf(e: { readonly id: string; readonly set: { readonly measuredIn: string }; readonly tracked: { readonly file: string } | null }): string | null {
  return e.tracked !== null && cameraFor(e.id, e.set.measuredIn) !== null ? e.tracked.file : null;
}

/** Where the camera counts for this person, on this phone. `here`: the phone has the camera module. `starterOnly`: the
 *  person is on the free plan, as the server says (ROADMAP Stage 5 21e-iv-b), so it counts only Kd's 20 free exercises (63h,
 *  rulings/2026-12-29-63h.md; `starter` on the Library's file); while the plan is not known it counts every one, so nobody who
 *  pays is locked out by a lost signal. */
export interface CameraReach {
  readonly here: boolean;
  readonly starterOnly: boolean;
}

/** The camera's reading of a Library exercise for this person, on this phone: none where the phone has no camera module,
 *  or where the free plan leaves it to the hand (not one of the 20 free), whatever the list holds. The page's label
 *  and the Library's filter ask it past the plan (`countedBy`, 65f). */
export function cameraHere(reach: CameraReach, entry: { readonly id: string; readonly starter: boolean }, measuredIn: string): CameraExercise | null {
  if (!reach.here || (reach.starterOnly && !entry.starter)) return null;
  return cameraFor(entry.id, measuredIn);
}

/** Where the camera counts on this phone, whatever the person's plan: a workout asks how each exercise is counted from this, and
 *  the free plan's lock is said when the camera is chosen (21e-iv-b, Kd's click-through). */
export const onThisPhone = (reach: CameraReach): CameraReach => ({ here: reach.here, starterOnly: false });

/** Whether the person's plan leaves this exercise's camera to KWAZO Pro: the free plan, and not one of the 20 free.
 *  `starter` undefined, as a workout kept before 21e-iv-b has it: not known, and the camera counts it (round one L1). */
export const cameraLocked = (reach: CameraReach, starter: boolean | undefined): boolean => reach.starterOnly && starter === false;

/** What KWAZO Pro would add to this exercise: the camera's reading of it where the phone has the camera, the camera counts
 *  the exercise, and only the free plan leaves it to the hand; else null. The exercise's page says so, with See KWAZO Pro. */
export function cameraWithPro(reach: CameraReach, entry: { readonly id: string; readonly starter: boolean }, measuredIn: string): CameraExercise | null {
  return reach.here && reach.starterOnly && !entry.starter ? cameraFor(entry.id, measuredIn) : null;
}

/** A Library exercise's camera file, where the app carries one: its mistakes' names and words, which the form score's box
 *  names (64b-ii-b). Read whether or not this phone has the camera, so History names them on every phone. */
export function cameraFileOf(libraryId: string): ExerciseCamera | null {
  return CAMERA_EXERCISES.find((e) => e.libraryId === libraryId && e.camera !== null)?.camera ?? null;
}

/** The rep movement a Library exercise is counted on, where the camera scores it: how its reps are compared and what is said of
 *  them (the form report, 65i-c). Read on every phone, as its mistakes' names are. */
export function movementOf(libraryId: string): Movement | null {
  const counts = CAMERA_EXERCISES.find((e) => e.libraryId === libraryId && e.camera !== null)?.counts;
  return counts !== undefined && "movement" in counts ? counts.movement : null;
}
