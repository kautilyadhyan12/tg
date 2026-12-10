// The ideas a business starts its website from (Q3): each kind's own, filled with its town and name, and never a line
// with a gap where a town it has not given would go.
import { describe, expect, it } from 'vitest';
import { orgTypeSchema } from '@app/shared';
import { pageSuggestions } from './pageWords';

describe('pageSuggestions', () => {
  it('every kind of business, with a town, with none and with an empty one, is offered whole sentences only', () => {
    for (const orgType of orgTypeSchema.options) {
      for (const city of ['Leeds', null, '', '   ']) {
        const ideas = pageSuggestions({ name: 'Canal Street', city, orgType });
        expect(ideas.headlines.length, `${orgType} ${city}`).toBeGreaterThan(0);
        for (const words of [...ideas.headlines, ...ideas.about]) {
          expect(words, orgType).not.toMatch(/[{}]|undefined|null/);
          // No town left out mid-sentence ("in .", "for  members").
          expect(words, orgType).not.toMatch(/\b(in|for|serving)\s*([.,]|$)|\s{2}/);
          if (city !== 'Leeds') expect(words, orgType).not.toContain('Leeds');
        }
      }
    }
  });

  it('fills the town and name in, and leaves out a line that needs a town the business has not given', () => {
    expect(pageSuggestions({ name: 'Bend', city: 'Bath', orgType: 'yoga_studio' }).headlines[0]).toBe('A dedicated yoga studio in Bath');
    expect(pageSuggestions({ name: 'Bend', city: null, orgType: 'yoga_studio' }).headlines[0]).toBe('A dedicated yoga studio');
    const gym = pageSuggestions({ name: 'Canal Street Gym', city: null, orgType: 'gym' });
    expect(gym.headlines).toEqual(['A fully equipped gym', 'Professional gym facilities for every fitness level', 'Your space for strength and fitness']);
    expect(gym.about[2]).toMatch(/^At Canal Street Gym, we bring together/);
    expect(pageSuggestions({ name: 'Spine Care', city: 'York', orgType: 'clinic' }).headlines).toEqual(['Spine Care in York', 'Welcome to Spine Care']);
  });

  it('a kind it has no words for is offered the gym’s', () => {
    expect(pageSuggestions({ name: 'X', city: 'Leeds', orgType: 'something_new' }).headlines[0]).toBe('A fully equipped gym in Leeds');
  });
});
