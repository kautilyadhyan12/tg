// How people reach the business (Q9-a): the ticks, the details kept in Settings and the links, in the draft and in what
// Save sends. THE WORST THING: a trainer's home address or own mobile put online by a tick nobody pressed, or a link that
// sends visitors somewhere else. So the first tests: every tick starts off, WhatsApp is never shown without the phone,
// and an emptied detail is unticked.
import { describe, expect, it } from 'vitest';
import { contactPatch, editContact, editLink, pageChanged, pageDraft, pageRequest, previewPage, reachProblems, rebaseFields, toggleReach, websiteNote, whatsappDigits } from './gymPageView';
import { websiteShows } from './useWebsiteShows';

const NONE = { address: false, phone: false, whatsapp: false, email: false };
const NO_LINKS = { instagram: null, facebook: null, tiktok: null, youtube: null, website: null };
// `whatsapp` is the server's own reading of the phone with the business's country.
const CONTACT = { address: '14 Elm Grove, Leeds LS6 2AB', phone: '07700 900123', email: 'sam.trainer@gmail.com', whatsapp: '447700900123' };
const PAGE = { shown: true, headline: '', about: '', facilities: [], ownFacilities: [], photos: [], reach: NONE, links: NO_LINKS, contact: CONTACT };
const GYM = { name: 'Sam Lee Training', city: 'Leeds', orgType: 'personal_trainer' };
const draft = (over = {}) => ({ ...pageDraft(PAGE), ...over });
const ticked = (on) => ({ ...NONE, ...on });

describe('the worst thing: nothing shown that was not ticked', () => {
  it.each([
    ['a website saved before Q9-a, with no ticks or links', { ...PAGE, reach: undefined, links: undefined, contact: undefined }],
    ['a website with Settings holding all three details', PAGE],
  ])('%s opens with every tick off', (_name, page) => {
    expect(pageDraft(page).reach).toEqual(NONE);
    const shown = previewPage(pageDraft(page), page, GYM, null);
    expect(shown.reach).toEqual({ address: null, phone: null, whatsapp: null, email: null });
  });

  it.each([
    ['the phone hidden hides WhatsApp too', ticked({ phone: true, whatsapp: true }), 'phone', ticked({})],
    ['WhatsApp ticked ticks the phone with it', ticked({}), 'whatsapp', ticked({ phone: true, whatsapp: true })],
    ['WhatsApp unticked keeps the phone', ticked({ phone: true, whatsapp: true }), 'whatsapp', ticked({ phone: true })],
    ['the address ticked is the address alone', ticked({}), 'address', ticked({ address: true })],
    ['the email unticked is the email alone', ticked({ email: true, phone: true }), 'email', ticked({ phone: true })],
  ])('%s', (_name, reach, key, after) => {
    expect(toggleReach(draft({ reach }), key).reach).toEqual(after);
  });

  it.each([
    ['an emptied phone unticks the phone and WhatsApp', 'phone', '   ', ticked({ address: true, email: true })],
    ['an emptied address unticks the address alone', 'address', '', ticked({ phone: true, whatsapp: true, email: true })],
    ['an emptied email unticks the email alone', 'email', '', ticked({ address: true, phone: true, whatsapp: true })],
    ['a changed phone keeps its ticks', 'phone', '0113 496 0000', ticked({ address: true, phone: true, whatsapp: true, email: true })],
  ])('%s', (_name, key, value, after) => {
    const all = ticked({ address: true, phone: true, whatsapp: true, email: true });
    expect(editContact(draft({ reach: all }), key, value).reach).toEqual(after);
  });

  it('the preview shows each ticked detail and nothing unticked; a link it would not keep is not drawn', () => {
    const shown = previewPage(
      editLink(editLink(draft({ reach: ticked({ phone: true, whatsapp: true }) }), 'instagram', 'https://instagram.com.free-gift.io/sam'), 'youtube', '@samleetraining'),
      PAGE,
      GYM,
      null,
    );
    expect(shown.reach).toEqual({ address: null, phone: '07700 900123', whatsapp: '447700900123', email: null });
    expect(shown.links).toEqual({ ...NO_LINKS, youtube: 'https://www.youtube.com/@samleetraining' });
  });
});

describe("the preview's WhatsApp button is the one visitors get", () => {
  const withPhone = (typed, saved) => ({
    draft: editContact(draft({ reach: ticked({ phone: true, whatsapp: true }) }), 'phone', typed),
    page: { ...PAGE, contact: { ...CONTACT, ...saved } },
  });
  it.each([
    ['the number Settings holds, as the server reads it', '07700 900123', {}, { country: 'GB' }, '447700900123'],
    ['the number Settings holds, which the server cannot read: no button, as visitors get none', '0113 496 0000', { phone: '0113 496 0000', whatsapp: null }, { country: null }, null],
    ['a number typed and not saved, with its country code', '+44 7700 900456', {}, { country: null }, '447700900456'],
    ['a number typed and not saved, and the business has a country', '07700 900456', {}, { country: 'GB' }, '07700900456'],
    ['a number typed and not saved, with no country code and no country', '07700 900456', {}, { country: null }, null],
  ])('%s', (_name, typed, saved, gym, want) => {
    const { draft: d, page } = withPhone(typed, saved);
    expect(whatsappDigits(d, page, gym)).toBe(want);
    expect(previewPage(d, page, { ...GYM, ...gym }, null).reach.whatsapp).toBe(want);
  });
});

describe('what Save sends', () => {
  it('nothing changed: no ticks, no links and no Settings save', () => {
    expect(pageChanged(draft(), PAGE)).toBe(false);
    expect(pageRequest(draft(), PAGE)).toEqual({ shown: true, shownWas: PAGE.shown, headline: '', about: '', facilities: [], ownFacilities: [] });
    expect(contactPatch(draft(), PAGE)).toBeNull();
  });

  it('the ticks go when they changed, the links as typed when they changed, each read again by the server', () => {
    const changed = editLink(toggleReach(draft(), 'email'), 'facebook', '  facebook.com/samleetraining ');
    expect(pageRequest(changed, PAGE)).toEqual({
      shown: true,
      shownWas: PAGE.shown,
      headline: '',
      about: '',
      facilities: [],
      ownFacilities: [],
      reach: ticked({ email: true }),
      links: { instagram: '', facebook: 'facebook.com/samleetraining', tiktok: '', youtube: '', website: '' },
    });
  });

  it('a link saved before, typed again in its own words, is not a change', () => {
    const page = { ...PAGE, links: { ...NO_LINKS, instagram: 'https://www.instagram.com/samleetraining/' } };
    expect(pageDraft(page).links.instagram).toBe('https://www.instagram.com/samleetraining/');
    expect(pageChanged(pageDraft(page), page)).toBe(false);
  });

  it.each([
    ['a detail changed goes to Settings, trimmed', 'phone', ' 0113 496 0000 ', { contactPhone: '0113 496 0000' }],
    ['a detail emptied is removed from Settings', 'email', '  ', { contactEmail: null }],
    ['the address', 'address', '1 Canal St\nLeeds', { postalAddress: '1 Canal St\nLeeds' }],
    ['spaces added round it are no change', 'address', `  ${CONTACT.address}  `, null],
  ])('%s', (_name, key, value, patch) => {
    expect(contactPatch(editContact(draft(), key, value), PAGE)).toEqual(patch);
  });
});

describe('the words under each box', () => {
  it.each([
    ['a lookalike Instagram', 'links', 'instagram', 'https://instagram.com.free-gift.io/sam', 'instagram', "This isn't an Instagram link. On Instagram, open your profile, press Share profile, then Copy link, and paste it here."],
    ['a short link for the website', 'links', 'website', 'bit.ly/3xYzAbC', 'website', "Paste your website's full address, not a short link."],
    ['two phone numbers', 'contact', 'phone', '555 0142 / 555 0143', 'phone', 'Add one phone number only. Members press it to call you.'],
    ['an email with no @', 'contact', 'email', 'sam.gmail.com', 'email', 'Check the email address.'],
  ])('%s', (_name, group, key, value, box, words) => {
    const typed = group === 'links' ? editLink(draft(), key, value) : editContact(draft(), key, value);
    expect(reachProblems(typed)).toEqual({ [box]: words });
  });

  it('every box empty or right: no words', () => {
    expect(reachProblems(draft())).toEqual({});
    expect(reachProblems(editContact(editContact(editContact(draft(), 'address', ''), 'phone', ''), 'email', ''))).toEqual({});
  });
});

describe('the Website box says what it will link to when it leaves out the part after a "?"', () => {
  it.each([
    ['a page named after a "?"', 'ironhouse.co.uk/?page_id=12', 'Your website will link to https://ironhouse.co.uk/, without the part after the ?.'],
    ['a page with a path and a "?"', 'https://ironhouse.co.uk/classes?day=mon#top', 'Your website will link to https://ironhouse.co.uk/classes, without the part after the ?.'],
    ['an address with no "?"', 'https://ironhouse.co.uk/classes#top', null],
    ['an address that is refused says its problem instead', 'https://l.facebook.com/l.php?u=https%3A%2F%2Fevil.example', null],
    ['an empty box', '  ', null],
  ])('%s', (_name, typed, want) => {
    expect(websiteNote(editLink(draft(), 'website', typed))).toBe(want);
  });
});

describe("Settings' line beside a detail the website shows", () => {
  it.each([
    ['a live website with the phone ticked', { shown: true, reach: ticked({ phone: true }), contact: CONTACT }, { address: false, phone: true, email: false }],
    // A tick left on beside a detail Settings no longer has: the next one typed there is not on the website.
    ['ticked, but Settings has none of them', { shown: true, reach: ticked({ address: true, phone: true, email: true }), contact: { address: null, phone: '  ', email: null } }, { address: false, phone: false, email: false }],
    ['ticked, with no details read', { shown: true, reach: ticked({ address: true, phone: true, email: true }) }, { address: false, phone: false, email: false }],
    ['a website not published, though ticked', { shown: false, reach: ticked({ address: true, phone: true, email: true }) }, { address: false, phone: false, email: false }],
    ['no website yet', null, { address: false, phone: false, email: false }],
    ['a live website from before Q9-a', { shown: true }, { address: false, phone: false, email: false }],
  ])('%s', (_name, page, shows) => {
    expect(websiteShows(page)).toEqual(shows);
  });
});

describe('Settings says nothing is on a website KWAZO took down (Q6)', () => {
  it('a ticked detail of a published website taken down is not called shown', () => {
    const page = { shown: true, reach: { address: true, phone: true, whatsapp: false, email: true }, contact: { address: '1 Canal St', phone: '0113 496 0000', email: 'desk@canal.co.uk' } };
    expect(websiteShows(page)).toEqual({ address: true, phone: true, email: true });
    expect(websiteShows({ ...page, takenDownAt: '2026-12-12T10:00:00.000Z' })).toEqual({ address: false, phone: false, email: false });
  });
});

describe('after a Save that failed, the page as it now is', () => {
  const now = { ...PAGE, shown: false, headline: 'Strong in Leeds', about: 'Open late.', facilities: ['showers'], reach: ticked({ email: true }) };

  it('what this window never changed is taken from it, and what was typed here stays', () => {
    const typed = { ...draft(), about: 'My own words.' };
    const after = rebaseFields(typed, PAGE, now);
    expect(after).toMatchObject({ headline: 'Strong in Leeds', about: 'My own words.', facilities: ['showers'], reach: ticked({ email: true }) });
    // So the next Save puts nobody else's words back as they were.
    expect(pageRequest(after, now)).toMatchObject({ headline: 'Strong in Leeds', about: 'My own words.', facilities: ['showers'] });
    expect(pageRequest(after, now)).not.toHaveProperty('reach');
  });

  it('whether visitors see the website is not a field to merge: Save decides it', () => {
    expect(rebaseFields(draft(), PAGE, now).shown).toBe(true);
  });
});
