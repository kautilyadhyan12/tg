import { afterEach, describe, expect, it } from 'vitest';
import { MEMBER_LIST_BY_HAND_WORDS, discountNothingOffWords, discountRefusalWords, orgWords, paymentDetailWords, taxRateInUseWords } from '@app/shared';
import { errorText } from '../api/apiErrors';
import { say, speakAs } from './ownWords';

afterEach(() => speakAs('gym'));
const refused = (message) => errorText({ response: { data: { message } } }, 'Try again.');

describe('a console sentence in the business’s own word', () => {
  it.each(['gym', 'crossfit_box', 'yoga_studio', 'studio', 'pilates_studio', 'personal_trainer', 'clinic', 'a kind of tomorrow', null, undefined])('%s: as its own word list has it', (orgType) => {
    speakAs(orgType);
    const { person, people, personCap, peopleCap } = orgWords(orgType);
    expect(say("Members sign it when they join. Open the member's page, or tick members. Member number")).toBe(
      `${peopleCap} sign it when they join. Open the ${person}'s page, or tick ${people}. ${personCap} number`,
    );
  });

  it('staff are staff in every kind of business, and a membership is a membership', () => {
    speakAs('studio');
    for (const same of ['Choose a member of staff', 'Please see a member of staff.', 'Each staff member recorded', 'Staff members', 'Membership ending', 'Your team member', 'Memberships and packs', 'From the member app']) expect(say(same)).toBe(same);
    expect(say("your members' saved cards, the members’ bills")).toBe("your clients' saved cards, the clients’ bills");
  });

  it('what is put into a sentence is never changed: a name, a membership called after members', () => {
    speakAs('studio');
    expect(say`${'Mia Member'} is a member with ${'Members Gold'}, one of ${2} members`).toBe('Mia Member is a client with Members Gold, one of 2 clients');
    expect(say`Members ${''}only`).toBe('Clients only');
  });

  it('a refusal from the server names the same permission as Settings, and never changes a name in it', () => {
    const role = "Changing fees isn't part of your role. Ask the owner to turn on \"Record members' payments\" for you.";
    expect(refused(role)).toBe(role);
    speakAs('studio');
    expect(refused(role)).toBe("Changing fees isn't part of your role. Ask the owner to turn on \"Record clients' payments\" for you.");
    expect(refused('Member number 12 belongs to Mia Member. Use another number, or open their record.')).toBe('Client number 12 belongs to Mia Member. Use another number, or open their record.');
    expect(refused('That name on your member list already counts as Member Gold.')).toBe('That name on your client list already counts as Member Gold.');
    expect(refused(undefined)).toBe('Try again.');
  });

  // The names a business types, wherever the server's own sentence puts them: first, in the middle, last.
  it.each(['Member Monday', '20% off for members', 'Past member offer', 'Members Gold', 'Member', 'members', 'Members Only Fitness', 'A member brings a friend', 'Mia Member'])('a name is left as it was typed: %s', (name) => {
    speakAs('studio');
    const replies = [
      ...['archived', 'not_started', 'expired', 'used_up', 'not_for_product', 'not_for_membership', 'kept_in_app', 'used_by_member', 'other_currency'].map((why) => (n) => discountRefusalWords(n, why)),
      discountNothingOffWords,
      (n) => `Both records have ${n}. Cancel it on one of them first, then merge.`,
      (n) => `There are 2 of ${n} left.`,
      (n) => `Member number 7 belongs to ${n}. Use another number, or open their record.`,
      (n) => `That name on your member list already counts as ${n}.`,
      (n) => paymentDetailWords({ kind: 'upi', text: n }),
      (n) => taxRateInUseWords(n, { products: 0, membershipTypes: 0, memberships: 3 }),
    ];
    // The reply with the name in it is the reply with a blank in it, then the name.
    for (const reply of replies) expect(refused(reply(name))).toBe(refused(reply('§')).replaceAll('§', name));
    expect(refused(discountRefusalWords(name, 'expired'))).toBe(discountRefusalWords(name, 'expired'));
    expect(refused(discountRefusalWords('§', 'used_by_member'))).toBe('This client has already used §, and it is limited to one use per client. Nothing was sold: pick another discount, or sell without one.');
    expect(refused(MEMBER_LIST_BY_HAND_WORDS.member_not_found)).toBe("That person isn't a client here.");
  });

  it.each([
    [{ products: 0, membershipTypes: 0, memberships: 1 }, "1 client's membership"],
    [{ products: 0, membershipTypes: 0, memberships: 3 }, "3 clients' memberships"],
    [{ products: 2, membershipTypes: 1, memberships: 12 }, "2 products, 1 membership type and 12 clients' memberships"],
  ])('a tax rate still charged says whose memberships hold it: %j', (uses, counted) => {
    speakAs('studio');
    const said = refused(taxRateInUseWords("Members' memberships tax", uses));
    expect(said).toContain(`Members' memberships tax was not removed: it is charged on ${counted}.`);
    speakAs('gym');
    expect(refused(taxRateInUseWords('VAT', uses))).toBe(taxRateInUseWords('VAT', uses));
  });
});
