import { describe, expect, it } from 'vitest';
import { changedPhotoNote, hiddenPhotoNote, keptPhotoNote } from './picturesView';

const words = { people: 'clients' };
const photo = (over = {}) => ({ hidden: false, stopped: false, changed: false, ...over });

// Every case of a reported photo: what staff read must be true of what their people are shown afterwards.
describe('what staff are told about a reported photo', () => {
  it.each([
    ['shown', {}, null, 'Kept. The photo goes on showing and has left this list.'],
    ['hidden', { hidden: true }, 'Hidden from your clients: 5 or more people reported it. Keep photo shows it to them again.', 'Kept. Your clients can see the photo again, and it has left this list.'],
    ['stopped', { stopped: true }, null, 'Kept. It has left this list. Their initials show here until you let them post and comment again.'],
    ['hidden and stopped', { hidden: true, stopped: true }, 'Hidden from your clients: 5 or more people reported it.', 'Kept. It has left this list. Their initials show here until you let them post and comment again.'],
  ])('%s', (_name, over, hidden, kept) => {
    expect(hiddenPhotoNote(photo(over), words)).toBe(hidden);
    expect(keptPhotoNote(photo(over), words)).toBe(kept);
  });

  it('a business that can change nothing is told only why it is hidden', () => {
    expect(hiddenPhotoNote(photo({ hidden: true }), words, true)).toBe('Hidden from your clients: 5 or more people reported it.');
  });

  it('a photo changed since says so; one that was not says nothing', () => {
    expect(changedPhotoNote(photo())).toBeNull();
    expect(changedPhotoNote(photo({ changed: true }))).toContain('They have changed their photo');
    expect(hiddenPhotoNote(photo({ hidden: true, changed: true }), words, true)).toBe('Hidden from your clients: 5 or more people reported their photo.');
  });
});
