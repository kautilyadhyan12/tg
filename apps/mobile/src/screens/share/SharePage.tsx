// Share your run, your workout or your meal (ROADMAP Stage 5 39a, 39b and 39c; Kd's ninth drawing, `reviews/39-drawing/cards9.html`):
// two cards to swipe, Your photo and Sticker (Kd: no Poster, and no card of a workout's every exercise); Change photo and
// Edit card under them; Share, which opens the phone's own share list, Save to phone, and, on a phone with Instagram,
// Add to Instagram story (39d), the card's words as a sticker in Instagram's own story screen. A photo is chosen from the phone's photos or taken with the app's own camera, never the phone's camera
// app: on Kd's phone Android closed the app while it was open and the photo was lost (39a's click-through). The card is drawn on the phone and made into a picture there: nothing new goes to the server.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, PixelRatio, Pressable, StyleSheet, Switch, View, type LayoutChangeEvent, type ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Path, Pattern, Rect } from "react-native-svg";
import { decodePolyline, historyWorkoutSchema, myOrgsResponseSchema, runDetailResponseSchema, type HistoryWorkout, type RunDetail, type Units } from "@app/shared";
import { Button } from "../../look/Button";
import { Options } from "../../look/Choice";
import { colours, sizes } from "../../look/colours";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Modal } from "../../look/Modal";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { PostCamera } from "../gym/PostCamera";
import { useKeptEntries, useSetupFacts } from "../library/useLibrary";
import { namedFrom, workoutPath } from "../workout/pastWords";
import { CARD_TITLE_MOST, cardBusiness, cardBusinesses, cardTitle, foodsWords, shortTitle, type CardBusiness, type CardChoice, type CardFacts, type CardPart } from "./card";
import type { CardBody } from "./CardFigure";
import { CARD, CARD_KINDS_SHOWN, PICTURE, type CardKind, type PictureKind } from "./cardParts";
import { mealCardFacts, mealCardTitle, type MealShared } from "./mealCard";
import { photoAsks } from "./photoAsks";
import { runCardFacts, runCardTitle } from "./runCard";
import { FoodsFit, ShareCard } from "./ShareCard";
import { cardRoute, type CardRoute } from "./shareRoute";
import { phonePicture, pictureName } from "./sharePicture";
import { workoutCardFacts, workoutCardTitle, workoutLit } from "./workoutCard";

/** What is shared: a run or a workout, by its id; `run` or `workout`, as the page it was opened from shows it, so the
 *  card's numbers are that page's; without it (opened from the line that says it was saved) the page reads it itself. A
 *  meal is always handed over as its box on the Food page shows it. */
export type ShareWhat =
  | { kind: "run"; id: string; run?: RunDetail | null }
  | { kind: "workout"; id: string; workout?: HistoryWorkout | null }
  | { kind: "meal"; id: string; meal: MealShared };

const KIND_NAMES: Readonly<Record<CardKind, string>> = { photo: "Your photo", sticker: "Sticker" };
const cards = CARD_KINDS_SHOWN;
/** The card on the page is this much of the page's width, the next one peeking beside it (the drawing's 260 of 360). */
const CARD_SHARE = 0.72;
const CARD_GAP = 12;
/** A card beside the one picked: smaller and dimmed, as drawn. */
const SIDE_SCALE = 0.87;
const SIDE_FADE = 0.45;
/** A picture that has not loaded, or not been made into a file, in this long is not waited for: the person is told, and can
 *  try again. */
const READY_WAIT_MS = 8000;
/** A meal's foods not laid out in this long (no phone has been seen not to) are said as how many, never waited for. */
const FIT_WAIT_MS = 1500;

type Got = { kind: "run"; run: RunDetail } | { kind: "workout"; workout: HistoryWorkout } | { kind: "meal"; meal: MealShared };
type Read = { kind: "loading" } | { kind: "ok"; got: Got } | { kind: "gone"; message: string } | { kind: "failed" };
type PlacesRead = { kind: "loading" } | { kind: "ok"; businesses: CardBusiness[] } | { kind: "failed" };
/** What is said under the buttons; `about` the card it is true of (`cardKey`), so it goes when the card is no longer that
 *  one ("Saved to your photos." never stands under a card that was not saved: 39e's integrity pass, H2), or null. */
type Said = { tone: "good" | "bad"; words: string; about: string | null } | null;
type Then = "share" | "save" | "story";
/** All that is drawn on the card at a press: the picture is made from this alone, so what is changed on the page while it is
 *  being made is in no part of it (39e's integrity pass, L1). */
interface CardThen {
  facts: CardFacts;
  choice: CardChoice;
  business: string | null;
  route: CardRoute | null;
  figure: CardBody | null;
  photo: string | null;
  foodsFit: boolean;
  scale: number;
}
/** A card being made into a picture, and what then; `press` its number and its folder's. An Instagram story is made of the
 *  card's sticker and, from Your photo, the photo alone behind it (39d): `draw` is the picture being drawn now, `sticker` the
 *  sticker once it is made. */
type Making = { kind: CardKind; then: Then; press: number; draw: PictureKind; sticker: string | null; card: CardThen; about: string } | null;
/** Each picture of a press is made once. */
const drawnKey = (job: NonNullable<Making>): string => `${String(job.press)}:${job.draw}`;
const FAILED: Readonly<Record<Then, string>> = { share: "Couldn't share the card. Try again.", save: "Couldn't save the card. Try again.", story: "Couldn't open Instagram. Try again." };
const NOT_MADE = "Couldn't make the card. Try again.";
const NO_PHOTO = "Couldn't add that photo. Choose another.";

/** `work`, or a failure once it has taken `ms`: nothing the phone never answers keeps the page busy for good. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const wait = setTimeout(() => { reject(new Error("too slow")); }, ms);
    void work.then(resolve, reject).finally(() => { clearTimeout(wait); });
  });
}

/** `what` null: closed. */
export function SharePage({ what, units, onClose }: { what: ShareWhat | null; units: Units; onClose: () => void }) {
  const picture = phonePicture;
  const { session } = useSession();
  const insets = useSafeAreaInsets();
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [places, setPlaces] = useState<PlacesRead>({ kind: "loading" });
  const [asked, setAsked] = useState(0);
  const [index, setIndex] = useState(0);
  const [photo, setPhoto] = useState<string | null>(null);
  // The photo is on the card: until then the card says it is being added, and nothing is shared.
  const [photoShown, setPhotoShown] = useState(false);
  // A photo of a kind the phone does not draw is made a JPEG once.
  const remade = useRef<string | null>(null);
  // The camera open for a photo, by its ask's number.
  const [camera, setCamera] = useState<number | null>(null);
  // The phone's photos are open, or handing a photo back: the card says it is being added the moment they close.
  const [picking, setPicking] = useState(false);
  const [title, setTitle] = useState("");
  const [hidden, setHidden] = useState<ReadonlySet<CardPart>>(new Set());
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [making, setMaking] = useState<Making>(null);
  const [said, setSaid] = useState<Said>(null);
  const [reel, setReel] = useState({ w: 0, h: 0 });
  // Whether a meal's foods fit in their four lines, for the foods and the card sizes it was measured at.
  const [fit, setFit] = useState<{ key: string; fits: boolean } | null>(null);
  const scroller = useRef<ScrollView>(null);
  const offscreen = useRef<View>(null);
  const madeOnce = useRef("");
  // The press whose picture is being made or handed over: none once the page has closed, whoever closed it, so nothing is
  // sent from a page that is gone (39e's integrity pass, L4). `handing`: made, and with the phone or the other app now.
  const working = useRef<number | null>(null);
  const handing = useRef(false);
  // Each ask for a photo, and the app's own copies of the photos this opening of the page was given.
  const asks = useRef(photoAsks()).current;
  const copies = useRef(new Set<string>()).current;
  // The card's photo now: none while the page is closed, so nothing that comes then is kept (39e's re-check, N2).
  const photoNow = useRef(photo);
  photoNow.current = what === null ? null : photo;
  const x = useRef(new Animated.Value(0)).current;
  // What is shared as the page it was opened from shows it, read as the page opens: a later change there does not redraw a
  // card being made.
  const givenNow = useRef(what);
  givenNow.current = what;
  const shareKind = what?.kind ?? null;
  const shareId = what?.id ?? null;
  const noun = shareKind ?? "run";

  const open = shareId !== null;
  // Instagram's own story screen (39d; the iPhone's, 41b-i): offered on a phone with Instagram, asked as the page opens.
  const storyOffered = useMemo(() => {
    if (!open) return false;
    try {
      return picture.storyOffered();
    } catch {
      return false;
    }
  }, [open, picture]);
  // Instagram gone since the page opened (removed, or turned off): said once, and not offered again until the page opens
  // again, never a "Try again" that cannot work (round one, L3).
  const [storyGone, setStoryGone] = useState(false);
  useEffect(() => {
    if (open) setStoryGone(false);
  }, [open]);
  useEffect(() => {
    if (shareId === null || shareKind === null) return undefined;
    let live = true;
    /** Nothing asked for or begun on this opening counts after it, and none of its photos stays in the app's cache. */
    const leave = () => {
      working.current = null;
      handing.current = false;
      photoNow.current = null;
      asks.forgetAll();
      for (const copy of copies) picture.forget(copy);
      copies.clear();
    };
    leave();
    setEditing(false);
    setChoosing(false);
    setIndex(0);
    setPhoto(null);
    setPhotoShown(false);
    setCamera(null);
    setPicking(false);
    setHidden(new Set());
    setSaid(null);
    setMaking(null);
    x.setValue(0);
    const shown = givenNow.current;
    const got = (one: Got) => {
      setRead({ kind: "ok", got: one });
      setTitle(shortTitle(one.kind === "run" ? runCardTitle(one.run) : one.kind === "workout" ? workoutCardTitle(one.workout) : mealCardTitle(one.meal)));
    };
    const givenRun = shown?.kind === "run" ? (shown.run ?? null) : null;
    const givenWorkout = shown?.kind === "workout" ? (shown.workout ?? null) : null;
    const givenMeal = shown?.kind === "meal" ? shown.meal : null;
    if (shareKind === "meal") {
      if (givenMeal !== null && givenMeal.id === shareId) got({ kind: "meal", meal: givenMeal });
      else setRead({ kind: "gone", message: "This meal is no longer on your day." });
    } else if (shareKind === "run" && givenRun !== null && givenRun.id === shareId) got({ kind: "run", run: givenRun });
    else if (shareKind === "workout" && givenWorkout !== null && givenWorkout.workoutId === shareId) got({ kind: "workout", workout: givenWorkout });
    else if (shareKind === "run") {
      setRead({ kind: "loading" });
      void session.signedIn({ method: "GET", path: `/v1/geo/runs/${shareId}` }, runDetailResponseSchema).then((answer) => {
        if (!live) return;
        if (answer.kind === "ok") got({ kind: "run", run: answer.data.run });
        else if (answer.kind === "refused" && answer.status === 404) setRead({ kind: "gone", message: answer.message });
        else setRead({ kind: "failed" });
      });
    } else {
      setRead({ kind: "loading" });
      void session.signedIn({ method: "GET", path: workoutPath(shareId) }, historyWorkoutSchema).then((answer) => {
        if (!live) return;
        if (answer.kind === "ok") got({ kind: "workout", workout: answer.data });
        // The words of the workout's own page.
        else if (answer.kind === "refused" && answer.status === 404) setRead({ kind: "gone", message: "This workout is no longer in your history." });
        else setRead({ kind: "failed" });
      });
    }
    return () => {
      live = false;
      leave();
    };
  }, [shareKind, shareId, session, asked, x, picture, asks, copies]);

  // The business's name is on a workout's card only (Kd, 39c's click-through: *"the business name in meal and runing is not
  // needed"*); its muscles' figure too.
  const forWorkout = shareKind === "workout";
  // The businesses the person belongs to, each time a workout's card opens: a business that removed them is never on a card.
  useEffect(() => {
    if (shareId === null || !forWorkout) return undefined;
    let live = true;
    setPlaces({ kind: "loading" });
    void session.signedIn({ method: "GET", path: "/v1/orgs/mine" }, myOrgsResponseSchema).then((answer) => {
      if (!live) return;
      setPlaces(answer.kind === "ok" ? { kind: "ok", businesses: cardBusinesses(answer.data.orgs) } : { kind: "failed" });
    });
    return () => {
      live = false;
    };
  }, [shareId, forWorkout, session, asked]);

  // A workout's muscles: the Library kept on the phone, and whose body the figure is (the person's own, as the Library
  // draws it), read only while a workout's card is open.
  const entries = useKeptEntries(forWorkout);
  const { sex, settled } = useSetupFacts(forWorkout);
  const got = read.kind === "ok" ? read.got : null;
  const facts = useMemo(
    () => (got === null ? null : got.kind === "run" ? runCardFacts(got.run, units) : got.kind === "workout" ? workoutCardFacts(got.workout, namedFrom(entries), units) : mealCardFacts(got.meal)),
    [got, units, entries],
  );
  const route = useMemo(() => (got?.kind !== "run" || got.run.indoor || got.run.polyline === null ? null : cardRoute(decodePolyline(got.run.polyline), got.run.trackStarts)), [got]);
  // No figure rather than a wrong one: drawn once the person's body is known, and only with a muscle to light.
  const figure = useMemo<CardBody | null>(() => {
    if (got?.kind !== "workout" || sex === null || entries === null) return null;
    const lit = workoutLit(got.workout, entries);
    return lit.size === 0 ? null : { sex, lit };
  }, [got, sex, entries]);
  const businesses = forWorkout && places.kind === "ok" ? places.businesses : [];
  const business = forWorkout ? cardBusiness(businesses, picked) : null;
  const placesFailed = forWorkout && places.kind === "failed";
  const choice = useMemo<CardChoice>(() => ({ title, hidden }), [title, hidden]);
  const cardW = Math.max(0, Math.min(reel.w * CARD_SHARE, (reel.h * CARD.w) / CARD.h));
  const scale = cardW / CARD.w;
  const pictureScale = PICTURE.w / CARD.w / PixelRatio.get();
  // A meal's foods are measured at the card's size on the page and at the picture's, so both show the same line, never
  // one cut short.
  const foodsLine = facts?.foods === undefined || facts.foods.length === 0 ? null : foodsWords(facts.foods);
  const fitKey = foodsLine === null || scale === 0 ? null : `${foodsLine}|${String(scale)}|${String(pictureScale)}`;
  const foodsFit = fit !== null && fit.key === fitKey ? fit.fits : null;
  useEffect(() => {
    if (fitKey === null || foodsFit !== null) return undefined;
    const wait = setTimeout(() => { setFit({ key: fitKey, fits: false }); }, FIT_WAIT_MS);
    return () => {
      clearTimeout(wait);
    };
  }, [fitKey, foodsFit]);
  // A workout's card is shown only once the person's businesses are known: a member's never goes out without its name; and
  // once its exercises are named as its page names them, and whose body its figure is (kept on the phone, or the
  // server's answer, or none when it could not be asked): never a picture shared before its figure (round one, L2); and a
  // meal's once its foods are measured.
  const ready = facts !== null && (!forWorkout || (places.kind === "ok" && entries !== null && (sex !== null || settled))) && (foodsLine === null || foodsFit !== null);
  const kind = cards[index] ?? "photo";
  const needsPhoto = kind === "photo" && photo === null && !picking;
  const addingPhoto = kind === "photo" && (picking || (photo !== null && !photoShown));

  const step = cardW + CARD_GAP;
  const side = Math.max(0, (reel.w - cardW) / 2);

  const goTo = (i: number) => {
    scroller.current?.scrollTo({ x: i * step, animated: true });
    setIndex(i);
  };

  // What the card on the screen says and shows: words about a card are said only while it is still that one.
  const cardKey = JSON.stringify([kind, cardTitle(choice), [...hidden].sort(), business?.id ?? null, figure?.sex ?? null, kind === "photo" ? photo : null, foodsFit]);

  // Not while its picture is being made, a few seconds at most, so a press is never lost by closing; once it is with the phone
  // or the other app, the page can go.
  const close = () => {
    if (working.current !== null && !handing.current) return;
    setEditing(false);
    setChoosing(false);
    onClose();
  };

  const showPhoto = (uri: string) => {
    copies.add(uri);
    remade.current = null;
    setPhotoShown(false);
    setPhoto(uri);
    goTo(0);
  };
  const noPhoto = () => {
    setPhotoShown(false);
    setPhoto(null);
    setSaid({ tone: "bad", words: NO_PHOTO, about: null });
  };

  const choosePhoto = async () => {
    const ask = asks.begin();
    asks.wait(ask);
    setChoosing(false);
    setSaid(null);
    setPicking(true);
    goTo(0);
    try {
      const got = await picture.choose();
      if (got !== "closed") {
        if (asks.lands(ask)) showPhoto(got.uri);
        else picture.forget(got.uri);
      }
    } catch {
      if (asks.counts(ask)) setSaid({ tone: "bad", words: "Couldn't open your photos. Try again.", about: null });
    } finally {
      asks.end(ask);
      setPicking(asks.waiting());
    }
  };

  // A photo the phone cannot draw as it is (some phones' own kinds of file): made a JPEG once, then shown, while it is still
  // the card's photo.
  const photoFailed = () => {
    if (photo === null || remade.current === photo) {
      noPhoto();
      return;
    }
    setPhotoShown(false);
    const from = photo;
    remade.current = from;
    void picture.fit(from).then(
      (jpeg) => {
        if (photoNow.current !== from) {
          picture.forget(jpeg);
          return;
        }
        copies.add(jpeg);
        remade.current = jpeg;
        setPhoto(jpeg);
      },
      () => {
        if (photoNow.current === from) noPhoto();
      },
    );
  };

  const start = (then: Then) => {
    if (!ready || working.current !== null || addingPhoto) return;
    setSaid(null);
    let press: number;
    try {
      press = picture.begin();
    } catch {
      setSaid({ tone: "bad", words: NOT_MADE, about: cardKey });
      return;
    }
    working.current = press;
    handing.current = false;
    madeOnce.current = "";
    const card: CardThen = { facts, choice, business: business?.name ?? null, route, figure, photo, foodsFit: foodsFit === true, scale: pictureScale };
    // A story's sticker first: the card's words as they are on the card shown.
    setMaking({ kind, then, press, draw: then === "story" ? "sticker" : kind, sticker: null, card, about: cardKey });
  };
  /** The press is over, unless the page has closed or gone on to another since. */
  const over = useCallback((press: number, words: Said) => {
    if (working.current !== press) return;
    working.current = null;
    handing.current = false;
    setMaking(null);
    if (words !== null) setSaid(words);
  }, []);

  // The card off the screen has drawn its picture: made into a file, then shared, saved or, for an Instagram story, handed
  // to Instagram with the picture made before it. Once for each picture of each press.
  const cardReady = useCallback(() => {
    if (making === null || madeOnce.current === drawnKey(making)) return;
    madeOnce.current = drawnKey(making);
    const job = making;
    const name = pictureName(cardTitle(job.card.choice), job.draw, noun);
    // One frame more, so what loaded is drawn before the picture is taken.
    requestAnimationFrame(() => {
      void (async () => {
        let words: Said = null;
        try {
          const uri = await within(picture.make(offscreen, job.draw, name, job.press), READY_WAIT_MS);
          if (working.current !== job.press) return;
          if (job.then === "story" && job.kind === "photo" && job.draw === "sticker") {
            // Your photo's words are made; the photo alone, to go behind them, next.
            setMaking({ ...job, draw: "backdrop", sticker: uri });
            return;
          }
          handing.current = true;
          if (job.then === "share") await picture.share(uri, job.kind, `Share your ${noun}`);
          else if (job.then === "save") {
            const done = await picture.save(uri);
            words = done === "saved" ? { tone: "good", words: "Saved to your photos.", about: job.about } : { tone: "bad", words: "KWAZO can't save to your photos. Allow it in your phone's settings.", about: null };
          } else {
            const sticker = job.draw === "sticker" ? uri : job.sticker;
            if (sticker === null) throw new Error("no sticker");
            const opened = await picture.story(sticker, job.draw === "backdrop" ? uri : null);
            if (!opened && working.current === job.press) {
              setStoryGone(true);
              words = { tone: "bad", words: "Instagram isn't on this phone.", about: null };
            }
          }
        } catch {
          words = { tone: "bad", words: FAILED[job.then], about: job.about };
        }
        over(job.press, words);
      })();
    });
  }, [making, picture, noun, over]);

  // The card off the screen could not draw its photo (its file gone since it was chosen): the press ends, never with a picture
  // of no photo (round one, L2), and the photo leaves the card, since no press could work with it (39e's integrity pass, L5).
  const madeWithoutPhoto = useCallback(() => {
    if (making === null || madeOnce.current === drawnKey(making)) return;
    madeOnce.current = drawnKey(making);
    const still = photoNow.current === making.card.photo;
    if (still) {
      setPhotoShown(false);
      setPhoto(null);
    }
    over(making.press, { tone: "bad", words: still ? NO_PHOTO : NOT_MADE, about: null });
  }, [making, over]);

  useEffect(() => {
    if (making === null) return undefined;
    const wait = setTimeout(() => {
      if (madeOnce.current === drawnKey(making)) return;
      madeOnce.current = drawnKey(making);
      over(making.press, { tone: "bad", words: NOT_MADE, about: making.about });
    }, READY_WAIT_MS);
    return () => {
      clearTimeout(wait);
    };
  }, [making, over]);

  const toggle = (part: CardPart, on: boolean) => {
    setHidden((was) => {
      const next = new Set(was);
      if (on) next.delete(part);
      else next.add(part);
      return next;
    });
  };

  // "5.20 km" for a run; "Time 42:10" for a workout, its word first, as a time is said (round one, L3); "about 462 kcal".
  const first = facts === null ? "" : (facts.first.said ?? (forWorkout ? `${facts.first.word} ${facts.first.value}` : `${facts.first.value} ${facts.first.word}`));
  const shownTitle = cardTitle(choice);
  const say = facts === null ? "" : `${KIND_NAMES[kind]} card: ${first}${shownTitle === "" ? "" : `, ${shownTitle}`}${business === null ? "" : `, ${business.name}`}`;

  return (
    <Modal visible={open} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <View style={[styles.page, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={styles.close}>
            <Icon name="x" size={20} />
          </Pressable>
          <Txt kind="h2" numberOfLines={1} style={styles.grow}>
            {`Share your ${noun}`}
          </Txt>
        </View>

        <View testID="share-reel-box" style={styles.reel} onLayout={(e: LayoutChangeEvent) => { setReel({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }); }}>
          {read.kind === "failed" || placesFailed ? (
            <View style={styles.middle}>
              <Txt kind="body" style={styles.centred}>
                {read.kind === "failed" ? `Your ${noun} couldn't load.` : "Your card couldn't load."}
              </Txt>
              <Button label="Try again" kind="link" onPress={() => { setAsked((n) => n + 1); }} />
            </View>
          ) : read.kind === "gone" ? (
            <View style={styles.middle}>
              <Txt kind="body" style={styles.centred}>
                {read.message}
              </Txt>
            </View>
          ) : !ready || cardW === 0 ? (
            <View style={styles.middle}>
              <Txt kind="small">Loading your card…</Txt>
            </View>
          ) : (
            <Animated.ScrollView
              ref={scroller}
              horizontal
              testID="share-reel"
              showsHorizontalScrollIndicator={false}
              snapToInterval={step}
              decelerationRate="fast"
              disableIntervalMomentum
              contentContainerStyle={{ paddingHorizontal: side, alignItems: "center" }}
              scrollEventThrottle={16}
              onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
                useNativeDriver: true,
                listener: (e: { nativeEvent: { contentOffset: { x: number } } }) => {
                  const at = Math.max(0, Math.min(cards.length - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
                  setIndex((was) => (was === at ? was : at));
                },
              })}
            >
              {cards.map((k, i) => {
                const near = [(i - 1) * step, i * step, (i + 1) * step];
                return (
                  <Animated.View
                    key={k}
                    style={{
                      width: cardW,
                      marginRight: i === cards.length - 1 ? 0 : CARD_GAP,
                      opacity: x.interpolate({ inputRange: near, outputRange: [SIDE_FADE, 1, SIDE_FADE], extrapolate: "clamp" }),
                      transform: [{ scale: x.interpolate({ inputRange: near, outputRange: [SIDE_SCALE, 1, SIDE_SCALE], extrapolate: "clamp" }) }],
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={i === index ? say : `${KIND_NAMES[k]} card`}
                      onPress={() => {
                        if (i !== index) goTo(i);
                        else if (k === "photo" && photo === null) setChoosing(true);
                      }}
                    >
                      {k === "sticker" ? <Clear w={cardW} h={(cardW * CARD.h) / CARD.w} radius={14 * scale} /> : null}
                      <ShareCard
                        kind={k}
                        facts={facts}
                        choice={choice}
                        business={business?.name ?? null}
                        route={route}
                        figure={figure}
                        photo={photo}
                        foodsFit={foodsFit === true}
                        scale={scale}
                        rounded
                        testID={`share-card-${k}`}
                        {...(k === "photo" ? { onReady: () => { setPhotoShown(true); }, onPhotoFailed: photoFailed } : {})}
                      />
                      {k === "photo" && photo === null && !picking ? (
                        <View style={styles.addPhoto} pointerEvents="none">
                          <View style={styles.addPhotoMark}>
                            <Icon name="image" size={26} colour="orange" />
                          </View>
                          <Txt kind="strong">Add a photo</Txt>
                        </View>
                      ) : null}
                      {k === "photo" && (picking || (photo !== null && !photoShown)) ? (
                        <View style={styles.addPhoto} pointerEvents="none">
                          <ActivityIndicator color={colours.orange} />
                          <Txt kind="strong">Adding your photo…</Txt>
                        </View>
                      ) : null}
                    </Pressable>
                  </Animated.View>
                );
              })}
            </Animated.ScrollView>
          )}
        </View>

        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {cards.map((k, i) => (
            <View key={k} style={[styles.dot, i === index ? styles.dotOn : null]} />
          ))}
        </View>
        <Txt kind="strong" style={styles.centred}>
          {KIND_NAMES[kind]}
        </Txt>
        <View style={styles.links}>
          {/* With no photo yet the main button adds one; the link changes it once there is one. */}
          {kind === "photo" && photo !== null ? <Button kind="link" label="Change photo" onPress={() => { setChoosing(true); }} disabled={!ready} /> : null}
          <Button kind="link" label="Edit card" onPress={() => { setEditing(true); }} disabled={!ready} />
        </View>

        <View style={styles.acts}>
          {needsPhoto ? (
            <Button label="Add a photo" icon="image" style={styles.grow} disabled={!ready} onPress={() => { setChoosing(true); }} />
          ) : (
            <>
              <Button label="Share" icon="shareUp" style={styles.grow} disabled={!ready || addingPhoto} busy={making?.then === "share"} onPress={() => { start("share"); }} />
              <Button kind="link" label="Save to phone" disabled={!ready || making !== null || addingPhoto} onPress={() => { start("save"); }} />
            </>
          )}
        </View>
        {/* Its room is kept on every card, so nothing moves on a card with no photo yet, where it is not offered. */}
        {storyOffered ? (
          <View testID="share-story-room" style={styles.story}>
            {needsPhoto || storyGone ? null : (
              <Button kind="link" label="Add to Instagram story" disabled={!ready || addingPhoto || (making !== null && making.then !== "story")} busy={making?.then === "story"} style={styles.storyLink} onPress={() => { start("story"); }} />
            )}
          </View>
        ) : null}
        {/* Its room is kept, so the buttons above never move when it is said. */}
        <View style={styles.said}>
          {said === null || (said.about !== null && said.about !== cardKey) ? null : (
            <Txt kind="small" colour={said.tone === "good" ? "goodText" : "badText"} style={styles.centred}>
              {said.words}
            </Txt>
          )}
        </View>
      </View>

      {/* The card at the picture's own size, off the screen, while it is made into a picture. */}
      {making !== null ? (
        <View style={styles.offscreen} pointerEvents="none">
          <View ref={offscreen} collapsable={false}>
            <ShareCard kind={making.draw} {...making.card} onReady={cardReady} onPhotoFailed={madeWithoutPhoto} testID="share-picture" />
          </View>
        </View>
      ) : null}

      {fitKey === null || foodsLine === null ? null : (
        <FoodsFit key={fitKey} words={foodsLine} scales={[scale, pictureScale]} onFit={(fits) => { setFit({ key: fitKey, fits }); }} />
      )}

      <Sheet open={editing} title="Edit card" onClose={() => { setEditing(false); }}>
        {facts === null ? null : (
          <>
            <Field label="Title" value={title} onChange={setTitle} maxLength={CARD_TITLE_MOST} placeholder="Add a title" />
            <Txt kind="eyebrow">On the card</Txt>
            <View>
              {facts.numbers.map((n) => (
                <View key={n.key} style={styles.switchRow}>
                  <Txt kind="strong" style={styles.grow}>
                    {n.name}
                  </Txt>
                  <Switch accessibilityLabel={n.name} value={!hidden.has(n.key)} onValueChange={(on) => { toggle(n.key, on); }} trackColor={{ false: colours.lineStrong, true: colours.orange }} thumbColor={colours.text} />
                </View>
              ))}
              {facts.record === null ? null : (
                <View style={styles.switchRow}>
                  <Txt kind="strong" style={styles.grow}>
                    {facts.record}
                  </Txt>
                  <Switch accessibilityLabel={facts.record} value={!hidden.has("record")} onValueChange={(on) => { toggle("record", on); }} trackColor={{ false: colours.lineStrong, true: colours.orange }} thumbColor={colours.text} />
                </View>
              )}
              {facts.foods === undefined || facts.foods.length === 0 ? null : (
                <View style={styles.switchRow}>
                  <Txt kind="strong" style={styles.grow}>
                    Foods
                  </Txt>
                  <Switch accessibilityLabel="Foods" value={!hidden.has("foods")} onValueChange={(on) => { toggle("foods", on); }} trackColor={{ false: colours.lineStrong, true: colours.orange }} thumbColor={colours.text} />
                </View>
              )}
            </View>
            {businesses.length > 1 ? (
              <>
                <Txt kind="eyebrow">Business name</Txt>
                <Options options={businesses.map((b) => ({ value: b.id, label: b.name }))} selected={business?.id ?? null} onPick={setPicked} solid />
              </>
            ) : null}
            <Button label="Done" wide onPress={() => { setEditing(false); }} />
          </>
        )}
      </Sheet>

      <Sheet open={choosing} title={photo === null ? "Add a photo" : "Change photo"} onClose={() => { setChoosing(false); }}>
        <Button label="Choose from your photos" icon="image" wide onPress={() => void choosePhoto()} />
        <Button
          label="Take a photo"
          icon="camera"
          kind="soft"
          wide
          onPress={() => {
            setChoosing(false);
            setSaid(null);
            setCamera(asks.begin());
          }}
        />
      </Sheet>

      <PostCamera
        open={camera !== null}
        why={`Take a photo for your ${noun}'s card.`}
        onPhoto={(uri) => {
          // Handed over under the number of the camera that took it: one that comes after that camera, or the page, was closed
          // is on no card, and leaves a camera opened since as it is (39e's re-check, N1).
          if (camera === null || !asks.lands(camera)) {
            picture.forget(uri);
            return;
          }
          setCamera(null);
          showPhoto(uri);
          setPicking(asks.waiting());
        }}
        onClose={() => {
          if (camera !== null) asks.drop(camera);
          setCamera(null);
        }}
      />
    </Modal>
  );
}

/** Grey squares behind a sticker on the page: where it is clear. Never part of the picture shared. */
function Clear({ w, h, radius }: { w: number; h: number; radius: number }) {
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      <Svg width={w} height={h}>
        <Defs>
          <Pattern id="clear" width={20} height={20} patternUnits="userSpaceOnUse">
            <Path d="M0 0h20v20h-20Z" fill={colours.clearDark} />
            <Path d="M0 0h10v10h-10ZM10 10h10v10h-10Z" fill={colours.clearLight} />
          </Pattern>
        </Defs>
        <Rect width={w} height={h} fill="url(#clear)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page, gap: 10 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: sizes.edge, minHeight: 56 },
  close: { width: sizes.press, height: sizes.press, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", backgroundColor: colours.fill },
  grow: { flex: 1 },
  reel: { flex: 1, justifyContent: "center" },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: sizes.edge },
  centred: { textAlign: "center" },
  // In the card's top third, clear of the numbers down its right.
  addPhoto: { position: "absolute", left: 0, right: 0, top: "22%", alignItems: "center", gap: 10 },
  addPhotoMark: { width: 56, height: 56, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", backgroundColor: colours.orangeFill, borderWidth: 1, borderColor: colours.orangeLine },
  dots: { flexDirection: "row", gap: 7, justifyContent: "center" },
  dot: { width: 7, height: 7, borderRadius: sizes.round, backgroundColor: colours.grab },
  dotOn: { width: 18, backgroundColor: colours.orange },
  links: { flexDirection: "row", justifyContent: "center", gap: 28 },
  acts: { flexDirection: "row", alignItems: "center", gap: 18, paddingHorizontal: 20, marginTop: 8 },
  said: { minHeight: 36, justifyContent: "center", paddingHorizontal: sizes.edge },
  story: { minHeight: sizes.press, alignItems: "center", justifyContent: "center" },
  // A button holds itself to the left: in the middle, under Share and Save to phone.
  storyLink: { alignSelf: "center" },
  switchRow: { flexDirection: "row", alignItems: "center", minHeight: 48, borderBottomWidth: 1, borderBottomColor: colours.line, gap: 12 },
  offscreen: { position: "absolute", left: -2 * PICTURE.w, top: 0 },
});
