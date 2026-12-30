import { describe, expect, it } from 'vitest';
import { emailParts, phoneGroups } from './contactParts';

describe('a phone number in its groups', () => {
  it.each([
    ['+919812345678', '+91 98123 45678'],
    ['+15125550199', '+1 512 555 0199'],
    ['+447700900123', '+44 7700 900123'],
    ['+442079460123', '+44 2079 460123'],
    ['+61412345678', '+61 412 345 678'],
    ['+971501234567', '+971 501 234 567'],
    ['+6581234567', '+65 8123 4567'],
    ['+35312345678', '+353 1234 5678'],
    ['+27821234567', '+27 821 234 567'],
    ['+5511912345678', '+55 119 1234 5678'],
    // Not kept with its country code, or not a number at all: as it is.
    ['9812345678', '9812345678'],
    ['ask at the desk', 'ask at the desk'],
    ['', ''],
  ])('%s reads %s', (kept, read) => {
    expect(phoneGroups(kept).join(' ')).toBe(read);
  });

  it('never loses or adds a digit, at every length a number can have', () => {
    for (const code of ['1', '7', '44', '91', '353', '971']) {
      for (let n = 9; n <= 15; n += 1) {
        const phone = `+${code}${'1234567890123456'.slice(0, n - code.length)}`;
        const groups = phoneGroups(phone);
        expect(groups.join(''), phone).toBe(phone);
        expect(groups.every((g) => g !== ''), phone).toBe(true);
      }
    }
  });
});

it('an email address goes on to the next line at its @ and its dots, and loses nothing', () => {
  expect(emailParts('maya.fernandes@mail.example.com')).toEqual(['maya', '.fernandes', '@mail', '.example', '.com']);
  expect(emailParts('maya')).toEqual(['maya']);
});
