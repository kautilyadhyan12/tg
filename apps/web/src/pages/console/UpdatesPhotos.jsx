import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, EyeOff, Flag, Trash2, UserCheck, UserX } from 'lucide-react';
import { askedPhotosService, personPhotoUrl, staffPicturesService, staffPostsService } from '../../api/postsApi';
import { errorStatus, errorText } from '../../api/orgsApi';
import { ConfirmInline } from '../../components/console/ConsoleStates';
import { usePostedText } from '../../components/console/businessClock';
import { intoView } from '../../components/console/intoView';
import { rowsShown } from '../../components/console/rowsShown';
import ViewAll from '../../components/console/ViewAll';
import { LOOK_FIRST, allowedPhotoNote, askedPhotoHidden, changedPhotoNote, hiddenPhotoNote, keptPhotoNote, photoPersonName, removePhotoBox, reportedPhotosHelp, reportedPhotosMore, reportedPhotosTitle } from '../../components/gym/picturesView';
import { reportNotesTitle, reportedLine, stopBox } from '../../components/gym/postsView';
import CoveredPhoto from './CoveredPhoto';
import SaidHere from './SaidHere';
import { saidPlace } from './saidPlace';
import { avatarClass } from './personTone';

// PEOPLE'S OWN PHOTOS IN THE CONSOLE (ROADMAP Stage 5 item 44d): the reported ones on Updates, under the reported
// comments, and one person's in the box of their posts. `posts.manage`'s; the server refuses anyone else whatever
// this screen shows.

const REPORTED_FIRST = 3;

/** A person's photo, or their initials once it cannot be shown. */
export function PersonPhoto({ gymId, pictureId, name, initials, size }) {
  const [gone, setGone] = useState(false);
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.34), fontSize: Math.max(14, Math.round(size * 0.34)) };
  if (gone || pictureId === null) {
    return (
      <span className={avatarClass(name, 'flex-shrink-0')} style={box} aria-hidden="true">
        {initials === '' ? 'M' : initials}
      </span>
    );
  }
  return (
    <img
      src={personPhotoUrl({ gymId, pictureId })}
      alt={`${photoPersonName(name)}'s photo`}
      onError={() => setGone(true)}
      className="object-cover flex-shrink-0"
      style={box}
      data-testid="person-photo"
    />
  );
}

function RemoveAsk({ name, busy, onConfirm, onCancel }) {
  const box = removePhotoBox(name);
  return (
    <div role="group" aria-label={box.title} ref={intoView} className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
      <p className="c-s15 c-w6 c-t1">{box.title}</p>
      <ConfirmInline newLook question={box.line} confirmLabel={box.confirm} cancelLabel={box.cancel} busy={busy} onConfirm={onConfirm} onCancel={onCancel} />
    </div>
  );
}

/** One reported photo: why, whose, and Keep, Remove and Stop. */
function ReportedPhoto({ gymId, item, words, readOnly, busy, said, onKeep, onRemove, onStop }) {
  const postedText = usePostedText();
  const [asking, setAsking] = useState(null);
  const { person } = item;
  const stop = stopBox(person.name);
  const hidden = hiddenPhotoNote(item, words, readOnly);
  const changed = changedPhotoNote(item);
  const noteTitle = reportNotesTitle(item);
  return (
    <li className="c-card p-4 md:p-5 flex flex-col gap-3" data-testid="reported-photo">
      <p className="c-s14 c-w6 flex items-start gap-2" style={{ color: 'var(--warn)' }}>
        <Flag aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>{reportedLine(item)}</span>
      </p>
      {noteTitle !== null ? (
        <div className="rounded-[14px] p-4 flex flex-col gap-2" style={{ background: 'var(--raise)' }} data-testid="photo-report-notes">
          <p className="c-s14 c-t2">{noteTitle}</p>
          <ul className="flex flex-col gap-2">
            {item.notes.map((note, i) => (
              // Read once and never reordered: its position is its key.
              <li key={i} className="c-s14 c-t1 whitespace-pre-wrap break-words">
                {`“${note}”`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {hidden !== null ? (
        <p className="c-s14 c-w6 flex items-start gap-2" style={{ color: 'var(--warn)' }} data-testid="photo-hidden-note">
          <EyeOff aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{hidden}</span>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-4">
        {/* Large enough to see what is in it. */}
        <PersonPhoto gymId={gymId} pictureId={item.pictureId} name={person.name} initials={person.initials} size={160} />
        <span className="min-w-0 flex-grow flex flex-col gap-1" style={{ flexBasis: 160 }}>
          <span className="c-s15 c-w6 c-t1 break-words">{photoPersonName(person.name)}</span>
          <span className="c-s14 c-t2">{`First reported ${postedText(item.firstReportedAt)}`}</span>
          {changed !== null ? <span className="c-s14 c-t2">{changed}</span> : null}
          {item.stopped ? <span className="c-tag c-tag-warn self-start">Stopped from posting and commenting</span> : null}
        </span>
      </div>
      {readOnly ? null : asking === 'remove' ? (
        <RemoveAsk name={person.name} busy={busy} onConfirm={() => onRemove(item)} onCancel={() => setAsking(null)} />
      ) : asking === 'stop' ? (
        <div role="group" aria-label={stop.title} ref={intoView} className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
          <p className="c-s15 c-w6 c-t1">{stop.title}</p>
          <ConfirmInline newLook question={stop.line} confirmLabel={stop.confirm} cancelLabel={stop.cancel} busy={busy} onConfirm={() => onStop(item, true).then(() => setAsking(null))} onCancel={() => setAsking(null)} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
          <button type="button" disabled={busy} onClick={() => onKeep(item)} className="c-btn c-btn-s c-btn-sm">
            <Check aria-hidden="true" className="w-4 h-4" />
            Keep photo
          </button>
          <button type="button" disabled={busy} onClick={() => setAsking('remove')} className="c-btn c-btn-d c-btn-sm">
            <Trash2 aria-hidden="true" className="w-4 h-4" />
            Remove photo
          </button>
          <button type="button" disabled={busy} onClick={() => (item.stopped ? onStop(item, false) : setAsking('stop'))} className={item.stopped ? 'c-btn c-btn-s c-btn-sm' : 'c-btn c-btn-d c-btn-sm'}>
            {item.stopped ? <UserCheck aria-hidden="true" className="w-4 h-4" /> : <UserX aria-hidden="true" className="w-4 h-4" />}
            {item.stopped ? 'Let them post and comment again' : 'Stop posting and commenting'}
          </button>
        </div>
      )}
      <SaidHere said={said} />
    </li>
  );
}

/** The reported photos on Updates. `onAnswered`: one was kept or removed, so the page reads its lists again. */
export function ReportedPhotos({ gymId, reported, words, readOnly, onAnswered, onStopped }) {
  const [busy, setBusy] = useState(null);
  /** What the last press did, said where it was pressed: `{ id, index, inRow, text, bad }`. */
  const [said, setSaid] = useState(null);
  const [all, setAll] = useState(null);
  const { hash } = useLocation();
  const place = useRef(null);
  const shown = reported.items.length > 0;
  // Opened from the bell.
  useEffect(() => {
    if (hash === '#reported-photos' && shown) place.current?.scrollIntoView?.();
  }, [hash, shown]);

  /** `stays`: the photo stays on this list after the press (a stop), so the sentence is said on it. */
  const act = async (item, request, done, stays) => {
    const id = item.pictureId;
    const index = reported.items.findIndex((one) => one.pictureId === id);
    setBusy(id);
    setSaid(null);
    try {
      await request();
      setSaid({ id, index, inRow: stays, text: done, bad: false });
      await onAnswered();
    } catch (err) {
      setSaid({ id, index, inRow: true, text: errorText(err, "We couldn't change that. Please try again."), bad: true });
      if (errorStatus(err) === 404 || errorStatus(err) === 409) await onAnswered();
    } finally {
      setBusy(null);
    }
  };
  const stopThem = (item, stopped) => {
    const lines = stopBox(item.person.name);
    return act(
      item,
      async () => {
        await staffPostsService.setStopped(gymId, item.person.userId, stopped);
        onStopped(item.person.userId, stopped);
      },
      stopped ? lines.done : lines.undone,
      true,
    );
  };

  if (!shown && said === null) return null;
  const waiting = reportedPhotosMore(reported);
  const where = saidPlace(said, reported.items.map((item) => item.pictureId));
  const note = (
    <li key="said" className="list-none">
      <SaidHere said={said} />
    </li>
  );
  const inSight = rowsShown(all, REPORTED_FIRST, where.at);
  const rows = reported.items.slice(0, inSight);
  return (
    <section ref={place} id="reported-photos" className="flex flex-col gap-3" aria-label="Reported photos" data-testid="reported-photos">
      {shown ? (
        <div className="flex flex-col gap-1">
          <h2 className="c-s15 c-w6 c-t1 flex items-center gap-2">
            <Flag aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--warn)' }} />
            {reportedPhotosTitle(reported.total)}
          </h2>
          <p className="c-s14 c-t2">{reportedPhotosHelp(words)}</p>
          {waiting !== null ? <p className="c-s14 c-t2">{waiting}</p> : null}
        </div>
      ) : null}
      <ul className="flex flex-col gap-3">
        {rows.map((item, i) => [
          where.at === i ? note : null,
          <ReportedPhoto
            key={item.pictureId}
            gymId={gymId}
            item={item}
            words={words}
            readOnly={readOnly}
            busy={busy === item.pictureId}
            said={where.inRow === item.pictureId ? said : null}
            onKeep={(one) => act(one, () => staffPicturesService.keep(gymId, one.pictureId, one.reportsMark), keptPhotoNote(one, words), false)}
            onRemove={(one) => act(one, () => staffPicturesService.remove(gymId, one.pictureId), removePhotoBox(one.person.name).done, false)}
            onStop={stopThem}
          />,
        ])}
        {where.at !== -1 && where.at >= rows.length ? note : null}
      </ul>
      <ViewAll
        all={all}
        onChange={setAll}
        count={reported.items.length}
        first={REPORTED_FIRST}
        shown={inSight}
        label={`View all ${reported.items.length.toLocaleString('en')} reported photos`}
        className="c-btn c-btn-s self-start"
      />
    </section>
  );
}

/** One person's own photo over their posts, with Remove; nothing where they have none. One the check refused (44e) is covered
 *  until somebody chooses to look, with Allow. */
export function PersonPhotoRow({ gymId, person, words, readOnly, onChanged }) {
  const [pictureId, setPictureId] = useState(null);
  const [asked, setAsked] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [looked, setLooked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(null);
  const load = useCallback(
    () =>
      staffPicturesService.person(gymId, person.userId).then(
        (found) => {
          setPictureId(found.pictureId);
          setAsked(found.asked === true);
          setStopped(found.stopped === true);
          setLooked(false);
        },
        // Their posts are the box's own matter; without an answer there is no photo to act on.
        () => setPictureId(null),
      ),
    [gymId, person.userId],
  );
  useEffect(() => {
    load();
  }, [load]);
  const press = async (go) => {
    setBusy(true);
    setSaid(null);
    try {
      await go();
      onChanged?.();
    } catch (err) {
      setSaid({ text: errorText(err, "We couldn't change that. Please try again."), bad: true });
      // Changed or removed meanwhile: show what is true now.
      if (errorStatus(err) === 404) {
        setAsking(false);
        await load();
      }
    } finally {
      setBusy(false);
    }
  };
  const remove = () =>
    press(async () => {
      await staffPicturesService.remove(gymId, pictureId);
      setSaid({ text: removePhotoBox(person.name).done, bad: false });
      setPictureId(null);
      setAsking(false);
    });
  const allow = () =>
    press(async () => {
      const answer = await askedPhotosService.allowPicture(gymId, pictureId);
      setSaid({ text: allowedPhotoNote(answer, words, 'own'), bad: false });
      setAsked(false);
    });
  if (pictureId === null && said === null) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="person-photo-row">
      {pictureId === null ? null : (
        <div className="flex flex-wrap items-center gap-4">
          {asked && !looked ? <CoveredPhoto size={160} onShow={() => setLooked(true)} /> : <PersonPhoto key={pictureId} gymId={gymId} pictureId={pictureId} name={person.name} initials={person.initials ?? ''} size={asked ? 160 : 96} />}
          {readOnly || asking ? null : (
            <div className="flex flex-wrap items-center gap-2">
              {asked ? (
                <button type="button" disabled={busy || !looked} onClick={allow} className="c-btn c-btn-s c-btn-sm">
                  <Check aria-hidden="true" className="w-4 h-4" />
                  Allow photo
                </button>
              ) : null}
              <button type="button" disabled={busy} onClick={() => setAsking(true)} className="c-btn c-btn-d c-btn-sm">
                <Trash2 aria-hidden="true" className="w-4 h-4" />
                Remove photo
              </button>
            </div>
          )}
          {asked ? <p className="c-s14 c-t2 w-full">{`${askedPhotoHidden(stopped, words)}${readOnly || looked ? '' : ` ${LOOK_FIRST}`}`}</p> : null}
        </div>
      )}
      {asking && pictureId !== null ? <RemoveAsk name={person.name} busy={busy} onConfirm={remove} onCancel={() => setAsking(false)} /> : null}
      <SaidHere said={said} />
    </div>
  );
}
