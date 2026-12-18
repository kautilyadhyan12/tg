// Your card's state (ROADMAP Stage 2 item 29, Q4): shared by Your website's side panel, which holds its choices, and the view
// beside it, which shows the card drawn (`WebsiteCardBox.jsx`).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gymLogoUrl, gymPhotoUrl, orgService } from '../../api/orgsApi';
import { errorText } from '../../api/apiErrors';
import { cardChoices, cardWords, firstDesign, firstPicks } from './websiteCard';

/** The QR maker and reader and the drawing, loaded once, when a card is first opened. */
let drawing = null;
const drawer = () => {
  drawing ??= import('./websiteCardDraw');
  return drawing;
};

/** A picture of the website's, as the card draws it: fetched without the sign-in, so the drawing can be read back. */
async function pictureOf(url) {
  const res = await fetch(url, { credentials: 'omit' });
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
  const country = org.country ?? null;
  useEffect(() => {
    if (!live || slug === null || !address || typeof window.createImageBitmap !== 'function') return undefined;
    let gone = false;
    const timer = window.setTimeout(async () => {
      try {
        const page = (await orgService.getPublicGymPage(slug)).data.page;
        const choices = cardChoices(page, new Date());
        const picks = firstPicks(choices);
        const logoId = page.logo?.id ?? null;
        const [photo, logo] = await Promise.all([
          picks.photoId === null ? null : pictureOf(gymPhotoUrl({ slug, photoId: picks.photoId })).catch(() => null),
          logoId === null ? null : pictureOf(gymLogoUrl({ slug, logoId })).catch(() => null),
        ]);
        const card = { design: firstDesign(page.look), size: 'post', country, colour: page.colour, name: page.name, words: cardWords(choices, picks), photo, logo, address, slug, sketch: true };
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
  }, [live, slug, address, country, saved]);
  return live ? sketch : null;
}

/** The card's state, shared by the side panel (its choices) and the view beside it (the card drawn). Loaded when the box is
 *  opened, from the website as visitors see it; read again after a save, the business's picks kept. */
export function useWebsiteCard({ org, slug, address, saved }) {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState({ loading: false, page: null, choices: null, error: null });
  const [design, setDesign] = useState('photo');
  const [size, setSize] = useState('print');
  const [picks, setPicks] = useState(null);
  /** Pictures by key (a photo's id, or `logo`): undefined while loading, null when they could not be loaded. */
  const [pictures, setPictures] = useState({});
  const asked = useRef(0);

  const load = useCallback(
    (first) => {
      const ask = ++asked.current;
      orgService.getPublicGymPage(slug).then(
        (res) => {
          if (asked.current !== ask) return;
          const page = res.data.page;
          const choices = cardChoices(page, new Date());
          setRead({ loading: false, page, choices, error: null });
          if (first) setDesign(firstDesign(page.look));
          setPicks((was) => (first || was === null ? firstPicks(choices) : was));
        },
        (err) => {
          if (asked.current !== ask) return;
          setRead({ loading: false, page: null, choices: null, error: errorText(err, 'Your card could not be loaded. Please try again.') });
        },
      );
    },
    [slug],
  );

  const start = useCallback(() => {
    setOpen(true);
    setRead({ loading: true, page: null, choices: null, error: null });
    setPicks(null);
    load(true);
  }, [load]);
  const close = useCallback(() => {
    asked.current += 1;
    setOpen(false);
  }, []);
  /** Back on the card from a part of the website: the business's picks kept, the website read again. */
  const resume = useCallback(() => {
    setOpen(true);
    load(false);
  }, [load]);

  // Saved while the box is open: the card reads the website again, so what was just saved is on it.
  const seen = useRef(saved);
  useEffect(() => {
    if (seen.current === saved) return;
    seen.current = saved;
    if (open) load(false);
  }, [saved, open, load]);

  // The photo picked, and the logo, fetched once each.
  const photoId = picks?.photoId ?? null;
  const logoId = read.page?.logo?.id ?? null;
  useEffect(() => {
    if (!open) return undefined;
    const wanted = [
      ...(photoId !== null ? [{ key: photoId, url: gymPhotoUrl({ slug, photoId }) }] : []),
      ...(logoId !== null ? [{ key: `logo:${logoId}`, url: gymLogoUrl({ slug, logoId }) }] : []),
    ].filter((one) => !Object.hasOwn(pictures, one.key));
    let gone = false;
    for (const one of wanted) {
      pictureOf(one.url).then(
        (picture) => !gone && setPictures((was) => ({ ...was, [one.key]: picture })),
        () => !gone && setPictures((was) => ({ ...was, [one.key]: null })),
      );
    }
    return () => {
      gone = true;
    };
  }, [open, slug, photoId, logoId, pictures]);

  const photo = photoId === null ? null : pictures[photoId];
  const logo = logoId === null ? null : pictures[`logo:${logoId}`];
  const waiting = read.page === null || picks === null || photo === undefined || logo === undefined;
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

  return { open, start, close, resume, slug, read, design, setDesign, size, setSize, picks, setPicks, card, drawn: shown };
}
