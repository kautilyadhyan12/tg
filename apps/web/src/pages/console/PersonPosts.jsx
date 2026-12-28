import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { askedPhotosService, postPhotoUrl, staffPostsService } from '../../api/postsApi';
import { errorStatus, errorText } from '../../api/orgsApi';
import PhotoViewer from '../../components/common/PhotoViewer';
import { allowedPhotoNote } from '../../components/gym/picturesView';
import { removeBox, staffPersonPosts, stopBox, withAllowed, withPage, withStopped, withoutPost } from '../../components/gym/postsView';
import { withCommentCount } from '../../components/gym/commentsConsoleView';
import PostCard from './UpdatesPostCard';
import SaidHere from './SaidHere';
import { PersonPhotoRow } from './UpdatesPhotos';
import { saidPlace } from './saidPlace';

// ONE PERSON'S POSTS, FOR STAFF (spec Part 3 §15.2, §15.5; ROADMAP 19b-ii-c): what they
// posted as a member, newest first, each with Remove post and Stop posting and commenting. On a
// person's panel on the Leaderboard page and in a box opened from a name on Updates.
// `posts.manage`'s; the server refuses anyone else whatever this screen shows.

export default function PersonPosts({ gymId, gymName, person, words, readOnly, heading = true, onChanged = null, onLeave }) {
  const [state, setState] = useState({ loading: true, error: null, feed: null });
  const [more, setMore] = useState({ loading: false, error: null });
  const [busy, setBusy] = useState(null);
  /** What the last press did, said on the post or at the place of one removed: `{ id, index, inRow, text, bad }`. */
  const [said, setSaid] = useState(null);
  const [viewing, setViewing] = useState(null);
  const lines = staffPersonPosts(person.name, words);

  const load = useCallback(
    () =>
      staffPostsService.person(gymId, person.userId).then(
        (page) => setState({ loading: false, error: null, feed: { pinned: [], ...page } }),
        (err) => setState({ loading: false, error: errorText(err, "We couldn't load their posts."), feed: null }),
      ),
    [gymId, person.userId],
  );
  useEffect(() => {
    load();
  }, [load]);

  const showMore = async () => {
    setMore({ loading: true, error: null });
    try {
      const page = await staffPostsService.person(gymId, person.userId, state.feed.next);
      setState((s) => (s.feed === null ? s : { ...s, feed: withPage(s.feed, page) }));
      setMore({ loading: false, error: null });
    } catch (err) {
      setMore({ loading: false, error: errorText(err, "We couldn't load more.") });
    }
  };

  /** `stays`: the post is still on the list after the press (a stop), so the sentence is said on it. */
  const act = async (post, request, done, change, stays) => {
    const index = (state.feed?.posts ?? []).findIndex((p) => p.id === post.id);
    setBusy(post.id);
    setSaid(null);
    try {
      const answer = await request();
      setState((s) => (s.feed === null ? s : { ...s, feed: change(s.feed, answer) }));
      setSaid({ id: post.id, index, inRow: stays, text: typeof done === 'function' ? done(answer) : done, bad: false });
      if (onChanged !== null) onChanged();
    } catch (err) {
      setSaid({ id: post.id, index, inRow: true, text: errorText(err, "We couldn't change that. Please try again."), bad: true });
      // Removed somewhere else in the meantime: show what is true now.
      if (errorStatus(err) === 404) await load();
    } finally {
      setBusy(null);
    }
  };

  const feed = state.feed;
  const where = saidPlace(said, (feed?.posts ?? []).map((p) => p.id));
  const note = (key) => (
    <li key={key} className="list-none">
      <SaidHere said={said} />
    </li>
  );
  return (
    <section className="flex flex-col gap-3" aria-label={lines.title} data-testid="person-posts">
      <PersonPhotoRow gymId={gymId} person={person} words={words} readOnly={readOnly} onChanged={onChanged} />
      {heading ? <h3 className="c-s16 c-w6 c-t1">{lines.title}</h3> : null}
      {state.loading ? <p className="c-s14 c-t2">Loading…</p> : null}
      {state.error !== null ? (
        <p className="c-s14 c-t1" role="alert">
          {state.error}
        </p>
      ) : null}
      {feed !== null && feed.posts.length === 0 && where.at === -1 ? <p className="c-s14 c-t2">{lines.empty}</p> : null}
      {feed !== null && (feed.posts.length > 0 || where.at !== -1) ? (
        <ul className="flex flex-col gap-3">
          {feed.posts.map((post, i) => [
            where.at === i ? note('said') : null,
            <PostCard
              key={post.id}
              gymId={gymId}
              gymName={gymName}
              post={post}
              words={words}
              readOnly={readOnly}
              busy={busy === post.id}
              said={where.inRow === post.id ? said : null}
              onAllow={(p) => act(p, () => askedPhotosService.allowPost(gymId, p.id), (answer) => allowedPhotoNote(answer, words, 'post'), (shown, answer) => withAllowed(shown, p.id, answer.hidden === null), true)}
              onRemove={(p) => act(p, () => staffPostsService.remove(gymId, p.id), removeBox(p, words).done, (shown) => withoutPost(shown, p.id), false)}
              onStop={(p, stopped) =>
                act(
                  p,
                  () => staffPostsService.setStopped(gymId, p.authorId, stopped),
                  stopped ? stopBox(p.author.name).done : stopBox(p.author.name).undone,
                  (shown) => withStopped(shown, p.authorId, stopped),
                  true,
                )
              }
              onOpen={(p, index) => setViewing({ post: p, index })}
              onCommentCount={(id, change) => setState((s) => (s.feed === null ? s : { ...s, feed: withCommentCount(s.feed, id, change) }))}
              onCommentsChanged={() => onChanged?.()}
              onCommentsLeave={onLeave}
              onStopped={(userId, stopped) => {
                setState((s) => (s.feed === null ? s : { ...s, feed: withStopped(s.feed, userId, stopped) }));
                onChanged?.();
              }}
            />,
          ])}
          {where.at !== -1 && where.at >= feed.posts.length ? note('said-end') : null}
        </ul>
      ) : null}
      {feed !== null && feed.next !== null ? (
        <div className="flex items-center gap-3">
          <button type="button" onClick={showMore} disabled={more.loading} className="c-btn c-btn-s c-btn-sm">
            {more.loading ? 'Loading…' : 'Show older posts'}
          </button>
          {more.error !== null ? (
            <span className="c-s14" role="alert" style={{ color: 'var(--bad)' }}>
              {more.error}
            </span>
          ) : null}
        </div>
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
    </section>
  );
}

/** The same list in a box over the page, opened from a name on Updates. */
export function PersonPostsBox({ gymId, gymName, person, words, readOnly, onClose, onChanged }) {
  // The page behind holds still while the box is open.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  // The box is headed as the list is: "Wendy Writer's posts".
  const title = staffPersonPosts(person.name, words).title;
  return (
    <div className="fixed inset-0 z-50" style={{ background: 'var(--scrim)' }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="person-posts-box"
        className="c-sheet absolute inset-x-0 bottom-0 top-16 md:top-16 md:bottom-auto md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-[600px] md:max-h-[calc(100%-96px)] flex flex-col rounded-t-[20px] md:rounded-[20px] border"
        style={{ borderColor: 'var(--raise-line)' }}
      >
        <div className="flex items-center gap-3 pl-4 pr-2 pt-3 md:px-7 md:pt-6 md:pb-2">
          <h2 className="c-h2 flex-grow" style={{ fontSize: 22, lineHeight: '28px', fontWeight: 700 }}>
            {title}
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="c-icon-btn">
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>
        <div className="px-4 pt-2 pb-4 md:px-7 md:pt-3 md:pb-6 overflow-y-auto overscroll-contain flex-grow min-h-0">
          <PersonPosts gymId={gymId} gymName={gymName} person={person} words={words} readOnly={readOnly} heading={false} onChanged={onChanged} onLeave={onClose} />
        </div>
        <div className="flex px-4 pt-3 pb-5 md:px-7 md:py-4 border-t md:justify-end" style={{ borderColor: 'var(--line)', background: 'var(--card)' }}>
          <button type="button" onClick={onClose} className="c-btn c-btn-s c-btn-lg">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
