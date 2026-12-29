// The member web's own pictures, made small (spec Part 6 §16.3a): 900 pixels on the
// long side, WebP. Made by docs/design/phone/compact.py; never the web's full-size files.
// `cave` is Kd's "prehistoric-cave-brightened" (2026-10-28), its fire made to glow: a person's page in a gym.
// The tops shown whole on every phone (31j, 2026-12-05): `greenwarrior` is Kd's "Translucent Green Anatomical Figures" for the Dashboard (43a,
// 2026-12-21), `fitnessflow` his "Connected Fitness Flow Diagram" for Settings, `elder` his "Completing the Elder's Balanced
// Dumbbell" for the Exercise Library, and `laurel` his "Laurel-Crowned Woman in Classical Style" for Achievements, lifted off
// her white as the goddess was (docs/design/phone/whole_tops.py). `setting` is no page's top since then; it stays for the
// design drawing of Me (docs/design/phone/pages/Me.src.html), which the test ties to the shipped files.
// `motivation` is Kd's "Glowing spear ring and lone warrior" (2026-10-28), darkened for the clock.
// `goals` and `goalsbox` are Kd's own drawing (2026-10-27), made dark by reviews/pics31b.py.
// `signin` is Kd's "Neon Fitness Crew Sticker Poster" (12e, 2026-11-08), made tall for a phone by ChatGPT; its plain
// orange under the people lengthened, so the sign-in box covers none of them.
// Progress's chalk drawings are Kd's posters (35c-i, 2026-11-04), cut without their words or made-up
// numbers, the ink ones made negative: `runner`, `pushup`, `etch`, `rope`, `steps`, `balance`, `anatomy`, `plank`.
// `setup` is the browser's setup picture (its Vitruvian figure), its lines drawn light and glowing for the dark page.
// Setup (43b, Kd 2026-12-20): `setupabout`, `setupweek` and `setuphealth` are his paintings for About you, Your week and
// Health.
// Achievements (35c-iii, 2026-11-05): `goddess` is Kd's "Greek Goddess Flexing in Classical Attire", cut from its white;
// `greekyoga`, `vikingbell` and `egyptpush` are his painted posters, cut without their carved words.
// Running (37a, 2026-11-05): `track` is Kd's "Silhouette Sprint and Long Shadow"; `greekrun` his "Ivory Greek
// chiton running poster", cut above its carved words and its numbers; `greeknight` the same painting at nightfall (63h, Kd,
// 2026-12-29), the same size, for a run begun in the evening or at night.
// The Gym tab's boxes (43e, 2026-12-21): `gyminbox` to `gymupdates` are Kd's eight stickers on black, one for each thing a
// place offers, cut to the sticker and shrunk.
// The pages inside the Gym tab (43f-ii, 2026-12-21): `topinbox` to `topupdates` are the same stickers, made bigger for the
// black band at the top of each page; `gymbuy`, `gymwaiver`, `topbuy` and `topwaiver` are Kd's two stickers for Buy and
// Waiver ("Fitness Membership Gift Bag", "Verified Document Signing"), for their boxes and their pages' band.
// Invite a friend (20a, 2026-11-06): `highfive` is Kd's poster "High five across the bridge", cut above its words and
// logo, its sky made the page's black and its people warm black-and-white (Kd: "too much red … match my theme").
// Your runs (37c-i, 2026-11-07): `runners` is his "Runners in timeless monochrome", cut to its two runners.
// Food (32c-i, 2026-11-14): `foodfloat` is Kd's "Floating bowl ingredient scan" cut from its background and turned
// to face left; the meal pictures and the plate's chicken, quinoa and avocado are cut from his bright food posters,
// without their words or numbers.
// The Dashboard's Today (43h, 2026-12-24): `stepsshoe` is the shoe alone, cut from `steps`; `hourstrained` and `caloriesburned`
// lost the empty room round them, so each stands as tall as its row.
import { colours } from "./colours";
import anatomy from "../../assets/pictures/anatomy.webp";
import balance from "../../assets/pictures/balance.webp";
import benchpress from "../../assets/pictures/benchpress.webp";
import bicepcurls from "../../assets/pictures/bicepcurls.webp";
import caloriesburned from "../../assets/pictures/caloriesburned.webp";
import cave from "../../assets/pictures/cave.webp";
import chairsquat from "../../assets/pictures/chairsquat.webp";
import currentlevel from "../../assets/pictures/currentlevel.webp";
import cyclingcrunch from "../../assets/pictures/cyclingcrunch.webp";
import dailymotivation from "../../assets/pictures/dailymotivation.webp";
import egyptpush from "../../assets/pictures/egyptpush.webp";
import elder from "../../assets/pictures/elder.webp";
import etch from "../../assets/pictures/etch.webp";
import exhero from "../../assets/pictures/exhero.webp";
import experiencepoints from "../../assets/pictures/experiencepoints.webp";
import fitnessflow from "../../assets/pictures/fitnessflow.webp";
import food from "../../assets/pictures/food.webp";
import foodbg from "../../assets/pictures/foodbg.webp";
import foodbowl from "../../assets/pictures/foodbowl.webp";
import foodfloat from "../../assets/pictures/foodfloat.webp";
import goals from "../../assets/pictures/goals.webp";
import goalsbox from "../../assets/pictures/goalsbox.webp";
import goddess from "../../assets/pictures/goddess.webp";
import greeknight from "../../assets/pictures/greeknight.webp";
import greekrun from "../../assets/pictures/greekrun.webp";
import greekyoga from "../../assets/pictures/greekyoga.webp";
import greenwarrior from "../../assets/pictures/greenwarrior.webp";
import gymbuy from "../../assets/pictures/gymbuy.webp";
import gymchallenges from "../../assets/pictures/gymchallenges.webp";
import gymclasses from "../../assets/pictures/gymclasses.webp";
import gymevents from "../../assets/pictures/gymevents.webp";
import gyminbox from "../../assets/pictures/gyminbox.webp";
import gymleaderboard from "../../assets/pictures/gymleaderboard.webp";
import gymmembership from "../../assets/pictures/gymmembership.webp";
import gympt from "../../assets/pictures/gympt.webp";
import gymupdates from "../../assets/pictures/gymupdates.webp";
import gymwaiver from "../../assets/pictures/gymwaiver.webp";
import hero from "../../assets/pictures/hero.webp";
import highfive from "../../assets/pictures/highfive.webp";
import hourstrained from "../../assets/pictures/hourstrained.webp";
import jumpsquat from "../../assets/pictures/jumpsquat.webp";
import latestbadges from "../../assets/pictures/latestbadges.webp";
import laurel from "../../assets/pictures/laurel.webp";
import mealbreakfast from "../../assets/pictures/mealbreakfast.webp";
import mealdinner from "../../assets/pictures/mealdinner.webp";
import meallunch from "../../assets/pictures/meallunch.webp";
import mealsnack from "../../assets/pictures/mealsnack.webp";
import monalisa from "../../assets/pictures/monalisa.webp";
import motivation from "../../assets/pictures/motivation.webp";
import plank from "../../assets/pictures/plank.webp";
import progress from "../../assets/pictures/progress.webp";
import pushup from "../../assets/pictures/pushup.webp";
import rank from "../../assets/pictures/rank.webp";
import ready from "../../assets/pictures/ready.webp";
import recentworkout from "../../assets/pictures/recentworkout.webp";
import recommended from "../../assets/pictures/recommended.webp";
import rope from "../../assets/pictures/rope.webp";
import ropping from "../../assets/pictures/ropping.webp";
import runner from "../../assets/pictures/runner.webp";
import runners from "../../assets/pictures/runners.webp";
import running from "../../assets/pictures/running.webp";
import setting from "../../assets/pictures/setting.webp";
import setup from "../../assets/pictures/setup.webp";
import setupabout from "../../assets/pictures/setupabout.webp";
import setuphealth from "../../assets/pictures/setuphealth.webp";
import setupweek from "../../assets/pictures/setupweek.webp";
import signin from "../../assets/pictures/signin.webp";
import squat from "../../assets/pictures/squat.webp";
import steps from "../../assets/pictures/steps.webp";
import stepsshoe from "../../assets/pictures/stepsshoe.webp";
import texcarbs from "../../assets/pictures/texcarbs.webp";
import texfat from "../../assets/pictures/texfat.webp";
import texprotein from "../../assets/pictures/texprotein.webp";
import thisweek from "../../assets/pictures/thisweek.webp";
import totalworkout from "../../assets/pictures/totalworkout.webp";
import topbuy from "../../assets/pictures/topbuy.webp";
import topclasses from "../../assets/pictures/topclasses.webp";
import topevents from "../../assets/pictures/topevents.webp";
import topinbox from "../../assets/pictures/topinbox.webp";
import topmembership from "../../assets/pictures/topmembership.webp";
import toppt from "../../assets/pictures/toppt.webp";
import topupdates from "../../assets/pictures/topupdates.webp";
import topwaiver from "../../assets/pictures/topwaiver.webp";
import track from "../../assets/pictures/track.webp";
import vikingbell from "../../assets/pictures/vikingbell.webp";
import weeklychallenges from "../../assets/pictures/weeklychallenges.webp";
import weight from "../../assets/pictures/weight.webp";
import yoga from "../../assets/pictures/yoga.webp";
import yoga1 from "../../assets/pictures/yoga1.webp";

export const pictures = {
  anatomy,
  balance,
  benchpress,
  bicepcurls,
  caloriesburned,
  cave,
  chairsquat,
  currentlevel,
  cyclingcrunch,
  dailymotivation,
  egyptpush,
  elder,
  etch,
  exhero,
  experiencepoints,
  fitnessflow,
  food,
  foodbg,
  foodbowl,
  foodfloat,
  goals,
  goalsbox,
  goddess,
  greeknight,
  greekrun,
  greekyoga,
  greenwarrior,
  gymbuy,
  gymchallenges,
  gymclasses,
  gymevents,
  gyminbox,
  gymleaderboard,
  gymmembership,
  gympt,
  gymupdates,
  gymwaiver,
  hero,
  highfive,
  hourstrained,
  jumpsquat,
  latestbadges,
  laurel,
  mealbreakfast,
  mealdinner,
  meallunch,
  mealsnack,
  monalisa,
  motivation,
  plank,
  progress,
  pushup,
  rank,
  ready,
  recentworkout,
  recommended,
  rope,
  ropping,
  runner,
  runners,
  running,
  setting,
  setup,
  setupabout,
  setuphealth,
  setupweek,
  signin,
  squat,
  steps,
  stepsshoe,
  texcarbs,
  texfat,
  texprotein,
  thisweek,
  topbuy,
  topclasses,
  topevents,
  topinbox,
  topmembership,
  toppt,
  topupdates,
  topwaiver,
  totalworkout,
  track,
  vikingbell,
  weeklychallenges,
  weight,
  yoga,
  yoga1,
} as const;

export type PictureName = keyof typeof pictures;

/** A page's own top picture shown whole on every phone, never cut (31j; Kd, 2026-12-05: "the pictures should not be cut
 *  and should come fully"): its shape, and the colour round it where the phone is wider or shorter than the picture. A
 *  picture whose edges are not one colour has the page's black round it. */
export const wholeTops = {
  greenwarrior: { width: 900, height: 600, ground: colours.creamGround },
  fitnessflow: { width: 600, height: 900, ground: colours.paperGround },
  // A painting to its edges: on a screen much wider than it, it stands whole at the band's right, the page's colour running
  // into it from the left (21h-iii-a), never two bare strips of ground beside it.
  elder: { width: 900, height: 600, ground: colours.page, atRight: true },
  // Setup's three paintings (43b, Kd 2026-12-20), shown whole on top of their screens.
  setupabout: { width: 900, height: 600, ground: colours.page, atRight: true },
  setupweek: { width: 900, height: 600, ground: colours.page, atRight: true },
  setuphealth: { width: 900, height: 600, ground: colours.page, atRight: true },
} as const;

export type WholeTopName = keyof typeof wholeTops;

/** Where a page's own sticker (the Gym tab's inside pages, 43f-ii) stands in its square picture, measured on the files (44a):
 *  its width, its height and how far its right side and its foot are from the picture's, each a share of the picture's side.
 *  A sticker is stood on the shelf by its own foot, never by its picture's empty edge. */
export const stickerStands: Partial<Record<PictureName, { width: number; height: number; right: number; foot: number }>> = {
  topbuy: { width: 406 / 480, height: 409 / 480, right: 37 / 480, foot: 34 / 480 },
  topclasses: { width: 474 / 480, height: 266 / 480, right: 3 / 480, foot: 96 / 480 },
  topevents: { width: 335 / 480, height: 315 / 480, right: 18 / 480, foot: 84 / 480 },
  topinbox: { width: 289 / 480, height: 275 / 480, right: 22 / 480, foot: 110 / 480 },
  topmembership: { width: 353 / 480, height: 376 / 480, right: 67 / 480, foot: 55 / 480 },
  toppt: { width: 410 / 480, height: 430 / 480, right: 38 / 480, foot: 19 / 480 },
  topupdates: { width: 301 / 480, height: 271 / 480, right: 18 / 480, foot: 104 / 480 },
  topwaiver: { width: 376 / 480, height: 414 / 480, right: 54 / 480, foot: 44 / 480 },
};
