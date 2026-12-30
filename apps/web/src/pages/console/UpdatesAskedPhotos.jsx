import { useState } from 'react';
import { Check, ShieldQuestion, Trash2, UserX } from 'lucide-react';
import { askedPhotosService, staffPicturesService, staffPostsService } from '../../api/postsApi';
import { errorStatus, errorText } from '../../api/orgsApi';
import { ConfirmInline } from '../../components/console/ConsoleStates';
import { usePostedText } from '../../components/console/businessClock';
import { intoView } from '../../components/console/intoView';
import { rowsShown } from '../../components/console/rowsShown';
import ViewAll from '../../components/console/ViewAll';
import { LOOK_FIRST, allowedPhotoNote, askedPhotoLine, askedPhotosHelp, askedPhotosTitle, photoPersonName, removeAskedBox, reportedPhotosMore } from '../../components/gym/picturesView';
import { removeBox, stopBox } from '../../components/gym/postsView';
import { UPDATES_ASKED } from './attentionView';
import CoveredPhoto from './CoveredPhoto';
import SaidHere from './SaidHere';
import { saidPlace } from './saidPlace';
import PostCard from './UpdatesPostCard';
import { PersonPhoto } from './UpdatesPhotos';

// PHOTOS TO CHECK (ROADMAP Stage 5 item 44e): the ones KWAZO's check refused whose person asked the staff, on Updates above
// the reported posts. Each is covered until somebody chooses to look, and is allowed only after that. `posts.manage`'s; the
// server refuses anyone else whatever this screen shows.

const ASKED_FIRST = 3;
const idOf = (item) => (item.kind === 'post' ? item.post.id : item.pictureId);

/** One person's own photo: whose, and Allow, Remove and Stop. */
function OwnPhoto({ gymId, item, readOnly, busy, said, onAllow, onRemove, onStop }) {
  const postedText = usePostedText();
  const [looked, setLooked] = useState(false);
  /** Which box is open: null, 'remove' or 'stop'. */
  const [asking, setAsking] = useState(null);
  const { person } = item;
  const box = asking === 'stop' ? stopBox(person.name) : removeAskedBox(person.name);
  return (
    <li className="c-card p-4 md:p-5 flex flex-col gap-3" data-testid="asked-photo">
      <p className="c-s14 c-w6 flex items-start gap-2" style={{ color: 'var(--warn)' }}>
        <ShieldQuestion aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>{askedPhotoLine(person.name)}</span>
      </p>
      <div className="flex flex-wrap items-center gap-4">
        {looked ? <PersonPhoto gymId={gymId} pictureId={item.pictureId} name={person.name} initials={person.initials} size={160} /> : <CoveredPhoto size={160} onShow={() => setLooked(true)} />}
        <span className="min-w-0 flex-grow flex flex-col gap-1" style={{ flexBasis: 160 }}>
          <span className="c-s15 c-w6 c-t1 break-words">{photoPersonName(person.name)}</span>
          <span className="c-s14 c-t2">Their own photo, shown beside their name</span>
          <span className="c-s14 c-t2">{`Asked ${postedText(item.askedAt)}`}</span>
        </span>
      </div>
      {readOnly ? null : asking !== null ? (
        <div role="group" aria-label={box.title} ref={intoView} className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
          <p className="c-s15 c-w6 c-t1">{box.title}</p>
          <ConfirmInline newLook question={box.line} confirmLabel={box.confirm} cancelLabel={box.cancel} busy={busy} onConfirm={() => (asking === 'stop' ? onStop(item) : onRemove(item))} onCancel={() => setAsking(null)} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
          <button type="button" disabled={busy || !looked} onClick={() => onAllow(item)} className="c-btn c-btn-s c-btn-sm">
            <Check aria-hidden="true" className="w-4 h-4" />
            Allow photo
          </button>
          <button type="button" disabled={busy} onClick={() => setAsking('remove')} className="c-btn c-btn-d c-btn-sm">
            <Trash2 aria-hidden="true" className="w-4 h-4" />
            Remove photo
          </button>
          <button type="button" disabled={busy} onClick={() => setAsking('stop')} className="c-btn c-btn-d c-btn-sm">
            <UserX aria-hidden="true" className="w-4 h-4" />
            Stop posting and commenting
          </button>
          {looked ? null : <span className="c-s14 c-t2">{LOOK_FIRST}</span>}
        </div>
      )}
      <SaidHere said={said} />
    </li>
  );
}

/** `onAnswered`: one was allowed or removed, so the page reads its lists again. `onOpen`, `onPerson`: as on any post. */
export default function AskedPhotos({ gymId, gymName, asked, words, readOnly, onAnswered, onStopped, onOpen, onPerson }) {
  const [busy, setBusy] = useState(null);
  /** What the last press did, said where it was pressed: `{ id, index, inRow, text, bad }`. */
  const [said, setSaid] = useState(null);
  const [all, setAll] = useState(null);
  const ids = asked.items.map(idOf);

  /** `stays`: the row is still in its place after the press (a stop), so the sentence is said on it. */
  const act = async (id, request, done, stays = false) => {
    const index = ids.indexOf(id);
    setBusy(id);
    setSaid(null);
    try {
      const answer = await request();
      setSaid({ id, index, inRow: stays, text: typeof done === 'function' ? done(answer) : done, bad: false });
      await onAnswered();
    } catch (err) {
      setSaid({ id, index, inRow: true, text: errorText(err, "We couldn't change that. Please try again."), bad: true });
      // Taken away by its person, or answered by somebody else: show what is true now.
      if (errorStatus(err) === 404) await onAnswered();
    } finally {
      setBusy(null);
    }
  };
  const stop = (id, person, stopped = true) =>
    act(
      id,
      async () => {
        await staffPostsService.setStopped(gymId, person.userId, stopped);
        onStopped(person.userId, stopped);
      },
      stopped ? stopBox(person.name).done : stopBox(person.name).undone,
      true,
    );

  if (ids.length === 0 && said === null) return null;
  const where = saidPlace(said, ids);
  const note = (key) => (
    <li key={key} className="list-none">
      <SaidHere said={said} />
    </li>
  );
  const shown = rowsShown(all, ASKED_FIRST, where.at);
  const rows = asked.items.slice(0, shown);
  const waiting = reportedPhotosMore(asked);
  return (
    <section id={UPDATES_ASKED} className="flex flex-col gap-3" aria-label="Photos to check" data-testid="photos-to-check">
      {ids.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h2 className="c-s15 c-w6 c-t1 flex items-center gap-2">
            <ShieldQuestion aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--warn)' }} />
            {askedPhotosTitle(asked.total)}
          </h2>
          <p className="c-s14 c-t2">{askedPhotosHelp(words)}</p>
          {waiting !== null ? <p className="c-s14 c-t2">{waiting}</p> : null}
        </div>
      ) : null}
      <ul className="flex flex-col gap-3">
        {/* One flat list, so a row keeps its own state (looked at, a box open) when the one above it leaves. */}
        {rows.flatMap((item, i) => {
          const id = idOf(item);
          const row = { gymId, words, readOnly, busy: busy === id, said: where.inRow === id ? said : null };
          return [
            where.at === i ? note('said') : null,
            item.kind === 'post' ? (
              <PostCard
                key={id}
                {...row}
                gymName={gymName}
                post={item.post}
                onAllow={(p) => act(p.id, () => askedPhotosService.allowPost(gymId, p.id), (answer) => allowedPhotoNote(answer, words, 'post'))}
                onRemove={(p) => act(p.id, () => staffPostsService.remove(gymId, p.id), removeBox(p, words).done)}
                onStop={(p, stopped) => stop(p.id, { userId: p.authorId, name: p.author.name }, stopped)}
                onOpen={onOpen}
                onPerson={onPerson}
              />
            ) : (
              <OwnPhoto
                key={id}
                {...row}
                item={item}
                onAllow={(one) => act(one.pictureId, () => askedPhotosService.allowPicture(gymId, one.pictureId), (answer) => allowedPhotoNote(answer, words, 'own'))}
                onRemove={(one) => act(one.pictureId, () => staffPicturesService.remove(gymId, one.pictureId), removeAskedBox(one.person.name).done)}
                onStop={(one) => stop(one.pictureId, one.person)}
              />
            ),
          ];
        })}
        {where.at !== -1 && where.at >= rows.length ? note('said-end') : null}
      </ul>
      <ViewAll
        all={all}
        onChange={setAll}
        count={asked.items.length}
        first={ASKED_FIRST}
        shown={shown}
        label={`View all ${asked.items.length.toLocaleString('en')} photos to check`}
        className="c-btn c-btn-s self-start"
      />
    </section>
  );
}
