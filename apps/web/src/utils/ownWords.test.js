import { afterEach, describe, expect, it } from 'vitest';
import { orgWords } from '@app/shared';
import { errorText } from '../api/apiErrors';
import { say, speakAs } from './ownWords';

afterEach(() => speakAs('gym'));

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
    const refused = (message) => errorText({ response: { data: { message } } }, 'Try again.');
    const role = "Changing fees isn't part of your role. Ask the owner to turn on \"Record members' payments\" for you.";
    expect(refused(role)).toBe(role);
    speakAs('studio');
    expect(refused(role)).toBe("Changing fees isn't part of your role. Ask the owner to turn on \"Record clients' payments\" for you.");
    expect(refused('Member number 12 belongs to Mia Member. Use another number, or open their record.')).toBe('Client number 12 belongs to Mia Member. Use another number, or open their record.');
    expect(refused('That name on your member list already counts as Member Gold.')).toBe('That name on your client list already counts as Member Gold.');
    expect(refused(undefined)).toBe('Try again.');
  });
});
