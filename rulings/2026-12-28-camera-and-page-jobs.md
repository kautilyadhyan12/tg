# Rulings · 2026-12-28 · Camera jobs and page jobs (exercise folder 1)

What was done: `handoff/2026-12-28-camera-and-page-jobs.md`.

## How work is done

- 2026-12-28 · **An exercise job is a camera job or a page job, never both** (CLAUDE.md §2.1 and §4 "Exercises"; spec Part 2 §12.4).
  Kd, of the two exercise jobs open that night: *"a full phone build is done going through each thing ... this is going on for each
  exercise jobs"*, and *"we have about 400 more exercise to add this way it will take 10 thousand year"*. Told the split, that it
  takes about an hour off a job of five and does not shorten the camera's work, and that a new exercise reaches the app some days
  later: *"yes"*, then *"go"*. A camera job is the camera's work, the phone's own reading of the videos, the voice, the form score
  and the report's words, and a short look on the phone that each new exercise's camera screen opens. A page job is the Library
  page, the pictures and the clip, with the walk on the phone, for the exercises that wait.
- 2026-12-28 · **It replaces "each camera job adds its own exercises' Library pages"** (`2026-12-24-65c.md`), and, for a camera
  file with no page, the red check of `2026-12-27-exercise-list.md`: such a file is red unless a camera job named it as waiting.
  The list of that day stays whole; each part now says which job makes it.
- 2026-12-28 · **When a page job is done, and for how many exercises, is Kd's to say.** Of "never more than 15 exercises waiting
  for a page": *"i will decide about this"*. No number is written. Every exercise job's plan and its last message say how many
  wait, by name.
- 2026-12-28 · **The voice is the camera job's.** Asked *"should camera work do vioce or it should be done later ?"* and told that
  it took about 4 minutes of each open job, needs no phone, and that a correction's sentence is part of the camera's work.
- 2026-12-28 · **The form score, its range, stability and tempo, and the report's words are the camera job's**; only looking at the
  report's tags on the exercise's picture is the page job's. Asked *"score , stabbility tempo etc thing for post workout nalysis
  what happens to those ?"*.
- 2026-12-28 · **No terminal has to be reminded.** Kd: *"i had instances of model forgeting thngs me having to remind"*. The rule
  is in the rulebook, in the list every exercise plan shows, in each exercise folder's note, and GitHub's check holds the waiting
  list to the disk.
- 2026-12-28 · **54t-iii and 54n-iii, open that night, finish as they are**, with their own pages.

## The terminal's own, Kd's to overrule

- The waiting list, and the free exercise of a movement a camera job brings, are in `apps/mobile/test/waitingForPage.ts`. Nothing in
  the app reads them: a member cannot reach an exercise with no page as it is.
- A page job is done in whichever exercise folder Kd asks, for either folder's exercises, as 65c to 65g were.
- A page job makes a movement's free exercise's page with or before that movement's others (`cameraStarters.test.ts` held it already).
- A hold, which has no camera file, is named as waiting by the `key` of its line in `CAMERA_EXERCISES` (round one, L2).
- Four lines were in Try the camera alone before this rule, with no camera file and no page: the plain lunge, sit-up and hip thrust,
  whose Library exercises have camera files of their own, and the L-sit. The check does not count them as waiting; whether the L-sit
  gets a page is 54q-ii's and Kd's.
