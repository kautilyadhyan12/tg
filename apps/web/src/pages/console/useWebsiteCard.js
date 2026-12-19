// Your card's state (ROADMAP Stage 2 item 29, Q4): shared by Your website's side panel, which holds its choices, and the view
// beside it, which shows the card drawn (`WebsiteCardBox.jsx`).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gymLogoUrl, gymPhotoUrl } from '../../api/orgsApi';
import { cardChoices, cardWords, firstDesign, firstPicks } from './websiteCard';
import { livePage } from './gymPageView';

/** The QR maker and reader and the drawing, loaded once, when a card is first opened. */
let drawing = null;
const drawer = () => {
  drawing ??= import('./websiteCardDraw');
  return drawing;
};

/** A picture of the website's, as the card draws it: read signed in, as staff read their website's photos, and made into a
 *  picture from its bytes, so the drawing can be read back. */
async function pictureOf(url) {
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(`picture ${res.status}`);
  return createImageBitmap(await res.blob());
}

/** How long Your website waits, once open, before drawing the small picture of its card: the page's own first load goes first. */
const SKETCH_AFTER_MS = 400;
/** The small picture's side in pixels: sharp at twice the box's size. */
const SKETCH_SIDE = 240;

/** A small picture of the business's own card, for Your website's side panel: the card as it first opens (the website's look
 *  and first picks), square, drawn after the page has loaded and again after each save. Null while it is first drawn, when it
 *  could not be, while the website is not live, and in a browser that cannot draw a card. */
export function useCardSketch({ org, slug, address, live, saved }) {
  const [sketch, setSketch] = useState(null);
  useEffect(() => {
    if (!live || slug === null || !address || saved === null || typeof window.createImageBitmap !== 'function') return undefined;
    let gone = false;
    const timer = window.setTimeout(async () => {
      try {
        const page = livePage(saved, org);
        const choices = cardChoices(page, new Date());
        const picks = firstPicks(choices);
        const logoId = page.logo?.id ?? null;
        const [photo, logo] = await Promise.all([
          picks.photoId === null ? null : pictureOf(gymPhotoUrl({ gymId: org.id, photoId: picks.photoId })).catch(() => null),
          logoId === null ? null : pictureOf(gymLogoUrl({ gymId: org.id, logoId })).catch(() => null),
        ]);
        const card = { design: firstDesign(page.look), size: 'post', country: org.country ?? null, colour: page.colour, name: page.name, words: cardWords(choices, picks), photo, logo, address, slug, sketch: true };
        const full = document.createElement('canvas');
        await (await drawer()).makeCard(full, card);
        photo?.close?.();
        logo?.close?.();
        const small = document.createElement('canvas');
        small.width = SKETCH_SIDE;
        small.height = SKETCH_SIDE;
        small.getContext('2d')?.drawImage(full, 0, 0, SKETCH_SIDE, SKETCH_SIDE);
        if (!gone) setSketch(small);
      } catch {
        if (!gone) setSketch(null);
      }
    }, SKETCH_AFTER_MS);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [live, slug, address, org, saved]);
  return live ? sketch : null;
}

/** The card's state, shared by the side panel (its choices) and the view beside it (the card drawn). Made from the website as
 *  it is saved, which is what visitors see; made again after a save, the business's picks kept. */
export function useWebsiteCard({ org, slug, address, saved }) {
  const [open, setOpen] = useState(false);
  const [design, setDesign] = useState('photo');
  const [size, setSize] = useState('print');
  const [picks, setPicks] = useState(null);
  /** Pictures by key (a photo's id, or `logo:` and its id): undefined while loading, null when they could not be loaded. */
  const [pictures, setPictures] = useState({});

  const read = useMemo(() => {
    if (saved === null) return null;
    const page = livePage(saved, org);
    return { page, choices: cardChoices(page, new Date()) };
  }, [saved, org]);

  const start = useCallback(() => {
    if (read === null) return;
    setOpen(true);
    setDesign(firstDesign(read.page.look));
    setPicks(firstPicks(read.choices));
  }, [read]);
  const close = useCallback(() => setOpen(false), []);
  /** Back on the card from a part of the website: the business's picks kept. */
  const resume = useCallback(() => {
    setOpen(true);
    setPicks((was) => (was === null && read !== null ? firstPicks(read.choices) : was));
  }, [read]);

  // The photo picked, while the website still has it, and the logo: each fetched once, however often the card is drawn.
  const photoId = picks !== null && read !== null && read.choices.photos.some((photo) => photo.id === picks.photoId) ? picks.photoId : null;
  const logoId = read?.page.logo?.id ?? null;
  const asked = useRef(new Set());
  const mounted = useRef(true);
  const kept = useRef({});
  useEffect(() => {
    kept.current = pictures;
  }, [pictures]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const picture of Object.values(kept.current)) picture?.close?.();
    };
  }, []);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!open) return;
    const wanted = [
      ...(photoId !== null ? [{ key: photoId, url: gymPhotoUrl({ gymId: org.id, photoId }) }] : []),
      ...(logoId !== null ? [{ key: `logo:${logoId}`, url: gymLogoUrl({ gymId: org.id, logoId }) }] : []),
    ];
    for (const one of wanted) {
      if (asked.current.has(one.key)) continue;
      asked.current.add(one.key);
      pictureOf(one.url).then(
        (picture) => {
          if (mounted.current) setPictures((was) => ({ ...was, [one.key]: picture }));
          else picture.close?.();
        },
        () => mounted.current && setPictures((was) => ({ ...was, [one.key]: null })),
      );
    }
  }, [open, org.id, photoId, logoId, tries]);

  const photo = photoId === null ? null : pictures[photoId];
  const logo = logoId === null ? null : pictures[`logo:${logoId}`];
  /** A photo or logo that could not be loaded is fetched again. */
  const retryPictures = useCallback(() => {
    const failed = Object.keys(pictures).filter((key) => pictures[key] === null);
    for (const key of failed) asked.current.delete(key);
    setPictures((was) => Object.fromEntries(Object.entries(was).filter(([, picture]) => picture !== null)));
    setTries((n) => n + 1);
  }, [pictures]);
  const missing = photo === null && photoId !== null ? 'photo' : logo === null && logoId !== null ? 'logo' : null;

  const waiting = read === null || picks === null || photo === undefined || logo === undefined;
  const card = useMemo(
    () =>
      waiting
        ? null
        : {
            design,
            size,
            country: org.country ?? null,
            colour: read.page.colour,
            name: read.page.name,
            words: cardWords(read.choices, picks),
            photo,
            logo,
            address,
            slug,
          },
    [waiting, design, size, org.country, read, picks, photo, logo, address, slug],
  );

  // Drawn once for each change, at full size and off the screen: the view shows it, Download and Print use it.
  const [drawn, setDrawn] = useState(null);
  useEffect(() => {
    if (card === null) return undefined;
    let gone = false;
    const canvas = document.createElement('canvas');
    drawer()
      .then(({ makeCard }) => makeCard(canvas, card))
      .then(
        (result) => !gone && setDrawn({ card, canvas, highlights: result.highlights, error: false }),
        () => !gone && setDrawn({ card, canvas: null, error: true }),
      );
    return () => {
      gone = true;
    };
  }, [card]);
  const shown = drawn !== null && drawn.card === card ? drawn : null;

  return { open, start, close, resume, gymId: org.id, slug, read, design, setDesign, size, setSize, picks, setPicks, card, drawn: shown, missing, retryPictures };
}
