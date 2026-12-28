import { describe, expect, it } from 'vitest';
import { TONES, avatarClass, toneOf, withTone } from './personTone';

const PEOPLE = ['Arjun Das', 'Karan Bora', 'Neha Kalita', 'Maya Patel', 'Jordan Hayes', 'Siobhán O’Brien', 'José Álvarez', '李小龙', 'Priya', 'maria.lopez@gmail.com', 'Van Der Berg Anna', 'Chen Wei', 'Fatima Khan', 'Tom Baker', 'Ivy Lee', 'Omar Haddad', 'Lena Fischer', 'Rui Costa', 'Ana Silva', 'Ben Okafor', 'Zoe Clark', 'Hana Sato', 'Leo Rossi', 'Mia Novak'];

describe("a person's own colour", () => {
  it('is one of the soft colours, and the same one every time', () => {
    for (const name of PEOPLE) {
      expect(TONES).toContain(toneOf(name));
      expect(toneOf(name)).toBe(toneOf(name));
    }
  });

  it('does not change with how the name was typed: capitals, spaces, or an accent in two parts', () => {
    expect(toneOf('  maya   PATEL ')).toBe(toneOf('Maya Patel'));
    expect(toneOf('Jose\u0301 A\u0301lvarez')).toBe(toneOf('José Álvarez'));
  });

  it('spreads over the colours, so two people side by side are usually told apart', () => {
    const used = new Set(PEOPLE.map(toneOf));
    expect(used.size).toBe(TONES.length);
    const most = Math.max(...TONES.map((t) => PEOPLE.filter((p) => toneOf(p) === t).length));
    expect(most).toBeLessThanOrEqual(PEOPLE.length / 3);
  });

  it.each([null, undefined, '', '   '])('nobody named (%j) keeps the plain colour', (name) => {
    expect(toneOf(name)).toBeNull();
    expect(avatarClass(name, 'c-avatar-sm')).toBe('c-avatar c-avatar-sm');
  });

  it('the class keeps the size it was given', () => {
    expect(withTone('Maya Patel', 'c-rail-av')).toBe(`c-rail-av c-tone-${toneOf('Maya Patel')}`);
    expect(avatarClass('Maya Patel', 'c-avatar-sm c-avatar-md')).toBe(`c-avatar c-avatar-sm c-avatar-md c-tone-${toneOf('Maya Patel')}`);
  });
});
