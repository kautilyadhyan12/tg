import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Flag, ImagePlus, UserCheck, X } from 'lucide-react';
import { askedPhotosService, postPhotoUrl, staffCommentsService, staffPicturesService, staffPostsService } from '../../api/postsApi';
import { errorStatus, errorText } from '../../api/orgsApi';
import { BusinessClockContext } from '../../components/console/businessClock';
import PhotoViewer from '../../components/common/PhotoViewer';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import {
  POST_LIMITS,
  addPostPhotos,
  canPost,
  charsLine,
  keepNote,
  memberPostsSwitch,
  personOf,
  photoProblem,
  postsBelow,
  removeBox,
  reportedHelp,
  reportedMore,
  reportedTitle,
  stopBox,
  withAllowed,
  withKept,
  withPage,
  withPinChange,
  withStopped,
  withoutPost,
} from '../../components/gym/postsView';
import { memberCommentsSwitch, withCommentCount, withFreshFeed } from '../../components/gym/commentsConsoleView';
import { allowedPhotoNote } from '../../components/gym/picturesView';
import { preparePostPhoto } from './gymPagePhotos';
import { PersonPostsBox } from './PersonPosts';
import PostCard from './UpdatesPostCard';
import { REPORTED_FIRST, ReportedComments } from './UpdatesComments';
import AskedPhotos from './UpdatesAskedPhotos';
import { ReportedPhotos } from './UpdatesPhotos';
import SaidHere from './SaidHere';
import { saidPlace } from './saidPlace';
import { useConsoleOrg } from './useConsoleOrg';
import { useSectionLink } from './useSectionLink';
import { orgWords, viewerPrivileges } from './consoleView';
import { canManageChallenges } from './challengesView';
import { consoleIsReadOnly, readOnlyNote } from './billingView';
import { GYM_POST_STOPS_SHOWN } from '@app/shared';
import EmptyPage from '../../components/console/EmptyPage';
import ViewAll from '../../components/console/ViewAll';
import { rowsShown } from '../../components/console/rowsShown';
import { heldPress } from '../../components/console/floating';

// The gym's Updates, for staff (ROADMAP 19b-i, 19b-ii-a; spec Part 3 §15.2, §15.3): write a
// post with up to four photos, pin it to the top, remove it; let members post, answer the
// posts they report, and stop a person posting. `posts.manage`'s; the server refuses anyone
// else whatever this screen shows.

const newKey = () => globalThis.crypto.randomUUID();

function Composer({ gymId, gymName, words, said, onPosted }) {
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState([]);
  // One key a post: pressed again after a lost reply, the server answers with the post it kept.
  const [postKey, setPostKey] = useState(newKey);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const pickerRef = useRef(null);
  const writeRef = useRef(null);
  const chars = charsLine(body);
  // New, in the bar across the top, opens here (`#write`): the box in view, ready to type.
  // Each press is a new visit (`key`), so pressing it again on the same address works too.
  const { hash, key: visit } = useLocation();
  useEffect(() => {
    if (hash !== '#write') return;
    writeRef.current?.scrollIntoView?.({ block: 'center' });
    writeRef.current?.focus();
  }, [hash, visit]);

  const pick = async (files) => {
    setPreparing(true);
    const prepared = [];
    const unreadable = [];
    const tooBig = [];
    for (const file of files) {
      try {
        prepared.push(await preparePostPhoto(file));
      } catch (err) {
        (err.message === 'too_big' ? tooBig : unreadable).push(file.name);
      }
    }
    setPreparing(false);
    const added = addPostPhotos(photos, prepared);
    for (const unused of prepared.slice(prepared.length - added.left)) URL.revokeObjectURL?.(unused.preview);
    setPhotos(added.photos);
    setProblem(photoProblem({ unreadable, tooBig, left: added.left }));
  };

  const takeOff = (photo) => {
    URL.revokeObjectURL?.(photo.preview);
    setPhotos((list) => list.filter((p) => p.key !== photo.key));
    setProblem(null);
  };

  const post = async () => {
    setSending(true);
    setError(null);
    try {
      const done = await staffPostsService.add(
        gymId,
        postKey,
        body,
        photos.map((p) => p.base64),
      );
      for (const photo of photos) URL.revokeObjectURL?.(photo.preview);
      setBody('');
      setPhotos([]);
      setProblem(null);
      setPostKey(newKey());
      onPosted(done.post);
    } catch (err) {
      setError(errorText(err, "We couldn't post that. Please try again."));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="c-card p-4 md:p-5 flex flex-col gap-3" aria-label="Write a post" data-testid="composer">
      <label className="c-field">
        <span className="c-label">Write a post</span>
        <textarea
          ref={writeRef}
          className="c-area"
          rows={4}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setError(null);
          }}
          placeholder={`What's new at ${gymName}?`}
          aria-describedby="post-chars"
        />
        <span id="post-chars" className="c-hint" style={chars.over ? { color: 'var(--bad)' } : undefined}>
          {chars.text}
        </span>
      </label>

      {photos.length > 0 ? (
        <ul className="grid grid-cols-2 md:grid-cols-4 gap-2" aria-label="Photos on this post">
          {photos.map((photo, i) => (
            <li key={photo.key} className="relative rounded-[10px] overflow-hidden" style={{ aspectRatio: '1 / 1', background: 'var(--raise)' }}>
              <img src={photo.preview} alt={`Photo ${i + 1} of ${photos.length}`} className="w-full h-full object-cover" />
              <button
                type="button"
                aria-label={`Take photo ${i + 1} off this post`}
                onClick={() => takeOff(photo)}
                disabled={sending}
                className="c-icon-btn absolute top-1 right-1"
                style={{ background: 'var(--scrim)', color: 'var(--on-accent)' }}
              >
                <X aria-hidden="true" className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {problem !== null ? (
        <p className="c-s14 c-t1" role="alert">
          {problem}
        </p>
      ) : null}
      {error !== null ? (
        <p className="c-s14" role="alert" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <input
          ref={pickerRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          hidden
          aria-label="Choose photos"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length > 0) pick(files);
          }}
        />
        <button
          type="button"
          onClick={() => pickerRef.current?.click()}
          disabled={sending || preparing || photos.length >= POST_LIMITS.photos}
          className="c-btn c-btn-s"
        >
          <ImagePlus aria-hidden="true" className="w-[18px] h-[18px]" />
          {preparing ? 'Adding…' : 'Add photos'}
        </button>
        <span className="c-hint md:flex-grow">{`Up to ${POST_LIMITS.photos} photos. Where a photo was taken is never kept.`}</span>
        <button type="button" onClick={post} disabled={sending || preparing || !canPost(body, photos)} className="c-btn c-btn-p">
          {sending ? 'Posting…' : `Post to your ${words.people}`}
        </button>
      </div>
      <p className="c-hint">{`Every one of your ${words.people} in the app sees it right away. Nobody is emailed.`}</p>
      <SaidHere said={said} />
    </section>
  );
}

/** How many people stopped from posting show before View all, one under the other. */
const STOPPED_FIRST = 5;

export default function Updates() {
  const { orgSlug } = useParams();
  const { loading: orgLoading, error: orgError, org, notFound, reload } = useConsoleOrg(orgSlug);
  const gymId = org?.id ?? null;
  const words = orgWords(org?.orgType);
  const readOnly = consoleIsReadOnly(org);

  const [state, setState] = useState({ loading: true, error: null, refused: false, feed: null });
  /** The photos to check, the reported posts, comments and photos, and the people stopped from posting; null until read. */
  const [side, setSide] = useState({ asked: null, reported: null, reportedComments: null, reportedPhotos: null, stopped: null });
  // The bell opens Updates at the photos to check, or the reported posts, comments or photos (V1-d), once they are read.
  useSectionLink(side.asked !== null || side.reported !== null || side.reportedComments !== null || side.reportedPhotos !== null);
  /** Goes up when any comments open on the page should be read again. */
  const [commentsRefresh, setCommentsRefresh] = useState(0);
  const [switching, setSwitching] = useState(false);
  const [more, setMore] = useState({ loading: false, error: null });
  /** The post a pin or a removal is on its way for. */
  const [busy, setBusy] = useState(null);
  /** What the last press did, said where it was pressed (CLAUDE.md §4): `{ list, id, index, inRow, text, bad }`,
   *  `list` one of 'write', 'switch', 'stopped', 'reported' or 'posts'. */
  const [said, setSaid] = useState(null);
  const [reportedAll, setReportedAll] = useState(null);
  const [stoppedAll, setStoppedAll] = useState(false);
  /** `after`: how many posts there were before the first "Show older posts"; `closed`: "Show fewer posts" pressed since. */
  const [older, setOlder] = useState({ after: null, closed: false });
  const [viewing, setViewing] = useState(null);
  /** The person whose posts are open in a box. */
  const [person, setPerson] = useState(null);

  const loadSide = useCallback(() => {
    if (gymId === null) return Promise.resolve();
    // Read beside the posts: one that fails leaves its part of the page as it was.
    return Promise.allSettled([staffPostsService.reported(gymId), staffPostsService.stopped(gymId), staffCommentsService.reported(gymId), staffPicturesService.reported(gymId), askedPhotosService.list(gymId)]).then(([reported, stopped, reportedComments, reportedPhotos, asked]) =>
      setSide((was) => ({
        asked: asked.status === 'fulfilled' ? asked.value : was.asked,
        reported: reported.status === 'fulfilled' ? reported.value : was.reported,
        reportedComments: reportedComments.status === 'fulfilled' ? reportedComments.value : was.reportedComments,
        reportedPhotos: reportedPhotos.status === 'fulfilled' ? reportedPhotos.value : was.reportedPhotos,
        stopped: stopped.status === 'fulfilled' ? stopped.value : was.stopped,
      })),
    );
  }, [gymId]);

  const load = useCallback(() => {
    if (gymId === null) return Promise.resolve();
    loadSide();
    return staffPostsService.list(gymId).then(
      (feed) => setState({ loading: false, error: null, refused: false, feed }),
      (err) =>
        setState((s) => ({
          loading: false,
          error: errorText(err, "We couldn't load your updates."),
          refused: errorStatus(err) === 403,
          feed: s.feed,
        })),
    );
  }, [gymId, loadSide]);

  useEffect(() => {
    load();
  }, [load]);

  // Read again when the tab or window is shown again: members may have reported or commented meanwhile.
  useEffect(() => {
    const shown = () => {
      if (document.visibilityState !== 'visible') return;
      loadSide();
      setCommentsRefresh((n) => n + 1);
      // The switches and the numbers; older posts already loaded stay.
      if (gymId !== null) {
        staffPostsService.list(gymId).then(
          (page) => setState((s) => (s.feed === null ? s : { ...s, feed: withFreshFeed(s.feed, page) })),
          () => {},
        );
      }
    };
    document.addEventListener('visibilitychange', shown);
    return () => document.removeEventListener('visibilitychange', shown);
  }, [loadSide, gymId]);

  const onCommentCount = (postId, change) => {
    setState((s) => (s.feed === null ? s : { ...s, feed: withCommentCount(s.feed, postId, change) }));
    setSide((was) => (was.reported === null ? was : { ...was, reported: { ...was.reported, items: was.reported.items.map((item) => (item.post.id === postId ? { ...item, post: { ...item.post, commentCount: Math.max(0, item.post.commentCount + change) } } : item)) } }));
  };

  const onStopped = (userId, stopped) => {
    setState((s) => (s.feed === null ? s : { ...s, feed: withStopped(s.feed, userId, stopped) }));
    loadSide();
    setCommentsRefresh((n) => n + 1);
  };

  const onCommentAnswered = async () => {
    await loadSide();
    setCommentsRefresh((n) => n + 1);
  };

  const showMore = async () => {
    // Older posts already read, put out of sight by "Show fewer posts", come back as they were.
    if (older.closed) {
      setOlder((was) => ({ ...was, closed: false }));
      return;
    }
    const newest = postsBelow(state.feed, side.reported, side.asked).length;
    setOlder((was) => (was.after === null ? { ...was, after: newest } : was));
    setMore({ loading: true, error: null });
    try {
      const page = await staffPostsService.list(gymId, state.feed.next);
      setState((s) => (s.feed === null ? s : { ...s, feed: withPage(s.feed, page) }));
      setMore({ loading: false, error: null });
    } catch (err) {
      setMore({ loading: false, error: errorText(err, "We couldn't load more.") });
    }
  };

  /** The ids of a list as drawn now: where a sentence about one of its rows is said. */
  const idsOf = (list) => {
    if (list === 'reported') return (side.reported?.items ?? []).map((item) => item.post.id);
    if (list === 'stopped') return (side.stopped?.people ?? []).map((p) => p.userId);
    return state.feed === null ? [] : postsBelow(state.feed, side.reported, side.asked).map((p) => p.id);
  };

  /** A press on one post (pin, remove, keep, stop) or person, then the list as the server now has it. `list`: where
   *  it was pressed; `stays`: the row is still in its place after the press, so the sentence is said on it. */
  // The list is changed in place, so older posts already loaded stay where staff were.
  const act = async (post, request, done, change, list = 'posts', stays = true) => {
    const index = idsOf(list).indexOf(post.id);
    setBusy(post.id);
    setSaid(null);
    try {
      const answer = await request();
      setState((s) => (s.feed === null ? s : { ...s, feed: change(s.feed, answer) }));
      setSaid({ list, id: post.id, index, inRow: stays, text: typeof done === 'function' ? done(answer) : done, bad: false });
      await loadSide();
    } catch (err) {
      setSaid({ list, id: post.id, index, inRow: true, text: errorText(err, "We couldn't change that. Please try again."), bad: true });
      // Removed or pinned somewhere else in the meantime: show what is true now.
      if (errorStatus(err) === 404 || errorStatus(err) === 409) await load();
    } finally {
      setBusy(null);
    }
  };

  const switchTo = async (kind, on) => {
    const lines = kind === 'post' ? memberPostsSwitch(on, words) : memberCommentsSwitch(on, words);
    setSwitching(true);
    setSaid(null);
    try {
      if (kind === 'post') {
        const saved = await staffPostsService.setMembersCanPost(gymId, on);
        setState((s) => (s.feed === null ? s : { ...s, feed: { ...s.feed, membersCanPost: saved.membersCanPost } }));
      } else {
        const saved = await staffCommentsService.setMembersCanComment(gymId, on);
        setState((s) => (s.feed === null ? s : { ...s, feed: { ...s.feed, membersCanComment: saved.membersCanComment } }));
      }
      setSaid({ list: 'switch', id: kind, index: -1, inRow: true, text: on ? lines.on : lines.off, bad: false });
    } catch (err) {
      setSaid({ list: 'switch', id: kind, index: -1, inRow: true, text: errorText(err, "We couldn't change that. Please try again."), bad: true });
    } finally {
      setSwitching(false);
    }
  };

  // A result post leads to its challenge, for staff who run challenges.
  const challengeLink = canManageChallenges(viewerPrivileges(org)) ? (id) => `/console/${orgSlug}/challenges?challenge=${id}` : null;
  /** `list`: 'reported' for a post on the reported list, 'posts' for one below it. */
  const cardActions = (list) => ({
    challengeLink,
    commentsWhere: 'above',
    commentsRefresh,
    onCommentCount,
    onCommentsChanged: loadSide,
    onStopped,
    onPin: (p, pinned) =>
      act(
        p,
        () => staffPostsService.setPinned(gymId, p.id, pinned),
        pinned ? 'Pinned to the top.' : 'Unpinned.',
        (shown, answer) => withPinChange(shown, answer.post),
        list,
        // It moves to the top or back among the posts: said where it was pressed.
        false,
      ),
    onRemove: (p) =>
      act(
        p,
        () => staffPostsService.remove(gymId, p.id),
        removeBox(p, words).done,
        (shown) => withoutPost(shown, p.id),
        list,
        false,
      ),
    // Keep answers the reports this list showed, and none when another has arrived; the list is read again.
    onKeep: (p, item) =>
      act(
        p,
        () => staffPostsService.keep(gymId, p.id, item),
        (answer) => keepNote(answer, p, words),
        (shown, answer) => (answer.kept ? withKept(shown, p.id) : shown),
        list,
        false,
      ),
    // A post whose photos wait for the staff (44e) and that the list above has not reached.
    onAllow: (p) =>
      act(
        p,
        () => askedPhotosService.allowPost(gymId, p.id),
        (answer) => allowedPhotoNote(answer, words, 'post'),
        (shown, answer) => withAllowed(shown, p.id, answer.hidden === null),
        list,
      ),
    onStop: (p, stopped) =>
      act(
        p,
        () => staffPostsService.setStopped(gymId, p.authorId, stopped),
        stopped ? stopBox(p.author.name).done : stopBox(p.author.name).undone,
        (shown) => withStopped(shown, p.authorId, stopped),
        list,
      ),
    onOpen: (p, index) => setViewing({ post: p, index }),
    onPerson: (p) => setPerson(personOf(p)),
  });

  if (orgLoading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your business…" newLook />
      </div>
    );
  }
  if (orgError !== null) {
    return (
      <div className="c-page">
        <ConsoleFailed message={orgError} onRetry={reload} newLook />
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="c-page">
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">We couldn&apos;t find a business you own or work for at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your businesses
          </Link>
        </section>
      </div>
    );
  }

  const feed = state.feed;
  const reported = side.reported;
  const all = feed === null ? [] : postsBelow(feed, reported, side.asked);
  const postsShown = older.closed ? older.after : Infinity;
  const none = feed !== null && feed.pinned.length + feed.posts.length === 0;
  const stoppedPeople = side.stopped?.people ?? [];
  const switchLines = feed === null ? null : memberPostsSwitch(feed.membersCanPost, words);
  const commentSwitchLines = feed === null ? null : memberCommentsSwitch(feed.membersCanComment, words);
  const waiting = reported === null ? null : reportedMore(reported);
  const saidIn = (list) => (said !== null && said.list === list ? said : null);
  const postsSaid = saidPlace(saidIn('posts'), all.map((p) => p.id));
  const reportedSaid = saidPlace(saidIn('reported'), (reported?.items ?? []).map((item) => item.post.id));
  const stoppedSaid = saidPlace(saidIn('stopped'), stoppedPeople.map((p) => p.userId));
  const reportedShown = rowsShown(reportedAll, REPORTED_FIRST, reportedSaid.at);
  // After View fewer the rest are only out of sight: a reply being typed on one of them is kept.
  const reportedRows = reported === null ? [] : reportedAll === null ? reported.items.slice(0, reportedShown) : reported.items;
  const noteRow = (key) => (
    <li key={key} className="list-none">
      <SaidHere said={said} />
    </li>
  );
  const switchRow = (kind, lines, on) => (
    <div className="c-row flex-wrap" data-testid={kind === 'post' ? 'members-can-post' : 'members-can-comment'}>
      <div className="flex flex-col gap-0.5 min-w-0 flex-grow" style={{ flexBasis: 180 }}>
        <span className="c-s15 c-w6 c-t1">{lines.label}</span>
        <span className="c-s14 c-t2">{lines.line}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={lines.label}
        disabled={readOnly || switching}
        onClick={() => switchTo(kind, !on)}
        className={on ? 'c-switch c-switch-on' : 'c-switch'}
      />
      {said !== null && said.list === 'switch' && said.id === kind ? <SaidHere said={said} className="w-full" /> : null}
    </div>
  );
  const sideShown = switchLines !== null || stoppedPeople.length > 0 || stoppedSaid.at !== -1;
  return (
    <BusinessClockContext.Provider value={org}>
      <div className="c-page c-com">
        <header className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">Updates</h1>
          <p className="c-sub">{`News from ${org.name} that your ${words.people} read in their app`}</p>
        </header>

        {readOnly && !state.refused ? (
          <section className="c-card p-5 md:p-6">
            <p className="c-s15 c-t2">{`${readOnlyNote(org?.orgType)} Your ${words.people} can't see these posts until then.`}</p>
          </section>
        ) : null}

        {state.refused ? (
          <section className="c-card p-5 md:p-6">
            <p className="c-s15 c-t2">{state.error}</p>
          </section>
        ) : (
          <div className="c-upd-grid">
            {!readOnly && gymId !== null ? (
              <div className="c-upd-write">
                <Composer
                  gymId={gymId}
                  gymName={org.name}
                  words={words}
                  said={saidIn('write')}
                  onPosted={() => {
                    setSaid({ list: 'write', id: null, index: -1, inRow: true, text: `Posted. Your ${words.people} can see it now.`, bad: false });
                    load();
                  }}
                />
              </div>
            ) : null}

            {sideShown ? (
              <aside className="c-upd-side" aria-label="Who can post">
                {switchLines !== null ? (
                  <section className="c-card" aria-label={`What your ${words.people} can do`}>
                    {switchRow('post', switchLines, feed.membersCanPost)}
                    {switchRow('comment', commentSwitchLines, feed.membersCanComment)}
                  </section>
                ) : null}

                {stoppedPeople.length > 0 || stoppedSaid.at !== -1 ? (
                  <section className="c-card flex flex-col" aria-label="Stopped from posting and commenting" data-testid="stopped">
                    <div className="px-4 md:px-5 pt-4 pb-2 flex flex-col gap-1">
                      {/* The server sends the newest 200 and no total: at 200 the heading carries no count. */}
                      <h2 className="c-s15 c-w6 c-t1">
                        {stoppedPeople.length >= GYM_POST_STOPS_SHOWN ? 'Stopped from posting and commenting' : `Stopped from posting and commenting (${stoppedPeople.length.toLocaleString('en')})`}
                      </h2>
                      <p className="c-s14 c-t2">They can read and react, but not post or comment, until you let them again.</p>
                      {stoppedPeople.length >= GYM_POST_STOPS_SHOWN ? (
                        <p className="c-s14 c-t2">{`Showing the ${GYM_POST_STOPS_SHOWN} stopped most recently. If more are stopped, they can be let back from a post or comment of theirs.`}</p>
                      ) : null}
                    </div>
                    <ul className={stoppedPeople.length > STOPPED_FIRST ? 'c-upd-many' : undefined}>
                      {stoppedPeople.map((one, i) => [
                        stoppedSaid.at === i ? noteRow('said') : null,
                        <li key={one.userId} className={`c-row flex-wrap${i >= STOPPED_FIRST && !stoppedAll ? ' c-upd-later' : ''}`} data-testid="stopped-person">
                          <span className="c-s15 c-t1 min-w-0 flex-grow break-words" style={{ flexBasis: 120 }}>
                            {one.name ?? 'No name yet'}
                          </span>
                          <button
                            type="button"
                            disabled={readOnly || busy === one.userId}
                            onClick={() =>
                              act(
                                { id: one.userId },
                                () => staffPostsService.setStopped(gymId, one.userId, false),
                                stopBox(one.name).undone,
                                (shown) => withStopped(shown, one.userId, false),
                                'stopped',
                                false,
                              )
                            }
                            className="c-btn c-btn-s c-btn-sm"
                          >
                            <UserCheck aria-hidden="true" className="w-4 h-4" />
                            Let them post and comment again
                          </button>
                          {stoppedSaid.inRow === one.userId ? <SaidHere said={said} className="w-full" /> : null}
                        </li>,
                      ])}
                      {stoppedSaid.at !== -1 && stoppedSaid.at >= stoppedPeople.length ? noteRow('said-end') : null}
                    </ul>
                    <ViewAll
                      all={stoppedAll}
                      onChange={setStoppedAll}
                      count={stoppedPeople.length}
                      first={STOPPED_FIRST}
                      label={`View all ${stoppedPeople.length.toLocaleString('en')}`}
                      className="c-btn c-btn-link c-upd-all c-touch self-start mx-4 md:mx-5 mb-3"
                    />
                  </section>
                ) : null}
              </aside>
            ) : null}

            <div className="c-upd-feed">
              {side.asked !== null ? (
                <AskedPhotos
                  gymId={gymId}
                  gymName={org.name}
                  asked={side.asked}
                  words={words}
                  readOnly={readOnly}
                  onAnswered={load}
                  onStopped={onStopped}
                  onOpen={(p, index) => setViewing({ post: p, index })}
                  onPerson={(p) => setPerson(personOf(p))}
                />
              ) : null}

              {reported !== null && (reported.items.length > 0 || reportedSaid.at !== -1) ? (
                <section id="reported" className="flex flex-col gap-3" aria-label="Reported posts" data-testid="reported">
                  {reported.items.length > 0 ? (
                    <div className="flex flex-col gap-1">
                      <h2 className="c-s15 c-w6 c-t1 flex items-center gap-2">
                        <Flag aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--warn)' }} />
                        {reportedTitle(reported.total)}
                      </h2>
                      <p className="c-s14 c-t2">{reportedHelp(words)}</p>
                      {waiting !== null ? <p className="c-s14 c-t2">{waiting}</p> : null}
                    </div>
                  ) : null}
                  <ul className="flex flex-col gap-3">
                    {reportedRows.map((item, i) => [
                      reportedSaid.at === i && i < reportedShown ? noteRow('said') : null,
                      <PostCard
                        key={item.post.id}
                        later={i >= reportedShown}
                        gymId={gymId}
                        gymName={reported.gymName}
                        post={item.post}
                        report={item}
                        pinnedCount={0}
                        words={words}
                        readOnly={readOnly}
                        busy={busy === item.post.id}
                        said={reportedSaid.inRow === item.post.id ? said : null}
                        {...cardActions('reported')}
                      />,
                    ])}
                    {reportedSaid.at !== -1 && reportedSaid.at >= Math.min(reportedShown, reportedRows.length) ? noteRow('said-end') : null}
                  </ul>
                  <ViewAll
                    all={reportedAll}
                    onChange={setReportedAll}
                    count={reported.items.length}
                    first={REPORTED_FIRST}
                    shown={reportedShown}
                    label={`View all ${reported.items.length.toLocaleString('en')} reported posts`}
                    className="c-btn c-btn-s self-start"
                  />
                </section>
              ) : null}

              {side.reportedComments !== null ? (
                <ReportedComments
                  gymId={gymId}
                  gymName={org.name}
                  reported={side.reportedComments}
                  words={words}
                  readOnly={readOnly}
                  refresh={commentsRefresh}
                  onAnswered={onCommentAnswered}
                  onCount={onCommentCount}
                  onStopped={onStopped}
                />
              ) : null}

              {side.reportedPhotos !== null ? (
                <ReportedPhotos gymId={gymId} reported={side.reportedPhotos} words={words} readOnly={readOnly} onAnswered={loadSide} onStopped={onStopped} />
              ) : null}

              {state.loading ? <ConsoleLoading label="Loading your updates…" newLook /> : null}
              {!state.loading && feed === null ? <ConsoleFailed message={state.error} onRetry={load} newLook /> : null}

              {none && postsSaid.at === -1 ? (
                <section className="c-card p-5 md:p-6">
                  <EmptyPage page="updates" words={`No posts yet. A post is news or a photo your ${words.people} see in their app.${readOnly ? '' : ' Write your first one above.'}`} />
                </section>
              ) : null}

              {all.length > 0 || postsSaid.at !== -1 ? (
                <section className="flex flex-col gap-3" aria-label="Posts">
                  <h2 className="c-s15 c-w6 c-t1">Posts</h2>
                  <ul className="flex flex-col gap-3">
                    {all.map((post, i) => [
                      postsSaid.at === i && i < postsShown ? noteRow('said') : null,
                      <PostCard
                        key={post.id}
                        later={i >= postsShown}
                        gymId={gymId}
                        gymName={feed.gymName}
                        post={post}
                        pinnedCount={feed.pinned.length}
                        reportedRead={reported !== null}
                        words={words}
                        readOnly={readOnly}
                        busy={busy === post.id}
                        said={postsSaid.inRow === post.id ? said : null}
                        {...cardActions('posts')}
                      />,
                    ])}
                    {postsSaid.at !== -1 && postsSaid.at >= Math.min(postsShown, all.length) ? noteRow('said-end') : null}
                  </ul>
                </section>
              ) : null}

              {feed !== null && (feed.next !== null || older.after !== null) ? (
                <div className="flex flex-wrap items-center gap-3">
                  {feed.next !== null || (older.closed && all.length > older.after) ? (
                    <button type="button" onClick={showMore} disabled={more.loading} className="c-btn c-btn-s">
                      {more.loading ? 'Loading…' : 'Show older posts'}
                    </button>
                  ) : null}
                  {older.after !== null && !older.closed && all.length > older.after ? (
                    <button type="button" onClick={(e) => heldPress(e.currentTarget, () => setOlder((was) => ({ ...was, closed: true })))} disabled={more.loading} className="c-btn c-btn-s">
                      Show fewer posts
                    </button>
                  ) : null}
                  {more.error !== null ? (
                    <span className="c-s14" role="alert" style={{ color: 'var(--bad)' }}>
                      {more.error}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        )}

        {person !== null ? (
          <PersonPostsBox gymId={gymId} gymName={org.name} person={person} words={words} readOnly={readOnly} onClose={() => setPerson(null)} onChanged={load} />
        ) : null}

        {viewing !== null ? (
          <PhotoViewer
            photos={viewing.post.photos.map((photo, i) => ({
              key: photo.id,
              src: postPhotoUrl({ gymId, postId: viewing.post.id, photoId: photo.id }),
              alt: `Photo ${i + 1} of ${viewing.post.photos.length}`,
            }))}
            index={viewing.index}
            onIndex={(index) => setViewing((v) => (v === null ? v : { ...v, index }))}
            onClose={() => setViewing(null)}
          />
        ) : null}
      </div>
    </BusinessClockContext.Provider>
  );
}
