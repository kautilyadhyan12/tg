// A movement as data (spec Part 2 §12.3): what the body does in one kind of rep, built and proven once, on which
// exercises sit (a squat with a barbell, with a kettlebell, to a chair). The engine reads it and never names a
// movement or an exercise. One file each in packages/movement/movements; the phone will download them with the
// exercises (§13.3), so a file is parsed here before the engine trusts it.
//
// Every rule reads the body in the person's own terms: how far the hips went down from where THIS person stands, how
// far a foot rose above where it stood, a joint's angle. Two roles:
//   - "count": how far the rep went. A rep that matched the movement but fell short of it is not counted, and says
//     why, in the rule's own words (`short`: "Go lower to count.");
//   - "match": what kind of movement it was. A rep that breaks one is another movement (a jump, a lunge, a deadlift):
//     no count and no word (Kd, 2026-11-16: "count only what matches").
// A rule the camera must see says what to do when it could not (`unseen`: "Keep your whole body in view.").
import { z } from "zod";

export const MOVEMENT_FORMAT = 1;

/** A measure's name, one of the engine's fixed list (packages/movement `MEASURE_LIST`); the engine refuses any other. */
const measureName = z.string().min(1).max(60);
const measures = z.array(measureName).min(1).max(4);

/** What a rule reads. */
export const movementReadSchema = z.discriminatedUnion("kind", [
  /** How far the drive measure went from the person's own standing value, in its unit. */
  z.object({ kind: z.literal("drop") }).strict(),
  /** The mean of the measures read (on the picture where the picture gives it, else in 3D). */
  z.object({ kind: z.literal("value"), measures }).strict(),
  /** The largest of the measures read, each as "value" reads it: a split stance's front knee, the straighter of the two,
   *  where the back knee stays bent (a split squat between reps, 54g). */
  z.object({ kind: z.literal("most"), measures }).strict(),
  /** The smallest of the measures read, each as "value" reads it: the more bent of two elbows, a one-arm push press racking
   *  one bell at the shoulder while the free arm is held out straight for balance (54s-i). */
  z.object({ kind: z.literal("least"), measures }).strict(),
  /** Pair by pair, `from` less `less` (the first of each with the first of the other), the mean of the pairs read. */
  z
    .object({ kind: z.literal("gap"), from: measures, less: measures })
    .strict()
    .refine((g) => g.from.length === g.less.length, { message: "a gap pairs its measures one to one" }),
  /** How far from nothing a left-against-right measure lies, either way. */
  z.object({ kind: z.literal("apart"), measure: measureName }).strict(),
  /** The most any of these heights rose above its own value while the person stood ready, on the picture. */
  z.object({ kind: z.literal("rise"), measures }).strict(),
  /** The most any of these measures moved from its own value while the person stood ready, either way, on the
   *  picture: read only where the picture shows it. */
  z.object({ kind: z.literal("change"), measures }).strict(),
  /** The most any of these measures fell below the highest it was before, on the picture: read only where the picture shows
   *  it, and only over the moment before the rep and the rep to its bottom (`at` "before the bottom"). A joint bending from
   *  its straightest, never one straightening, and never from where a standing happened to be taken (54s-i: a push press's
   *  knees dip; a strict presser who stands with his knees bent 11 degrees and straightens them as he presses moves them as
   *  far the other way; a woman's shallow dip kept her knees past 160, standing ready, and her standing was taken at its
   *  bottom). */
  z.object({ kind: z.literal("fall"), measures }).strict(),
  /** How far these measures rose from the rep's own bottom to the highest they reached after it, on the way back up and in
   *  the moment after the rep, each read as "value" reads it (on the picture where the picture gives it, else in 3D): never
   *  against where the person stood, which a run of reps takes at the top of the one before. Read over the rep (`at` "rep").
   *  54s-ii: a thruster's arms climb from the rack at the bottom of its squat to straight overhead as it stands, 0.03 s before
   *  to 0.30 s after the squat is back up, its standing taken with the bar overhead at the top of the thruster before; a
   *  squat's arms stay where they were at its bottom, held overhead in an overhead squat, or come down. */
  z.object({ kind: z.literal("climb"), measures }).strict(),
  /** How far these measures sank below the highest they had reached since the drive was last at its lowest, from there until
   *  the rep's deepest frame, each read as "value" reads it (on the picture where the picture gives it, else in 3D; in the
   *  moment before the rep, on the picture): never against where the person stood. Read over the rep (`at` "rep"), and over
   *  its moment before (`before`) as well where the drive's lowest came before the rep began. 54t-ii: a clean's knees
   *  straighten as the weight is pulled from its lowest, at the thighs or on the floor, and bend again as it is caught on the
   *  shoulders, 29 to 75 degrees on Kd's cleans; a high pull's straighten and stay straight to its top. A clean from the floor
   *  is begun with the knees bent, so a bend against where the person stood ("fall") reads the catch as none; and from the
   *  thighs the hips' drive straightens the knees before the hands have risen far enough to begin the rep. */
  z.object({ kind: z.literal("sink"), measures }).strict(),
  /** How far the body's feet rose on the picture, along "down", above the lowest place each reached during the same
   *  rep: a foot's heel and toes both, and both feet where both are seen (the lesser each time), metres against the
   *  body's size while standing: a hop or a jump, whatever the body's size reading does meanwhile. */
  z.object({ kind: z.literal("lift"), points: z.literal("feet") }).strict(),
  /** The furthest the feet moved on the picture during the rep, from where they were at the top before, metres. */
  z.object({ kind: z.literal("travel"), points: z.literal("feet") }).strict(),
  /** How much further apart the feet stand across the picture at the bottom than at their narrowest before (since the
   *  rep before began, or since it was at its lowest where it counted; since the person last stood still; over the last
   *  2 s at most): the two feet's middles (each its heel and toes), across "down" on the picture, against the body's size
   *  while standing. Read only where both feet show both ends, and only where the rep faced the phone past side on at its
   *  bottom, since side on the feet's width points at the phone: a movement that needs it is counted facing the phone or
   *  half turned (a squat jack's feet jump out and back in). */
  z.object({ kind: z.literal("spread"), points: z.literal("feet") }).strict(),
  /** How far each foot moved out to its own side across the picture at the bottom, from the innermost place it stood in
   *  the same frames "spread" reads its narrowest from, the lesser of the two feet, against the body's size while
   *  standing: in a squat jack both feet jump out, where one foot stepping out to the side (a side-step squat) leaves the
   *  other where it stood. Read where "spread" is read, and only there. */
  z.object({ kind: z.literal("outward"), points: z.literal("feet") }).strict(),
  /** How long the rep took, from passing half its depth on the way down to back up, seconds. Read over the rep. */
  z.object({ kind: z.literal("time") }).strict(),
  /** How far the drive went from where the person stood ready, as a share of how far apart this left-against-right height
   *  stood then, either way (54k-iii, a step-up: the hips rise as high as the box the working foot stood on, whatever the
   *  box, so a low step and a high bench are each all the way up at 1). The height is read as the drive is, on the picture
   *  where the picture gives it, else in 3D; none while it was not read standing. */
  z.object({ kind: z.literal("share"), of: measureName }).strict(),
  /** How far these measures moved from their own value while the person stood ready, above nothing where they grew and under
   *  it where they shrank, each as "value" reads it, then and now (on the picture where the picture gives it, else in 3D; the
   *  mean of the measures read). 54n-ii: a chest fly's hands start close together and open a trunk or more; a bar's hands
   *  stay where they grip it, however wide. The picture alone (as "change" reads it) gives no hands' width while the arms
   *  point at the phone, where every fly begins. */
  z.object({ kind: z.literal("moved"), measures }).strict(),
  /** How far these joints closed from their own angle while the person stood ready, as a share of how far the drive went (both
   *  angles), each as "value" reads it, then and now: whatever the rep's depth. 54n-ii: in a press the forearm stays upright,
   *  so the elbow closes as far as the upper arm comes down, about 1; in a fly the elbow keeps its bend, 0 to 0.9. */
  z.object({ kind: z.literal("fold"), measures }).strict(),
  /** What these measures were while the person stood ready, each as "value" reads it: where the rep began, whatever it did after.
   *  54o-i, round one, H1: a row pulled from high handles goes the way a chest press machine's comes back, and the arms tell the two
   *  apart nowhere; but a rower reaches forward with the hips bent, and a presser's back lies against its pad. */
  z.object({ kind: z.literal("stood"), measures }).strict(),
  /** How long the body held a position on the way to the rep's bottom, the longest it did so in one stretch, seconds: every
   *  condition of `position` read and met in the same pictures, each as standing ready reads it. Read over the moment before the
   *  rep and the rep until its bottom (`at` "before the bottom"), or over the rep until it came back (`at` "rep"; 54q-i: one leg up
   *  while the other hangs is somebody putting a foot up, and side on the standing leg, hidden behind the other until then, is often
   *  first read on the way down). 54t-iii: a clean and jerk rests the bar on the shoulders before
   *  it is driven overhead; a snatch's passes them without stopping, and no other reading parts the two, since a snatch caught in
   *  a full squat holds the bar no higher above the floor than a clean racked by somebody standing. */
  z
    .object({
      kind: z.literal("held"),
      position: z
        .array(
          z
            .object({
              read: z.discriminatedUnion("kind", [
                z.object({ kind: z.literal("value"), measures }).strict(),
                z.object({ kind: z.literal("gap"), from: measures, less: measures }).strict(),
              ]),
              atLeast: z.number().optional(),
              atMost: z.number().optional(),
            })
            .strict()
            .refine((c) => (c.atLeast === undefined) !== (c.atMost === undefined), { message: "a condition of a held position has exactly one bound" })
            .refine((c) => c.read.kind !== "gap" || c.read.from.length === c.read.less.length, { message: "a gap pairs its measures one to one" }),
        )
        .min(1)
        .max(4),
    })
    .strict(),
  /** How far both feet rose and came down again once the person was back up from the rep's bottom: a jump that ends a rep, metres
   *  against the body's size while standing: the lower foot's height over the line from the ground they left to the ground they land
   *  on. Unlike "lift" it asks nothing of the feet during the rep, which may leave the picture while the person lies on the
   *  floor, nor that they land where they took off. 54u, a bar-facing burpee: Kd's four people's feet rise 0.31 to 0.5 m over
   *  the bar. */
  z.object({ kind: z.literal("hop"), points: z.literal("feet") }).strict(),
]);

/** Where a number came from, in a line: which videos and which rule, or which source. */
const from = z.string().min(1).max(400);

/** The most a line the screen shows may hold, characters: one short whole sentence. */
export const SHOWN_MOST = 80;

/** Words for the screen: one short whole sentence that says what to do ("Go lower to count."). */
const words = z
  .string()
  .min(2)
  .max(SHOWN_MOST)
  .regex(/^[A-Z][^\n]*[.!]$/);

/** How to do an exercise, as the coach says it (`cue`): one or two short whole sentences, spoken; the screen shows them only
 *  after three other movements in a row (53n), for as long as they take to say, so its line of 80 does not bind them (54h:
 *  "Balls of your feet on the step, heels hanging off. Rise as high as you can, then lower slowly.", 94 characters, 6.1 s as Kd
 *  recorded it). 120 since 54m-ii (110 before): the overhead triceps extension's how-to is 111 characters as Kd recorded it. */
export const SPOKEN_MOST = 120;
const spokenWords = z
  .string()
  .min(2)
  .max(SPOKEN_MOST)
  .regex(/^[A-Z][^\n]*[.!]$/);

/** An exercise's own id word, as its Library file names it (spec §13.2). */
const idWord = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z][a-z0-9_]*$/);

/** How to do the exercise a hold or a timer is (54q-ii): it has no camera file, which carries any other exercise's (`cue`), so its
 *  movement's file does, with the exercise's id word, by which its voice is found (`exerciseVoiceOf`). */
const ownHowTo = z.object({ exercise: idWord, words: spokenWords, source: from }).strict().optional();

export const movementRuleSchema = z
  .object({
    /** A short name, the same in the proof table and in a rep's reason: letters, digits and spaces only (a name like
     *  "__proto__" would be read from every object, and the rule would never fail). */
    name: z
      .string()
      .max(60)
      .regex(/^[A-Za-z0-9][A-Za-z0-9 ]*$/),
    /** What the rule decides: "match", whether the rep is this movement at all; "count", whether it went far enough to count, with
     *  words when it did not; "words" (54t-ii), only whether a rep another rule refused may be told a mistake's words (`refused`):
     *  it never changes a count nor names a rep. A clean done with the curl chosen breaks the curl's "upper arm stays" alone, the
     *  very rep told "Keep your elbows at your sides.", and no line that keeps a clean out of the curl's count spares every proper
     *  seated curl; its hips sinking into the catch keep it from the words. */
    role: z.enum(["count", "match", "words"]),
    /** Read at the bottom of the rep (the middle of the frames nearest the deepest), over its lower half (the middle of
     *  the frames at least half as deep as the deepest: a lunge's legs are split all through it, and at the very bottom
     *  the back knee is often hidden), or over the whole rep, its worst frame (the rep includes a moment after it, so a
     *  jump from the top is seen); or "before the bottom", over the moment before the rep began (`before` long) and the
     *  rep until its bottom, its furthest: a push press dips its knees and drives before the arms reach the top, the dip
     *  begun before the arms rise or as they start to (54s-i: a one-arm kettlebell presser lifts his elbows into the dip). Or
     *  "after the bottom", from the rep's deepest frame on, over the way back up and the moment after the rep, the most it
     *  reached there, against either bound: a thruster's press finishes as its squat stands, 0.03 s before to 0.30 s after the
     *  squat is back up (54s-ii); a swing's bell rises to the chest and never overhead, as a snatch's does (54t-i). Or "before the
     *  depth", over the moment before the rep
     *  (`before` long) and the rep until it first goes as deep as its depth line, its furthest: a push press's dip is never a
     *  thruster's squat, which is over before the arms pass level (one woman's elbows rise in the rack as she sinks, and her rep
     *  begins in the squat), and a split jerk's own catch, the hips sinking into the split as the bar locks out, is no dip (54s-ii).
     *  Or "reached", a count rule only: the furthest the rep went the way the rule asks, anywhere it was down, held for a tenth of a
     *  second: a burpee's chest is on the floor when the shoulders are nearest the hands, which from a phone standing higher is not
     *  when they are lowest on the picture (54u, Kd's man in the cap: lowest with his hands just down, and lying 0.3 of a leg above that).
     *  Or how far a measure moved from where the person stood ready (54q-i): a reverse crunch tips the trunk from the bench's own
     *  slope, whatever it is, and furthest a moment after the hips are folded the most. */
    at: z.enum(["bottom", "lower half", "rep", "before the bottom", "after the bottom", "before the depth", "reached"]),
    read: movementReadSchema,
    atLeast: z.number().optional(),
    atMost: z.number().optional(),
    /** "always": the camera must see it, or the rep decides nothing. "when-seen": checked where the camera can see it
     *  from where the phone stands, and marked "the camera cannot see this from here" where it cannot. "or another
     *  movement", a "match" rule, or a count rule on how far a rep reached (54p): the camera must see it, and where it cannot, the rep is another movement, with no
     *  word: what hides it is a body moving another way (side on, a lunge's far leg is hidden behind the near one only
     *  when the legs are together, as in a squat; a jump's feet go unread only where the body was not carried up). */
    seen: z.enum(["always", "when-seen", "or another movement"]),
    /** A count rule set from the exercise's form standard, never from how shallow its people went: `at` is the
     *  standard's own line; `room` "camera": the tool that sets the numbers moves it the forgiving way by the camera's
     *  room on that reading, measured on the videos; "none": the line is used as it is, its source saying why (the least
     *  the body allows; the sit-up's, the end of a crunch's whole range, so no crunch is a sit-up). `source` says where the
     *  line comes from. A match rule may be set so too, with no room (a squat jump's
     *  jump: the smallest the squat never counts). */
    standard: z.object({ at: z.number(), room: z.enum(["camera", "none"]), source: from }).strict().optional(),
    /** For a count rule: what the screen says when a rep that tried falls short of it. */
    short: words.optional(),
    /** For a count rule: a rep short of it is told so however little of it was done, where it went far enough by every other count
     *  rule. Left out, a rep under three quarters of the way to any count rule is another movement, with no word. 54u, a burpee: a
     *  person who goes down to a plank and never lowers the chest, or gets up and steps over the bar, has not done a smaller part of
     *  either, and is told what to do. Never how far the drive went: something must have been tried. */
    shortAlways: z.literal(true).optional(),
    /** For a change over the whole rep: read over the moment before the rep began as well, up to this long before it, ms,
     *  never before the person was first found standing still. A push press dips its knees just before the arms rise,
     *  and the arms are what starts the rep (54k-ii: on 12 dips of Kd's push presses, his push jerk and two kettlebell
     *  presses driven from the legs, the knees were bent deepest 0 to 0.33 s before the arms passed half way to a rep). */
    before: z.number().int().positive().max(2000).optional(),
    /** For a rule the camera must see: what the screen says when it could not. */
    unseen: words.optional(),
    /** The rule is asked only of a rep that this reading, taken over the same frames, lies within; of every other rep, and
     *  where it was not read, nothing is asked. For another movement told by two things together, either of which a proper rep
     *  may do alone (54n-ii: a fly opens the hands AND leans the forearms out; a dumbbell press whose bells touch at the top
     *  opens the hands as far, its forearms upright, and a wide bar's forearms lean out, its hands never opening). */
    only: z
      .object({ read: movementReadSchema, atLeast: z.number().optional(), atMost: z.number().optional(), from })
      .strict()
      .refine((o) => (o.atLeast === undefined) !== (o.atMost === undefined), { message: "what a rule is asked only of has exactly one bound" })
      .refine((o) => ["drop", "value", "most", "least", "gap", "apart", "moved", "fold", "stood"].includes(o.read.kind), { message: "what a rule is asked only of is how far the drive went, a body measure, or one against where the person stood" })
      .optional(),
    from,
  })
  .strict()
  .refine((r) => r.before === undefined || ((r.read.kind === "change" || r.read.kind === "fall") && (r.at === "rep" || r.at === "before the bottom" || r.at === "before the depth")) || (r.read.kind === "sink" && r.at === "rep") || r.read.kind === "held", {
    message: "only a change, a fall or a sink over the whole rep, or a change, a fall or a held position up to its bottom, reads the moment before it",
  })
  .refine((r) => (r.at !== "before the bottom" && r.at !== "before the depth") || r.before !== undefined, { message: "a rule read before the bottom or the rep says how long before the rep" })
  .refine((r) => r.read.kind !== "fall" || r.at === "before the bottom" || r.at === "before the depth", { message: "a fall is read from the moment before the rep, to its bottom or to its depth" })
  .refine((r) => (r.atLeast === undefined) !== (r.atMost === undefined), { message: "a rule has exactly one bound" })
  .refine((r) => r.read.kind !== "time" || r.at === "rep", { message: "a rep's time is read over the rep" })
  .refine((r) => r.read.kind !== "climb" || r.at === "rep", { message: "a climb from the bottom is read over the rep" })
  .refine((r) => [r.read, ...(r.only === undefined ? [] : [r.only.read])].every((x) => x.kind !== "fold" || r.at === "bottom" || r.at === "lower half"), {
    message: "a fold is a share of how far the drive went, so it is read at the bottom or over the lower half",
  })
  .refine((r) => r.only === undefined || (r.role === "match" && r.seen === "when-seen" && (r.at === "bottom" || r.at === "lower half")), {
    message: "only a match rule read at the bottom or over the lower half, where seen, is asked of some reps only",
  })
  .refine((r) => r.read.kind !== "sink" || r.at === "rep", { message: "a sink below the rep's own highest is read over the rep" })
  .refine((r) => r.read.kind !== "held" || r.at === "before the bottom" || r.at === "rep", { message: "how long a position was held is read up to the rep's bottom, or over the rep" })
  .refine((r) => r.at !== "reached" || (r.role === "count" && ["value", "most", "least", "gap", "moved"].includes(r.read.kind)), { message: "how far a rep reached is a count rule's, on a body measure as standing ready reads it, or how far one moved from there" })
  .refine((r) => r.at !== "after the bottom" || ["value", "most", "least", "gap", "hop"].includes(r.read.kind), { message: "after the bottom reads a body measure as standing ready reads it, or a hop" })
  .refine((r) => r.read.kind !== "hop" || (r.at === "after the bottom" && r.atLeast !== undefined && r.seen === "always"), { message: "a hop is asked for after the bottom, at least so high, and the camera must see it" })
  .refine((r) => r.shortAlways === undefined || (r.role === "count" && r.read.kind !== "drop"), { message: "only a count rule, and never how far the drive went, tells every rep short of it" })
  .refine((r) => (r.role === "count") === (r.short !== undefined), { message: "a count rule, and only a count rule, says what to do when a rep falls short of it" })
  .refine((r) => (r.seen === "always") === (r.unseen !== undefined), { message: "a rule the camera must see, and only such a rule, says what to do when it could not" })
  .refine((r) => r.seen !== "or another movement" || r.role === "match" || (r.role === "count" && r.at === "reached"), { message: "only a match rule, or how far a rep reached, makes a rep it cannot see another movement" })
  .refine((r) => r.role !== "words" || r.seen === "when-seen", { message: "a words rule never changes a count, so what it could not see decides nothing" })
  .refine((r) => r.standard === undefined || r.role === "count" || r.standard.room === "none", {
    message: "only a count rule is set from a form standard moved by the camera's room",
  });

/** One condition of standing ready, before a rep may begin. */
export const movementReadySchema = z
  .object({
    read: movementReadSchema,
    atLeast: z.number().optional(),
    atMost: z.number().optional(),
    /** "when-seen": held while the camera reads it, and no bar to standing ready where it cannot (54k-ii: side on, a
     *  barbell's plate hides the near hand at the chest, so the elbow's angle is not read; the press's other rules still
     *  ask straight arms overhead). Left out, the camera must read it. */
    seen: z.literal("when-seen").optional(),
    /** A hold's line that its own reason states (`from`), never moved by the tool that sets the others from its people's pictures
     *  (hold-check; 54q-ii: fitted beyond two people's L-sits, each man's set timed the other nothing). */
    fitted: z.literal(false).optional(),
    from,
  })
  .strict()
  .refine((r) => r.read.kind === "value" || r.read.kind === "most" || r.read.kind === "least" || r.read.kind === "gap" || r.read.kind === "apart", { message: "standing ready reads a body measure" })
  .refine((r) => (r.atLeast === undefined) !== (r.atMost === undefined), { message: "a condition has exactly one bound" });

/** A few words for something that began to move ("Feet shifted"): two or three words, no full stop. */
const said = z
  .string()
  .min(2)
  .max(30)
  .regex(/^[A-Z][^\n.!]*$/);

/** How a counted rep of the movement is scored against the person's own other reps of the same set (spec §13.10.3; the engine's
 *  quality.ts says how each is read). Never against one fixed mark: the same press read 49 and 95 degrees of range from two
 *  phone places, and proper people's reps span a fivefold range of time. */
export const movementQualitySchema = z
  .object({
    /** A rep that went at least 1 less `room` of the set's own best way loses nothing. `met`: the count rule that is the movement's
     *  whole way, so every counted rep went all of it and none loses anything (54u: a burpee counts only with the chest on the floor,
     *  and how low its shoulders lie on the picture beside another's says where the phone stands, never how far the person went). */
    range: z.object({ room: z.number().positive().max(0.4), met: z.string().min(1).max(60).optional(), from }).strict(),
    /** The other end of the same range (65k): a rep that came at least 1 less `room` of the way back to where the set's first reps
     *  did (the arms straightened, the person stood up) loses nothing. `said` and `next`: how it fell short, and what to do about
     *  it. Null where no proper video shows how nearly alike good reps come back: then nothing is asked of it. */
    back: z.object({ room: z.number().positive().max(0.4), said, next: words, from }).strict().nullable(),
    /** A rep that took at least `full` of the set's own middle time loses nothing; at `none` of it, everything. */
    tempo: z
      .object({ full: z.number().positive().max(1), none: z.number().positive().max(1), from })
      .strict()
      .refine((t) => t.none < t.full, { message: "a rep loses nothing at a longer time than it loses everything" }),
    /** Each of the movement's "stays still" rules the camera reads steadily enough to compare rep with rep: a rep whose reading
     *  passes the first reps' own by no more than `room` of the rule's line loses nothing. `said` and `next`: what began to move,
     *  and what to do about it. */
    steady: z
      .array(z.object({ rule: z.string().min(1).max(60), room: z.number().positive().max(0.9), said, next: words, from }).strict())
      .max(8)
      .refine((s) => new Set(s.map((x) => x.rule)).size === s.length, { message: "each rule is compared once" }),
  })
  .strict();

/** The kinds of counting by reps (spec §12.3; ROADMAP 52c-i and 52c-ii):
 *   - "rep": from the start position held still, along the drive, and back (the squat from standing; the sit-up from
 *     lying, the hip thrust from its hips low: floor work, 52c-ii);
 *   - "fast rhythm": reps that follow each other with no still moment between them, so where the person stands is also
 *     read on the move, at the top between two reps (every condition of standing ready held, the feet on the floor): a
 *     squat jack (54b), whose feet jump out and back in;
 *   - "jump": a fast rhythm whose rep ends with the feet leaving the floor: the movement has a rule on the feet's lift
 *     with "at least" (a squat jump), and only a jump movement has one;
 *   - "one side at a time": each rep is one side's, told by `side` (a lunge's front leg).
 * A hold and timed only are files of their own kind (`holdMovementSchema`, `timedMovementSchema`). */
export const MOVEMENT_COUNTINGS = ["rep", "fast rhythm", "jump", "one side at a time"] as const;
/** Every kind of counting a movement file may say (spec §12.3). */
export const COUNTING_KINDS = [...MOVEMENT_COUNTINGS, "hold", "timed only"] as const;

export const movementSchema = z
  .object({
    format: z.literal(MOVEMENT_FORMAT),
    name: z.string().min(1).max(60),
    counting: z.enum(MOVEMENT_COUNTINGS),
    /** For "one side at a time": the left-against-right measure that tells which side a rep is (left less right), read
     *  over the rep's lower half: the side whose own reading is the `working` one ("more": the larger) is the rep's. */
    side: z.object({ measure: measureName, working: z.enum(["more", "less"]), from }).strict().optional(),
    /** Another movement whose people also set this movement's "match" rules that it has too, by name and reading, with
     *  why: a squat jump's dip is a squat, so what a squat holds there (the chest, the stance) is set from the squat's
     *  people as well as from the squat jump's (movement-check). It changes nothing the engine does. */
    alsoFrom: z.object({ movement: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60), why: from }).strict().optional(),
    /** Where the phone stands, in a line for the person. */
    phone: z.string().min(1).max(400),
    /** A set may end at the far end of its last rep (the sit-up's last sit-up, sat up): a rep held still out there when
     *  the set ends is judged then, on what was seen of it. Without it such a rep is not judged: a squat whose set ends
     *  low did not stand up. */
    lastRep: z.literal("may end at the far end").optional(),
    /** Where the next rep may begin: left out, only once the person is back within a quarter of the way to where they stood, or still. "May
     *  begin half way back" (54q-i, a leg raise, never stopped between two): ten raises whose legs came down to 32 degrees from hanging,
     *  and not to 8 where the set began, were one long rep and none counted. A rep that reached its depth is then over too once the drive
     *  has come at least half way back, for a tenth of a second, and goes out again by as much as begins a rep, or stays there, still, for a second (the set's last). */
    nextRep: z.literal("may begin half way back").optional(),
    /** The start position holds all through the rep (54h, a calf raise: the knees straight and the trunk upright from the
     *  heels' lowest to their highest), so standing tall tells nothing of where the rep is: it neither ends a rep nor
     *  stops one beginning (the matcher's `standsTall`, 52b-i), and the drive alone does. Without it, standing tall again
     *  is back up: a squat's start position is left at its bottom. "Left as the rep begins" (54k-iii, a step-up: one foot up
     *  on the box until the person steps up onto it): a rep begins only within a moment of the person being in the start
     *  position, never against a standing taken before they last left it (Kd's own floor video: he put a knee on a chair,
     *  stood, then walked towards the phone, his hips rising up the picture as he came nearer). */
    startPosition: z.enum(["held all through the rep", "left as the rep begins"]).optional(),
    /** How still the drive must stay to be still, in its own unit, over the matcher's still moment (`MatchLimits.stillFor`):
     *  where a person stands ready before a set's first rep. Left out, the matcher's own (`still`, 0.03 of a leg for a
     *  height; `stillAngle`, 3 degrees for an angle; `stillWidth`, 0.05 of a trunk for a width). Set from the movement's own people (54k-ii: proper pressers' arms
     *  move 3 to 7 degrees in their stillest 0.2 s at the chest, and the shared 3 refused their first press). */
    still: z.object({ at: z.number().positive().max(30), from }).strict().optional(),
    /** How long the moment after a rep is read before the rep is judged, ms: left out, the matcher's own (`MatchLimits.after`,
     *  0.4 s, where a jump from the top shows). 54s-ii, a thruster: its press straightens the elbows overhead 0.13 to 0.47 s
     *  after its squat is back up, and up to twice that done twice as slowly, so it reads a second and its count comes as
     *  the bar locks out. A movement that ends in a hop (54u) is judged as soon as the hop is seen, so its moment is only how
     *  long the person may stand before it: only while each condition of `standing` is read, one bent over with their hands on
     *  their knees being at rest still. */
    after: z.object({ ms: z.number().int().min(400).max(8000), standing: z.array(movementReadySchema).min(1).max(3).optional(), from }).strict().optional(),
    /** How long the drive must stay back before the rep is over, ms: left out, one picture of it ends a rep. 54r, a lying leg curl: on
     *  the phone's own reading of a proper curl's way down the knee went from 109 degrees to 150 in one picture, and back to 142, 133
     *  and 120; over the line, it ended the rep there, and what was left of the way down was another. */
    backFor: z.object({ ms: z.number().int().min(50).max(400), from }).strict().optional(),
    /** The longest a rep may take before it is another movement, ms: left out, the matcher's own (`MatchLimits.longest`, 15 s).
     *  54t-ii, a clean and jerk: the bar pulled from the floor, held on the shoulders while the lifter stands and sets for the
     *  jerk, driven overhead, held there and lowered back to the floor, 7.7 to 13.2 s on Kd's three, the longest with the bar
     *  4 s on her shoulders. */
    longest: z.object({ ms: z.number().int().min(15000).max(30000), from }).strict().optional(),
    /** The person travels in each rep, further than the room one place on the picture gives them (the lock's, 0.95 m): how long where
     *  they were followed stays theirs, ms, so that lost for a moment they are found again anywhere along it (`OnePerson`). Left out,
     *  they are found again only where they exercise and where they last were. 54u, a bar-facing burpee: from lying on one side of the
     *  bar to lying on the other the trunk moves about 2 m, and a man lost for one picture there was somebody else for the rest of
     *  his set. */
    travels: z.object({ ms: z.number().int().min(1000).max(15000), from }).strict().optional(),
    /** The measure whose move from the start position is the rep, read on the picture: a height (the squat's hips fall,
     *  the hip thrust's rise), an angle (the sit-up's trunk lean falls as the trunk comes up from lying) or a width (a machine
     *  fly's hands come together from wide open, 54n-iii), `toward` the way the rep goes. Every rule that reads the drive ("drop") reads how far it went that way. */
    drive: z
      .object({
        measure: measureName,
        toward: z.enum(["lower", "higher"]),
        /** Where the drive is read: on the picture only (the default: from the front a squat's 3D hips drift), or, "either",
         *  on the picture where it gives it, else in 3D (54k-ii: a man pressing half turned to the phone, the bar overhead,
         *  his upper arms refused on the picture for 1.3 s as it and his 3D points disagreed by more than 30 degrees, and
         *  the press was lost). */
        read: z.enum(["flat", "either"]).optional(),
        /** Where a rep begins: on the picture only (the default: one picture's 3D throw would begin one nobody made), or, "either",
         *  also once the drive, refused by the picture, has read past the line a rep starts at in 3D for longer than a break
         *  (54t-iii). From a phone standing nearly upright on the floor a snatch balance drops so fast that the picture stops
         *  giving the hips' height 0.18 of a leg down, and the whole rep was never begun (Barbell Snatch Balance4). */
        begins: z.literal("either").optional(),
        /** "each": a drive on a measure of both sides is read side by side (54m-i, the curl), each side its own drive from its
         *  own start position, and every measure of both sides the movement or its exercise reads is read on that side alone:
         *  a rep of either side is a rep, and reps of both sides at once are one. A one-arm preacher curl's other arm rests
         *  bent on the pad, its forearm as low as the working arm's at the bottom (Kd's Dumbbell Preacher Curl1: 31 to 43
         *  degrees from hanging, the working arm's 30 at its lowest and up to 130 at the top), so the two arms read together
         *  rise half as far. */
        sides: z.literal("each").optional(),
        /** "may be misread": where the two sides work as one on one bar or handle, a side's rep much shorter than the other's and
         *  about half inside it is that rep, the far arm misread behind the body (54o-i, the seated row: seven rows counted eleven
         *  from a phone about a third of a turn round). Left out, it is a rep of its own: an arm's quick curl, begun as the other
         *  is let down. */
        hiddenArm: z.literal("may be misread").optional(),
      })
      .strict(),
    ready: z.array(movementReadySchema).min(1).max(8),
    rules: z.array(movementRuleSchema).min(1).max(24),
    quality: movementQualitySchema,
  })
  .strict()
  .refine((m) => m.quality.steady.every((s) => m.rules.some((r) => r.name === s.rule && r.role === "match" && r.at === "rep" && r.atMost !== undefined && ["change", "travel", "lift"].includes(r.read.kind))), {
    message: "what is compared for staying still is one of the movement's own rules on what stays still over the whole rep",
  })
  .refine((m) => m.quality.range.met === undefined || m.rules.some((r) => r.name === m.quality.range.met && r.role === "count" && r.read.kind !== "drop"), {
    message: "a rep's whole way is one of the movement's own count rules, not how far the drive went",
  })
  .refine((m) => m.drive.begins === undefined || m.drive.read === "either", { message: "a rep begins in 3D only where the drive is read there" })
  .refine((m) => m.drive.hiddenArm === undefined || m.drive.sides === "each", { message: "a hidden arm may be misread only where each side is read by itself" })
  .refine((m) => (m.counting === "one side at a time") === (m.side !== undefined), { message: "a movement counted one side at a time, and only it, says how a rep's side is told" })
  .refine((m) => (m.counting === "jump") === m.rules.some((r) => r.read.kind === "lift" && r.atLeast !== undefined), {
    message: "a jump movement, and only it, asks that the feet leave the floor",
  })
  .refine((m) => m.counting !== "jump" || !m.rules.some((r) => r.read.kind === "lift" && r.atMost !== undefined), {
    message: "a jump movement does not also ask that the feet stay down",
  })
  .refine((m) => m.after === undefined || m.after.ms <= 1500 || m.rules.some((r) => r.read.kind === "hop"), { message: "only a movement that ends in a hop waits longer than 1.5 s after a rep" })
  .refine((m) => (m.after?.standing !== undefined) === m.rules.some((r) => r.read.kind === "hop"), { message: "a movement that ends in a hop, and only it, says what standing before it is" })
  .refine((m) => new Set(m.rules.map((r) => r.name)).size === m.rules.length, { message: "every rule has its own name" })
  .refine((m) => m.rules.filter((r) => r.read.kind === "drop" && r.role === "count").length === 1, {
    message: "a rep movement has exactly one count rule on how far the drive goes",
  })
  .refine((m) => m.rules.every((r) => r.read.kind !== "drop" || r.role !== "count" || (r.atLeast !== undefined && r.atLeast > 0)), {
    message: "how far the drive must go to count is a number above 0, at least",
  });

/** A hold (spec §12.3, §11.8 step 6; ROADMAP 52c-ii): a clock that runs only while every condition of the position
 *  holds, each measure it names read; the camera not reading one pauses the clock, with `unseen` for the screen. The
 *  waits (how long the position must hold before the clock runs, the longest break bridged) are the engine's own, the
 *  same for every hold (`HOLD_LIMITS`). A hold is built only where the camera can tell the position from rest: one it
 *  cannot (a support hold on the bars reads as standing with the arms by the sides) is timed only. */
export const holdMovementSchema = z
  .object({
    format: z.literal(MOVEMENT_FORMAT),
    name: z.string().min(1).max(60),
    counting: z.literal("hold"),
    phone: z.string().min(1).max(400),
    position: z.array(movementReadySchema).min(1).max(8),
    unseen: words,
    howTo: ownHowTo,
  })
  .strict();

/** Timed only (spec §12.3, the level "count by hand or timer"): a plain timer, the camera judging nothing, with why in a
 *  line (what the camera cannot see, measured where it can be). */
export const timedMovementSchema = z
  .object({
    format: z.literal(MOVEMENT_FORMAT),
    name: z.string().min(1).max(60),
    counting: z.literal("timed only"),
    phone: z.string().min(1).max(400),
    why: from,
    howTo: ownHowTo,
  })
  .strict();

/** Any movement file, by its kind of counting. */
export const movementFileSchema = z.union([movementSchema, holdMovementSchema, timedMovementSchema]);

export type MovementRead = z.infer<typeof movementReadSchema>;
export type MovementRule = z.infer<typeof movementRuleSchema>;
export type MovementQuality = z.infer<typeof movementQualitySchema>;
export type MovementReady = z.infer<typeof movementReadySchema>;
export type Movement = z.infer<typeof movementSchema>;
export type HoldMovement = z.infer<typeof holdMovementSchema>;
export type TimedMovement = z.infer<typeof timedMovementSchema>;
export type MovementFile = z.infer<typeof movementFileSchema>;

// ── An exercise's camera file (spec Part 2 §12.3): the movement it uses, and its mistakes ─────────────────────────────
// Every common mistake of the exercise, from its research file and a proper source, is in the list, each marked one of:
//   - "checked": the camera checks it, inside a counted rep only, where the phone's place shows it, and says nothing
//     where it does not ("the camera cannot see this from here" for that rep);
//   - "counting": the movement's own rule (`rule`) already refuses it: a quarter squat is not counted, and says "Go
//     lower to count.";
//   - "cannot see": the camera cannot see it from where the phone stands, with why, measured where it can be;
//   - "not checked": not checked by the camera yet, with why and the job that will (a wide stance is a sumo squat's own).
// The engine reads only the picture for a mistake: a 3D reading alone never gives advice (§12.1: advice is strict).

export const EXERCISE_CAMERA_FORMAT = 1;

/** What a mistake reads, frame by frame, on the picture only. */
export const mistakeReadSchema = z.discriminatedUnion("kind", [
  /** The mean of the measures the picture gives. */
  z.object({ kind: z.literal("value"), measures }).strict(),
  /** Pair by pair, `from` less `less`, the mean of the pairs the picture gives. */
  z
    .object({ kind: z.literal("gap"), from: measures, less: measures })
    .strict()
    .refine((g) => g.from.length === g.less.length, { message: "a gap pairs its measures one to one" }),
]);

/** A mistake's name, as a coach says it ("Leaning too far forward"). */
const mistakeName = z
  .string()
  .min(2)
  .max(80)
  .regex(/^[A-Z][^\n]*[^.\n]$/);

const mistakeBase = {
  id: idWord,
  name: mistakeName,
  /** Where the mistake comes from: the research file's words, and a proper source where one says it. */
  source: from,
};

export const checkedMistakeSchema = z
  .object({
    ...mistakeBase,
    camera: z.literal("checked"),
    read: mistakeReadSchema,
    /** Read at the bottom of the rep (the middle of the frames nearest the deepest), on the way up from it (the most it
     *  reaches there), over the whole rep wherever the picture gives it (its furthest), or at the rep's own top: the frames
     *  from where the rep before came back up to where this one began, near their highest, the middle of them (54l-ii: a hip
     *  extension leant back past a straight line at the top, where a rep's own frames end as soon as it is back up). */
    at: z.enum(["bottom", "way up", "rep", "top"]),
    /** Where the picture shows it: "side", a lean, only in frames where the body stands side on to the phone (a lean
     *  forward from the front points at the phone, and the picture shows a knee moving sideways as if it moved
     *  forward); "front", a width across the body, or the forearm against its own upper arm where the arms are held out to the sides (54p),
     *  wherever the picture shows the body's line from left to right. Either
     *  way the judge allows for the body's turn, which shortens what the picture shows. */
    view: z.enum(["side", "front"]),
    /** What the reading is taken against: nothing (the reading itself), the same reading while the person stood ready
     *  before the rep (their own body), or, on the way up, the reading at the bottom. */
    against: z.enum(["nothing", "standing", "bottom"]),
    atLeast: z.number().optional(),
    atMost: z.number().optional(),
    /** The form standard's own line, where a proper source gives one: the line is never nearer than it, moved by the
     *  camera's own room, nor nearer than any proper rep of the videos (movement-check sets it). */
    standard: z.object({ at: z.number(), source: from }).strict().optional(),
    /** The movement's own "match" rule that refuses a rep this mistake has gone far past (the squat's "chest up": a lean
     *  past it is read as another movement). A rep that breaks that rule alone, in every other way the movement, in a set
     *  that has already counted a rep of it, is not counted and is told `words`, but only when the picture, read the way
     *  this mistake is read, shows it past that rule's own line too; otherwise it says nothing, as another movement does
     *  (Kd, 2026-11-23). */
    refused: z.object({ rule: z.string().min(1).max(60), words }).strict().optional(),
    /** What the coach says when the camera sees this mistake made in two counted reps running (spec §12.6), in a few
     *  words that say what to do; or, `silent`, why it says nothing yet: a correction is spoken only on a line a proper
     *  source or Kd's ruling backs (§12.6: it is never wrong out loud). */
    coach: z.union([z.object({ words }).strict(), z.object({ silent: from }).strict()]),
    from,
  })
  .strict()
  .refine((m) => (m.atLeast === undefined) !== (m.atMost === undefined), { message: "a mistake has exactly one bound" })
  .refine((m) => m.refused === undefined || !("words" in m.coach) || m.coach.words === m.refused.words, {
    message: "one phrase for one thing: a mistake's correction and the words of a rep it refuses are the same",
  })
  .refine((m) => (m.against === "bottom") === (m.at === "way up"), { message: "a reading on the way up is taken against the bottom, and only it" })
  .refine((m) => m.at !== "top" || m.against === "nothing", { message: "a reading at the top is the top's own, taken against nothing" });

export const exerciseMistakeSchema = z.union([
  checkedMistakeSchema,
  z.object({ ...mistakeBase, camera: z.literal("counting"), rule: z.string().min(1).max(60) }).strict(),
  z.object({ ...mistakeBase, camera: z.literal("cannot see"), why: from }).strict(),
  z.object({ ...mistakeBase, camera: z.literal("not checked"), why: from }).strict(),
]);

export const exerciseCameraSchema = z
  .object({
    format: z.literal(EXERCISE_CAMERA_FORMAT),
    /** The exercise's id word, its Library file's own. */
    id: idWord,
    /** This file's own version, raised whenever it or its movement's file changes (a test pins both files' hash beside
     *  it): a set's summary names it (`definitionVersion`, spec §2.4), so sets counted by other numbers are told apart. */
    version: z.number().int().positive().max(2_147_483_647),
    /** The movement it uses (`packages/movement/movements/<movement>.json`). */
    movement: z.string().min(1).max(60),
    /** Where its form comes from: the research file, named. */
    research: from,
    /** How to do it, as the coach says it once while the exercise's first set is set up (54a, Kd: "the coach should advice
     *  the user how to do the exercises any way that is what a human coach would do"): its research file's own procedure
     *  in one or two short sentences, never a correction, with where it comes from. */
    cue: z.object({ words: spokenWords, source: from }).strict().optional(),
    mistakes: z.array(exerciseMistakeSchema).min(1).max(24),
  })
  .strict()
  .refine((e) => new Set(e.mistakes.map((m) => m.id)).size === e.mistakes.length, { message: "every mistake has its own id" });

export type MistakeRead = z.infer<typeof mistakeReadSchema>;
export type CheckedMistake = z.infer<typeof checkedMistakeSchema>;
export type ExerciseMistake = z.infer<typeof exerciseMistakeSchema>;
export type ExerciseCamera = z.infer<typeof exerciseCameraSchema>;

/** The exercises whose body lies clearly wider than it is tall over a set (`packages/movement/wide-exercises.json`; ROADMAP 53q-ii), by
 *  their camera files' ids, or, for a hold, which has none, by its line's key in the app. */
export const wideExercisesSchema = z.array(z.string().min(1).max(60)).max(2000);

/** The two marks an exercise's page shows beside each common mistake (Kd, 2026-11-23): one the camera checks, or one the
 *  camera's counting refuses (a quarter rep is not counted), is checked by the camera; one it cannot see, or does not
 *  check yet, is not. */
export const MISTAKE_MARKS = ["Checked by the camera", "Not checked by the camera"] as const;
export type MistakeMark = (typeof MISTAKE_MARKS)[number];

export function mistakeMark(mistake: ExerciseMistake): MistakeMark {
  switch (mistake.camera) {
    case "checked":
    case "counting":
      return "Checked by the camera";
    case "cannot see":
    case "not checked":
      return "Not checked by the camera";
  }
}
