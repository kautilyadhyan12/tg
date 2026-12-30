// The Remove box's words (spec Part 3 §18.6; ROADMAP 5b-v-b-ii), for each door and count.
import { describe, expect, it } from 'vitest';
import {
  namesShown,
  removeButton,
  removeChangeGroups,
  removeDoneLine,
  removeKept,
  removeLargeWords,
  removeSelectedLine,
  removeTitle,
} from './memberListRemoveView';

const GYM = { people: 'members', person: 'member' };
const STUDIO = { people: 'clients', person: 'client' };
const p = (name, n) => ({ name, entryId: `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`, userId: null });
const preview = (over = {}) => ({ selected: 1, move: [], endApp: [], kept: [], movingNotInApp: 0, large: null, digest: 'a'.repeat(64), ...over });

describe('the box for each door', () => {
  const cases = [
    ['list', GYM, 'Remove members', 'You selected 4 members.'],
    ['past', GYM, 'Remove past members from the app', 'You selected 4 past members.'],
    ['app', GYM, 'Remove from the app', 'You selected 4 people in the app.'],
    ['list', STUDIO, 'Remove clients', 'You selected 4 clients.'],
  ];
  it.each(cases)('%s (%o)', (door, words, title, selected) => {
    expect(removeTitle(door, words)).toBe(title);
    expect(removeSelectedLine(preview({ selected: 4 }), door, words)).toBe(selected);
  });

  it('one person is said in the singular', () => {
    expect(removeSelectedLine(preview({ selected: 1 }), 'list', GYM)).toBe('You selected 1 member.');
    expect(removeSelectedLine(preview({ selected: 1 }), 'app', GYM)).toBe('You selected 1 person in the app.');
  });
});

describe('who changes, and the button', () => {
  // Kd, 2026-09-28, of Olivia (in the app) and Ava (not): "the reason why one is removed
  // from app another is not". The box says it.
  const olivia = p('Olivia Bennett', 1);
  const ava = p('Ava Thompson', 2);
  const oliviaApp = { ...olivia, userId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001' };
  const lines = (over) => removeChangeGroups(preview(over), GYM, 'Iron House Gym').map((g) => [g.key, g.heading, g.line]);
  const MOVE = 'Their details are kept, and you can put them back at any time.';
  const ENDS = "They keep their own workouts and the free app, and the app tells them they're no longer a member of Iron House Gym.";

  it('staff the owner ticked: they lose the app, and a line names who keeps their staff access (4a-ii)', () => {
    expect(lines({ endApp: [oliviaApp], keepConsole: [oliviaApp] })).toEqual([
      ['endApp', '1 will lose access to the app', `Only people who use the app lose access. ${ENDS}`],
      [
        'keepConsole',
        '1 of them keeps their staff access',
        'They can still open the console. To remove someone from staff too, use the Staff tab, or Remove on their own panel.',
      ],
    ]);
  });

  it('somebody who cannot open the Staff tab is told who can, and is not sent there (23d)', () => {
    const groups = (managesStaff) => removeChangeGroups(preview({ endApp: [oliviaApp], keepConsole: [oliviaApp] }), GYM, 'Iron House Gym', managesStaff);
    expect(groups(true).find((g) => g.key === 'keepConsole')).toMatchObject({
      line: 'They can still open the console. To remove someone from staff too, use the Staff tab, or Remove on their own panel.',
      place: 'staff',
    });
    const told = groups(false).find((g) => g.key === 'keepConsole');
    expect(told.line).toBe('They can still open the console. The owner can remove someone from staff.');
    expect(told.place).toBeUndefined();
    // No other group names a place.
    for (const g of [...groups(true), ...groups(false)]) if (g.key !== 'keepConsole') expect(g.place).toBeUndefined();
  });

  it('one in the app and one not: says why only one loses access', () => {
    expect(lines({ move: [olivia, ava], endApp: [oliviaApp], movingNotInApp: 1 })).toEqual([
      ['move', '2 will move to past members', MOVE],
      ['endApp', '1 will lose access to the app', `Only people who use the app lose access. The other 1 doesn't use the app, so only their details move. ${ENDS}`],
    ]);
  });

  it('several who do not use the app are counted in the plural', () => {
    expect(lines({ move: [olivia, ava, p('Tom Reed', 3), p('Zoe Adams', 4)], endApp: [oliviaApp], movingNotInApp: 3 })[1][2]).toBe(
      `Only people who use the app lose access. The other 3 don't use the app, so only their details move. ${ENDS}`,
    );
  });

  it('everyone in the app: no "others" line', () => {
    expect(lines({ move: [olivia], endApp: [oliviaApp] })[1][2]).toBe(`Only people who use the app lose access. ${ENDS}`);
  });

  it('nobody in the app: the move says nobody loses access', () => {
    expect(lines({ move: [ava], movingNotInApp: 1 })).toEqual([['move', '1 will move to past members', `${MOVE} None of them use the app, so nobody loses access to it.`]]);
  });

  // Round one, High-1: Maria's record ticked, "Mum" in the app on the email she shares with
  // Leo. The box said "None of them use the app" above "Keep the app: they share an email…".
  it('a record on a family shared email in the app: never "none of them use the app", never "the other doesn\u2019t"', () => {
    const maria = p('Maria Park', 6);
    const mum = { reason: 'shared_email', people: [{ name: 'Mum', entryId: null, userId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000006' }] };
    expect(lines({ move: [maria], kept: [mum], movingNotInApp: 0 })).toEqual([['move', '1 will move to past members', MOVE]]);
    expect(lines({ move: [maria, olivia], endApp: [oliviaApp], kept: [mum], movingNotInApp: 0 })[1][2]).toBe(`Only people who use the app lose access. ${ENDS}`);
  });

  it('staff use the app and keep it: never counted among those who do not use it', () => {
    const coach = p('Coach Dee', 5);
    const coachKept = { reason: 'staff', people: [{ ...coach, userId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000005' }] };
    expect(lines({ move: [coach, olivia], endApp: [oliviaApp], kept: [coachKept], movingNotInApp: 0 })[1][2]).toBe(`Only people who use the app lose access. ${ENDS}`);
    expect(lines({ move: [coach], kept: [coachKept], movingNotInApp: 0 })).toEqual([['move', '1 will move to past members', MOVE]]);
  });

  it('In the app: each record moving belongs to a person losing the app', () => {
    expect(lines({ move: [olivia], endApp: [oliviaApp] })[1][2]).toBe(`Only people who use the app lose access. ${ENDS}`);
  });

  const buttons = [
    ['list, records moving', 'list', { move: [p('A', 1), p('B', 2)], endApp: [p('A', 1)] }, 'Remove 2 members'],
    ['list, one', 'list', { move: [p('A', 1)] }, 'Remove 1 member'],
    ['past, app only', 'past', { endApp: [p('A', 1), p('B', 2)] }, 'Remove 2 from the app'],
    ['in the app', 'app', { move: [p('A', 1)], endApp: [p('A', 1), p('B', 2), p('C', 3)] }, 'Remove 3 from the app'],
    ['nobody to remove', 'list', {}, null],
    ['past, nobody in the app', 'past', { kept: [{ reason: 'not_in_app', people: [p('A', 1)] }] }, null],
  ];
  it.each(buttons)('%s', (_name, door, over, label) => {
    expect(removeButton(preview(over), door, GYM)).toBe(label);
  });

  it('a big removal asks in words that say what and of how many', () => {
    expect(removeLargeWords(preview(), GYM)).toBeNull();
    expect(removeLargeWords(preview({ large: { kind: 'app', removing: 60, of: 146 } }), GYM)).toBe('Yes, remove 60 of your 146 members in the app.');
    expect(removeLargeWords(preview({ large: { kind: 'list', removing: 1300, of: 1200 } }), GYM)).toBe('Yes, move 1,300 of your 1,200 members to past members.');
  });
});

describe("who doesn't change", () => {
  it('a line per reason; someone no longer there is a count, not a blank name', () => {
    const kept = removeKept(
      preview({
        kept: [
          { reason: 'staff', people: [p('Coach Dee', 1)] },
          { reason: 'shared_email', people: [p('Kim', 2)] },
          { reason: 'same_record', people: [p('du', 7)] },
          { reason: 'gone', people: [p('', 3), p('', 4)] },
        ],
      }),
      GYM,
      'list',
    );
    expect(kept.heading).toBe("5 won't change");
    expect(kept.groups.map((g) => [g.key, g.line, g.people.length, g.count])).toEqual([
      ['staff', 'Staff and the owner keep the app here. The owner can remove them from it on In the app.', 1, 1],
      ['shared_email', "Keep the app: they share an email address with someone still on your list, so we can't tell whose it is.", 1, 1],
      ['same_record', 'Keep the app. They share a line on your list with someone you selected, and that line moves to past members.', 1, 1],
      ['gone', 'No longer on your list.', 0, 2],
    ]);
    expect(removeKept(preview({ kept: [{ reason: 'gone', people: [p('', 3)] }] }), GYM, 'app').groups[0].line).toBe('No longer in the app.');
    expect(removeKept(preview(), GYM, 'list').heading).toBeNull();
    // Selected among the members whose membership is over, and not over any more (21c-iii).
    const stay = removeKept(preview({ kept: [{ reason: 'not_over', people: [p('Paula Paid', 4)] }] }), GYM, 'list');
    expect(stay.heading).toBe("1 won't change");
    expect(stay.groups[0]).toMatchObject({ line: 'Stay on your list: they have a membership now, or one waiting to be renewed.', count: 1 });
    expect(stay.groups[0].people.map((who) => who.name)).toEqual(['Paula Paid']);
    // Over, with a bill still open: they stay, and the line says what to do first.
    const owes = removeKept(preview({ kept: [{ reason: 'payment_due', people: [p('Una Unpaid', 5)] }] }), GYM, 'list');
    expect(owes.groups[0]).toMatchObject({ line: 'Stay on your list: a payment is still due from them. Record it or void the bill on their page first.', count: 1 });
  });
});

describe('once done', () => {
  const cases = [
    ['list, both', 'list', { moved: 4, endedApp: 2, alreadyRemoved: false }, '4 members moved to past members. 2 people lost access to the app.'],
    ['list, records only', 'list', { moved: 1, endedApp: 0, alreadyRemoved: false }, '1 member moved to past members.'],
    ['list, one app', 'list', { moved: 2, endedApp: 1, alreadyRemoved: false }, '2 members moved to past members. 1 person lost access to the app.'],
    ['past', 'past', { moved: 0, endedApp: 2, alreadyRemoved: false }, '2 removed from the app.'],
    ['in the app, records too', 'app', { moved: 1, endedApp: 3, alreadyRemoved: false }, '3 removed from the app. 1 member moved to past members.'],
    ['the same press again', 'list', { moved: 4, endedApp: 2, alreadyRemoved: true }, 'These members were already removed.'],
  ];
  it.each(cases)('%s', (_name, door, removed, line) => {
    expect(removeDoneLine(removed, door, GYM)).toBe(line);
  });
});

describe('names shown', () => {
  it('the first few, and how many more', () => {
    const people = Array.from({ length: 8 }, (_, i) => p(`P${String(i)}`, i));
    expect(namesShown(people, 5)).toEqual({ list: people.slice(0, 5), more: 3 });
    expect(namesShown(people, 100)).toEqual({ list: people, more: 0 });
  });
});
