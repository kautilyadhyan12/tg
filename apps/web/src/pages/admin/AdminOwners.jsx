import { useRef } from 'react';
import { Building2, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import StatusPill from '../../components/console/StatusPill';
import { avatarClass } from '../console/personTone';
import { initialsOf } from '../console/memberListPeople';
import { dateWords, businessStanding, ownedShort, ownedWords, ownerName } from './adminView';

// THE OWNERS AND THEIR BUSINESSES (ROADMAP Stage 2 item 14b; Kd, 2026-12-30: "every thing is still like mix veg visually no
// seperation or anything one after another in a long list"). One owner is open at a time: the owners in a list of their own, and
// beside it the one picked, with each of their businesses in a box of its own. On a phone it is one or the other, with a way back.

function Initials({ owner, size }) {
  return (
    <span className={avatarClass(owner.name ?? owner.email, size)} aria-hidden="true">
      {initialsOf(owner.name ?? owner.email ?? '') || '–'}
    </span>
  );
}

function OwnerRow({ owner, current, onPick }) {
  const spoken = [ownerName(owner), owner.name ? owner.email : null, ownedWords(owner), owner.blocked ? 'Blocked' : null].filter(Boolean).join(', ');
  return (
    <li>
      <button type="button" className="c-own-row" id={`owner-${owner.id}`} aria-label={spoken} aria-current={current ? 'true' : undefined} onClick={() => onPick(owner.id)}>
        <Initials owner={owner} size="c-avatar-sm" />
        <span className="c-own-who">
          <span className="c-own-top">
            <span className="c-s15 c-w6 c-ell">{ownerName(owner)}</span>
            <span className="c-s14 c-t2" style={{ flex: 'none' }}>{ownedShort(owner)}</span>
          </span>
          {owner.email && owner.name ? <span className="c-s14 c-t2 c-ell">{owner.email}</span> : null}
        </span>
        {owner.blocked ? <StatusPill tone="bad">Blocked</StatusPill> : null}
        <ChevronRight size={18} aria-hidden="true" style={{ flex: 'none', color: 'var(--t3)' }} />
      </button>
    </li>
  );
}

/** One business in its own box: what it is, where its plan stands, and its buttons. `children`: the box a press opened, or its words. */
function BusinessBox({ business: b, opened, onOpen, children }) {
  const { tone, word, facts } = businessStanding(b);
  return (
    <article className="c-card c-own-biz" aria-label={b.name}>
      <div className="c-own-biz-head">
        <span className="c-avatar c-avatar-sm c-own-icon" aria-hidden="true">
          <Building2 size={20} />
        </span>
        <span style={{ minWidth: 0, flex: '1 1 0' }}>
          <h4 className="c-s16 c-w6 m-0" style={{ overflowWrap: 'anywhere' }}>{b.name}</h4>
          {b.city ? <span className="c-s14 c-t2">{b.city}</span> : null}
        </span>
        <StatusPill tone={tone}>{word}</StatusPill>
      </div>
      <div className="c-own-biz-foot">
        <dl className="c-own-facts">
          {[['Members', b.members.toLocaleString('en')], ['Signed up', dateWords(b.signedUpAt)], ...facts].map(([label, value]) => (
            <div key={label}>
              <dt className="c-s14 c-t2">{label}</dt>
              <dd className="c-s15 c-w6 m-0">{value}</dd>
            </div>
          ))}
        </dl>
        <span className="c-own-btns">
          {b.give === null ? null : (
            <button
              type="button"
              className="c-btn c-btn-s c-btn-sm"
              aria-expanded={opened === 'trial'}
              aria-label={b.give === 'again' ? `Start ${b.name}'s free trial again` : `Add days to ${b.name}'s free trial`}
              onClick={() => onOpen(b.id, 'trial')}
            >
              {b.give === 'again' ? 'Start trial again' : 'Add days'}
            </button>
          )}
          <button
            type="button"
            className={`c-btn c-btn-s c-btn-sm${b.closure === null ? ' c-btn-away' : ''}`}
            aria-expanded={opened === 'close'}
            aria-label={b.closure === null ? `Close ${b.name}` : `Open ${b.name} again`}
            onClick={() => onOpen(b.id, 'close')}
          >
            {b.closure === null ? 'Close' : 'Open again'}
          </button>
        </span>
      </div>
      {children ? <div className="c-own-open">{children}</div> : null}
    </article>
  );
}

/** The one picked: who they are and how many they own, over their businesses. */
function OneOwner({ owner, rest, onShowAll, onBack, top, children }) {
  return (
    <section className="c-own-one" ref={top} aria-label={`Businesses: ${ownerName(owner)}`}>
      <button type="button" className="c-btn c-btn-s c-btn-sm c-own-back" onClick={onBack}>
        <ChevronLeft size={18} aria-hidden="true" />
        All owners
      </button>
      <div className="c-card c-own-head">
        <Initials owner={owner} size="c-avatar-lg" />
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <h3 className="c-own-name m-0" style={{ overflowWrap: 'anywhere' }}>{ownerName(owner)}</h3>
          {owner.email && owner.name ? <p className="c-s15 c-t1 m-0" style={{ overflowWrap: 'anywhere' }}>{owner.email}</p> : null}
          {owner.joinedAt === null ? null : <p className="c-s14 c-t2 m-0">Joined {dateWords(owner.joinedAt)}</p>}
        </div>
        {owner.blocked ? <StatusPill tone="bad">Blocked</StatusPill> : null}
        <div className="c-own-count">
          <span className="c-s16 c-w6">{ownedWords(owner)}</span>
          {owner.businesses.length < owner.total ? (
            <button type="button" className="c-btn c-btn-link" disabled={rest?.busy === true} onClick={() => onShowAll(owner)} aria-label={`Show all of ${ownerName(owner)}'s businesses`}>
              {rest?.busy === true ? 'Loading…' : 'Show all'}
            </button>
          ) : null}
        </div>
        {rest?.problem ? <p className="c-err m-0" role="alert" style={{ flexBasis: '100%' }}>{rest.problem}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** `list` is `usePages`'s. `picked` is the owner Kd pressed, null before he does: a computer then shows the first, a phone the
 *  list. `inside(business)`: what is open under it. */
export default function AdminOwners({ list, nobody, typed, onType, picked, onPick, opened, onOpen, restOf, onShowAll, inside }) {
  const pressed = list.rows.find((o) => o.id === picked) ?? null;
  const shown = pressed ?? list.rows[0] ?? null;
  const top = useRef(null);
  const pick = (id) => {
    onPick(id);
    // Pressed far down the list, the owner opens from its own top.
    requestAnimationFrame(() => {
      if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current.scrollIntoView?.({ block: 'start' });
    });
  };
  const back = () => {
    onPick(null);
    requestAnimationFrame(() => document.getElementById(`owner-${pressed?.id}`)?.scrollIntoView?.({ block: 'center' }));
  };
  return (
    <div className="c-own" data-picked={pressed !== null}>
      <div className="c-card c-own-list">
        <div className="c-own-find">
          <h3 className="c-s16 c-w6 m-0">Owners</h3>
          <label className="c-search">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Search by business, city or owner</span>
            <input className="c-input" type="search" placeholder="Owner, business or city" value={typed} maxLength={100} onChange={(e) => onType(e.target.value)} />
          </label>
        </div>
        {list.error ? (
          <div style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="c-s15">{list.error}</span>
            <button type="button" className="c-btn c-btn-s" onClick={list.reload}>
              Try again
            </button>
          </div>
        ) : null}
        {list.rows.length > 0 ? (
          <ul className="c-own-rows" aria-label="Owners">
            {list.rows.map((o) => (
              <OwnerRow key={o.id} owner={o} current={o.id === shown?.id} onPick={pick} />
            ))}
            {list.next !== null ? (
              <li>
                <button type="button" className="c-btn c-btn-s c-btn-sm c-btn-w" disabled={list.more} onClick={list.showMore}>
                  {list.more ? 'Loading…' : 'Show more owners'}
                </button>
              </li>
            ) : null}
          </ul>
        ) : null}
        {list.loading && list.rows.length === 0 ? <p className="c-hint" style={{ padding: 16, margin: 0 }}>Loading…</p> : null}
        {!list.loading && !list.error && list.rows.length === 0 ? (
          <p className="c-s15" style={{ padding: 16, margin: 0 }}>
            {nobody}
          </p>
        ) : null}
      </div>
      {shown === null ? null : (
        <OneOwner owner={shown} rest={restOf[shown.id] ?? null} onShowAll={onShowAll} onBack={back} top={top}>
          {shown.businesses.map((b) => (
            <BusinessBox key={b.id} business={b} opened={opened?.id === b.id ? opened.what : null} onOpen={onOpen}>
              {inside(b)}
            </BusinessBox>
          ))}
        </OneOwner>
      )}
    </div>
  );
}
