// Online payment on Your website's memberships (Q4; Kd, 2026-12-19): each membership says On or Off, what visitors do, and
// has its switch for whoever may change the website. The switch is the website's own, saved with its Save, apart from Sell
// in the app.
// THE WORST THING: a membership said to be On while visitors cannot pay for it, so a business thinks it takes money online
// and does not; or a free trial offered for payment. Every state of Square, every kind of line and both kinds of staff.
import { describe, expect, it } from 'vitest';
import { liveMemberships, onlinePayment, pageDraft, pageRequest, payableOnline, payOnlineChanged, togglePayOnline } from './gymPageView';

const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DESK = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const line = (typeId, over = {}) => ({ typeId, name: 'Gold Monthly', description: null, ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: [], shown: true, payOnline: false, online: false, ...over });
const PAGE = { shown: false, headline: '', about: '', facilities: [], ownFacilities: [], photos: [], slug: 'gym', mayChange: true, setUp: true };

const ON = 'Visitors choose: pay online when they join, or pay at the front desk.';
const OFF = 'Visitors send their details and pay at the front desk.';
const paid = line(GOLD);
const sold = line(GOLD, { payOnline: true, online: true });
const trial = line(GOLD, { ask: 'trial', free: true, price: 'Free', amount: 'Free', per: '' });
const freeJoin = line(GOLD, { free: true, price: 'Free', amount: 'Free', per: '' });
const paidTrial = line(GOLD, { ask: 'trial', price: '£10.00 for 7 days', amount: '£10.00', per: 'for 7 days' });

describe('what Online payment says (every case)', () => {
  // [case, line, options, tag words or null, line, switch shown, switch held off, button]
  const CASES = [
    ['free: nothing to pay, no switch', freeJoin, { on: false, sale: 'ready', canConnect: true, maySwitch: true }, null, 'Free: nothing to pay.', false, false, null],
    ['a free trial: nothing to pay, no switch', trial, { on: false, sale: 'ready', canConnect: true, maySwitch: true }, null, 'Free: nothing to pay.', false, false, null],
    ['a trial with a price: booked, paid at the visit, no switch', paidTrial, { on: false, sale: 'ready', canConnect: true, maySwitch: true }, null, 'A trial: visitors book it and pay at the front desk.', false, false, null],
    ['a trial with a price, on in the draft: still no switch', paidTrial, { on: true, sale: 'ready', canConnect: true, maySwitch: true }, null, 'A trial: visitors book it and pay at the front desk.', false, false, null],
    ['a trial for staff who cannot change the website: no switch', paidTrial, { on: false, sale: null, canConnect: false, maySwitch: false }, null, 'A trial: visitors book it and pay at the front desk.', false, false, null],
    ['ready, off', paid, { on: false, sale: 'ready', canConnect: true, maySwitch: true }, 'Off', OFF, true, false, null],
    ['ready, on', sold, { on: true, sale: 'ready', canConnect: true, maySwitch: true }, 'On', ON, true, false, null],
    ['ready, switched on in the draft, not saved yet', paid, { on: true, sale: 'ready', canConnect: true, maySwitch: true }, 'On', ON, true, false, null],
    ['ready, switched off in the draft, not saved yet', sold, { on: false, sale: 'ready', canConnect: true, maySwitch: true }, 'Off', OFF, true, false, null],
    ['saved on, its price not in Square\'s money: the true reason', line(GOLD, { payOnline: true, online: false, whyNotOnline: 'currency' }), { on: true, sale: 'ready', canConnect: true, maySwitch: true }, 'Not working', "Visitors can't pay for it online: its price isn't in your Square account's currency.", true, false, null],
    ['saved on, no plan with us', line(GOLD, { payOnline: true, online: false, whyNotOnline: 'plan' }), { on: true, sale: 'ready', canConnect: true, maySwitch: true }, 'Not working', "Visitors can't pay for it online until this business has a plan.", true, false, null],
    ['saved on, Square connected but its permission missing, owner', line(GOLD, { payOnline: true, online: false, whyNotOnline: 'square' }), { on: true, sale: 'ready', canConnect: true, reconnect: true, maySwitch: true }, 'Not working', "Visitors can't pay for it online until you reconnect Square.", true, false, 'Reconnect Square'],
    ['saved on, Square connected but its permission missing, a manager', line(GOLD, { payOnline: true, online: false, whyNotOnline: 'square' }), { on: true, sale: 'ready', canConnect: false, reconnect: true, maySwitch: true }, 'Not working', "Visitors can't pay for it online until the owner reconnects Square.", true, false, null],
    ['saved on, Square says ready, the server says no: never On, never the currency', line(GOLD, { payOnline: true, online: false, whyNotOnline: 'square' }), { on: true, sale: 'ready', canConnect: true, maySwitch: true }, 'Not working', "Visitors can't pay for it online right now.", true, false, 'Open Payments'],
    ['saved on, Square not known yet (loading, or its read failed): never On', line(GOLD, { payOnline: true, online: false, whyNotOnline: 'square' }), { on: true, sale: null, canConnect: false, maySwitch: true }, 'Not working', "Visitors can't pay for it online right now.", true, false, null],
    ['saved on, Square not connected: waiting for it, can still be turned off', line(GOLD, { payOnline: true, online: false, whyNotOnline: 'square' }), { on: true, sale: 'connect', canConnect: true, maySwitch: true }, 'Waiting for Square', "Visitors can't pay online until Square is set up.", true, false, 'Connect Square'],
    ['Square not connected, off, owner', paid, { on: false, sale: 'connect', canConnect: true, maySwitch: true }, 'Off', 'Connect Square to take payments online.', true, true, 'Connect Square'],
    ['Square not connected, off, a manager', paid, { on: false, sale: 'connect', canConnect: false, maySwitch: true }, 'Off', 'The owner can connect Square to take payments online.', true, true, null],
    ['Square not connected, on: can still be turned off', line(GOLD, { payOnline: true }), { on: true, sale: 'connect', canConnect: true, maySwitch: true }, 'Waiting for Square', "Visitors can't pay online until Square is set up.", true, false, 'Connect Square'],
    ['location to choose, off, owner', paid, { on: false, sale: 'location', canConnect: true, maySwitch: true }, 'Off', 'Choose your Square location to take payments online.', true, true, 'Choose location'],
    ['location to choose, off, a manager', paid, { on: false, sale: 'location', canConnect: false, maySwitch: true }, 'Off', 'The owner can choose your Square location to take payments online.', true, true, null],
    ['a country without Square', paid, { on: false, sale: 'country', canConnect: true, maySwitch: true }, 'Off', "Online payment isn't available in your country yet.", true, true, null],
    ['Square not offered here yet', paid, { on: false, sale: 'off', canConnect: true, maySwitch: true }, 'Off', "Online payment isn't available yet.", true, true, null],
    ['Square not known yet: the switch as saved', sold, { on: true, sale: null, canConnect: false, maySwitch: true }, 'On', ON, true, false, null],
    ['staff who cannot change the website, paid online: On, no switch', sold, { on: true, sale: null, canConnect: false, maySwitch: false }, 'On', ON, false, false, null],
    ['staff who cannot change the website, switched on but not payable: Off, never On', line(GOLD, { payOnline: true, online: false }), { on: true, sale: null, canConnect: false, maySwitch: false }, 'Off', OFF, false, false, null],
    ['staff who cannot change the website, not switched on: Off, no switch', paid, { on: false, sale: null, canConnect: false, maySwitch: false }, 'Off', OFF, false, false, null],
  ];
  it.each(CASES)('%s', (_case, m, options, tag, words, shown, locked, button) => {
    const got = onlinePayment(m, options);
    expect(got.tag?.words ?? null).toBe(tag);
    expect(got.line).toBe(words);
    expect(got.switch).toBe(shown);
    expect(got.locked).toBe(locked);
    expect(got.button).toBe(button);
  });

  it('On is never said of a line visitors cannot pay for, whatever the switch, Square or who is reading', () => {
    const lines = [paid, sold, trial, paidTrial, freeJoin, ...[null, 'currency', 'plan', 'square'].map((whyNotOnline) => line(GOLD, { payOnline: true, online: false, whyNotOnline }))];
    for (const m of lines) {
      for (const on of [true, false]) {
        for (const sale of [null, 'ready', 'connect', 'location', 'country', 'off']) {
          for (const [maySwitch, reconnect] of [[true, false], [true, true], [false, false]]) {
            const got = onlinePayment(m, { on, sale, canConnect: true, maySwitch, reconnect });
            if (got.tag?.words !== 'On') continue;
            // Read as saved by staff who cannot switch it: only a line the server says is payable online now.
            if (!maySwitch) expect(m.online).toBe(true);
            // For whoever may switch it: saved, only where the server says visitors can pay now; switched on in the draft and
            // not saved yet, only while Square is ready or not yet known.
            else if (m.payOnline === true) expect(m.online).toBe(true);
            else expect([null, 'ready']).toContain(sale);
            expect(payableOnline(m)).toBe(true);
          }
        }
      }
    }
  });
});

describe('the switch in the draft and in what Save sends', () => {
  const page = { ...PAGE, memberships: [line(GOLD, { payOnline: true }), line(DESK)] };

  it('the draft starts with the lines paid online on the website; a switch changes the draft alone', () => {
    const draft = pageDraft(page);
    expect(draft.payOnline).toEqual([GOLD]);
    expect(payOnlineChanged(draft, page)).toBe(false);
    const on = togglePayOnline(draft, DESK);
    expect(on.payOnline).toEqual([GOLD, DESK]);
    expect(payOnlineChanged(on, page)).toBe(true);
    // Back as it was: nothing to send.
    expect(payOnlineChanged(togglePayOnline(on, DESK), page)).toBe(false);
  });

  it('Save sends payOnline only when a switch changed, with only the switches changed', () => {
    const draft = pageDraft(page);
    expect(pageRequest(draft, page)).not.toHaveProperty('payOnline');
    expect(pageRequest(togglePayOnline(draft, GOLD), page).payOnline).toEqual({ on: [], off: [GOLD] });
    expect(pageRequest(togglePayOnline(draft, DESK), page).payOnline).toEqual({ on: [DESK], off: [] });
    // Gold, on as the page loaded, is not named: a Save from a page loaded before somebody switched it off never puts it back.
    expect(pageRequest(togglePayOnline(draft, DESK), page).payOnline.on).not.toContain(GOLD);
  });

  it('a line gone from the price list is dropped from the switch too', () => {
    const draft = togglePayOnline(pageDraft(page), DESK);
    const after = { ...page, memberships: [line(GOLD, { payOnline: true })] };
    expect(liveMemberships(draft, after).payOnline).toEqual([GOLD]);
  });
});
