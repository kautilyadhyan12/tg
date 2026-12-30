// What the admin page says before and after a business is closed or opened again, and of a "have a look" warning (ROADMAP Stage 2
// item 14b): each plan it can have, so nothing said about its money is false.
import { describe, expect, it } from 'vitest';
import { clueLines, closeLines, closedWords, openLines, openedWords, changeWords } from './adminView';

const TODAY = '2026-12-30';
const business = (over = {}) => ({ name: 'Iron Temple', members: 42, owners: ['Maya Rao'], ownersEmailed: 1, plan: { kind: 'trial', lastDay: '2027-01-12' }, closure: null, today: TODAY, ...over });
const paid = (state, on = '2027-01-14', kind = 'paying') => ({ kind, state, on });

describe('before Close', () => {
  const planLine = (plan) => closeLines(business({ plan })).filter((l) => /plan|payment|trial keeps/i.test(l) && !l.includes('saved cards'));
  it('says what happens to its plan, whatever it is, and nothing where there is none', () => {
    const cases = [
      [paid('renews'), 'Its plan takes no more payments. It ends on 14 Jan 2027, with the month it has already paid for, and nothing is refunded.'],
      [paid('renews', '2027-01-14', 'test'), 'Its plan takes no more payments. It ends on 14 Jan 2027, with the month it has already paid for, and nothing is refunded.'],
      [paid('ends'), 'Its plan was already set to end on 14 Jan 2027, and still does.'],
      [paid('starts'), "Its first payment, due 14 Jan 2027, isn't taken."],
      [paid('failed'), "Its last payment failed, so its plan ends now and that payment isn't asked for again."],
      [{ kind: 'trial', lastDay: '2027-01-12' }, 'Its free trial keeps counting down to 12 Jan 2027.'],
      [{ kind: 'ended', on: '2026-12-01', paid: 'owes' }, "The payment it still owes isn't asked for any more."],
    ];
    for (const [plan, words] of cases) expect({ plan, said: planLine(plan) }).toEqual({ plan, said: [words] });
    for (const plan of [{ kind: 'trial', lastDay: null }, { kind: 'trial', lastDay: '2026-12-29' }, { kind: 'ended', on: '2026-12-01', paid: 'never' }, { kind: 'ended', on: null, paid: 'before' }, { kind: 'none' }]) {
      expect({ plan, said: planLine(plan) }).toEqual({ plan, said: [] });
    }
  });

  it('names who is emailed, and who cannot be', () => {
    const line = (owners, ownersEmailed) => closeLines(business({ owners, ownersEmailed })).find((l) => /email/i.test(l));
    expect(line(['Maya Rao'], 1)).toBe('We email the reason once to its owner, Maya Rao.');
    expect(line(['Maya Rao', 'Leo Singh'], 2)).toBe('We email the reason once to its owners, Maya Rao and Leo Singh.');
    expect(line(['Maya Rao', 'Leo Singh'], 1)).toBe("We email the reason once to 1 of its 2 owners, Maya Rao and Leo Singh. The rest haven't confirmed an email address.");
    expect(line(['Maya Rao'], 0)).toBe("Nobody is emailed: its owner, Maya Rao, hasn't confirmed an email address. They read the reason in the console.");
    expect(line([], 0)).toBe('It has no owner to email.');
  });

  it('says how many people it is, and that what is theirs stays', () => {
    const line = (members) => closeLines(business({ members }))[1];
    expect(line(0)).toBe('It has nobody in its app.');
    expect(line(1)).toBe('The one person in its app, staff included, no longer sees it in Places. They keep their account, their workouts and any KWAZO Pro they bought themselves. What they had through Iron Temple stops.');
    expect(line(1180)).toContain('The 1,180 people in its app, staff included, no longer see it in Places.');
  });
});

describe('after Close', () => {
  const done = (over) => closedWords({ business: business(), took: true, owners: 1, emailed: 1, plan: 'none', ...over });
  it('says who was emailed, what did not go, and a plan its company has not stopped yet', () => {
    expect(done()).toBe('Done. Iron Temple is closed. We emailed the reason to its owner.');
    expect(done({ owners: 3, emailed: 3 })).toBe('Done. Iron Temple is closed. We emailed the reason to all 3 of its owners.');
    expect(done({ owners: 2, emailed: 2 })).toBe('Done. Iron Temple is closed. We emailed the reason to both its owners.');
    expect(done({ owners: 3, emailed: 1 })).toBe("Done. Iron Temple is closed. The email with the reason didn't reach 2 of its 3 owners. Press Open again to send it again.");
    expect(done({ emailed: 0 })).toBe("Done. Iron Temple is closed. The email with the reason didn't reach its owner. Press Open again to send it again.");
    expect(done({ owners: 0, emailed: 0 })).toBe('Done. Iron Temple is closed. Nobody was emailed.');
    expect(done({ plan: 'waiting' })).toContain('Its plan is being stopped. Paddle or Razorpay has not confirmed it yet, so KWAZO asks again every minute.');
    // Closed already: the press may have sent the email that had not gone, or stopped the plan.
    expect(done({ took: false })).toBe('Iron Temple was closed already. The reason has been emailed to its owner.');
    expect(done({ took: false, plan: 'stopped' })).toBe('Iron Temple was closed already. The reason has been emailed to its owner. Its plan takes no more payments.');
    expect(done({ took: false, emailed: 0, plan: 'waiting' })).toBe("Iron Temple was closed already. The email with the reason didn't reach its owner. Press Open again to send it again. Its plan is being stopped. Paddle or Razorpay has not confirmed it yet, so KWAZO asks again every minute.");
    expect(done({ took: false, owners: 0, emailed: 0 })).toBe('Iron Temple was closed already.');
  });
});

describe('Open again', () => {
  const closure = (planCarriesOn = false) => ({ at: '2026-12-30T05:00:00.000Z', reason: 'fraud', note: '', told: true, canOpen: true, planCarriesOn });
  const line = (plan, carries) => openLines(business({ plan, closure: closure(carries) }))[1];
  it('says what its plan does then', () => {
    expect(line(paid('ends'), true)).toBe('Its plan carries on, and the next payment is on 14 Jan 2027.');
    expect(line(paid('ends'), false)).toBe('Its plan still ends on 14 Jan 2027. After that it chooses a plan again.');
    // Its company was never reached while it was closed: the plan was not ended, whatever the Close box said it would do.
    expect(line(paid('failed'), false)).toBe('Its last payment failed and is still owed, so the card may be tried again.');
    expect(line({ kind: 'trial', lastDay: '2027-01-12' })).toBe('Its free trial goes on until 12 Jan 2027.');
    expect(line({ kind: 'trial', lastDay: '2026-12-29' })).toBe('Its free trial is over. You can add days once it is open.');
    expect(line({ kind: 'ended', on: null, paid: 'never' })).toBe('Its free trial is over. You can start it again once it is open.');
    expect(line({ kind: 'ended', on: null, paid: 'before' })).toBe('It has no plan now, so it chooses one.');
    expect(line({ kind: 'none' })).toBe('Nobody is emailed, so tell the owner yourself.');
  });
  it('says what it did', () => {
    const done = (over) => openedWords({ business: business({ plan: paid('renews') }), took: true, plan: 'none', ...over });
    expect(done({ plan: 'carries_on' })).toBe('Done. Iron Temple is open again. Its plan carries on. Tell the owner yourself.');
    expect(done({ plan: 'ends', business: business({ plan: paid('ends') }) })).toBe('Done. Iron Temple is open again. Its plan still ends on 14 Jan 2027. Tell the owner yourself.');
    expect(done({ plan: 'ends', business: business({ plan: { kind: 'ended', on: '2026-12-29', paid: 'before' } }) })).toBe('Done. Iron Temple is open again. Its plan has ended, so it chooses one again. Tell the owner yourself.');
    expect(done({ plan: 'waiting' })).toContain('Its plan is being started again.');
    expect(done({ took: false })).toBe('Iron Temple was open already. Nothing was changed.');
    expect(done({ took: false, plan: 'carries_on' })).toBe('Iron Temple was open already. Its plan carries on.');
    expect(done({ took: false, plan: 'waiting' })).toContain('Iron Temple was open already. Its plan is being started again. Paddle or Razorpay has not confirmed it yet');
  });
});

describe('a warning, and What you did', () => {
  it('names each other business once, where it stands, and every clue about it', () => {
    const clue = (kind, plan, name = 'Iron House', gymId = 'x') => ({ kind, plan, name, gymId });
    const say = (...clues) => clueLines(clues).map((l) => l.words);
    expect(say(clue('address', 'trial_ended'), clue('address', 'paid', 'Flow', 'y'), clue('name_city', 'trial_ended'))).toEqual([
      'Iron House (free trial ended, never paid): same address, same city and a similar name',
      'Flow (has paid): same address',
    ]);
    expect(say(clue('first_people', 'trial'))).toEqual(['Iron House (on a free trial now): most of its first members came from there']);
    expect(say(clue('address', 'closed'))).toEqual(['Iron House (closed by you): same address']);
    expect(say(clue('name_city', 'none'))).toEqual(['Iron House (never started a plan): same city and a similar name']);
    expect(say(clue('address', 'none', null))).toEqual(['A business that is no longer here: same address']);
  });
  it('lists each press', () => {
    const base = { id: '1', at: '2026-12-30T05:00:00.000Z', business: 'Iron Temple' };
    expect(changeWords({ ...base, kind: 'business_closed', reason: 'fraud', note: 'Rang twice' })).toBe('Closed Iron Temple. Reason: Suspected fraud (Rang twice)');
    expect(changeWords({ ...base, kind: 'business_opened' })).toBe('Opened Iron Temple again');
    expect(changeWords({ ...base, kind: 'look_cleared' })).toBe('Cleared the warning about Iron Temple');
  });
});
