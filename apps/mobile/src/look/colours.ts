// The phone app's look: the member web's own colours and sizes, dark only
// (spec Part 6 §16.3a; drawn in docs/design/phone/shared/helmet.html).
// A screen names these; it never writes a colour of its own.
export const colours = {
  page: "#0A0908",
  /** A run's route where it is now or ended, and its best kilometre (37a, Kd: white mixed with gold). */
  trail: "#FFFFFF",
  trailGlow: "rgba(255,255,255,0.18)",
  /** The run's numbers while it is paused. */
  textDim: "rgba(255,255,255,0.55)",
  /** The pass's code: black on white whatever the look, as a scanner reads it. */
  passLight: "#FFFFFF",
  passDark: "#000000",
  box: "#121110",
  /** Square's card boxes (20d) take plain colours only: the field's line, words and hint, mixed on `box`. */
  cardBoxLine: "#2C2B29",
  cardBoxText: "#F3F3F3",
  cardBoxHint: "#7A7978",
  raised: "#1A1815",
  tabBar: "#0D0C0B",
  glass: "rgba(255,255,255,0.035)",
  fill: "rgba(255,255,255,0.05)",
  /** A dot of a row of dots that is not the one shown. */
  dotOff: "rgba(255,255,255,0.25)",
  /** The line drawn over the camera to place a post's photo by. */
  cameraFrame: "rgba(255,255,255,0.55)",
  /** A box to type in, as the browser draws it; the `On` pair while it is being typed in. */
  field: "rgba(255,255,255,0.04)",
  fieldLine: "rgba(255,255,255,0.08)",
  fieldOn: "rgba(255,255,255,0.06)",
  fieldOnLine: "rgba(255,138,31,0.4)",
  /** A box of words over a picture. */
  veil: "rgba(10,9,8,0.7)",
  /** A picked box of long words: orangeFill over `overWords`. */
  boxPicked: "rgba(42,29,18,0.84)",
  /** A box of long words over a page's own picture: darker than `overPicture`, so the words read
   *  easily, and still clear enough to see the picture through (Kd, 2026-10-28). */
  overWords: "rgba(16,15,13,0.8)",
  /** A choice over a page's own picture: dark enough to read, clear enough to see the picture through. */
  overPicture: "rgba(16,15,13,0.62)",
  /** Behind a box from the bottom, and that box's handle. */
  scrim: "rgba(0,0,0,0.66)",
  /** Behind words that lie on a bright picture. */
  wordShadow: "rgba(0,0,0,0.8)",
  /** Round a whole top picture on a light ground (31j), where the phone is wider or shorter than it: Kd's runner poster's
   *  cream and his flow diagram's paper, measured at their edges. */
  creamGround: "#FCF5E7",
  paperGround: "#F0EAE7",
  /** Words that lie on a light picture (31j, the Dashboard's greeting on Kd's runner poster): dark ink, about 6 to 9 to 1
   *  on the poster's cream where white was 2 to 3, with a soft light glow where they cross its darker lines. */
  inkOnPicture: "#17130E",
  glowOnPicture: "rgba(252,245,231,0.9)",
  grab: "rgba(255,255,255,0.18)",
  track: "rgba(255,255,255,0.08)",
  /** A scale's small marks and its numbers, bright on the page's black (43b, Kd: "make the parallel scales much brighter"). */
  scaleMark: "rgba(255,255,255,0.75)",
  scaleWords: "rgba(255,255,255,0.85)",
  scaleBox: "#17150F",
  /** Setup's steps still to come, seen over its pictures (43b, as drawn). */
  stepAhead: "rgba(255,255,255,0.35)",
  line: "rgba(255,255,255,0.06)",
  /** A box whose picture stands on black, the black of the picture itself (the Gym tab's boxes, 43e). */
  pictureBlack: "#000000",
  lineStrong: "rgba(255,255,255,0.10)",
  /** An off switch's track, seen on the page's black (44c). */
  switchOff: "rgba(255,255,255,0.28)",
  /** The picked half of a grey switch (Food's 7 days or 30 days, 21e-iv-a): white words on it, no orange. */
  switchOn: "rgba(255,255,255,0.13)",
  text: "rgba(255,255,255,0.95)",
  textSoft: "rgba(255,255,255,0.62)",
  textFaint: "rgba(255,255,255,0.42)",
  onOrange: "#ffffff",
  orange: "#FF8A1F",
  orangeLight: "#FFB347",
  /** The foot of a raised main button (sign-in, 12e). */
  orangeDeep: "#F2710C",
  orangeFill: "rgba(255,138,31,0.10)",
  orangeLine: "rgba(255,138,31,0.28)",
  /** A past day's bar on the Steps box (40b): today's is lit with `barGradient`, the days before it this. */
  stepDay: "rgba(255,138,31,0.55)",
  good: "#22c55e",
  goodText: "#4ade80",
  goodFill: "rgba(34,197,94,0.12)",
  goodLine: "rgba(34,197,94,0.25)",
  bad: "#ef4444",
  badText: "#f87171",
  badFill: "rgba(239,68,68,0.12)",
  badLine: "rgba(239,68,68,0.30)",
  gold: "#FFD66B",
  /** Google's G on its sign-in button, in Google's own four colours; for nothing else. */
  googleBlue: "#4285F4",
  googleGreen: "#34A853",
  googleYellow: "#FBBC05",
  googleRed: "#EA4335",
  /** The app's name as Kd's posters write it (12e): black on a white pill, its Z orange. */
  brandPill: "#FFFFFF",
  brandInk: "#0A0908",
  /** Continue with Google, as Google's light button: white, a grey edge, near-black words. */
  light: "#FFFFFF",
  lightLow: "#ECEBE9",
  lightLine: "#D9D7D3",
  onLight: "#1F1F1F",
  /** The sign-in box over Kd's bright poster (his pick, "C2"): the poster's orange made rust, so it stands apart,
   *  with a white sticker edge and a thin dark outline like the poster's people; words on it white. */
  signInTop: "#C9500A",
  signInFoot: "#A63E06",
  signInOutline: "rgba(20,12,40,0.9)",
  onSignIn: "rgba(255,255,255,0.85)",
  onSignInFaint: "rgba(255,255,255,0.45)",
  /** A row on the orange box (Before you start's date of birth, 14e-i-b), and the round of its icon. */
  onSignInRow: "rgba(255,255,255,0.12)",
  onSignInFill: "rgba(255,255,255,0.18)",
  /** Words waiting in a white box, and the black main button on the orange box. */
  lightPlaceholder: "#8A7D70",
  darkButton: "#1A1410",
  goldFill: "rgba(255,214,107,0.12)",
  goldLine: "rgba(255,214,107,0.25)",
  blue: "#60a5fa",
  purple: "#a78bfa",
  pink: "#f472b6",
  pinkFill: "rgba(244,114,182,0.16)",
  blueFill: "rgba(96,165,250,0.16)",
  /** A flame's foot and its heart (Progress's calendar, 35c-i). */
  flameDeep: "#E0400A",
  flamePale: "#FFF6D6",
  /** A number written on an orange bar. */
  onBar: "#3a1f05",
  /** The five heart rate zones (37f-ii-a), grey to red as Garmin and Polar colour them. */
  zone1: "#a3a3a3",
  zone2: "#60a5fa",
  zone3: "#22c55e",
  zone4: "#FF8A1F",
  zone5: "#ef4444",
  /** The Food tab's top (32c-i, Kd's drawing of 2026-11-14): warm light behind the floating bowl, a leaf's
   *  green and a tomato's red glowing faintly beside it. */
  foodSun: "#FFBA6E",
  foodLeaf: "#7ED957",
  foodTomato: "#FF6B4A",
  /** A plate on the Food tab: its glazed rim, its lit edge and its well. */
  plateRim: "#34302C",
  plateRimLight: "rgba(255,255,255,0.45)",
  plateWell: "#121110",
  plateEdge: "rgba(255,255,255,0.14)",
  /** The calories on the plate's rim, light orange running deep. */
  calDeep: "#FF6A1F",
  /** A fork and a knife: steel, dark at its edges and bright down its middle. */
  steelEdge: "#8D8A86",
  steelShine: "#F4F2EF",
  /** The Week tab's glasses (32c-i): the glass, its shine, the bubbles in it, and the under-target blue
   *  deep at its foot and light at its top. */
  glassEdge: "rgba(255,255,255,0.55)",
  glassShine: "rgba(255,255,255,0.25)",
  bubble: "rgba(255,255,255,0.45)",
  blueDeep: "#2563eb",
  blueLight: "#93c5fd",
  /** Today so far, and a day with no target: a grey that reads as not judged yet. */
  greyDeep: "#5f5f5f",
  greyLight: "#a3a3a3",
  /** The Nutrients pantry (32c-ii-a): a limit's gold, deep at its foot, and the holes in the cheese and
   *  the salt shaker. */
  limitDeep: "#E9A417",
  jarDot: "rgba(0,0,0,0.4)",
  /** The Library's body figures (63a, Kd's drawings): a muscle not lit, one lit as also worked, one that keeps the
   *  body steady (outlined), one with no exercise yet, the parts never lit (head, hands, feet), and the glow round a main one. */
  muscleIdle: "#4A443E",
  muscleIdleDeep: "#36312D",
  muscleAlso: "#9A5418",
  muscleSteady: "#3A2A1D",
  muscleOff: "#262320",
  figureBare: "#2E2A27",
  muscleGlow: "rgba(255,138,31,0.28)",
  /** The stage the figures stand on: a warm pool of light on near-black. */
  stagePool: "rgba(255,138,31,0.15)",
  /** An exercise's records (63c, Kd's drawing of 2026-11-20): the gym's LED wall timer, its lights each in their own
   *  colour and the unlit ones faintly there; and the loaded bar, its plates in the standard colours (red 25, blue 20,
   *  yellow 15, green 10, white 5; the change plates the same). */
  ledRed: "#FF4B3E",
  ledAmber: "#FFB020",
  ledGreen: "#36D96A",
  ledBlue: "#3FA9FF",
  ledOff: "rgba(255,255,255,0.055)",
  timerFace: "#060606",
  timerEdge: "#262320",
  timerSplit: "#1D1B19",
  timerWords: "rgba(255,255,255,0.62)",
  plateRed: "#D62E3A",
  plateBlue: "#2364DB",
  plateYellow: "#F2C230",
  plateGreen: "#2FA052",
  plateWhite: "#EDEDED",
  /** My Workout's weight plate (64a-i): cast iron, its lit rim and its groove. */
  weightPlate: "#2A2725",
  weightPlateRim: "rgba(255,255,255,0.22)",
  weightPlateGroove: "rgba(0,0,0,0.55)",
  /** The gym's 1.25 kg change plate, chrome (64a-i). */
  plateChrome: "#A9A6A1",
  plateSide: "rgba(0,0,0,0.38)",
  barSteel: "#9C9A97",
  barSleeve: "#C9C6C1",
  barCollar: "#B4B1AC",
  /** The camera screen (53a, Kd's drawing of 2026-11-26): the body's lines, white-gold with a gold glow round them, and
   *  the corners round the person followed (bright green since 53p, Kd: "tracking box … is not visible to user eye"), a dark
   *  line under them so they show on any wall, and the words on their tag; the line at the foot, amber for a rep that did not
   *  count and red for what the camera cannot see, each with its words dark or white enough to read from across a room. */
  bodyLine: "#FFFDF5",
  bodyGlow: "rgba(255,214,107,0.45)",
  bodyHalo: "rgba(255,179,71,0.16)",
  bodyJoint: "rgba(10,9,8,0.55)",
  trackBox: "#3DF58C",
  trackBoxEdge: "rgba(0,0,0,0.6)",
  onTrackBox: "#06250F",
  footAmber: "#FFB020",
  onFootAmber: "#1A0F04",
  footRed: "#B91C1C",
  /** The camera's picture darkened under the count at its top and the words at its foot, so they read over any room (53p). */
  cameraTopShade: "rgba(10,9,8,0.62)",
  cameraFootShade: "rgba(10,9,8,0.8)",
  cameraFootDeep: "rgba(10,9,8,0.92)",
  /** The dark outline round words said straight on the camera's picture, laid eight times round each letter (53p). */
  cameraWordEdge: "rgba(0,0,0,0.6)",
  /** The camera screen's bar, its picture showing through, and the clip's tab, dark enough to read on over any room (53p). */
  cameraBarLine: "rgba(255,255,255,0.16)",
  cameraBarButton: "rgba(255,255,255,0.10)",
  cameraTab: "rgba(16,14,12,0.88)",
  /** The torch's lane (53p): its empty part and that part's edge, a notch not reached and one passed, the light round what is
   *  filled, and the wreath's leaves before they are lit. */
  laneTrack: "rgba(10,9,8,0.55)",
  laneEdge: "rgba(255,255,255,0.22)",
  laneNotch: "rgba(255,255,255,0.55)",
  laneNotchLit: "#FFE9A8",
  laneLeafLine: "rgba(255,255,255,0.75)",
  /** The dots beside a set's title (53p): one to come, and the light round the one being done. */
  setDotLine: "rgba(255,255,255,0.75)",
  setDotNow: "rgba(255,138,31,0.45)",
  setDotGlow: "rgba(255,138,31,0.28)",
  cameraShadeClear: "rgba(10,9,8,0)",
  /** Over the camera question's picture (53m-i, Kd's drawing): the frame dimmed, so the camera's white lines read on its light
   *  wall as they do on a room. */
  stillDim: "rgba(10,9,8,0.3)",
  /** A share card (39a, Kd's drawing of 2026-12-06): the near-black its corners and a poster's foot are shaded with (the
   *  card sets how clear), the black over its top, the dark edge round its words and its route, the day after its title,
   *  the KWAZO mark's cream, and the grey squares that show where a sticker is clear. */
  cardShade: "#060504",
  cardTop: "#000000",
  cardWordEdge: "rgba(0,0,0,0.95)",
  cardRouteEdge: "rgba(0,0,0,0.55)",
  cardMarkEdge: "rgba(0,0,0,0.6)",
  cardDay: "rgba(255,255,255,0.88)",
  markCream: "#F5F2EC",
  /** What a mask keeps whole (white), as the KWAZO mark's file draws its O's slot. */
  cardMaskKeep: "#FFFFFF",
  /** A workout's card (39b): the figure's muscles not worked and those also worked (a main one is `orange`). */
  cardFigureIdle: "rgba(255,255,255,0.34)",
  cardFigureAlso: "#FFC27A",
  clearDark: "#5B5B5B",
  clearLight: "#6D6D6D",
  /** The Places tab's objects (44a, Kd's drawings of 2026-12-22). Ink on cream paper: every shade a sentence is written in
   *  is 7 to 1 or more on the paper's darkest, its foot (`paperFoot`); a stamp and a ribbon keep the drawing's own. */
  paperTop: "#FFFBF1",
  paperMiddle: "#F7ECD2",
  paperFoot: "#EFDFBC",
  paperFold: "#D9C69B",
  paperWhite: "#FFFDF7",
  ink: "#2C1E10",
  inkSoft: "#4A3722",
  inkFaint: "#503C28",
  inkHead: "#5C3606",
  inkPen: "#1D3A93",
  inkOrange: "#763300",
  inkGood: "#0B5129",
  inkBad: "#821B1B",
  inkHint: "rgba(44,30,16,0.85)",
  inkRule: "rgba(44,30,16,0.55)",
  inkRuleThin: "rgba(44,30,16,0.22)",
  stampGreen: "#1B8048",
  stampFill: "rgba(27,128,72,0.06)",
  /** A gold clip's dark slot and the board behind the paper. */
  boardDark: "#1A110A",
  board: "#2A1C11",
  goldFoil: "#F2C14E",
  goldLip: "rgba(90,50,5,0.45)",
  goldThread: "rgba(242,193,78,0.6)",
  browns: "rgba(120,80,20,0.55)",
  envelopeCrease: "rgba(120,80,20,0.35)",
  /** The app's mark pressed into an envelope's wax. */
  waxMark: "#6A2C02",
  waxLight: "#FFC078",
  waxDeep: "#B5520A",
  ribbonShade: "#E06E0E",
  /** Words on the orange strip of the wall calendar, and its arrows' rounds. */
  onStrip: "#2A1608",
  stripRound: "rgba(42,22,8,0.16)",
  /** A bar that runs down on white, and its empty part. */
  barEmpty: "#E9DFCA",
  stripeLight: "#F7F2E8",
  stripeDark: "#EFE9DC",
  dashOnPaper: "#C9B99A",
  /** A place's card and what lies on a picture beside it: its warm edge, its faint circles. */
  placeEdge: "rgba(255,214,170,0.26)",
  placeEdgeDashed: "rgba(255,214,170,0.32)",
  placeArcs: "rgba(255,255,255,0.07)",
  placeNone: "rgba(16,14,12,0.86)",
  placeRing: "rgba(255,214,170,0.45)",
  /** The light a sticker stands in on its shelf. */
  shelfLight: "#FFD6AA",
  /** The foot of a page over the tab that holds its one button. */
  footBar: "#14110E",
  goodBand: "rgba(74,222,128,0.14)",
  goodBandLine: "rgba(74,222,128,0.45)",
  onGoodMark: "#06250F",
  strapDeep: "#C75F0A",
  strapLight: "#FFC078",
  strapGrey: "#5B5650",
  strapGreyDeep: "#3A3632",
  strapGreyLight: "#8A847C",
  /** How a payment ended, in a band with its mark (44b): cancelled grey, pending orange, failed red (`goodBand` the green). */
  plainBand: "rgba(255,255,255,0.07)",
  plainBandLine: "rgba(255,255,255,0.22)",
  plainMark: "rgba(255,255,255,0.85)",
  onPlainMark: "#111111",
  warnBand: "rgba(255,138,31,0.14)",
  warnBandLine: "rgba(255,138,31,0.55)",
  onWarnMark: "#1A0F00",
  badBand: "rgba(239,68,68,0.13)",
  badBandLine: "rgba(248,113,113,0.55)",
  onBadMark: "#2A0707",
  /** A membership's card: its edge, and the edge once a payment is due, overdue, or the membership is over. */
  memberEdge: "rgba(255,214,170,0.30)",
  memberDueEdge: "rgba(255,138,31,0.75)",
  memberOverdueEdge: "rgba(248,113,113,0.70)",
  memberOverEdge: "rgba(255,255,255,0.14)",
  memberSlotEdge: "rgba(255,255,255,0.14)",
  /** A box in the middle that says how a payment ended. */
  resultBox: "#1A1815",
  spotEdge: "rgba(255,138,31,0.30)",
  todayEdge: "rgba(255,138,31,0.40)",
} as const;

export type ColourName = keyof typeof colours;

/** The stage the Library's body figures stand on: a warm pool of light in its middle (63a). */
export const stageGlow = `radial-gradient(circle at 50% 45%, ${colours.stagePool}, rgba(255,138,31,0) 70%)`;

/** The soft warm light the Dashboard's plate lies in (43h), gone before its box's edges, so no edge of it shows. */
export const plateGlow = "radial-gradient(ellipse 50% 42% at 50% 58%, rgba(255,214,170,0.16) 0%, rgba(255,214,170,0.05) 55%, rgba(255,214,170,0) 100%)";

/** What is pressed: orange running to light orange. */
export const orangeGradient = `linear-gradient(135deg, ${colours.orange}, ${colours.orangeLight})`;
/** A main button drawn raised (sign-in, 12e): light at its top, deeper at its foot. */
export const raisedOrangeGradient = `linear-gradient(to bottom, ${colours.orangeLight} 0%, ${colours.orange} 55%, ${colours.orangeDeep} 100%)`;
/** Google's white button, faintly rounded by its light. */
export const lightGradient = `linear-gradient(to bottom, ${colours.light}, ${colours.lightLow})`;
/** The sign-in box, rust from its top to its foot (12e). */
export const signInGradient = `linear-gradient(to bottom, ${colours.signInTop}, ${colours.signInFoot})`;
/** A chart's bar: light orange at its top running to orange at its foot (Progress, 35c-i). */
export const barGradient = `linear-gradient(to bottom, ${colours.orangeLight}, ${colours.orange})`;
/** The Week tab's bars (32c-i, Kd's drawing of 2026-11-14): each lit from its top in its own colour, and
 *  glowing faintly: on target, under, over. */
export const weekBarLight = {
  good: `linear-gradient(to bottom, ${colours.goodText}, ${colours.good})`,
  blue: "linear-gradient(to bottom, #93c5fd, #3b82f6)",
  orange: `linear-gradient(to bottom, ${colours.orangeLight}, ${colours.orangeDeep})`,
} as const;
export const weekBarGlow = {
  good: "0 0 14px rgba(34,197,94,0.35)",
  blue: "0 0 14px rgba(96,165,250,0.35)",
  orange: "0 0 14px rgba(255,138,31,0.4)",
} as const;

/** Across a box with a chalk drawing on its right: the box's own colour under the words, the drawing
 *  showing through on the right (Progress, 35c-i). */
export const artShade =
  "linear-gradient(90deg, rgba(18,17,16,0.98) 0%, rgba(18,17,16,0.9) 34%, rgba(18,17,16,0.55) 70%, rgba(18,17,16,0.35) 100%)";
/** Over a drawing across a box's top: clear at the top, the box's own colour at its foot. */
export const bandShade =
  "linear-gradient(to top, rgba(18,17,16,1) 0%, rgba(18,17,16,0.55) 45%, rgba(18,17,16,0.05) 100%)";
/** Over a box's top drawing that fades into the rest of the box (Progress's calendar). */
export const topShade =
  "linear-gradient(to bottom, rgba(18,17,16,0.5) 0%, rgba(18,17,16,0.45) 45%, rgba(18,17,16,1) 100%)";
/** A raised box with no picture of its own: dark at its words, turning the neutral silver-grey of the
 *  Weekly Challenges picture toward its right, so it stands off the page (Kd, 2026-11-08: Recommended
 *  For You and Recent Activity). */
export const raisedShade = "linear-gradient(90deg, rgba(26,25,25,1) 0%, rgba(33,32,32,1) 45%, rgba(43,42,42,1) 100%)";

/** Over a drawing on a raised box's right (Recommended For You's runner, 37d-iii-a): each edge melts into
 *  the box's own grey there, so it never reads as a box of its own (Kd, 2026-11-11). */
export const raisedArtFadeAcross =
  "linear-gradient(90deg, rgba(40,39,39,1) 0%, rgba(40,39,39,0) 38%, rgba(40,39,39,0) 72%, rgba(40,39,39,1) 100%)";
export const raisedArtFadeDown =
  "linear-gradient(to bottom, rgba(40,39,39,1) 0%, rgba(40,39,39,0) 26%, rgba(40,39,39,0) 68%, rgba(40,39,39,1) 100%)";

/** Over a picture on a box's right whose left edge melts into the box (the Steps box, 40b): the box's own colour at
 *  the picture's edge, clear from its middle. */
export const artEdgeFade = "linear-gradient(90deg, rgba(18,17,16,1) 0%, rgba(18,17,16,0.55) 35%, rgba(18,17,16,0) 70%)";

/** Over a picture, so the words on it can be read. */
export const pictureShade =
  "linear-gradient(to top, rgba(10,9,8,0.94) 0%, rgba(10,9,8,0.45) 50%, rgba(10,9,8,0.05) 100%)";

/** Across a box with a picture on its right: the box's own colour under the words, clear over the picture. */
export const boxShade =
  "linear-gradient(90deg, rgba(18,17,16,1) 0%, rgba(18,17,16,1) 30%, rgba(18,17,16,0.7) 50%, rgba(18,17,16,0.1) 100%)";

/** A page's own picture running into the page under it, a little darker at the top for the phone's clock. */
/** The warm light that sweeps a meal photo while it is read (Scan food, 32c-iii): soft either side of
 *  its line, fading to nothing at its edges, never a box. */
export const readingSweep = `linear-gradient(180deg, transparent, ${colours.orangeFill} 45%, ${colours.orangeLine} 50%, ${colours.orangeFill} 55%, transparent)`;

export const pictureFade =
  "linear-gradient(to top, rgba(10,9,8,1) 0%, rgba(10,9,8,0.8) 24%, rgba(10,9,8,0.16) 60%, rgba(10,9,8,0.3) 100%)";

/** Under the Food tab's floating bowl (32c-i): clear over the bowl, the page's black under its words and at
 *  the phone's clock. */
export const floatFade =
  "linear-gradient(to top, rgba(10,9,8,1) 0%, rgba(10,9,8,0.55) 14%, rgba(10,9,8,0) 34%, rgba(10,9,8,0) 82%, rgba(10,9,8,0.45) 100%)";

/** The same under a page's first words: darker at the top, where a greeting or the clock is read. */
export const pictureFadeUnderWords =
  "linear-gradient(to top, rgba(10,9,8,1) 0%, rgba(10,9,8,0.82) 20%, rgba(10,9,8,0.18) 55%, rgba(10,9,8,0.62) 100%)";

/** Behind the phone's clock while a page's picture slides up under it (21j): as dark at the very top as the pictures' own
 *  fades are there, still a little at the clock's foot (`clock` tall), and none `below` it, so it never has an edge. */
export function clockShade(clock: number, below: number): string {
  const foot = Math.round((clock / (clock + below)) * 100);
  return `linear-gradient(to bottom, rgba(10,9,8,0.55) 0%, rgba(10,9,8,0.4) ${String(foot)}%, rgba(10,9,8,0) 100%)`;
}

/** Over a whole picture on its own colour (an exercise's, 62a): darker only at the very top, under the phone's clock,
 *  and running into the page's black at its foot; never over the person. */
export const wholePictureFade =
  "linear-gradient(to bottom, rgba(10,9,8,0.55) 0%, rgba(10,9,8,0) 12%, rgba(10,9,8,0) 94%, rgba(10,9,8,1) 100%)";
/** Over the camera question's picture (53m-i, Kd's drawing): darker under the phone's clock, clear over the body, and running
 *  into the page's black under the question's words. */
export const stillFade =
  "linear-gradient(to bottom, rgba(10,9,8,0.55) 0%, rgba(10,9,8,0) 18%, rgba(10,9,8,0) 80%, rgba(10,9,8,0.86) 92%, rgba(10,9,8,1) 100%)";
/** How much of a whole picture's height its fade takes from clear to the page's black: its last 6%. */
export const wholePictureBlackFoot = 0.06;
/** The same at the top of a workout (62b): darker and deeper at the top, where the workout's name, its time, Pause and End
 *  sit over the exercise's own grey. */
export const workoutPictureFade =
  "linear-gradient(to bottom, rgba(10,9,8,0.72) 0%, rgba(10,9,8,0.4) 16%, rgba(10,9,8,0) 27%, rgba(10,9,8,0) 95%, rgba(10,9,8,1) 100%)";
/** How much of a workout's picture its fade takes from clear to the page's black: its last 5%. */
export const workoutPictureBlackFoot = 0.05;

/** Under the Running page's START, over the page's foot: the page fading out as it scrolls under it. */
export const dockShade = "linear-gradient(to bottom, rgba(10,9,8,0) 0%, rgba(10,9,8,0.9) 30%, rgba(10,9,8,1) 100%)";

/** The same, kept off the picture's lower part, where its own light is the point (the Dashboard's fire). */
export const pictureFadeLight =
  "linear-gradient(to top, rgba(10,9,8,1) 0%, rgba(10,9,8,0.45) 7%, rgba(10,9,8,0) 13%, rgba(10,9,8,0) 72%, rgba(10,9,8,0.55) 100%)";

/** Behind a page's first words at a whole picture's foot, on its left only (31j, the Exercise Library): the rest of the
 *  picture's foot, where its figures and things are, stays clear. */
export const pictureShadeUnderWords = "radial-gradient(circle at 0% 100%, rgba(10,9,8,0.92) 0%, rgba(10,9,8,0.7) 28%, rgba(10,9,8,0) 62%)";

/** The Places tab's objects (44a, Kd's drawings): cream paper, the clipboard's board, gold metal, an envelope's front, the
 *  dark of a voucher and of the pass's head, the orange strip of the calendar, steel rings, a shelf. */
export const objects = {
  paper: `linear-gradient(170deg, ${colours.paperTop} 0%, ${colours.paperMiddle} 70%, ${colours.paperFoot} 100%)`,
  board: `linear-gradient(160deg, #4A3523 0%, ${colours.board} 55%, ${colours.boardDark} 100%)`,
  gold: `linear-gradient(135deg, #FFF3C4 0%, ${colours.goldFoil} 35%, #A8741A 60%, #F4CC58 100%)`,
  goldTongue: `linear-gradient(180deg, #A8741A, ${colours.goldFoil})`,
  envelope: "linear-gradient(180deg, #F3E3BD 0%, #E2CC9C 100%)",
  dark: "linear-gradient(135deg, #3A2C20 0%, #17120E 60%, #0B0A09 100%)",
  stripe: "linear-gradient(90deg, #FFD08A, #FF8A1F, #FFD08A)",
  strip: `linear-gradient(90deg, ${colours.orange}, ${colours.orangeLight})`,
  ring: "linear-gradient(90deg, #6B6B6B, #F2F2F2 45%, #8A8A8A 60%, #3A3A3A)",
  shelf: "linear-gradient(to bottom, #3A3129 0%, #1A1511 70%, #0E0B09 100%)",
  /** Behind the stickers on a shelf: the black their pictures stand on, coming in from the page's own before the tallest
   *  sticker's top, so no picture shows its square. */
  wall: `linear-gradient(to bottom, ${colours.page} 0%, ${colours.pictureBlack} 20%, ${colours.pictureBlack} 100%)`,
  /** The same behind one sticker on the page, going back to the page's own colour under it too. */
  wallBoth: `linear-gradient(to bottom, ${colours.page} 0%, ${colours.pictureBlack} 14%, ${colours.pictureBlack} 86%, ${colours.page} 100%)`,
  place: "linear-gradient(135deg, #24201B 0%, #131110 55%, #0D0C0B 100%)",
  letters: `linear-gradient(135deg, ${colours.orangeLight}, ${colours.orangeDeep})`,
  /** A membership's card (44b): well, due, overdue, over. */
  member: "linear-gradient(135deg, #2B241C 0%, #15120F 55%, #0D0C0B 100%)",
  memberDue: "linear-gradient(135deg, #3A2410 0%, #17110C 55%, #0D0C0B 100%)",
  memberOverdue: "linear-gradient(135deg, #3A1616 0%, #170F0F 55%, #0D0C0B 100%)",
  memberOver: "linear-gradient(135deg, #1C1B1A 0%, #111110 100%)",
  /** The saved card drawn as a bank card, and its chip. */
  bank: "linear-gradient(135deg, #3A3129 0%, #1A1613 60%, #0F0D0C 100%)",
  chip: "linear-gradient(135deg, #E9D29A, #A98A3F)",
  /** The light a thing for sale stands in on its own page. */
  spot: `radial-gradient(circle at 50% 42%, rgba(255,138,31,0.34) 0%, rgba(255,138,31,0) 62%)`,
  /** Behind the bag of a payment that went through: the black its picture stands on, into the box only past the picture's
   *  foot, so its square never shows. */
  bagWall: `linear-gradient(to bottom, ${colours.pictureBlack} 0%, ${colours.pictureBlack} 84%, ${colours.resultBox} 100%)`,
} as const;

/** How a finished challenge's result lies on its post (44d). */
export const resultGold = "linear-gradient(135deg, rgba(255,214,107,0.12), rgba(255,214,107,0.03))";

/** The things for sale (44b, Kd's drawing of 2026-12-23): each membership's card has a foil of its own, by its place in the
 *  list; the dark of the card, its gold, a punch card's paper, a day pass's gold, and what is printed on them. */
export const foils = [
  { deep: "#FF8A1F", light: "#FFD08A" },
  { deep: "#2FB3C4", light: "#B8F0FF" },
  { deep: "#8E4FD0", light: "#E0C6FF" },
  { deep: "#F2C14E", light: "#FFF3C4" },
  { deep: "#E2483B", light: "#FFB9A6" },
] as const;
export const shopObject = {
  cardTop: "#3A2C20",
  cardMiddle: "#17120E",
  cardFoot: "#0B0A09",
  goldLight: "#FFF3C4",
  gold: "#F2C14E",
  goldDeep: "#A8741A",
  clipEdge: "rgba(0,0,0,0.4)",
  clipShade: "rgba(0,0,0,0.22)",
  hole: "#0A0908",
  priceEdge: "rgba(0,0,0,0.5)",
  price: "#FFFFFF",
  name: "rgba(255,255,255,0.88)",
  punchTop: "#FFF8E6",
  punchMiddle: "#F1E0B8",
  punchFoot: "#D9C08C",
  punchRule: "rgba(90,50,5,0.35)",
  punchHole: "rgba(90,60,20,0.10)",
  punchHoleEdge: "#A8741A",
  punchInk: "#2A1608",
  ticketStops: ["#FFF7CF", "#F4CC58", "#B8821C", "#FFE28A", "#A26D14"],
  ticketEdge: "rgba(60,35,5,0.55)",
  ticketDashes: "rgba(70,40,5,0.6)",
  ticketInk: "#3A1F05",
} as const;

/** Over a page's picture whose words lie at its top and whose foot a card covers (the Gym tab, 44a, as drawn). */
export const pictureFadeUnderCard =
  "linear-gradient(to bottom, rgba(10,9,8,0.5) 0%, rgba(10,9,8,0) 34%, rgba(10,9,8,0.25) 55%, rgba(10,9,8,1) 100%)";

/** The glow of what is pressed, the ring round a box being typed in, and the lift of a box from the bottom. */
export const shadows = {
  /** A strip lifted off the picture under it (an exercise's facts, 63a). */
  lift: "0 12px 30px rgba(0,0,0,0.45)",
  button: "0 6px 22px rgba(255,138,31,0.38), inset 0 1px 0 rgba(255,255,255,0.22)",
  /** Round a row that opens something, while it glimmers (the Form box's, 65i-c). */
  rowGlow: "0 0 16px rgba(255,138,31,0.35)",
  /** A main button whose page asks for little glow: a workout's last screen (Kd, 64a-iii: "orange glowing too much"). */
  buttonSoft: "0 3px 10px rgba(255,138,31,0.18), inset 0 1px 0 rgba(255,255,255,0.22)",
  /** The raised main button (sign-in, 12e): its glow, a warm rim, the light along its top and a shade at its foot. */
  buttonRaised: "0 10px 28px rgba(255,138,31,0.45), 0 0 0 1px rgba(255,190,120,0.35), inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -2px 0 rgba(150,60,0,0.25)",
  /** Google's white button and the app's name lifted off the picture. */
  lightButton: "0 6px 18px rgba(0,0,0,0.35)",
  /** The sign-in box over the picture: its thin dark outline round the white edge, and its lift. */
  signInBox: `0 0 0 2px ${colours.signInOutline}, 0 14px 40px rgba(0,0,0,0.35)`,
  /** The black main button lifted off the orange box. */
  darkButton: "0 8px 20px rgba(0,0,0,0.35)",
  logo: "0 0 20px rgba(255,138,31,0.35)",
  fieldOn: "0 0 0 3px rgba(255,138,31,0.08)",
  chip: "0 4px 14px rgba(255,138,31,0.3)",
  /** A chart's best bar, and a lit day's dot (Progress, 35c-i). */
  barGlow: "0 0 0 6px rgba(255,138,31,0.16), 0 8px 22px rgba(255,138,31,0.35)",
  dotGlow: "0 0 8px rgba(255,138,31,0.75)",
  /** A day run on Your runs' calendar (37c-i): the footprint lit from under. */
  dayGlow: "0 0 16px 4px rgba(255,138,31,0.55)",
  sheet: "0 -12px 48px rgba(0,0,0,0.6)",
  /** The camera screen's reference clip, lifted off the camera's picture (53a). */
  cameraTile: "0 12px 30px rgba(0,0,0,0.45)",
  /** The Places tab's objects (44a): lying on the page, hanging off it, and a shelf's shade under it. */
  object: "0 14px 24px rgba(0,0,0,0.65)",
  slip: "0 8px 14px rgba(0,0,0,0.5)",
  badge: "0 24px 44px rgba(0,0,0,0.75)",
  shelf: "0 10px 18px rgba(0,0,0,0.7)",
  metal: "0 6px 10px rgba(0,0,0,0.6)",
  wax: "0 3px 6px rgba(0,0,0,0.5)",
  /** A run's round Start, Pause and Resume (37a): a halo, then the glow under it. */
  roundButton: "0 0 0 10px rgba(255,138,31,0.12), 0 0 0 22px rgba(255,138,31,0.05), 0 10px 38px rgba(255,138,31,0.55)",
} as const;

/** Progress's redrawn boxes (35c-i, Kd's drawing of 2026-11-04, "excellent job"): the records over
 *  the push-up drawing on dark glass, each sign in a chalk-white ring like the drawing's joint marks;
 *  the boxes from the bottom under their tab's drawing; the picked tile glowing as the tabs do. */
export const chalk = {
  ring: "rgba(255,253,248,0.85)",
  ringInside: "rgba(10,9,8,0.72)",
  glass: "rgba(16,15,13,0.62)",
  glassLine: "rgba(255,255,255,0.12)",
  bestLine: "rgba(255,138,31,0.45)",
} as const;
export const chalkShadows = {
  ring: "0 0 0 4px rgba(255,138,31,0.10), 0 0 16px rgba(255,138,31,0.35)",
  best: "0 0 24px rgba(255,138,31,0.18)",
  picked: "0 8px 26px rgba(255,138,31,0.5)",
  trained: "0 0 16px rgba(255,138,31,0.18)",
} as const;
/** Over the records' drawing on the right: the box's colour on its left, as the Trends boxes, a
 *  little clearer on the right; and darker at its foot, under the numbers. */
export const recordsArtShade =
  "linear-gradient(90deg, rgba(18,17,16,0.98) 0%, rgba(18,17,16,0.85) 30%, rgba(18,17,16,0.4) 65%, rgba(18,17,16,0.12) 100%)";
export const recordsFootShade = "linear-gradient(to bottom, rgba(18,17,16,0) 40%, rgba(18,17,16,0.45) 100%)";
/** The best record's glass: warm on its left. */
export const bestRecordGradient = "linear-gradient(100deg, rgba(64,36,12,0.78), rgba(16,15,13,0.62))";
/** A box from the bottom's drawing, fading into the box under its title. */
export const sheetBandShade =
  "linear-gradient(to top, rgba(18,17,16,1) 0%, rgba(18,17,16,0.6) 40%, rgba(18,17,16,0.1) 80%, rgba(18,17,16,0.35) 100%)";

export const sizes = {
  /** A page's edge, and the gap between its boxes. */
  edge: 16,
  gap: 14,
  boxRadius: 18,
  /** A main button; nothing pressed is under `press`. `round`: a button's ends are full half-circles. */
  button: 48,
  press: 44,
  round: 999,
  tabBar: 68,
} as const;

/** Achievements (35c-iii, Kd's drawing of 2026-11-05): the medals' metals for the leaderboard's top three and its
 *  lanes, the laurel's gold and empty leaves, the dark shelf the medals stand on, and a stone for every other place. */
export const medal = {
  gold: "#F2C14E",
  goldLight: "#FFF3C4",
  goldDeep: "#A8741A",
  silver: "#DFE4EA",
  silverLight: "#FFFFFF",
  silverDeep: "#7D858E",
  bronze: "#D98E55",
  bronzeLight: "#FFE2C6",
  bronzeDeep: "#7A4321",
  bronzeFill: "rgba(205,127,50,0.16)",
  silverFill: "rgba(192,192,192,0.14)",
  /** Initials on a metal disc. */
  onMetal: "#2A1A08",
  leafEmpty: "rgba(255,255,255,0.04)",
  leafLine: "rgba(255,255,255,0.28)",
  leafLitLine: "rgba(255,230,160,0.9)",
  leafVein: "rgba(120,70,10,0.7)",
  leafVeinEmpty: "rgba(255,255,255,0.15)",
  stem: "rgba(255,255,255,0.22)",
  stone: "#2C2621",
  stoneText: "rgba(255,235,210,0.8)",
  laneTrack: "rgba(255,255,255,0.07)",
  laneLine: "rgba(255,220,170,0.06)",
  laneOther: "rgba(255,220,170,0.75)",
  heading: "rgba(255,190,120,0.9)",
  wreathInside: "#120D08",
  wreathRing: "rgba(242,193,78,0.5)",
  leafEdge: "rgba(90,50,5,0.5)",
  levelWord: "#E8C98A",
  keyEmpty: "rgba(255,255,255,0.14)",
} as const;
/** A badge's stage in words, in its metal's colour (45b): platinum the ice blue of its medal. */
export const stageColours = { bronze: "#E8A878", silver: "#DFE4EA", gold: "#F2C14E", platinum: "#6FD0FF" } as const;
export const medalShades = {
  shelf: "linear-gradient(to bottom, #3a3129 0%, #1a1511 70%, #0e0b09 100%)",
  heading: "linear-gradient(90deg, rgba(255,190,120,0.35), rgba(255,190,120,0))",
  gold: "linear-gradient(135deg, #FFF3C4 0%, #F2C14E 55%, #A8741A 100%)",
  silver: "linear-gradient(135deg, #FFFFFF 0%, #D5DBE1 55%, #7D858E 100%)",
  bronze: "linear-gradient(135deg, #FFE2C6 0%, #D48A52 55%, #7A4321 100%)",
  stone: "linear-gradient(135deg, #3a332c 0%, #1d1915 100%)",
  mine: "linear-gradient(90deg, rgba(255,138,31,0.18), rgba(255,138,31,0.04))",
  /** Over a painting on the right of a box: the box's colour under the words on its left. */
  paint: "linear-gradient(90deg, rgba(14,12,10,0.92) 0%, rgba(14,12,10,0.6) 48%, rgba(14,12,10,0.05) 100%)",
  shelfShadow: "0 10px 18px rgba(0,0,0,0.7)",
  mineEdge: "inset 3px 0 0 #FF8A1F",
} as const;

/** The boards of the Places tab (44c, Kd's drawings of 2026-12-23): the podium's stone steps in each place's metal and the
 *  light behind it, the foot that keeps the member's own place, and the light a challenge's medal hangs in. */
export const boardLook = {
  stepBase: "#171411",
  stepGold: "linear-gradient(180deg, rgba(242,193,78,0.42) 0%, rgba(242,193,78,0.06) 100%)",
  stepSilver: "linear-gradient(180deg, rgba(223,228,234,0.30) 0%, rgba(223,228,234,0.04) 100%)",
  stepBronze: "linear-gradient(180deg, rgba(224,160,112,0.34) 0%, rgba(224,160,112,0.05) 100%)",
  stepMine: "linear-gradient(180deg, rgba(255,138,31,0.55) 0%, rgba(255,138,31,0.08) 100%)",
  stepEmpty: "linear-gradient(180deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.02) 100%)",
  stepLip: "inset 0 1px 0 rgba(255,255,255,0.35)",
  light: "radial-gradient(closest-side, rgba(255,138,31,0.26), rgba(255,138,31,0))",
  floor: "linear-gradient(90deg, rgba(255,220,170,0), rgba(255,220,170,0.45) 20%, rgba(255,220,170,0.45) 80%, rgba(255,220,170,0))",
  emptySeat: "rgba(255,255,255,0.28)",
  goldGlow: "0 0 22px rgba(242,193,78,0.45)",
  mineGlow: "0 0 18px rgba(255,138,31,0.55)",
  bronzeNumber: "#E0A070",
  foot: "#1B1814",
  footEdge: "rgba(255,138,31,0.45)",
  /** A day's flame: one that counted is orange; none, and a week nobody was checked in. */
  flameNone: "rgba(255,255,255,0.18)",
  flameSkipped: "rgba(255,255,255,0.10)",
  sceneLit: "radial-gradient(circle at 50% 128px, rgba(255,138,31,0.30) 0px, rgba(255,138,31,0) 210px)",
  sceneGold: "radial-gradient(circle at 50% 128px, rgba(242,193,78,0.38) 0px, rgba(242,193,78,0) 220px)",
  sceneGrey: "radial-gradient(circle at 50% 128px, rgba(255,255,255,0.09) 0px, rgba(255,255,255,0) 210px)",
  sceneLitEdge: "rgba(255,138,31,0.32)",
  sceneGoldEdge: "rgba(242,193,78,0.6)",
  goldEdge: "rgba(242,193,78,0.45)",
  goldBox: "linear-gradient(180deg, rgba(242,193,78,0.14), rgba(242,193,78,0.02))",
  prize: "linear-gradient(90deg, rgba(242,193,78,0.16), rgba(242,193,78,0.03))",
  ribbon: `linear-gradient(90deg, ${colours.strapDeep} 0%, ${colours.orange} 28%, ${colours.strapLight} 50%, ${colours.orange} 72%, ${colours.strapDeep} 100%)`,
  ribbonGrey: `linear-gradient(90deg, ${colours.strapGreyDeep} 0%, ${colours.strapGrey} 28%, ${colours.strapGreyLight} 50%, ${colours.strapGrey} 72%, ${colours.strapGreyDeep} 100%)`,
  leafEmpty: "rgba(255,255,255,0.05)",
  leafEmptyLine: "rgba(255,255,255,0.30)",
  /** The date on an event's poster, dark enough to read over any picture. */
  posterDate: "rgba(10,9,8,0.84)",
  posterDateLine: "rgba(255,255,255,0.14)",
  timeLine: "rgba(255,138,31,0.55)",
} as const;

/** The map under a run (37b-i, Kd's drawings of 2026-11-06): a light full map from sunrise to sunset
 *  (drawing C, as OpenStreetMap's own daytime maps colour land, parks, water and streets), a mid grey
 *  after it (drawing B). Each names the map's own parts; the run's trail has its own colours below. */
export const mapColours = {
  light: {
    land: "#F8F4F0",
    residential: "rgba(234,222,208,0.45)",
    park: "#D8E8C8",
    wood: "#BEDDA6",
    sand: "#F7EFC3",
    water: "#9EBDFF",
    waterLine: "#A0C8F0",
    building: "#DFDAD4",
    minor: "#FFFFFF",
    minorEdge: "#CFCDCA",
    major: "#FFEEAA",
    majorEdge: "#E9AC77",
    motorway: "#FFCC88",
    path: "#FFFFFF",
    pathEdge: "#D6D0C8",
    rail: "#BBBBBB",
    name: "#5F5F5F",
    place: "#333333",
    waterName: "#495E91",
    landmark: "#5F5F5F",
    transit: "#2E5A80",
    halo: "#FFFFFF",
  },
  dark: {
    land: "#4B4742",
    residential: "rgba(0,0,0,0)",
    park: "#3B4C37",
    wood: "#384935",
    sand: "#5A5240",
    water: "#294856",
    waterLine: "#3A6072",
    building: "#57524C",
    minor: "#6F685E",
    minorEdge: "#5A544D",
    major: "#918574",
    majorEdge: "#6F6658",
    motorway: "#A69680",
    path: "#746C61",
    pathEdge: "#5A544D",
    rail: "#6A645C",
    name: "rgba(255,255,255,0.86)",
    place: "rgba(255,255,255,0.9)",
    waterName: "#A9C3CF",
    landmark: "rgba(255,255,255,0.82)",
    transit: "#A9C3CF",
    halo: "#4B4742",
  },
} as const;

/** A run's trail over the map: by day gold with a dark edge (a white line is lost on a light map), at
 *  night the white-gold glowing trail of 37a. `from`, `mid` and `to` colour it from start to front. */
export const trailColours = {
  light: {
    glow: "#FFB020",
    edge: "#2B1D0E",
    from: "#D98E04",
    mid: "#F5B321",
    to: "#FFD66B",
    shine: "#FFF6D6",
    stone: "#1A130B",
    stoneRing: "#FFD66B",
    stoneWord: "#FFD66B",
    start: "#22c55e",
    finish: "#1A130B",
    endRing: "#FFFFFF",
    beam: "#FF9F1A",
    front: "#FFF6D6",
    credit: "rgba(255,255,255,0.8)",
    creditWord: "#333333",
  },
  dark: {
    glow: "#FFD66B",
    edge: "rgba(10,9,8,0.55)",
    from: "rgba(255,214,107,0.7)",
    mid: "#FFF6D6",
    to: "#FFFFFF",
    shine: "rgba(255,255,255,0)",
    stone: "#0A0908",
    stoneRing: "#FFF6D6",
    stoneWord: "#FFF6D6",
    start: "#FFD66B",
    finish: "#FFFFFF",
    endRing: "#0A0908",
    beam: "#FFFFFF",
    front: "#FFFFFF",
    credit: "rgba(10,9,8,0.6)",
    creditWord: "rgba(255,255,255,0.75)",
  },
} as const;

/** A running record (37c-ii, Kd's "yes" to the drawing): the gold New record box on a run's summary,
 *  glowing from its medal; the gold "Your record" tag. */
export const recordLook = {
  box: "#14110C",
  line: "rgba(255,214,107,0.35)",
  shade: "linear-gradient(90deg, rgba(255,214,107,0.22) 0%, rgba(255,138,31,0.06) 55%, rgba(20,17,12,0) 100%)",
  glow: "0 0 28px rgba(255,180,60,0.16)",
  word: "#FFD66B",
  tag: "#FFD66B",
  onTag: "#1A1206",
} as const;
