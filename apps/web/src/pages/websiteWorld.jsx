import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLive } from './websiteDrawn';
import { lookOf, pageColours } from './gymPageLooks';
import { hearsMouse, MotionProvider, useGoingPast, useMoves } from './websiteMotion';
import { onRing } from './websiteRing';
import { besidePicture } from './websiteStagePaint';
import { StageClose, StageFirst } from './websiteStage';
import { useWorld, World, worldDesk } from './websiteWorldDesk';
import { WorldStill } from './websiteWorldStill';

// WHAT SHOWROOM AND DRIVE SHARE (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as Kd passed them in the demo of 2026-12-25: a 3D
// place of the business's own kind, with its name over the door, its colour, and its photos hanging in it. The page comes with a still picture of
// it; once the page moves the place itself is drawn over that, and wherever it cannot be, the still picture stays.

/** Round the whole page. `style`: `signs` and `stills`, where the name goes and where the still pictures were seen from, and `code()`, which fetches
 *  what the place does: only a page that moves is sent it, or the code that draws it; `wheel`: the business's own photos, which hang where a kind's own
 *  pictures do otherwise. */
export function WorldAround({ style, art, page, wheel, stops, children }) {
  const { on, frame, rest } = useMoves();
  const [desk] = useState(worldDesk);
  /** The world that is running, once it is drawn. */
  const [run, setRun] = useState(null);
  const { look, colour } = lookOf(page);
  const colours = pageColours(look, colour);
  const slots = onRing(wheel.photos, art.photos);
  // A phone hangs a smaller copy of our own pictures.
  const small = typeof window !== 'undefined' && window.innerWidth < 760;
  const photos = slots.map(({ photo, art: ours }, i) => {
    const own = ours ?? art.photos[i % art.photos.length];
    const instead = small ? own.phone : own.src;
    return { src: photo?.src ?? instead, instead };
  });
  /** What the running world was made of: any of it changed, it is made again (Your website). */
  const made = JSON.stringify({ world: art.world, name: page.name, page: colours['--pg-bg'], own: colours['--pg-fill'], ink: colours['--pg-on-fill'], photos });
  useEffect(() => {
    desk.keep(stops.map((stop) => stop.key), slots.map(({ photo }) => photo ?? null));
  });
  useEffect(() => {
    if (!on) return undefined;
    const is = JSON.parse(made);
    let stop = () => {};
    let going = true;
    Promise.all([import('./websiteWorldRun'), style.code()])
      .then(([{ runWorld }, makes]) => {
        if (!going) return;
        stop = runWorld(desk, {
          files: { world: art.world, light: art.light },
          photos: is.photos,
          name: is.name,
          colours: { page: is.page, own: is.own, on: is.ink },
          makes,
          isWide: besidePicture,
          ready: () => setRun(desk.run),
          frame,
          failed: rest,
        });
      })
      .catch(() => {
        if (going) rest();
      });
    return () => {
      going = false;
      stop();
      setRun(null);
    };
  }, [on, made, desk, art, style, frame, rest]);
  // The world tells how long its own frames take; the words' alone say nothing of it.
  const moves = useMemo(() => ({ on, frame: () => {}, rest }), [on, rest]);
  const shared = useMemo(() => ({ desk, run, style }), [desk, run, style]);
  return (
    <World.Provider value={shared}>
      <MotionProvider value={moves}>{children}</MotionProvider>
    </World.Provider>
  );
}

/** One of the place's boxes: its still picture, and the place itself over it once it is drawn. */
export function WorldBox({ name, art, page }) {
  const { desk, style } = useWorld();
  const box = useMemo(() => desk.box(name), [desk, name]);
  return (
    <div className="pg-world">
      <WorldStill shot={art.stills[name]} of={name} at={style.stills[name]} signs={style.signs} name={page.name} />
      <div ref={box} className="pg-fill" />
    </div>
  );
}

const oneAtMost = (v) => Math.min(1, Math.max(-1, v));
/** A press that moves no further than this, in points, is a press. */
const A_PRESS = 6;
/** How far a finger drawn all the way across turns the head: against the way it goes, as if the place were pulled along. */
const DRAWN = -1.1;

/** Looking round by the mouse or a finger, and a press on one of the business's photos (`open`). `driving`: the pointer drives instead. */
function useLookingRound(at, open, driving) {
  const { desk, run } = useWorld();
  const opens = useRef(open);
  useEffect(() => {
    opens.current = open;
  });
  useEffect(() => {
    const pin = at.current;
    if (run === null || driving || pin === null) return undefined;
    const heard = hearsMouse(pin);
    const covered = heard !== pin;
    let press = null;
    const look = (x, y) => desk.look(oneAtMost(x), oneAtMost(y));
    const photoUnder = (e) => {
      const place = covered || e.target.closest('a, button') !== null ? null : run.photoAt(e.clientX, e.clientY);
      return place === null ? null : desk.photos[place];
    };
    const moved = (e) => {
      if (press !== null) press.far = Math.max(press.far, Math.hypot(e.clientX - press.x, e.clientY - press.y));
      const { left, top, width, height } = pin.getBoundingClientRect();
      if (e.pointerType === 'mouse') {
        look(((e.clientX - left) / width) * 2 - 1, 1 - ((e.clientY - top) / height) * 2);
        pin.style.cursor = photoUnder(e) === null ? '' : 'pointer';
      } else if (press !== null && e.isPrimary) look(((e.clientX - press.x) / width) * DRAWN, 0);
    };
    const down = (e) => {
      press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, far: 0 } : null;
    };
    const up = (e) => {
      const photo = press !== null && press.far < A_PRESS ? photoUnder(e) : null;
      press = null;
      if (e.pointerType !== 'mouse') look(0, 0);
      if (photo !== null) opens.current(photo);
    };
    const away = (e) => {
      if (e.pointerType === 'mouse') look(0, 0);
    };
    const cancelled = () => {
      press = null;
      look(0, 0);
    };
    heard.addEventListener('pointermove', moved);
    heard.addEventListener('pointerdown', down);
    heard.addEventListener('pointerleave', away);
    heard.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancelled);
    return () => {
      heard.removeEventListener('pointermove', moved);
      heard.removeEventListener('pointerdown', down);
      heard.removeEventListener('pointerleave', away);
      heard.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancelled);
      pin.style.cursor = '';
      look(0, 0);
    };
  }, [at, run, driving, desk]);
}

/** The first screen. `longer`, `says` and `aside`: `StageFirst`'s; `driving`: the visitor drives; `stage`: the ref its held screen is given to. */
export function WorldFirst({ art, page, wheel, longer, says, aside = null, driving = false, stage, ...first }) {
  const { desk } = useWorld();
  const { on } = useMoves();
  const live = useLive();
  const paint = useCallback((_box, p) => desk.tell('first', p ?? 0), [desk]);
  useLookingRound(stage, wheel.open, driving);
  const see = wheel.photos.length === 0 ? null : () => wheel.open(wheel.photos[0]);
  return (
    <StageFirst
      {...first}
      page={page}
      paint={paint}
      longer={longer}
      says={says}
      pin={stage}
      more={
        see !== null && on ? (
          <button type="button" className="pg-btn pg-btn-2 pg-keys" onClick={see}>
            See our photos
          </button>
        ) : null
      }
      aside={
        // On a page that stands still nothing in the picture can be pressed: their photos open from here.
        see !== null && live && !on ? (
          <button type="button" className="pg-btn pg-btn-2 pg-aside" onClick={see}>
            See our photos
          </button>
        ) : (
          aside
        )
      }
    >
      <WorldBox name="first" art={art} page={page} />
    </StageFirst>
  );
}

/** Between the parts: the place, going past. */
export function WorldBand({ art, page }) {
  const { desk } = useWorld();
  const band = useRef(null);
  const live = useLive();
  const paint = useCallback((_el, sp) => desk.tell('band', sp ?? 0.5), [desk]);
  useGoingPast(band, paint);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="world-band">
      {live ? <WorldBox name="band" art={art} page={page} /> : null}
    </div>
  );
}

export function WorldClose({ art, page, memberships }) {
  const { desk } = useWorld();
  const pic = useRef(null);
  const live = useLive();
  const paint = useCallback((_el, sp) => desk.tell('close', sp ?? 0.5), [desk]);
  useGoingPast(pic, paint);
  return (
    <StageClose page={page} memberships={memberships}>
      <div ref={pic} className="pg-fill">
        {live ? <WorldBox name="close" art={art} page={page} /> : null}
      </div>
    </StageClose>
  );
}
