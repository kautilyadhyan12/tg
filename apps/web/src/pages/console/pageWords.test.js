// The ideas a business starts its website from (Q3): each kind's own, filled with its town and name, and never a line
// with a gap where a town it has not given would go.
import { describe, expect, it } from 'vitest';
import {
  GYM_PAGE_ANSWER_CHARS,
  GYM_PAGE_HIGHLIGHT_LINE_CHARS,
  GYM_PAGE_HIGHLIGHT_TITLE_CHARS,
  GYM_PAGE_QUESTION_CHARS,
  hasBlank,
  highlightProblem,
  orgTypeSchema,
  questionProblem,
} from '@app/shared';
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

// Why choose us and the questions people ask (Q9-b): each kind's own ideas from Kd's list, buttons the owner presses. An
// idea fits its box whole, and one with a blank to fill in is caught by the same check that stops Save, so a "[price]" is
// never put on a website.
describe('the ideas for Why choose us and the FAQ', () => {
  it('every kind but a clinic has six highlights and five questions, each fitting its box, none twice', () => {
    for (const orgType of orgTypeSchema.options) {
      const { highlights, questions } = pageSuggestions({ name: 'Canal Street', city: 'Leeds', orgType });
      if (orgType === 'clinic') {
        expect([highlights, questions], orgType).toEqual([[], []]);
        continue;
      }
      expect(highlights, orgType).toHaveLength(6);
      expect(questions, orgType).toHaveLength(5);
      expect(new Set(highlights.map((h) => h.title)).size, orgType).toBe(6);
      expect(new Set(questions.map((q) => q.question)).size, orgType).toBe(5);
      for (const h of highlights) {
        expect(h.title.length, h.title).toBeLessThanOrEqual(GYM_PAGE_HIGHLIGHT_TITLE_CHARS);
        expect(h.line.length, h.line).toBeLessThanOrEqual(GYM_PAGE_HIGHLIGHT_LINE_CHARS);
        expect(highlightProblem(h), h.title).toBe(hasBlank(`${h.title} ${h.line}`) ? 'blank' : null);
      }
      for (const q of questions) {
        expect(q.question.length, q.question).toBeLessThanOrEqual(GYM_PAGE_QUESTION_CHARS);
        expect(q.answer.length, q.question).toBeLessThanOrEqual(GYM_PAGE_ANSWER_CHARS);
        expect(questionProblem(q), q.question).toBe(hasBlank(`${q.question} ${q.answer}`) ? 'blank' : null);
      }
    }
  });

  it('a kind the app does not know yet is offered the gym’s ideas', () => {
    expect(pageSuggestions({ name: 'X', city: null, orgType: 'kids_club' }).highlights).toEqual(pageSuggestions({ name: 'X', city: null, orgType: 'gym' }).highlights);
  });

  it('every answer in the list has a blank to fill in, so none can go online as the list wrote it', () => {
    for (const orgType of orgTypeSchema.options) {
      for (const q of pageSuggestions({ name: 'X', city: null, orgType }).questions) expect(questionProblem(q), q.question).toBe('blank');
    }
  });
});

describe('the ideas and payment details (Q6)', () => {
  it('no idea of any kind of business reads as a payment detail, in a town or none', async () => {
    const { paymentDetailIn } = await import('@app/shared');
    for (const orgType of orgTypeSchema.options) {
      for (const city of ['Guwahati', '']) {
        const ideas = pageSuggestions({ orgType, city, name: 'Iron House' });
        const words = [
          ...ideas.headlines,
          ...ideas.about,
          ...ideas.highlights.flatMap((h) => [h.title, h.line]),
          ...ideas.questions.flatMap((q) => [q.question, q.answer]),
          ...ideas.sections.map((s) => (typeof s === 'string' ? s : JSON.stringify(s))),
        ];
        for (const text of words) expect(paymentDetailIn(text), `${orgType}: ${text}`).toBeNull();
      }
    }
  });
});
