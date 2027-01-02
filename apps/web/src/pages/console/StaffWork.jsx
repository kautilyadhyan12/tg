import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import EmptyPage from '../../components/console/EmptyPage';
import PlaceLink from '../../components/console/PlaceLink';
import ViewAll from '../../components/console/ViewAll';
import { placeFor } from './consolePlaces';
import { viewerPrivileges } from './consoleView';
import { rowRole, spanWords } from './staffHoursView';
import { anyWork, classesWords, endedElsewhere, figures, forOthersWords, reviewWords, rowTags, summaryKey, totalRow } from './staffWorkView';

// THE SUMMARY OF STAFF HOURS (ROADMAP 32b-i; spec Part 3 §19): one line a person with their hours, the classes they taught,
// the people who attended and the sessions they gave, over everything that waits to be looked at first. Each line opens the
// person, where every figure can be checked.

/** On a phone the list shows this many people first; from 768 px it scrolls inside its box. */
const PEOPLE_FIRST = 10;

const COLUMNS = ['Hours', 'Classes', 'Attendees', 'Personal training'];

function Figures({ said, heading = true }) {
  return [said.hours, said.classes, said.attendees, said.sessions].map((value, i) => (
    <span key={COLUMNS[i]} className={`c-work-cell c-num${value === '–' ? ' c-work-none' : ''}`}>
      {heading ? <span className="c-work-of">{COLUMNS[i]}</span> : null}
      <span className="c-s15 c-w6">{value}</span>
      {i === 3 && said.missed !== null ? <span className="c-s14 c-t2">{said.missed}</span> : null}
    </span>
  ));
}

function PersonLine({ person, orgType, today, shape, later, onOpen }) {
  const tags = rowTags(person, today, shape);
  return (
    <li className={later ? 'c-hours-later' : undefined} data-testid={`work-row-${person.userId}`}>
      <button type="button" className="c-work-row" aria-haspopup="dialog" onClick={onOpen}>
        <span className="c-hours-who">
          <span className="c-s15 c-w6 c-t1 c-hours-name">{person.name}</span>
          <span className="c-s14 c-t2">{rowRole(person, orgType)}</span>
          {tags.length > 0 ? (
            <span className="c-hours-tags">
              {tags.map((tag) => (
                <span key={tag.text} className={`c-tag c-tag-${tag.tone}`}>
                  {tag.text}
                </span>
              ))}
            </span>
          ) : null}
        </span>
        <Figures said={figures(person.minutes, person.work)} />
        <ChevronRight size={18} aria-hidden="true" className="c-t2 c-work-chev" />
      </button>
    </li>
  );
}

/** Nobody has worked here yet, as the app sees it: what makes it count, with the button that sets it up. */
function NothingYet({ org }) {
  const staffList = placeFor(org.slug, viewerPrivileges(org), 'staff');
  const classes = placeFor(org.slug, viewerPrivileges(org), 'classes');
  return (
    <section className="c-card p-5 md:p-6">
      <EmptyPage
        page="hours"
        testId="work-none"
        words="No hours, classes or sessions on these dates. Classes count for the coach named on them, and sessions for the trainer who gave them. To record hours, open a person in your staff list and press Switch on Records hours."
      >
        {staffList !== null ? (
          <PlaceLink to={staffList} className="c-btn c-btn-p">
            Open staff list
          </PlaceLink>
        ) : null}
        {classes !== null ? (
          <PlaceLink to={classes} className="c-btn c-btn-s">
            Open Classes
          </PlaceLink>
        ) : null}
      </EmptyPage>
    </section>
  );
}

/** What waits, over the table: in these days, in earlier weeks, and for somebody else to put right. */
function Waiting({ org, data, onReview, onEnded }) {
  const here = reviewWords(data.review);
  const elsewhere = endedElsewhere(data);
  const before = elsewhere === null ? null : reviewWords(elsewhere);
  const others = forOthersWords(data.forOthers);
  const classes = placeFor(org.slug, viewerPrivileges(org), 'classes');
  return (
    <>
      {here !== null ? (
        <div className="c-strip c-strip-warn c-hours-strip" data-testid="work-review">
          <span className="c-strip-words">
            <span className="c-s15 c-w6 c-strip-title">{here.title}</span>
            <span className="c-s14 c-strip-detail">{here.detail}</span>
          </span>
          <button type="button" className="c-btn c-btn-p" aria-haspopup="dialog" onClick={onReview}>
            Review
          </button>
        </div>
      ) : others === null && data.people.length > 0 && anyWork(data.people) ? (
        <div className="c-strip c-strip-good c-hours-strip" data-testid="work-review">
          <span className="c-strip-words">
            <span className="c-s15 c-w6 c-strip-title">Nothing to review on these dates</span>
          </span>
        </div>
      ) : null}
      {before !== null ? (
        <div className={`c-strip c-hours-strip ${here === null ? 'c-strip-warn' : 'c-strip-plain'}`} data-testid="work-review-earlier">
          <span className="c-strip-words">
            <span className="c-s15 c-w6 c-strip-title">
              {before.title} from {spanWords(elsewhere.from, elsewhere.to)}
            </span>
            <span className="c-s14 c-strip-detail">{before.detail}</span>
          </span>
          <button type="button" className={`c-btn ${here === null ? 'c-btn-p' : 'c-btn-s'}`} onClick={() => onEnded(elsewhere)}>
            Show those dates
          </button>
        </div>
      ) : null}
      {others !== null ? (
        <div className="c-strip c-strip-plain c-hours-strip" data-testid="work-others">
          <span className="c-strip-words">
            <span className="c-s14 c-strip-detail">{others}</span>
          </span>
          <button type="button" className="c-btn c-btn-s" aria-haspopup="dialog" onClick={onReview}>
            View them
          </button>
        </div>
      ) : null}
      {data.noCoachAnywhere > 0 ? (
        <div className="c-strip c-strip-plain c-hours-strip" data-testid="work-no-coaches">
          <span className="c-strip-words">
            <span className="c-s15 c-w6 c-strip-title">Your classes have no coach</span>
            <span className="c-s14 c-strip-detail">
              {classesWords(data.noCoachAnywhere)} took place on these dates and {data.noCoachAnywhere === 1 ? 'is' : 'are'} not counted for anyone. {classes === null ? 'Staff who manage the timetable can choose a coach for each class.' : 'Choose a coach for each class in Classes.'}
            </span>
          </span>
          {classes !== null ? (
            <Link to={classes} className="c-btn c-btn-s">
              Open Classes
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function Summary({ org, data, shape, onOpen, onReview, onEnded }) {
  const [all, setAll] = useState(false);
  const total = totalRow(data.people);
  if (data.people.length === 0 && reviewWords(data.review) === null && data.ended === null && data.noCoachAnywhere === 0 && data.notHeld === 0 && forOthersWords(data.forOthers) === null) return <NothingYet org={org} />;
  return (
    <>
      <section className="c-card c-hours-card" aria-label="Summary">
        <div className="c-hours-head">
          <h2 className="c-h2">{spanWords(data.from, data.to)}</h2>
          <span className="c-s15 c-t2">{data.people.length === 1 ? '1 staff member' : `${data.people.length.toLocaleString('en')} staff members`}</span>
        </div>
        <Waiting org={org} data={data} onReview={onReview} onEnded={onEnded} />
        {data.people.length === 0 ? (
          <p className="c-s15 c-t2 m-0 p-5">No hours, classes or sessions on these dates.</p>
        ) : (
          <>
            <div className="c-hours-list">
              <div className="c-work-row c-work-heads c-s14 c-w6" aria-hidden="true">
                <span>Staff member</span>
                {COLUMNS.map((name) => (
                  <span key={name} className="c-work-cell">
                    {name}
                  </span>
                ))}
                <span className="c-work-chev" />
              </div>
              <ul className="m-0 p-0 list-none">
                {data.people.map((person, i) => (
                  <PersonLine key={person.userId} person={person} orgType={org.orgType} today={data.today} shape={shape} later={!all && i >= PEOPLE_FIRST} onOpen={() => onOpen(person.userId)} />
                ))}
              </ul>
            </div>
            {data.people.length > PEOPLE_FIRST ? (
              <div className="c-hours-all">
                <ViewAll all={all} onChange={setAll} count={data.people.length} first={PEOPLE_FIRST} label={`View all ${String(data.people.length)}`} className="c-btn c-btn-s c-btn-w" />
              </div>
            ) : null}
            {data.people.length > 1 ? (
              <div className="c-work-row c-work-total" data-testid="work-total">
                <span className="c-s15 c-w6 c-t1">Total</span>
                <Figures said={figures(total.minutes, total.work)} />
                <span className="c-work-chev" />
              </div>
            ) : null}
          </>
        )}
      </section>
      <div className="c-work-key">
        {summaryKey().map(([word, means]) => (
          <p key={word} className="c-s14 c-t2 m-0">
            <span className="c-w6 c-t1">{word}:</span> {means}
          </p>
        ))}
        {data.notHeld > 0 ? (
          <p className="c-s14 c-t2 m-0" data-testid="work-not-held">
            {classesWords(data.notHeld)} did not take place and {data.notHeld === 1 ? 'is' : 'are'} not counted.{' '}
            <button type="button" className="c-btn-link c-touch c-w6" aria-haspopup="dialog" onClick={onReview}>
              View {data.notHeld === 1 ? 'it' : 'them'}
            </button>
          </p>
        ) : null}
      </div>
    </>
  );
}
