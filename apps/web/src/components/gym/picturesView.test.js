import { describe, expect, it } from 'vitest';
import { allowedPhotoNote, askedPhotoLine, askedPhotosHelp, askedPhotosTitle, changedPhotoNote, hiddenPhotoNote, keptPhotoNote, removeAskedBox } from './picturesView';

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

describe('photos to check (44e)', () => {
  it('says why they are here in the business’s own word for its people', () => {
    expect([askedPhotosTitle(1), askedPhotosTitle(1200)]).toEqual(['1 photo to check', '1,200 photos to check']);
    expect(askedPhotosHelp({ people: 'clients', person: 'client' })).toBe("KWAZO checks the photos your clients add. These may show nudity, but the check can be wrong, so you've been asked to look. Your clients don't see a photo until you allow it.");
  });

  it('Allow never says members see what they do not', () => {
    const words = { people: 'members' };
    expect(allowedPhotoNote({ hidden: null }, words, 'post')).toBe('Allowed. Your members can see the post now.');
    expect(allowedPhotoNote({ hidden: null }, words, 'own')).toBe('Allowed. Your members can see the photo now.');
    for (const hidden of ['reported', 'stopped']) expect(allowedPhotoNote({ hidden }, words, 'own')).not.toMatch(/can see/);
    // Each for its own reason.
    expect(allowedPhotoNote({ hidden: 'stopped' }, words, 'own')).not.toMatch(/report/);
  });

  it('somebody with no name is still spoken of', () => {
    expect([askedPhotoLine(null), removeAskedBox(null).title, removeAskedBox('Maya').title]).toEqual(['This person asked you to check this', "Remove this person's photo?", "Remove Maya's photo?"]);
  });
});
