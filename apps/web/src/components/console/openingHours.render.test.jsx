// THE CONSOLE'S "WHEN WE'RE OPEN" PANEL — Kd's :26624, :26684, :26736.
//
// The helpers next door prove the rules; these prove the screen obeys them, and
// four things beyond that:
//   · the THREE MODES are distinguishable, and `unset` never says "Closed" —
//     :26736's whole subject, and the one defect that would have shipped to
//     every existing gym at once;
//   · a FAILED READ is drawn as a failure and never as a gym with no hours,
//     which is this project's most-repeated defect (:8267);
//   · a lapsed gym's controls go quiet and say why, without hiding anything
//     (:23711 — read-only seals nobody out);
//   · a closure that saves and does NOT come back says so, which is the
//     carry-forward T3 round 1 left for this half.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { ROLE_PRIVILEGES } from '@app/shared';
import { pickDay, pickTime } from '../../test-pickers';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      // Settings says beside the phone, email and address when the website shows them (Q9-a); here it shows none.
      getGymPage: vi.fn(() => Promise.resolve({ data: { page: { shown: false } } })),
      getHours: vi.fn(),
      setHours: vi.fn(),
      closeDay: vi.fn(),
      removeClosure: vi.fn(),
      updateOrg: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const OpeningHoursPanel = (await import('./OpeningHoursPanel')).default;

const ORG = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'iron-house',
  name: 'Iron House',
  timezone: 'Pacific/Kiritimati',
};
const OWNER = ROLE_PRIVILEGES.owner;

// 2026-09-01 23:30 UTC — the gym (UTC+14) is already on 2026-09-02, a
// Wednesday, while the browser is on Tuesday the 1st. Trap #8, held on purpose.
const AT = new Date('2026-09-01T23:30:00Z');

const hours = (over = {}) => ({
  mode: 'scheduled',
  timezone: ORG.timezone,
  week: [],
  closures: [],
  ...over,
});

const answer = (over = {}) => ({ data: { hours: hours(over) } });

/** The section, drawn. Since V11-a Settings shows one section at a time, always open, so
 *  this waits for its heading rather than pressing it. */
const openSection = async () => {
  await screen.findByRole('heading', { name: "When we're open" });
};

/** UNFOLD ONE DAY. Since Kd's 2026-09-01 ruling every weekday starts folded
 *  — a gym with three sessions a day made the box enormous — so its time
 *  controls are UNMOUNTED until the day's own row is clicked. A test that
 *  skipped this would be asserting against a folded row. */
const dayRow = (label) => screen.getByRole('button', { name: new RegExp(`^${label}(?! session)`) });
const openDay = (label) => {
  fireEvent.click(dayRow(label));
};

/** ONE WEEKDAY'S BLOCK, for the cases that unfold two days at once. The controls
 *  inside a day are identical from day to day, so a query that is not scoped
 *  matches every unfolded copy of them. */
const dayBlock = (label) => dayRow(label).closest('div');

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(AT);
  orgService.getHours.mockReset();
  orgService.setHours.mockReset();
  orgService.closeDay.mockReset();
  orgService.removeClosure.mockReset();
  orgService.updateOrg.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('the three modes are three different screens', () => {
  it('tells an owner who has not answered that they have not, and never says Closed', async () => {
    orgService.getHours.mockResolvedValue(answer({ mode: 'unset' }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);

    // The SUMMARY is under the heading, which is where an owner reads it first. Nothing
    // about the week says Closed; only Closed on a date, below it, uses the word.
    expect(await screen.findByText(/haven't said when your gym is open/i)).toBeTruthy();
    expect(screen.queryAllByText(/closed/i).filter((el) => el.closest('.c-set-part') === null)).toEqual([]);

    await openSection();
    // And inside, the week is not drawn at all: seven "Closed" rows for a gym
    // that has said nothing is exactly the sentence :26736 forbids.
    expect(screen.queryByText('Monday')).toBeNull();
  });

  it('says a 24-hour gym is open 24 hours, and draws no week', async () => {
    orgService.getHours.mockResolvedValue(answer({ mode: 'open_24h' }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);

    expect(await screen.findByText('Your gym is open 24 hours.')).toBeTruthy();
    await openSection();
    expect(screen.queryByText('Monday')).toBeNull();
  });

  // ── KD'S RULING OF 2026-09-03, AT THE SCREEN WHERE HE LOST HIS WEEK ───────
  // He chose "Open 24 hours", saved, came back, pressed "Set opening times" —
  // and every day was empty. *"no my timetable was not restored"*.
  //
  // **THIS IS THE LAYER THAT MATTERS AND `hoursView.test.js` IS NOT IT**
  // (:31222 — a test can be in the wrong layer, not merely weak). The pure
  // helper takes a hand-built object; only here does the panel READ the server's
  // answer, build its draft from it, and mount the day rows an owner clicks.
  // The fixture is deliberately the shape the server now sends for a 24-hour
  // gym: an empty `week`, because that is what the gym TELLS people, and a full
  // `savedWeek`, because that is what the owner comes back to.
  it('gives a 24-hour gym its timetable back the moment the owner switches modes', async () => {
    orgService.getHours.mockResolvedValue(
      answer({
        mode: 'open_24h',
        week: [],
        savedWeek: [{ weekday: 3, sessions: [{ opensMinute: 360, closesMinute: 420 }] }],
      }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);

    expect(await screen.findByText('Your gym is open 24 hours.')).toBeTruthy();
    await openSection();
    // Nothing of the week is on screen while the gym is on 24 hours — the mode
    // still decides what is DRAWN, which is the half that must not change.
    expect(screen.queryByText('Wednesday')).toBeNull();

    fireEvent.click(screen.getByLabelText('Set opening times'));

    // And there it is, without a save, a reload, or a minute retyped.
    openDay('Wednesday');
    expect(screen.getByLabelText('Wednesday session 1 opens').value).toBe('06:00');
  });

  // AN API OLDER THAN THIS BUNDLE SENDS NO `savedWeek`, and the contract
  // defaults it to `[]`. A scheduled gym's form must still fill in from `week`
  // during that window — blanking it would be this card's own defect arriving
  // from the other direction.
  it('still fills the form from the told week when the server sent no kept one', async () => {
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 3, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);

    await screen.findByText(/opening times are set for 1 day a week/i);
    await openSection();
    openDay('Wednesday');
    expect(screen.getByLabelText('Wednesday session 1 opens').value).toBe('06:00');
  });

  it('draws the week for a scheduled gym, and Closed is TRUE for its empty days', async () => {
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 3, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);

    expect(await screen.findByText(/opening times are set for 1 day a week/i)).toBeTruthy();
    await openSection();
    for (const day of ['Monday', 'Wednesday', 'Sunday']) {
      expect(screen.getByText(day)).toBeTruthy();
    }
    // **THE EMPTY ROWS DO NOT SAY Closed — Kd, 2026-09-01.** On the FORM a day
    // nobody has filled in is not a day the gym has declared shut, and the rule
    // is stated ONCE above the list instead of asserted on six separate rows.
    expect(screen.getAllByText('No times set').length).toBe(6);
    expect(screen.queryByText('Closed')).toBeNull();
    expect(screen.getByText('A day with no times is a day you are closed.')).toBeTruthy();
    // The seventh reads its times without being opened, which is what makes
    // folding an honest default rather than a hiding place.
    expect(screen.getByText('06:00 – 07:00')).toBeTruthy();

    openDay('Wednesday');
    expect(screen.getByLabelText('Wednesday session 1 opens').value).toBe('06:00');
  });
});

describe('a read that fails', () => {
  it('is drawn as a failure, forced open, and never as a gym with no hours', async () => {
    orgService.getHours.mockRejectedValue(new Error('network'));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);

    // FORCED OPEN — nobody clicked. A failure behind a shut heading is a failure
    // nobody sees, which is why this panel passes the flag and `GymDetailsPanel`
    // does not. **The RETRY BUTTON is the assertion rather than the sentence**:
    // `errorText` maps a dropped connection to its own wording, and pinning that
    // string here would make this test about `errorText` instead of about this
    // panel drawing a failure at all.
    expect(await screen.findByRole('button', { name: /try again/i })).toBeTruthy();
    expect(screen.getByText(/couldn't reach the server/i)).toBeTruthy();
    // The empty-state words must NOT be here. This is :8267's class, and on this
    // screen it would also be :26736's falsehood.
    expect(screen.queryByText(/haven't said when your gym is open/i)).toBeNull();
    expect(screen.queryByText('Monday')).toBeNull();
  });

  it('retries on the button and recovers', async () => {
    orgService.getHours
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(answer({ mode: 'open_24h' }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);

    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
    await waitFor(() => {
      expect(screen.queryByText(/couldn't load/i)).toBeNull();
    });
    expect(screen.getByText('Open 24 hours')).toBeTruthy();
  });
});

describe('saving the week', () => {
  it('sends the whole week with ISO weekdays and minutes, sorted', async () => {
    orgService.getHours.mockResolvedValue(answer({ mode: 'unset' }));
    orgService.setHours.mockResolvedValue(
      answer({ week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    fireEvent.click(screen.getByLabelText('Set opening times'));
    openDay('Monday');
    fireEvent.click(screen.getByRole('button', { name: /add a time/i }));
    pickTime('Monday session 1 opens', { hour: '06', minute: '00' });
    pickTime('Monday session 1 closes', { hour: '07', minute: '00' });
    fireEvent.click(screen.getByRole('button', { name: /save opening times/i }));

    await waitFor(() => {
      expect(orgService.setHours).toHaveBeenCalledWith(ORG.id, {
        mode: 'scheduled',
        // Monday is 1, not 0 — the ISO convention the whole card turns on.
        week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }],
      });
    });
    expect(await screen.findByText('Saved.')).toBeTruthy();
  });

  it('HOLDS a half-finished time, so picking the hour first is not thrown away', async () => {
    // **THE FIRST VERSION OF THE PICKER FAILED THIS AND THE CONTROL WAS
    // UNUSABLE.** The draft stores one string per end, which cannot express
    // "the hour is 6 and the minute is not chosen yet" — so deriving the boxes
    // from it meant picking the hour produced an empty string and the box
    // snapped straight back to `--`. Neither box would hold what you picked.
    //
    // The two picks are made SEPARATELY here on purpose: that is how a person
    // uses three boxes, and a test that set both at once would never see it.
    orgService.getHours.mockResolvedValue(answer({ mode: 'unset' }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();
    fireEvent.click(screen.getByLabelText('Set opening times'));
    openDay('Monday');
    fireEvent.click(screen.getByRole('button', { name: /add a time/i }));

    pickTime('Monday session 1 opens', { hour: '06' });
    // The hour survives on its own, with the minute still unchosen.
    expect(screen.getByLabelText('Monday session 1 opens').textContent).toBe('06:--');

    pickTime('Monday session 1 opens', { minute: '30' });
    expect(screen.getByLabelText('Monday session 1 opens').value).toBe('06:30');

    // And a row that is still half-finished cannot be saved — the missing half
    // is refused rather than invented.
    expect(screen.getByRole('button', { name: /save opening times/i }).disabled).toBe(true);
    expect(screen.getByText(/isn't finished/i)).toBeTruthy();
  });

  it('picks a 12-hour time through its hour, minute and AM or PM, and 4 PM is 16:00 on the wire', async () => {
    // AM or PM is the third thing that can be unset, and the conversion
    // (4 PM to 960 minutes) is the arithmetic a naive `h % 12` gets wrong.
    orgService.getHours.mockResolvedValue(answer({ mode: 'unset', clockFormat: '12h' }));
    orgService.setHours.mockResolvedValue(answer({ clockFormat: '12h' }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();
    fireEvent.click(screen.getByLabelText('Set opening times'));
    openDay('Monday');
    fireEvent.click(screen.getByRole('button', { name: /add a time/i }));

    pickTime('Monday session 1 opens', { hour: '6', minute: '00', meridiem: 'AM' });
    pickTime('Monday session 1 closes', { hour: '4', minute: '30', meridiem: 'PM' });
    fireEvent.click(screen.getByRole('button', { name: /save opening times/i }));

    await waitFor(() => {
      expect(orgService.setHours).toHaveBeenCalledWith(ORG.id, {
        mode: 'scheduled',
        week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 990 }] }],
      });
    });
  });
  it('refuses to send an overlap and says which two clash', async () => {
    orgService.getHours.mockResolvedValue(
      answer({
        week: [
          {
            weekday: 1,
            sessions: [
              { opensMinute: 600, closesMinute: 720 },
              { opensMinute: 780, closesMinute: 840 },
            ],
          },
        ],
      }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    // Drag the FIRST session's close past the second session's start. The
    // label carries the session number, which is why this can name one of two
    // boxes that would otherwise be indistinguishable.
    openDay('Monday');
    pickTime('Monday session 1 closes', { hour: '14' });

    expect(await screen.findByText(/two sessions that overlap/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /save opening times/i }));
    // Nothing left the screen. The server would refuse it too — this is the
    // courtesy, that is the enforcement (R3.3).
    expect(orgService.setHours).not.toHaveBeenCalled();
  });

  it('leaves Save off until something actually moves', async () => {
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    expect(screen.getByRole('button', { name: /save opening times/i }).disabled).toBe(true);
    openDay('Monday');
    pickTime('Monday session 1 closes', { hour: '08' });
    expect(screen.getByRole('button', { name: /save opening times/i }).disabled).toBe(false);
  });
});

describe("Kd's five changes at the screen (2026-09-01)", () => {
  it('picks times by pressing, not by typing, and the minutes step in FIVES', async () => {
    // *"i have to type by hand what is this drop down should there to use not
    // hand type"*. Buttons to press and not `<input type="time">` — the role is the
    // assertion, because a time input would still satisfy a value check.
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();
    openDay('Monday');

    // `_ _ : _ _` — the hours and the minutes, each its own row to press, never one
    // list of ready-made times and never anything you type into.
    fireEvent.click(screen.getByLabelText('Monday session 1 opens'));
    const words = (part) => [...screen.getByRole('radiogroup', { name: `Monday session 1 opens ${part}` }).querySelectorAll('label')].map((l) => l.textContent);
    expect(within(screen.getByLabelText('Monday session 1 opens: pick a time')).queryByRole('textbox')).toBeNull();
    expect(words('hour')).toEqual(Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')));
    // THE STEP ITSELF, not one value it happens to contain. This asserted only
    // `toContain('30')`, which a 5-, 10-, 15- or 30-minute list all satisfy —
    // and the test's own name said "quarter hours" while `MINUTE_STEP` is 5, so
    // the name was wrong and nothing under it could have said so. T3 round 1's
    // Low-1: a test that proves nothing its name promises.
    expect(words('minute')).toEqual([
      '00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55',
    ]);
    fireEvent.click(screen.getByText('Done'));
    // An unfinished row starts EMPTY rather than sitting on midnight.
    fireEvent.click(screen.getByRole('button', { name: /add a time/i }));
    expect(screen.getByLabelText('Monday session 2 opens').value).toBe('');
    expect(screen.getByLabelText('Monday session 2 opens').textContent).toBe('Pick a time');
  });

  it("labels every time on the GYM's clock, and BOTH clocks are driven", async () => {
    // *"for time both format shpuld be ther gym can choose format like it will
    // be 4 or 16"*. The pair is the assertion: either alone would pass with the
    // gym's choice ignored.
    orgService.getHours.mockResolvedValue(
      answer({
        clockFormat: '12h',
        week: [{ weekday: 1, sessions: [{ opensMinute: 960, closesMinute: 1260 }] }],
      }),
    );
    const { unmount } = render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();
    // The FOLDED row already reads on the gym's clock — that is where an owner
    // sees their week without opening anything.
    expect(screen.getByText('4:00 PM – 9:00 PM')).toBeTruthy();
    expect(screen.queryByText('16:00 – 21:00')).toBeNull();
    unmount();

    orgService.getHours.mockResolvedValue(
      answer({
        clockFormat: '24h',
        week: [{ weekday: 1, sessions: [{ opensMinute: 960, closesMinute: 1260 }] }],
      }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();
    expect(screen.getByText('16:00 – 21:00')).toBeTruthy();
    expect(screen.queryByText('4:00 PM – 9:00 PM')).toBeNull();
  });

  it('names the two clocks and shows no sample time beside either', async () => {
    // Kd, twice. First the switch offered "4:00 PM" and "16:00" — samples
    // rather than names — and he read it as something other than the 12/24
    // choice he had asked for. The fix put the name first and kept the sample
    // in brackets, and he cut those too: *"4:00 16:00 what is this it was just
    // example for you to understand"*. The example was how he EXPLAINED the
    // choice to me; it was never meant to be on the screen.
    //
    // The assertion is the ABSENCE, because that is the half that keeps being
    // re-added.
    orgService.getHours.mockResolvedValue(answer({ mode: 'unset' }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    expect(screen.getByLabelText('12-hour')).toBeTruthy();
    expect(screen.getByLabelText('24-hour')).toBeTruthy();
    expect(screen.queryByText(/4:00 PM/)).toBeNull();
    expect(screen.queryByText(/16:00/)).toBeNull();
  });
  it('saves the clock on its own, through the GYM and not through the hours', async () => {
    // It rides on `PATCH /v1/orgs/:gymId` because a gym that has never set hours
    // cannot send a `PUT /hours` at all — and that gym is exactly the one about
    // to type its first timetable, so it must be able to pick a clock first.
    orgService.getHours.mockResolvedValue(answer({ mode: 'unset', clockFormat: '24h' }));
    orgService.updateOrg.mockResolvedValue({ data: { org: { ...ORG, clockFormat: '12h' } } });
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    fireEvent.click(screen.getByLabelText(/12-hour/));

    await waitFor(() => {
      expect(orgService.updateOrg).toHaveBeenCalledWith(ORG.id, { clockFormat: '12h' });
    });
    // And NOT through the hours route, which an unanswered gym cannot use.
    expect(orgService.setHours).not.toHaveBeenCalled();
  });

  it('copies one day onto the whole week in a click, and only offers it on a day with times', async () => {
    // *"if gyms times are same for all day they should not manully set the
    // timings for eacg day they just click a button"*.
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    orgService.setHours.mockResolvedValue(answer({}));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    // The control is absent on an EMPTY day — there it would clear the week in
    // one click, which is a destructive act wearing a convenience's label.
    openDay('Tuesday');
    expect(screen.queryByRole('button', { name: /use these times every day/i })).toBeNull();
    openDay('Tuesday');

    openDay('Monday');
    fireEvent.click(screen.getByRole('button', { name: /use these times every day/i }));

    // Every folded row now reads Monday's times, and nothing says Closed.
    expect(screen.getAllByText('06:00 – 07:00').length).toBe(7);
    expect(screen.queryByText('No times set')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /save opening times/i }));
    await waitFor(() => {
      expect(orgService.setHours).toHaveBeenCalled();
    });
    const sent = orgService.setHours.mock.calls[0][1];
    expect(sent.week.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('folds each day on its own — opening Tuesday does NOT close Monday', async () => {
    // *"clicking other day should not undo the drop"*. A single `openDay` value
    // would make this an accordion, which is the shape he ruled against, and it
    // is why the state is a Set.
    orgService.getHours.mockResolvedValue(
      answer({
        week: [
          { weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] },
          { weekday: 2, sessions: [{ opensMinute: 540, closesMinute: 600 }] },
        ],
      }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    // Everything starts folded: the rows read their times, the controls are not
    // mounted. That is what makes folding a shorter screen and not a hidden one.
    expect(screen.queryByLabelText('Monday session 1 opens')).toBeNull();

    openDay('Monday');
    expect(screen.getByLabelText('Monday session 1 opens')).toBeTruthy();

    openDay('Tuesday');
    // BOTH are open. This is the assertion the ruling is about.
    expect(screen.getByLabelText('Monday session 1 opens')).toBeTruthy();
    expect(screen.getByLabelText('Tuesday session 1 opens')).toBeTruthy();

    // And a day closes only when its OWN row is clicked again.
    openDay('Monday');
    expect(screen.queryByLabelText('Monday session 1 opens')).toBeNull();
    expect(screen.getByLabelText('Tuesday session 1 opens')).toBeTruthy();
  });
});

describe('a lapsed gym', () => {
  it('still SEES everything, and every control is quiet with the reason above it', async () => {
    // Kd's ruling: read-only seals nobody out (:23711). The panel is drawn
    // exactly as before; it is the controls that go dead.
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} readOnly />);
    await openSection();

    expect(screen.getByText(/needs a plan before anything here can be changed/i)).toBeTruthy();
    expect(screen.getByText('Monday')).toBeTruthy();
    openDay('Monday');
    expect(screen.getByLabelText('Monday session 1 opens').disabled).toBe(true);
    expect(screen.getByRole('button', { name: /save opening times/i }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /mark closed/i }).disabled).toBe(true);
  });

  /** **THE PLAN LAPSING MID-EDIT, and it is the only state in which the
   *  `readOnly` term in the save gate can be observed at all.**
   *
   *  The test above passes with that term DELETED — the mutation sweep proved
   *  it — because a gym rendered read-only from the start has every box
   *  disabled, so nothing is ever touched and Save is already off for that
   *  reason. A guard whose only test is satisfied by a different guard is not
   *  guarded (:7104's PG1).
   *
   *  This is a real journey, not a contrivance: the console re-reads its kept
   *  org answer on window focus, so an owner can be halfway through a timetable
   *  when the trial expires and `readOnly` flips under them. Their typing stays
   *  on screen — nothing is snatched away — and Save goes quiet with the reason
   *  above it. */
  it('stops a save that was already typed when the plan lapsed under it', async () => {
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    const { rerender } = render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    openDay('Monday');
    pickTime('Monday session 1 closes', { hour: '08' });
    // The positive control: with a plan, this edit is saveable. Without it the
    // assertion below would be satisfied by a Save that was never live.
    expect(screen.getByRole('button', { name: /save opening times/i }).disabled).toBe(false);

    rerender(<OpeningHoursPanel org={ORG} privileges={OWNER} readOnly />);

    expect(screen.getByRole('button', { name: /save opening times/i }).disabled).toBe(true);
    expect(screen.getByText(/needs a plan before anything here can be changed/i)).toBeTruthy();
    // AND THE TYPING SURVIVES. A lapsed gym is read-only, not wiped — taking an
    // owner's half-finished timetable away would be a second, worse surprise.
    expect(screen.getByLabelText('Monday session 1 closes').value).toBe('08:00');
  });
});

/** REMOVING ONE TIME ROW — T3 round 1's first Critical/High, and the control
 *  had no test and no mutant of any kind before this block: the review grepped
 *  for one and found zero. The one button on this screen that DESTROYS
 *  something was the one nothing watched.
 *
 *  **WHAT WENT WRONG.** The rows were keyed by their array index, so deleting
 *  row 1 did not delete a row — it handed row 2's data to row 1's still-mounted
 *  boxes. Those boxes hold their own half-finished state on purpose (:27333)
 *  and re-read the row only when its stored string CHANGES; two half-finished
 *  rows both store `''`, so nothing changed and the deleted row's hour stayed
 *  on screen over the surviving row's data.
 *
 *  **BOTH CASES ARE DRIVEN, because either alone can be satisfied by the wrong
 *  thing**: the screen (what the owner is looking at) and the WIRE (what the
 *  gym actually publishes to its members), which is where the damage lands. */
describe('adding a time row', () => {
  it('the row just added comes into sight; the others and an edit move nothing', async () => {
    const had = Element.prototype.scrollIntoView;
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    try {
      orgService.getHours.mockResolvedValue(answer());
      render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
      await screen.findByText(/closed every day of the week/i);
      await openSection();
      openDay('Wednesday');
      into.mockClear();
      fireEvent.click(screen.getByRole('button', { name: /Add a time/i }));
      expect(into.mock.instances).toHaveLength(1);
      expect(within(into.mock.instances[0]).getByRole('button', { name: 'Wednesday session 1 opens' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Add a time/i }));
      expect(into.mock.instances).toHaveLength(2);
      expect(within(into.mock.instances[1]).getByRole('button', { name: 'Wednesday session 2 opens' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Remove Wednesday session 1' }));
      expect(into.mock.instances).toHaveLength(2);
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });
});

describe('removing a time row', () => {
  const twoHalfFinishedRows = async () => {
    orgService.getHours.mockResolvedValue(answer());
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await screen.findByText(/closed every day of the week/i);
    await openSection();
    openDay('Wednesday');

    fireEvent.click(screen.getByRole('button', { name: /Add a time/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add a time/i }));
    // HALF-FINISHED ON PURPOSE, AND THE FIXTURE IS THE CLAIM (:4856). Only the
    // hour is picked, so each row still stores `''` — which is the one state in
    // which the two rows are indistinguishable to the re-read guard, and so the
    // only fixture that can tell a keyed row from an indexed one.
    pickTime('Wednesday session 1 opens', { hour: '09' });
    pickTime('Wednesday session 2 opens', { hour: '07' });
    expect(screen.getByLabelText('Wednesday session 1 opens').textContent).toBe('09:--');
    expect(screen.getByLabelText('Wednesday session 2 opens').textContent).toBe('07:--');
  };

  it('takes the row away and leaves the OTHER row holding what was picked on it', async () => {
    await twoHalfFinishedRows();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Wednesday session 1' }));

    // The row is genuinely gone — the positive control, without which a delete
    // that did nothing at all would satisfy the assertion below.
    expect(screen.queryByLabelText('Wednesday session 2 opens')).toBeNull();
    // And the survivor is the row that was picked as 7, not the deleted 9.
    expect(screen.getByLabelText('Wednesday session 1 opens').textContent).toBe('07:--');
  });

  it('and the gym then publishes the time that was picked, not the deleted one', async () => {
    // THE HALF THAT MATTERS TO A MEMBER. The screen above is what the owner
    // sees; this is what every member is told, and it is where the defect was
    // measured: `opensMinute: 540` — 09:00 — for a row somebody set to 7.
    await twoHalfFinishedRows();
    orgService.setHours.mockResolvedValue(answer());

    fireEvent.click(screen.getByRole('button', { name: 'Remove Wednesday session 1' }));

    pickTime('Wednesday session 1 opens', { minute: '00' });
    pickTime('Wednesday session 1 closes', { hour: '22', minute: '00' });
    fireEvent.click(screen.getByRole('button', { name: /save opening times/i }));

    await waitFor(() => {
      expect(orgService.setHours).toHaveBeenCalled();
    });
    const [, body] = orgService.setHours.mock.calls[0];
    expect(body.week).toEqual([
      { weekday: 3, sessions: [{ opensMinute: 420, closesMinute: 1320 }] },
    ]);
  });

  it('overwrites a day being typed, and leaves the day the button was pressed on alone', async () => {
    // **THIS TEST'S PREVIOUS NAME AND COMMENTS CLAIMED TWO GUARANTEES IT
    // OBSERVED NEITHER OF, and T3 round 2's L-4 measured both.** It was called
    // "keeps a row that is being typed when a DIFFERENT day is copied across"
    // and its last line said the source day "is not re-identified" — yet with
    // the copy keeping the overwritten row's id it stayed GREEN, and with the
    // SOURCE day re-identified it stayed GREEN too. Both guarantees are real and
    // both are covered next door in `hoursView.test.js`, on the ids themselves;
    // what was false was this file's account of itself (:15534's rule, applied
    // to a test's own prose rather than to a mutant's).
    //
    // THE FIXTURE IS WHAT MAKES THE SECOND ASSERTION MEAN ANYTHING (:4856). A
    // COMPLETE time re-reads to the same value after a remount, so a source row
    // holding `06:00` cannot tell "left alone" from "re-identified". Only a
    // HALF-PICKED source row can: re-identify it and the box goes back to `--`.
    orgService.getHours.mockResolvedValue(
      answer({ week: [{ weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 420 }] }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    openDay('Wednesday');
    fireEvent.click(screen.getByRole('button', { name: /Add a time/i }));
    pickTime('Wednesday session 1 opens', { hour: '09' });
    expect(screen.getByLabelText('Wednesday session 1 opens').textContent).toBe('09:--');

    openDay('Monday');
    // SCOPED TO MONDAY'S OWN BLOCK, here and below. Every day holding a row draws
    // an identical "Add a time" and "Use these times every day", so with two days
    // unfolded the plain query matches a pair — and picking one by position would
    // be asserting against whichever the tree happened to render first (:11757).
    fireEvent.click(within(dayBlock('Monday')).getByRole('button', { name: /Add a time/i }));
    pickTime('Monday session 2 opens', { hour: '08' });

    fireEvent.click(
      within(dayBlock('Monday')).getByRole('button', { name: /Use these times every day/i }),
    );

    // The copy landed on the day being typed and its boxes followed it: the 9
    // nobody could save is gone and Monday's 6 is there.
    expect(screen.getByLabelText('Wednesday session 1 opens').value).toBe('06:00');
    // And the day the owner pressed the button on is untouched — the half-picked
    // 8 is still under their hand. Re-identify the source and this reads `--`.
    expect(screen.getByLabelText('Monday session 2 opens').textContent).toBe('08:--');
  });
});

describe('closing a date', () => {
  it('sends the date and the reason, and lists it back', async () => {
    orgService.getHours.mockResolvedValue(answer({ mode: 'open_24h' }));
    orgService.closeDay.mockResolvedValue(
      answer({ mode: 'open_24h', closures: [{ day: '2026-09-20', note: 'Holi' }] }),
    );
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    pickDay('Date to close', '2026-09-20');
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Holi' } });
    fireEvent.click(screen.getByRole('button', { name: /mark closed/i }));

    await waitFor(() => {
      expect(orgService.closeDay).toHaveBeenCalledWith(ORG.id, { day: '2026-09-20', note: 'Holi' });
    });
    // The owner's own list reads like a date too (Low-3), and in the same shape
    // `formatJoinedAt` uses one panel over.
    expect(await screen.findByText(/^Closed Sun 20 Sep 2026/)).toBeTruthy();
    expect(screen.queryByText(/2026-09-20/)).toBeNull();
  });

  it('does NOT bound the date box, so a past closure can still be recorded', async () => {
    // **THIS ASSERTS AN ABSENCE AND IT IS A REGRESSION GUARD.** `min` and `max`
    // were both here first — the gym's own today and the server's one-year read
    // horizon — and the "saves and does not come back" test below found that a
    // `min` is a CONSTRAINT, not a hint: the day cannot be pressed,
    // with no event and no sentence, making a past closure IMPOSSIBLE to
    // record from this screen. The server accepts one deliberately, so bounding
    // the box removed a capability and explained nothing. Put either attribute
    // back and the test below goes red — which is the point of writing this one.
    orgService.getHours.mockResolvedValue(answer({ mode: 'open_24h' }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    // Two years back and two ahead, each picked.
    for (const day of ['2024-09-02', '2028-09-04']) {
      pickDay('Date to close', day);
      expect(screen.getByLabelText('Date to close').value).toBe(day);
    }
  });

  it('SAYS SO when a save succeeds and the date does not come back', async () => {
    // The carry-forward from T3 round 1. The write has no date window on purpose
    // and the read is today-forward, so a closure typed for yesterday is saved
    // and absent — and a screen that just re-rendered the reply would look as
    // though the save silently failed (:5807 through a correct server).
    orgService.getHours.mockResolvedValue(answer({ mode: 'open_24h' }));
    orgService.closeDay.mockResolvedValue(answer({ mode: 'open_24h', closures: [] }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    pickDay('Date to close', '2026-08-30');
    fireEvent.click(screen.getByRole('button', { name: /mark closed/i }));

    expect(await screen.findByText(/already passed at your gym, so it's saved but not shown/i)).toBeTruthy();
    // And it is NOT reported as a failure — it worked.
    expect(screen.queryByText(/couldn't save/i)).toBeNull();
  });

  it('undoes a closure and drops it from the list', async () => {
    orgService.getHours.mockResolvedValue(
      answer({ mode: 'open_24h', closures: [{ day: '2026-09-20', note: null }] }),
    );
    orgService.removeClosure.mockResolvedValue(answer({ mode: 'open_24h', closures: [] }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();

    fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    await waitFor(() => {
      expect(orgService.removeClosure).toHaveBeenCalledWith(ORG.id, '2026-09-20');
    });
    expect(await screen.findByText('No dates coming up.')).toBeTruthy();
  });
});

// Kd, 2026-11-29: every list at the biggest size the app allows. The server sends every closed
// date a year ahead, one a day: 366 at most.
describe('Closed on a date at its biggest', () => {
  const year = Array.from({ length: 366 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 30 + i));
    return { day: d.toISOString().slice(0, 10), note: i === 0 ? 'Thanksgiving' : null };
  });

  it('lists the next 5 and says how many there are; View all lists every one in its box, and folds again', async () => {
    orgService.getHours.mockResolvedValue(answer({ mode: 'open_24h', closures: year }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();
    const list = await screen.findByTestId('closures');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('Showing the next 5 of 366 dates.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'View all 366 dates' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(366);
    expect(list.classList.contains('c-set-closures-all')).toBe(true);
    expect(screen.queryByText(/^Showing the next/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show the next 5' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
  });

  it('five or fewer: every one, with no line and no View all', async () => {
    orgService.getHours.mockResolvedValue(answer({ mode: 'open_24h', closures: year.slice(0, 5) }));
    render(<OpeningHoursPanel org={ORG} privileges={OWNER} />);
    await openSection();
    expect(within(await screen.findByTestId('closures')).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByText(/^Showing the next/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^View all/ })).toBeNull();
  });
});
