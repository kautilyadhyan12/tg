// THE GYM'S UPDATES IN THE CONSOLE, drawn (ROADMAP 19b-i; spec Part 3 §15.2). Only the
// network is mocked: what staff see is read off the real page.
//
// The worst thing the screen could do: remove a post staff did not pick, or without the box
// that says it goes for everyone — so the press is checked against the post it was made on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';

const svc = {
  list: vi.fn(),
  add: vi.fn(),
  setPinned: vi.fn(),
  remove: vi.fn(),
  reactors: vi.fn(),
  reported: vi.fn(),
  keep: vi.fn(),
  setMembersCanPost: vi.fn(),
  stopped: vi.fn(),
  setStopped: vi.fn(),
  person: vi.fn(),
};
/** People's own photos (44d). */
const pics = { reported: vi.fn(), person: vi.fn(), keep: vi.fn(), remove: vi.fn() };
/** The photos the check refused, waiting for the staff (44e). */
const asks = { list: vi.fn(), allowPost: vi.fn(), allowPicture: vi.fn() };
const orgApi = { getMine: vi.fn() };
const prepare = vi.fn();
vi.mock('../../api/postsApi', () => ({
  staffPostsService: svc,
  staffPicturesService: pics,
  askedPhotosService: asks,
  personPhotoUrl: ({ gymId, pictureId }) => `http://api.test/v1/orgs/${gymId}/pictures/${pictureId}`,
  staffCommentsService: { reported: () => Promise.resolve({ items: [], total: 0 }) },
  postPhotoUrl: ({ gymId, postId, photoId }) => `http://api.test/v1/orgs/${gymId}/posts/${postId}/photos/${photoId}`,
}));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});
vi.mock('./gymPagePhotos', () => ({ preparePostPhoto: prepare }));

const Updates = (await import('./Updates')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'posts.manage'],
  timezone: 'Asia/Kolkata',
  orgType: 'gym',
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
};
const post = (id, body, over = {}) => ({
  id,
  author: { name: 'Maya Okafor', initials: 'MO' },
  body,
  photos: [],
  pinned: false,
  createdAt: '2026-10-07T06:30:00.000Z',
  reactions: { like: 0, love: 0, strong: 0, fire: 0 },
  mine: null,
  fromMember: false,
  own: false,
  wrote: false,
  reported: false,
  hidden: false,
  commentCount: 0,
  authorId: null,
  authorStopped: false,
  ...over,
});
const feed = (over = {}) => ({ gymId: 'g1', gymName: 'Iron House', membersCanPost: false, membersCanComment: true, reportedCount: 0, pinned: [], posts: [], next: null, ...over });
const reportedList = (items = []) => ({ gymId: 'g1', gymName: 'Iron House', items, total: items.length });
const NO_REASONS = { unkind: 0, photo_of_someone: 0, nudity: 0, spam: 0, other: 0 };

const open = (org = ORG) => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [org], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={['/console/iron-house/updates']}>
      <Routes>
        <Route path="/console/:orgSlug/updates" element={<Updates />} />
      </Routes>
    </MemoryRouter>,
  );
};
const cards = () => screen.getAllByTestId('post');
const composer = () => within(screen.getByTestId('composer'));
const postButton = () => composer().getByRole('button', { name: 'Post to your members' });
const type = (text) => fireEvent.change(composer().getByRole('textbox', { name: /Write a post/ }), { target: { value: text } });
const refusal = (status, message) => Object.assign(new Error(message), { response: { status, data: { error: 'x', message } } });

beforeEach(() => {
  resetConsoleOrgs();
  for (const fn of [...Object.values(svc), ...Object.values(pics), ...Object.values(asks), prepare]) fn.mockReset();
  asks.list.mockResolvedValue({ items: [], total: 0 });
  pics.reported.mockResolvedValue({ items: [], total: 0 });
  pics.person.mockResolvedValue({ pictureId: null });
  svc.list.mockResolvedValue(feed());
  svc.reported.mockResolvedValue(reportedList());
  svc.stopped.mockResolvedValue({ people: [] });
  let made = 0;
  prepare.mockImplementation((file) => {
    if (file.name.endsWith('.pdf')) return Promise.reject(new Error('unreadable'));
    made += 1;
    return Promise.resolve({ key: `new-${made}`, uploadKey: `up-${made}`, base64: `BASE64${made}`, preview: `blob:${file.name}` });
  });
});
afterEach(() => cleanup());

describe('the page', () => {
  it('lists the pinned post first with who posted, its reactions in words, and its photos', async () => {
    svc.list.mockResolvedValue(
      feed({
        pinned: [post('pin', 'Closed on Friday', { pinned: true, reactions: { like: 3, love: 0, strong: 1, fire: 0 } })],
        posts: [post('a', 'New racks', { photos: [{ id: 'ph1', width: 800, height: 600 }] })],
      }),
    );
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(svc.list).toHaveBeenCalledWith('g1');
    const [pinned, plain] = cards();
    expect(within(pinned).getByText('Maya Okafor')).toBeTruthy();
    expect(within(pinned).getByText('Pinned')).toBeTruthy();
    // The reactions as members see them: an icon and a number each, and none for a zero.
    const shown = within(within(pinned).getByTestId('reactions')).getAllByRole('button');
    expect(shown.map((el) => [el.getAttribute('aria-label'), el.textContent])).toEqual([
      ['Like, 3 people. View who reacted', '3'],
      ['Strong, 1 person. View who reacted', '1'],
    ]);
    // Each icon is filled with the console's accent colour, by name.
    expect(shown.every((el) => el.querySelector('svg')?.style.fill === 'var(--accent)')).toBe(true);
    expect(within(pinned).getByRole('button', { name: 'Unpin' })).toBeTruthy();
    expect(within(plain).getByTestId('reactions').textContent).toBe('No reactions yet');
    expect(within(plain).getByRole('button', { name: 'Pin to the top' })).toBeTruthy();
    expect(within(plain).getByRole('img').getAttribute('src')).toBe('http://api.test/v1/orgs/g1/posts/a/photos/ph1');
    expect(screen.getByText('News from Iron House that your members read in their app')).toBeTruthy();
  });

  it('says there are no posts yet, and says a failed read failed', async () => {
    open();
    expect(await screen.findByText('No posts yet.')).toBeTruthy();
    expect(screen.getByText('A post is news or a photo your members see in their app. Write your first one above.')).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    svc.list.mockRejectedValue(new Error('down'));
    open();
    await screen.findByTestId('composer');
    await waitFor(() => expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy());
    expect(screen.queryByText(/No posts yet/)).toBeNull();
  });

  it('staff without the tick are told so, and get no form', async () => {
    svc.list.mockRejectedValue(refusal(403, "Your role doesn't allow that."));
    open({ ...ORG, staffRole: 'trainer', privileges: ['members.read'] });
    expect(await screen.findByText("Your role doesn't allow that.")).toBeTruthy();
    expect(screen.queryByTestId('composer')).toBeNull();
  });

  it('a gym with no plan: the posts are shown, nothing can be posted, pinned or removed, and the page says why', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('a', 'Written while we were open')] }));
    open({ ...ORG, subscription: null, consoleReadOnly: true });
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.getByText("This gym needs a plan before anything here can be changed. Your members can't see these posts until then.")).toBeTruthy();
    expect(screen.queryByTestId('composer')).toBeNull();
    expect(within(cards()[0]).queryByRole('button', { name: /Pin|Remove/ })).toBeNull();
  });

  it('uses the organisation’s own word for its people', async () => {
    open({ ...ORG, orgType: 'studio' });
    await screen.findByTestId('composer');
    expect(composer().getByRole('button', { name: 'Post to your clients' })).toBeTruthy();
    expect(screen.getByText('Every one of your clients in the app sees it right away. Nobody is emailed.')).toBeTruthy();
  });
});

describe('who reacted', () => {
  const liked = () => feed({ posts: [post('a', 'New racks', { reactions: { like: 3, love: 0, strong: 0, fire: 1 } })] });

  it('a press on a reaction shows who gave it, by name; a second press or Close folds it away', async () => {
    svc.list.mockResolvedValue(liked());
    // One more person reacted after the page was read: the answer says 4.
    svc.reactors.mockResolvedValue({ reaction: 'like', total: 4, people: [{ name: 'Asha Rao', initials: 'AR' }, { name: null, initials: '' }] });
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    const card = within(cards()[0]);
    expect(svc.reactors).not.toHaveBeenCalled();
    fireEvent.click(card.getByRole('button', { name: 'Like, 3 people. View who reacted' }));
    expect(svc.reactors).toHaveBeenCalledWith('g1', 'a', 'like');
    const box = within(await card.findByRole('region', { name: 'Who reacted Like' }));
    expect((await box.findAllByRole('listitem')).map((li) => li.textContent)).toEqual(['Asha Rao', 'No name yet']);
    // The heading takes the answer's own number, so it and the names always agree; the
    // people the list does not carry are said, never hidden.
    expect(box.getByText('Like · 4 people')).toBeTruthy();
    expect(box.queryByText('Like · 3 people')).toBeNull();
    expect(box.getByText("Showing the newest 2 of 4. The others can't be listed here yet.")).toBeTruthy();
    expect(card.getByRole('button', { name: 'Like, 3 people. View who reacted' }).getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(box.getByRole('button', { name: 'Close' }));
    expect(card.queryByRole('region')).toBeNull();
    fireEvent.click(card.getByRole('button', { name: 'Like, 3 people. View who reacted' }));
    fireEvent.click(card.getByRole('button', { name: 'Like, 3 people. View who reacted' }));
    expect(card.queryByRole('region')).toBeNull();
  });

  it('pressing another reaction shows that one, and a slow answer to the first is never drawn under it', async () => {
    svc.list.mockResolvedValue(liked());
    let first;
    svc.reactors
      .mockReturnValueOnce(new Promise((resolve) => (first = resolve)))
      .mockResolvedValueOnce({ reaction: 'fire', total: 1, people: [{ name: 'Chen Wu', initials: 'CW' }] });
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    const card = within(cards()[0]);
    fireEvent.click(card.getByRole('button', { name: 'Like, 3 people. View who reacted' }));
    fireEvent.click(card.getByRole('button', { name: 'Fire, 1 person. View who reacted' }));
    const box = within(await card.findByRole('region', { name: 'Who reacted Fire' }));
    expect(await box.findByText('Chen Wu')).toBeTruthy();
    first({ reaction: 'like', total: 3, people: [{ name: 'Asha Rao', initials: 'AR' }] });
    await Promise.resolve();
    expect(box.queryByText('Asha Rao')).toBeNull();
    expect(box.getByText('Fire · 1 person')).toBeTruthy();
  });

  it('says so when the names cannot be read', async () => {
    svc.list.mockResolvedValue(liked());
    svc.reactors.mockRejectedValue(new Error('down'));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Like, 3 people. View who reacted' }));
    expect((await within(cards()[0]).findByRole('alert')).textContent).toMatch(/Couldn't reach the server/);
  });
});

describe('writing a post', () => {
  it('Post waits for something to post, sends the words under one key, and says who can see it', async () => {
    svc.add.mockResolvedValue({ post: post('new', 'We reopen at six') });
    open();
    await screen.findByTestId('composer');
    expect(postButton().disabled).toBe(true);
    type('   ');
    expect(postButton().disabled).toBe(true);
    type('We reopen at six');
    expect(composer().getByText('1,984 characters left')).toBeTruthy();
    svc.list.mockResolvedValue(feed({ posts: [post('new', 'We reopen at six')] }));
    fireEvent.click(postButton());
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(1));
    const [gymId, postKey, body, photos] = svc.add.mock.calls[0];
    expect([gymId, body, photos]).toEqual(['g1', 'We reopen at six', []]);
    expect(postKey).toMatch(/^[0-9a-f-]{36}$/);
    expect((await screen.findByRole('status')).textContent).toBe('Posted. Your members can see it now.');
    await waitFor(() => expect(cards()).toHaveLength(1));
    // The form is empty again, for the next post.
    expect(composer().getByRole('textbox', { name: /Write a post/ }).value).toBe('');
  });

  it('a post that fails keeps its words, says why, and is sent again under the same key', async () => {
    svc.add.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ post: post('new', 'Try me') });
    open();
    await screen.findByTestId('composer');
    type('Try me');
    fireEvent.click(postButton());
    expect((await composer().findByRole('alert')).textContent).toMatch(/Couldn't reach the server/);
    expect(composer().getByRole('textbox', { name: /Write a post/ }).value).toBe('Try me');
    fireEvent.click(postButton());
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(2));
    expect(svc.add.mock.calls[1][1]).toBe(svc.add.mock.calls[0][1]);
    // The next post gets a key of its own.
    await screen.findByRole('status');
    type('Another');
    fireEvent.click(postButton());
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(3));
    expect(svc.add.mock.calls[2][1]).not.toBe(svc.add.mock.calls[0][1]);
  });

  it('too many words: Post is held and the line says how many too many', async () => {
    open();
    await screen.findByTestId('composer');
    type('a'.repeat(2003));
    expect(composer().getByText('3 characters too many')).toBeTruthy();
    expect(postButton().disabled).toBe(true);
  });

  it('adds up to four photos, names the ones it could not add, and sends them in order', async () => {
    svc.add.mockResolvedValue({ post: post('new', '') });
    open();
    await screen.findByTestId('composer');
    const picker = composer().getByLabelText('Choose photos');
    const files = ['one.jpg', 'notes.pdf', 'two.jpg', 'three.jpg', 'four.jpg', 'five.jpg'].map((name) => new File(['x'], name));
    fireEvent.change(picker, { target: { files } });
    await waitFor(() => expect(composer().getAllByRole('img')).toHaveLength(4));
    expect(composer().getByRole('alert').textContent).toBe(
      "We couldn't open “notes.pdf”. Choose a JPEG, PNG or WebP photo. A post holds up to 4 photos, so 1 photo was not added.",
    );
    expect(composer().getByRole('button', { name: 'Add photos' }).disabled).toBe(true);
    // One taken off again: three go, in the order shown.
    fireEvent.click(composer().getByRole('button', { name: 'Take photo 2 off this post' }));
    expect(composer().getAllByRole('img')).toHaveLength(3);
    expect(postButton().disabled).toBe(false);
    fireEvent.click(postButton());
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(1));
    expect(svc.add.mock.calls[0][3]).toEqual(['BASE641', 'BASE643', 'BASE644']);
  });
});

describe('pinning and removing', () => {
  const two = () => feed({ posts: [post('a', 'Stay'), post('b', 'Go', { photos: [{ id: 'ph1', width: 1, height: 1 }, { id: 'ph2', width: 1, height: 1 }] })] });

  it('Remove asks first in a box that says it goes for everyone; Keep post removes nothing', async () => {
    svc.list.mockResolvedValue(two());
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Remove post' }));
    expect(svc.remove).not.toHaveBeenCalled();
    const box = within(within(cards()[1]).getByRole('group', { name: 'Remove this post?' }));
    expect(box.getByText("The post and its 2 photos will disappear for every one of your members and for your staff. This can't be undone.")).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Keep post' }));
    expect(svc.remove).not.toHaveBeenCalled();
    expect(within(cards()[1]).queryByRole('group')).toBeNull();
    // The other post has no box open.
    expect(within(cards()[0]).queryByRole('group')).toBeNull();
  });

  it('Remove post removes the post it was pressed on, then shows the list as it now is', async () => {
    svc.list.mockResolvedValueOnce(two()).mockResolvedValue(feed({ posts: [post('a', 'Stay')] }));
    svc.remove.mockResolvedValue({ removed: true });
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Remove post' }));
    fireEvent.click(within(cards()[1]).getByRole('group').querySelector('.c-btn-ds'));
    await waitFor(() => expect(svc.remove).toHaveBeenCalledTimes(1));
    expect(svc.remove).toHaveBeenCalledWith('g1', 'b');
    expect((await screen.findByRole('status')).textContent).toBe('Post removed. Your members no longer see it.');
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain('Stay');
  });

  it('removing or pinning after "Show older posts" keeps the older posts where they were, and asks for no new list', async () => {
    svc.list
      .mockResolvedValueOnce(feed({ posts: [post('a', 'Newest', { createdAt: '2026-10-07T09:00:00.000Z' }), post('b', 'Middle', { createdAt: '2026-10-07T08:00:00.000Z' })], next: 'cursor-1' }))
      .mockResolvedValueOnce(feed({ posts: [post('c', 'Older', { createdAt: '2026-10-07T07:00:00.000Z' }), post('d', 'Oldest', { createdAt: '2026-10-07T06:00:00.000Z' })] }));
    svc.remove.mockResolvedValue({ removed: true });
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Show older posts' }));
    await waitFor(() => expect(cards()).toHaveLength(4));
    const words = () => cards().map((card) => ['Newest', 'Middle', 'Older', 'Oldest'].find((w) => card.textContent.includes(w)));

    fireEvent.click(within(cards()[2]).getByRole('button', { name: 'Remove post' }));
    fireEvent.click(within(cards()[2]).getByRole('group').querySelector('.c-btn-ds'));
    await waitFor(() => expect(cards()).toHaveLength(3));
    expect(svc.remove).toHaveBeenCalledWith('g1', 'c');
    expect(words()).toEqual(['Newest', 'Middle', 'Oldest']);

    svc.setPinned.mockResolvedValueOnce({ post: post('d', 'Oldest', { pinned: true, createdAt: '2026-10-07T06:00:00.000Z' }) });
    fireEvent.click(within(cards()[2]).getByRole('button', { name: 'Pin to the top' }));
    await waitFor(() => expect(words()).toEqual(['Oldest', 'Newest', 'Middle']));
    svc.setPinned.mockResolvedValueOnce({ post: post('d', 'Oldest', { pinned: false, createdAt: '2026-10-07T06:00:00.000Z' }) });
    fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Unpin' }));
    await waitFor(() => expect(words()).toEqual(['Newest', 'Middle', 'Oldest']));
    expect(svc.list).toHaveBeenCalledTimes(2);
  });

  it('a removal that fails says so and keeps the post', async () => {
    svc.list.mockResolvedValue(two());
    svc.remove.mockRejectedValue(new Error('down'));
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Remove post' }));
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Remove post' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn't reach the server/);
    expect(cards()).toHaveLength(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('pins and unpins the post pressed', async () => {
    svc.list.mockResolvedValueOnce(two()).mockResolvedValue(feed({ pinned: [post('b', 'Go', { pinned: true })], posts: [post('a', 'Stay')] }));
    svc.setPinned.mockResolvedValue({ post: post('b', 'Go', { pinned: true }) });
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Pin to the top' }));
    await waitFor(() => expect(svc.setPinned).toHaveBeenCalledWith('g1', 'b', true));
    expect((await screen.findByRole('status')).textContent).toBe('Pinned to the top.');
    expect(cards()[0].textContent).toContain('Go');
    fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Unpin' }));
    await waitFor(() => expect(svc.setPinned).toHaveBeenLastCalledWith('g1', 'b', false));
  });

  it('with three pinned, Pin is held on the others and says why', async () => {
    svc.list.mockResolvedValue(
      feed({ pinned: ['p1', 'p2', 'p3'].map((id) => post(id, id, { pinned: true })), posts: [post('a', 'One more')] }),
    );
    open();
    await waitFor(() => expect(cards()).toHaveLength(4));
    const last = within(cards()[3]);
    expect(last.getByRole('button', { name: 'Pin to the top' }).disabled).toBe(true);
    expect(last.getByText('You can pin up to 3 posts. Unpin one to pin this.')).toBeTruthy();
    expect(within(cards()[0]).getByRole('button', { name: 'Unpin' }).disabled).toBe(false);
  });

  it('a pin the server refuses is said in its own words, and the list is read again', async () => {
    svc.list.mockResolvedValue(two());
    svc.setPinned.mockRejectedValue(refusal(409, 'You can pin up to 3 posts. Unpin one to pin this.'));
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Pin to the top' }));
    expect((await screen.findByRole('alert')).textContent).toBe('You can pin up to 3 posts. Unpin one to pin this.');
    await waitFor(() => expect(svc.list).toHaveBeenCalledTimes(2));
  });
});

describe('members’ posts', () => {
  const memberPost = (id, body, over = {}) => post(id, body, { fromMember: true, authorId: 'u-wendy', author: { name: 'Wendy Writer', initials: 'WW' }, ...over });
  const theSwitch = () => within(screen.getByTestId('members-can-post')).getByRole('switch', { name: 'Members can post' });

  it('the switch is off to start, says what it does, and a press switches it for this gym', async () => {
    svc.setMembersCanPost.mockResolvedValue({ membersCanPost: true });
    open();
    await waitFor(() => expect(theSwitch().getAttribute('aria-checked')).toBe('false'));
    expect(screen.getByText('Only your staff can post. Switch this on to let your members post too.')).toBeTruthy();
    fireEvent.click(theSwitch());
    await waitFor(() => expect(theSwitch().getAttribute('aria-checked')).toBe('true'));
    expect(svc.setMembersCanPost.mock.calls).toEqual([['g1', true]]);
    expect(screen.getByRole('status').textContent).toBe('Your members can post now.');
    expect(screen.getByText('Your members can post words and photos here. You can remove any post, and stop a person posting.')).toBeTruthy();
  });

  it('switching it off says members’ posts stay, and a switch that fails stays where it was', async () => {
    svc.list.mockResolvedValue(feed({ membersCanPost: true }));
    svc.setMembersCanPost.mockResolvedValueOnce({ membersCanPost: false }).mockRejectedValueOnce(refusal(409, 'Your plan has ended.'));
    open();
    await waitFor(() => expect(theSwitch().getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(theSwitch());
    expect((await screen.findByRole('status')).textContent).toBe('Members can no longer post. The posts they already made stay until you remove them.');
    fireEvent.click(theSwitch());
    expect((await screen.findByRole('alert')).textContent).toBe('Your plan has ended.');
    expect(theSwitch().getAttribute('aria-checked')).toBe('false');
  });

  it('a gym with no plan cannot move the switch', async () => {
    svc.list.mockResolvedValue(feed({ membersCanPost: true }));
    open({ ...ORG, subscription: null, consoleReadOnly: true });
    await waitFor(() => expect(theSwitch().disabled).toBe(true));
  });

  it('a member’s post is marked, and only it offers "Stop posting and commenting"', async () => {
    svc.list.mockResolvedValue(feed({ posts: [memberPost('m', 'From a member'), post('s', 'From the gym')] }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(within(cards()[0]).getByText('Member')).toBeTruthy();
    expect(within(cards()[0]).getByRole('button', { name: 'Stop posting and commenting' })).toBeTruthy();
    expect(within(cards()[1]).queryByText('Member')).toBeNull();
    expect(within(cards()[1]).queryByRole('button', { name: 'Stop posting and commenting' })).toBeNull();
  });

  it('stopping a person asks first in a box that names them, stops the writer of the post pressed, and marks their posts', async () => {
    svc.list.mockResolvedValue(
      feed({ posts: [memberPost('a', 'Wendy one'), memberPost('b', 'Omar one', { authorId: 'u-omar', author: { name: 'Omar Other', initials: 'OO' } }), memberPost('c', 'Wendy two')] }),
    );
    svc.setStopped.mockResolvedValue({ stopped: true });
    open();
    await waitFor(() => expect(cards()).toHaveLength(3));
    fireEvent.click(within(cards()[2]).getByRole('button', { name: 'Stop posting and commenting' }));
    const box = within(within(cards()[2]).getByRole('group', { name: 'Stop Wendy Writer posting and commenting?' }));
    expect(
      box.getByText(
        "Wendy Writer won't be able to post or comment on Updates until you let them again. They can still read and react. Their posts and comments stay until you remove them, and their own photo, if they have one, stops showing. They aren't emailed, and nobody else changes.",
      ),
    ).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Cancel' }));
    expect(svc.setStopped).not.toHaveBeenCalled();

    fireEvent.click(within(cards()[2]).getByRole('button', { name: 'Stop posting and commenting' }));
    fireEvent.click(within(cards()[2]).getByRole('button', { name: 'Stop Wendy Writer posting and commenting' }));
    await waitFor(() => expect(svc.setStopped.mock.calls).toEqual([['g1', 'u-wendy', true]]));
    expect((await screen.findByRole('status')).textContent).toBe('Wendy Writer can no longer post or comment.');
    // Both of Wendy's posts say so and offer the way back; Omar's is untouched.
    await waitFor(() => expect(within(cards()[0]).getByText('Stopped from posting and commenting')).toBeTruthy());
    expect(within(cards()[2]).getByRole('button', { name: 'Let them post and comment again' })).toBeTruthy();
    expect(within(cards()[1]).queryByText('Stopped from posting and commenting')).toBeNull();
    expect(within(cards()[1]).getByRole('button', { name: 'Stop posting and commenting' })).toBeTruthy();
    expect(cards()).toHaveLength(3);
  });

  it('the people stopped are listed by name, and "Let them post and comment again" lets that one back', async () => {
    svc.list.mockResolvedValue(feed({ posts: [memberPost('a', 'Wendy one', { authorStopped: true })] }));
    svc.stopped.mockResolvedValueOnce({
      people: [
        { userId: 'u-wendy', name: 'Wendy Writer', initials: 'WW', stoppedAt: '2026-10-07T06:30:00.000Z' },
        { userId: 'u-nameless', name: null, initials: '', stoppedAt: '2026-10-06T06:30:00.000Z' },
      ],
    });
    svc.setStopped.mockResolvedValue({ stopped: false });
    open();
    const list = within(await screen.findByTestId('stopped'));
    expect(list.getByText('Wendy Writer')).toBeTruthy();
    expect(list.getByText('No name yet')).toBeTruthy();
    fireEvent.click(list.getAllByRole('button', { name: 'Let them post and comment again' })[0]);
    await waitFor(() => expect(svc.setStopped.mock.calls).toEqual([['g1', 'u-wendy', false]]));
    // Said at the place Wendy had on the list; nobody else is on it.
    await waitFor(() => expect(within(screen.getByTestId('stopped')).getByRole('status').textContent).toBe('Wendy Writer can post and comment again.'));
    expect(within(screen.getByTestId('stopped')).queryAllByTestId('stopped-person')).toHaveLength(0);
    expect(within(cards()[0]).queryByText('Stopped from posting and commenting')).toBeNull();
  });
});

describe('reported posts', () => {
  const wendy = { fromMember: true, authorId: 'u-wendy', author: { name: 'Wendy Writer', initials: 'WW' } };
  // Four reports of each post were answered before: `allReports` is never `reports` here.
  const item = (id, body, reasons, over = {}) => ({
    post: post(id, body, { ...wendy, ...over }),
    reports: Object.values(reasons).reduce((a, b) => a + b, 0),
    allReports: Object.values(reasons).reduce((a, b) => a + b, 0) + 4,
    reportsMark: (id === 'r1' ? 'a' : 'b').repeat(32),
    reasons: { ...NO_REASONS, ...reasons },
    notes: [],
    firstReportedAt: '2026-10-07T07:00:00.000Z',
    lastReportedAt: `2026-10-07T08:00:0${id === 'r1' ? 1 : 2}.000Z`,
  });
  const reportedCards = () => screen.getAllByTestId('reported-post');
  /** What each Keep sent: the gym, the post, and which reports the list had shown for it. */
  const sentToKeep = () => svc.keep.mock.calls.map(([gymId, postId, shown]) => [gymId, postId, shown.allReports, shown.reportsMark]);
  const two = () => reportedList([item('r1', 'Look at the state of him', { unkind: 2, photo_of_someone: 1 }), item('r2', 'Shakes for sale', { spam: 1 })]);

  it('nothing is drawn while no post is reported', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('a', 'Fine')] }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.queryByTestId('reported')).toBeNull();
  });

  it('lists each reported post with how many reported it and why, and never who', async () => {
    svc.reported.mockResolvedValue(two());
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    const section = within(screen.getByTestId('reported'));
    expect(section.getByRole('heading', { name: '2 reported posts to look at' })).toBeTruthy();
    expect(within(reportedCards()[0]).getByText("Reported by 3 people: Bullying or unkind (2) · A photo of someone who didn't agree to it (1)")).toBeTruthy();
    expect(within(reportedCards()[1]).getByText('Reported by 1 person: Spam or selling')).toBeTruthy();
    expect(within(reportedCards()[0]).getByText('Look at the state of him')).toBeTruthy();
    // The writer's name, then Keep, Remove and Stop; a reported post is not pinned from here.
    expect(within(reportedCards()[0]).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent.trim())).toEqual(['See what Wendy Writer has posted', 'Comments', 'Keep post', 'Remove post', 'Stop posting and commenting']);
  });

  it('shows what reporters typed, under the post it was typed about, and nothing where nobody typed', async () => {
    const list = two();
    list.items[0].notes = ['He says this to her every week', 'Second line\nof a note'];
    svc.reported.mockResolvedValue(list);
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    const notes = within(within(reportedCards()[0]).getByTestId('report-notes'));
    expect(notes.getByText('What people who reported it wrote:')).toBeTruthy();
    expect(notes.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['“He says this to her every week”', '“Second line\nof a note”']);
    expect(within(reportedCards()[1]).queryByTestId('report-notes')).toBeNull();
  });

  it('Remove asks first, removes the post it was pressed on in one request, and the list is read again', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('r1', 'Look at the state of him', wendy), post('r2', 'Shakes for sale', wendy)] }));
    svc.reported.mockResolvedValueOnce(two()).mockResolvedValue(reportedList([two().items[1]]));
    svc.remove.mockResolvedValue({ removed: true });
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    fireEvent.click(within(reportedCards()[0]).getByRole('button', { name: 'Remove post' }));
    const box = within(within(reportedCards()[0]).getByRole('group', { name: 'Remove this post?' }));
    expect(box.getByText("The post will disappear for every one of your members and for your staff. This can't be undone.")).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Remove post' }));
    await waitFor(() => expect(reportedCards()).toHaveLength(1));
    expect(svc.remove.mock.calls).toEqual([['g1', 'r1']]);
    expect(svc.keep).not.toHaveBeenCalled();
    // Gone from the posts below as well.
    expect(cards().map((c) => c.textContent.includes('Look at the state of him'))).toEqual([false]);
    expect(screen.getByRole('status').textContent).toBe('Post removed. Your members no longer see it.');
  });

  it('Keep keeps the post it was pressed on: it leaves this list and stays among the posts', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('r2', 'Shakes for sale', wendy)] }));
    svc.reported.mockResolvedValueOnce(two()).mockResolvedValue(reportedList([two().items[0]]));
    svc.keep.mockResolvedValue({ kept: true, waiting: 0 });
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    fireEvent.click(within(reportedCards()[1]).getByRole('button', { name: 'Keep post' }));
    await waitFor(() => expect(reportedCards()).toHaveLength(1));
    // With how many reports THAT post had had when this list was read, so one that
    // arrives later is not answered.
    expect(sentToKeep()).toEqual([['g1', 'r2', 5, 'b'.repeat(32)]]);
    expect(svc.remove).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Kept. The post stays on Updates and has left this list.');
  });

  it('a post five people reported says it is hidden from members, on the list and among the posts, and Keep shows it again', async () => {
    const hiddenPost = { hidden: true };
    const list = () => reportedList([item('r1', 'Changing room, this morning', { nudity: 5 }, hiddenPost), item('r2', 'Shakes for sale', { spam: 1 })]);
    svc.list.mockResolvedValue(feed({ posts: [post('r1', 'Changing room, this morning', { ...wendy, ...hiddenPost }), post('r2', 'Shakes for sale', wendy)] }));
    svc.reported.mockResolvedValueOnce(list()).mockResolvedValue(reportedList([list().items[1]]));
    svc.keep.mockResolvedValue({ kept: true, waiting: 0 });
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    expect(within(screen.getByTestId('reported')).getByText(/A post 5 people have reported is hidden from your members until you choose\./)).toBeTruthy();
    expect(within(reportedCards()[0]).getByTestId('hidden-note').textContent).toBe('Hidden from your members: 5 or more people reported it. Keep post shows it to them again.');
    expect(within(reportedCards()[1]).queryByTestId('hidden-note')).toBeNull();
    // Drawn once: a hidden post is on the reported list and not among the posts below.
    expect(cards().map((c) => c.textContent.includes('Changing room'))).toEqual([false]);
    expect(within(cards()[0]).queryByTestId('hidden-note')).toBeNull();

    fireEvent.click(within(reportedCards()[0]).getByRole('button', { name: 'Keep post' }));
    await waitFor(() => expect(reportedCards()).toHaveLength(1));
    expect(screen.getByRole('status').textContent).toBe('Kept. Your members can see the post again, and it has left this list.');
    // Kept: back among the posts, unmarked.
    expect(cards()).toHaveLength(2);
    expect(within(cards()[0]).getByText('Changing room, this morning')).toBeTruthy();
    expect(within(cards()[0]).queryByTestId('hidden-note')).toBeNull();
  });

  it('a hidden post the reported list has not reached is drawn among the posts, and says it will show above', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('h1', 'Hidden and far down the list', { ...wendy, hidden: true })] }));
    svc.reported.mockResolvedValue(two());
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    expect(within(cards()[0]).getByTestId('hidden-note').textContent).toBe(
      'Hidden from your members: 5 or more people reported it. It will show in the reported posts above once you have answered the ones before it.',
    );
  });

  it('when the reported list cannot be read, a hidden post says only that it is hidden', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('h1', 'Hidden', { ...wendy, hidden: true })] }));
    svc.reported.mockRejectedValue(new Error('down'));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    await waitFor(() => expect(within(cards()[0]).getByTestId('hidden-note').textContent).toBe('Hidden from your members: 5 or more people reported it.'));
  });

  it('a post hidden since the page was read is drawn once, on the reported list', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('r1', 'Look at the state of him', wendy), post('r2', 'Shakes for sale', wendy)] }));
    svc.reported.mockResolvedValue(reportedList([item('r1', 'Look at the state of him', { unkind: 5 }, { hidden: true })]));
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(1));
    await waitFor(() => expect(cards().map((c) => c.textContent.includes('Shakes for sale'))).toEqual([true]));
  });

  it('Keep with a new report waiting: the five are answered, so the post is drawn among the posts again', async () => {
    const hiddenPost = { hidden: true };
    svc.list.mockResolvedValue(feed({ posts: [post('r1', 'Changing room, this morning', { ...wendy, ...hiddenPost })] }));
    svc.reported
      .mockResolvedValueOnce(reportedList([item('r1', 'Changing room, this morning', { nudity: 5 }, hiddenPost)]))
      .mockResolvedValue(reportedList([item('r1', 'Changing room, this morning', { spam: 1 })]));
    svc.keep.mockResolvedValue({ kept: true, waiting: 1 });
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(1));
    expect(screen.queryAllByTestId('post')).toHaveLength(0);
    fireEvent.click(within(reportedCards()[0]).getByRole('button', { name: 'Keep post' }));
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(within(cards()[0]).queryByTestId('hidden-note')).toBeNull();
    expect(within(reportedCards()[0]).queryByTestId('hidden-note')).toBeNull();
  });

  it('a report that arrived while staff were looking: Keep says so, and the post is still listed with it', async () => {
    const later = two();
    later.items[0] = { ...later.items[0], reports: 4, allReports: 8, reportsMark: 'c'.repeat(32), reasons: { ...NO_REASONS, unkind: 2, photo_of_someone: 2 }, notes: ['That is my brother in the photo'], lastReportedAt: '2026-10-07T09:00:00.000Z' };
    svc.reported.mockResolvedValueOnce(two()).mockResolvedValue(later);
    svc.keep.mockResolvedValue({ kept: false, waiting: 1 });
    open();
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    fireEvent.click(within(reportedCards()[0]).getByRole('button', { name: 'Keep post' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      '1 more person reported this post while you were looking, so it is still on this list. Read what is new, then choose again.',
    );
    expect(sentToKeep()).toEqual([['g1', 'r1', 7, 'a'.repeat(32)]]);
    // Read again: the new report and its words are on the screen, and Keep now names it.
    await waitFor(() => expect(within(reportedCards()[0]).getByText('“That is my brother in the photo”')).toBeTruthy());
    expect(reportedCards()).toHaveLength(2);
    fireEvent.click(within(reportedCards()[0]).getByRole('button', { name: 'Keep post' }));
    await waitFor(() => expect(sentToKeep().at(-1)).toEqual(['g1', 'r1', 8, 'c'.repeat(32)]));
  });

  it('a gym with no plan reads the reported posts and can answer none', async () => {
    svc.reported.mockResolvedValue(two());
    open({ ...ORG, subscription: null, consoleReadOnly: true });
    await waitFor(() => expect(reportedCards()).toHaveLength(2));
    // The writer's name, which opens their posts to read, and the comments to read: nothing that changes anything.
    expect(within(reportedCards()[0]).queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent.trim())).toEqual(['See what Wendy Writer has posted', 'Comments']);
  });
});

describe('a person’s posts, opened from a name', () => {
  const theirs = (id, body, over = {}) => post(id, body, { fromMember: true, authorId: 'u-wendy', author: { name: 'Wendy Writer', initials: 'WW' }, ...over });
  const openWendy = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'See what Wendy Writer has posted' }));
    return within(await screen.findByTestId('person-posts-box'));
  };

  it('a member’s name opens their posts in a box; a staff post’s name opens nothing', async () => {
    svc.list.mockResolvedValue(feed({ posts: [theirs('a', 'First 5k done'), post('b', 'Closed on Monday')] }));
    svc.person.mockResolvedValue({ posts: [theirs('a', 'First 5k done'), theirs('c', 'Leg day')], next: null, total: 2 });
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(within(cards()[1]).queryByRole('button', { name: /has posted/ })).toBeNull();
    const box = await openWendy();
    await waitFor(() => expect(box.getAllByTestId('post')).toHaveLength(2));
    expect(svc.person).toHaveBeenCalledWith('g1', 'u-wendy');
    // The picture and the name are one thing to press.
    expect(screen.getByRole('button', { name: 'See what Wendy Writer has posted' }).textContent).toContain('WW');
    expect(screen.getByRole('dialog', { name: "Wendy Writer's posts" })).toBeTruthy();
    expect(box.getAllByRole('heading').map((h) => h.textContent)).toEqual(["Wendy Writer's posts"]);
    // A person's own list: Remove and Stop, never Pin, and no name to press again.
    expect(within(box.getAllByTestId('post')[0]).getAllByRole('button').map((b) => b.textContent.trim())).toEqual(['Comments', 'Remove post', 'Stop posting and commenting']);
    fireEvent.click(box.getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByTestId('person-posts-box')).toBeNull());
  });

  it('Remove in the box asks first, removes the post it was pressed on, and the page behind is read again', async () => {
    svc.list.mockResolvedValue(feed({ posts: [theirs('a', 'First 5k done')] }));
    svc.person.mockResolvedValue({ posts: [theirs('a', 'First 5k done'), theirs('c', 'Leg day')], next: null, total: 2 });
    svc.remove.mockResolvedValue({ removed: true });
    open();
    const box = await openWendy();
    await waitFor(() => expect(box.getAllByTestId('post')).toHaveLength(2));
    const second = box.getAllByTestId('post')[1];
    fireEvent.click(within(second).getByRole('button', { name: 'Remove post' }));
    expect(svc.remove).not.toHaveBeenCalled();
    fireEvent.click(within(second).getByRole('button', { name: 'Remove post' }));
    await waitFor(() => expect(svc.remove).toHaveBeenCalledWith('g1', 'c'));
    await waitFor(() => expect(box.getAllByTestId('post')).toHaveLength(1));
    expect(box.getByText('Post removed. Your members no longer see it.')).toBeTruthy();
    await waitFor(() => expect(svc.list).toHaveBeenCalledTimes(2));
  });

  it('Stop posting and commenting in the box asks first, stops THAT person, and every post of theirs says so', async () => {
    svc.list.mockResolvedValue(feed({ posts: [theirs('a', 'First 5k done')] }));
    svc.person.mockResolvedValue({ posts: [theirs('a', 'First 5k done'), theirs('c', 'Leg day')], next: null, total: 2 });
    svc.setStopped.mockResolvedValue({ stopped: true });
    open();
    const box = await openWendy();
    await waitFor(() => expect(box.getAllByTestId('post')).toHaveLength(2));
    fireEvent.click(within(box.getAllByTestId('post')[1]).getByRole('button', { name: 'Stop posting and commenting' }));
    expect(svc.setStopped).not.toHaveBeenCalled();
    fireEvent.click(within(box.getAllByTestId('post')[1]).getByRole('button', { name: 'Stop Wendy Writer posting and commenting' }));
    await waitFor(() => expect(svc.setStopped).toHaveBeenCalledWith('g1', 'u-wendy', true));
    await waitFor(() => expect(box.getAllByText('Stopped from posting and commenting')).toHaveLength(2));
    expect(box.getByText('Wendy Writer can no longer post or comment.')).toBeTruthy();
  });

  it('says so when they have posted nothing, and when the posts cannot be read', async () => {
    svc.list.mockResolvedValue(feed({ posts: [theirs('a', 'First 5k done')] }));
    svc.person.mockResolvedValueOnce({ posts: [], next: null, total: 0 });
    open();
    const box = await openWendy();
    expect(await box.findByText("Wendy Writer hasn't posted anything.")).toBeTruthy();
    fireEvent.click(box.getAllByRole('button', { name: 'Close' })[0]);
    svc.person.mockRejectedValueOnce(refusal(500, 'The posts are not answering.'));
    const again = await openWendy();
    expect((await again.findByRole('alert')).textContent).toBe('The posts are not answering.');
    expect(again.queryByText("Wendy Writer hasn't posted anything.")).toBeNull();
  });

  it('a gym with no plan reads a person’s posts and changes none', async () => {
    svc.list.mockResolvedValue(feed({ posts: [theirs('a', 'First 5k done')] }));
    svc.person.mockResolvedValue({ posts: [theirs('a', 'First 5k done')], next: null, total: 1 });
    open({ ...ORG, subscription: null, consoleReadOnly: true });
    const box = await openWendy();
    await waitFor(() => expect(box.getAllByTestId('post')).toHaveLength(1));
    expect(within(box.getAllByTestId('post')[0]).queryAllByRole('button').map((b) => b.textContent.trim())).toEqual(['Comments']);
  });
});

// V1-c: New, in the bar across the top, opens Updates on Write a post, ready to type.
describe('opened from New (`#write`)', () => {
  it('puts the keys in Write a post, and again when New is pressed again on the same address', async () => {
    orgApi.getMine.mockResolvedValue({ data: { orgs: [ORG], formerOrgs: [] } });
    render(
      <MemoryRouter initialEntries={['/console/iron-house/updates#write']}>
        <Routes>
          <Route
            path="/console/:orgSlug/updates"
            element={
              <>
                <Updates />
                <Link to="/console/iron-house/updates#write">New, New post again</Link>
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByTestId('composer');
    const write = within(screen.getByTestId('composer')).getByRole('textbox');
    await waitFor(() => expect(document.activeElement).toBe(write));
    write.blur();
    fireEvent.click(screen.getByRole('link', { name: 'New, New post again' }));
    await waitFor(() => expect(document.activeElement).toBe(write));
  });
});

describe('V9a, the worst thing: a box opened on one post or person acts on that one only', () => {
  const by = (who, userId) => ({ fromMember: true, authorId: userId, author: { name: who, initials: who.slice(0, 2).toUpperCase() } });

  it('Stop on the second post stops its own writer, and Remove on the first removes that post', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('a', 'Wendy one', by('Wendy Writer', 'u-wendy')), post('b', 'Tom two', by('Tom Tall', 'u-tom'))] }));
    svc.setStopped.mockResolvedValue({ stopped: true });
    svc.remove.mockResolvedValue({ removed: true });
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Stop posting and commenting' }));
    // The question is asked on the card that was pressed, and on no other.
    const asked = within(cards()[1]).getByRole('group', { name: /Tom Tall/ });
    expect(within(cards()[0]).queryByRole('group')).toBeNull();
    fireEvent.click(within(asked).getByRole('button', { name: /^Stop/ }));
    await waitFor(() => expect(svc.setStopped.mock.calls).toEqual([['g1', 'u-tom', true]]));
    await waitFor(() => expect(within(cards()[1]).getByTestId('said-here').textContent).toMatch(/Tom Tall/));

    fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Remove post' }));
    const removing = within(cards()[0]).getByRole('group');
    fireEvent.click(within(removing).getByRole('button', { name: 'Remove post' }));
    await waitFor(() => expect(svc.remove.mock.calls).toEqual([['g1', 'a']]));
  });

  it('"Let them post and comment again" lets back the person on its own row, even past the first few', async () => {
    const people = Array.from({ length: 7 }, (_, i) => ({ userId: `u-${i}`, name: `Person ${i}`, initials: 'P', stoppedAt: '2026-10-07T06:30:00.000Z' }));
    svc.stopped.mockResolvedValue({ people });
    svc.setStopped.mockResolvedValue({ stopped: false });
    open();
    const box = within(await screen.findByTestId('stopped'));
    // Past the first five, a person presses View all first, as they must under 1,180 px.
    fireEvent.click(await box.findByRole('button', { name: 'View all 7' }));
    const rows = box.getAllByTestId('stopped-person');
    expect(rows[5].className).not.toContain('c-upd-later');
    fireEvent.click(within(rows[5]).getByRole('button', { name: 'Let them post and comment again' }));
    await waitFor(() => expect(svc.setStopped.mock.calls).toEqual([['g1', 'u-5', false]]));
  });

  it('Remove on a reported post past the first three removes that post, and says so where it was', async () => {
    const reportedItem = (i) => ({
      post: post(`r${i}`, `Reported ${i}`, by('Wendy Writer', 'u-wendy')),
      reports: 1,
      allReports: 1,
      reportsMark: String(i).repeat(32).slice(0, 32),
      reasons: { ...NO_REASONS, spam: 1 },
      notes: [],
      firstReportedAt: '2026-10-07T07:00:00.000Z',
      lastReportedAt: '2026-10-07T08:00:00.000Z',
    });
    const five = reportedList([1, 2, 3, 4, 5].map(reportedItem));
    svc.reported.mockResolvedValue(five);
    svc.remove.mockResolvedValue({ removed: true });
    open();
    await waitFor(() => expect(screen.getAllByTestId('reported-post')).toHaveLength(3));
    fireEvent.click(screen.getByRole('button', { name: 'View all 5 reported posts' }));
    const fourth = within(screen.getAllByTestId('reported-post')[3]);
    fireEvent.click(fourth.getByRole('button', { name: 'Remove post' }));
    svc.reported.mockResolvedValue(reportedList([1, 2, 3, 5].map(reportedItem)));
    fireEvent.click(within(fourth.getByRole('group')).getByRole('button', { name: 'Remove post' }));
    await waitFor(() => expect(svc.remove.mock.calls).toEqual([['g1', 'r4']]));
    // Said at the place the post had: after the third, before the one that was fifth.
    await waitFor(() => expect(screen.getAllByTestId('reported-post')).toHaveLength(4));
    const section = screen.getByTestId('reported');
    const order = [...section.querySelectorAll('[data-testid="reported-post"], [data-testid="said-here"]')].map((el) => (el.dataset.testid === 'said-here' ? 'said' : el.textContent.match(/Reported \d/)[0]));
    expect(order).toEqual(['Reported 1', 'Reported 2', 'Reported 3', 'said', 'Reported 5']);
  });
});

describe('V9a, a busy day never stretches the page', () => {
  it('two hundred people stopped: the first five show one under the other, the rest after View all; beside the posts the list scrolls in its box', async () => {
    const people = Array.from({ length: 200 }, (_, i) => ({ userId: `u-${i}`, name: `Person ${i}`, initials: 'P', stoppedAt: '2026-10-07T06:30:00.000Z' }));
    svc.stopped.mockResolvedValue({ people });
    open();
    const box = await screen.findByTestId('stopped');
    const rows = await within(box).findAllByTestId('stopped-person');
    expect(rows).toHaveLength(200);
    expect(rows.slice(0, 5).every((r) => !r.className.includes('c-upd-later'))).toBe(true);
    expect(rows.slice(5).every((r) => r.className.includes('c-upd-later'))).toBe(true);
    expect(rows[0].parentElement.className).toContain('c-upd-many');
    // The server sends at most 200 and no total: the heading carries no count it cannot know.
    expect(within(box).getByRole('heading').textContent).toBe('Stopped from posting and commenting');
    // The server sends the newest 200: the box says so, and where the others are let back.
    expect(within(box).getByText("Showing the 200 stopped most recently. If more are stopped, they can be let back from a post or comment of theirs.")).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'View all 200' }));
    expect(within(box).getAllByTestId('stopped-person').some((r) => r.className.includes('c-upd-later'))).toBe(false);
    expect(within(box).queryByRole('button', { name: 'View all 200' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'View fewer' }));
    expect(within(box).getAllByTestId('stopped-person').filter((r) => r.className.includes('c-upd-later'))).toHaveLength(195);
  });

  it('under two hundred stopped, the heading counts them all', async () => {
    svc.stopped.mockResolvedValue({ people: [0, 1, 2].map((i) => ({ userId: 'u-' + i, name: 'Person ' + i, initials: 'P', stoppedAt: '2026-10-07T06:30:00.000Z' })) });
    open();
    const box = within(await screen.findByTestId('stopped'));
    expect((await box.findByRole('heading')).textContent).toBe('Stopped from posting and commenting (3)');
    expect(box.queryByText(/^Showing the 200/)).toBeNull();
  });

  it('fifty reported posts show three, then View all; the line says the rest wait their turn', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      post: post(`r${i}`, `Reported ${i}`, { fromMember: true, authorId: 'u-w', author: { name: 'Wendy Writer', initials: 'WW' } }),
      reports: 1,
      allReports: 1,
      reportsMark: 'c'.repeat(32),
      reasons: { ...NO_REASONS, spam: 1 },
      notes: [],
      firstReportedAt: '2026-10-07T07:00:00.000Z',
      lastReportedAt: '2026-10-07T08:00:00.000Z',
    }));
    svc.reported.mockResolvedValue({ ...reportedList(many), total: 75 });
    open();
    await waitFor(() => expect(screen.getAllByTestId('reported-post')).toHaveLength(3));
    expect(screen.getByText('Showing the 50 that have waited longest. 25 more will show as you answer these.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'View all 50 reported posts' }));
    expect(screen.getAllByTestId('reported-post')).toHaveLength(50);
    // View fewer puts the rest out of sight, not away: what was being typed on one is kept (33f-ii).
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(screen.getAllByTestId('reported-post').filter((r) => !r.classList.contains('c-later'))).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'View all 50 reported posts' }));
    expect(screen.getAllByTestId('reported-post').filter((r) => !r.classList.contains('c-later'))).toHaveLength(50);
  });

  it('a post kept or removed far down the open list: View fewer still shows only three, with what was said at the end of them', async () => {
    const many = Array.from({ length: 6 }, (_, i) => ({
      post: post(`r${i}`, `Reported ${i}`, { fromMember: true, authorId: 'u-w', author: { name: 'Wendy Writer', initials: 'WW' } }),
      reports: 1,
      allReports: 1,
      reportsMark: 'c'.repeat(32),
      reasons: { ...NO_REASONS, spam: 1 },
      notes: [],
      firstReportedAt: '2026-10-07T07:00:00.000Z',
      lastReportedAt: '2026-10-07T08:00:00.000Z',
    }));
    svc.reported.mockResolvedValue({ ...reportedList(many), total: 6 });
    svc.remove.mockResolvedValue({ removed: true });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'View all 6 reported posts' }));
    svc.reported.mockResolvedValue({ ...reportedList(many.filter((_, i) => i !== 4)), total: 5 });
    fireEvent.click(within(screen.getAllByTestId('reported-post')[4]).getByRole('button', { name: 'Remove post' }));
    fireEvent.click(within(screen.getAllByTestId('reported-post')[4]).getByRole('group').querySelector('.c-btn-ds'));
    await waitFor(() => expect(screen.getAllByTestId('reported-post')).toHaveLength(5));
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    const rows = screen.getAllByTestId('reported-post').filter((r) => !r.classList.contains('c-later'));
    expect(rows.map((r) => r.textContent.match(/Reported \d/)[0])).toEqual(['Reported 0', 'Reported 1', 'Reported 2']);
    expect(screen.getAllByTestId('said-here')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'View all 5 reported posts' })).toBeTruthy();
  });

  it('older posts close again: Show fewer posts leaves the newest, and Show older posts brings back what was read', async () => {
    svc.list
      .mockResolvedValueOnce(feed({ posts: [post('a', 'Newest', { createdAt: '2026-10-07T09:00:00.000Z' }), post('b', 'Middle', { createdAt: '2026-10-07T08:00:00.000Z' })], next: 'cursor-1' }))
      .mockResolvedValueOnce(feed({ posts: [post('c', 'Older', { createdAt: '2026-10-07T07:00:00.000Z' })] }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Show fewer posts' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show older posts' }));
    await waitFor(() => expect(cards()).toHaveLength(3));
    const inSight = () => cards().filter((card) => !card.classList.contains('c-later')).length;
    expect(screen.queryByRole('button', { name: 'Show older posts' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer posts' }));
    expect(inSight()).toBe(2);
    // The button that went with its own press leaves the keyboard on the one in its place.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Show older posts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show older posts' }));
    expect(inSight()).toBe(3);
    expect(svc.list).toHaveBeenCalledTimes(2);
  });
});

// The worst thing here: the wrong person's photo taken away, or one taken away without the box that says it goes everywhere.
describe("people's own photos (44d)", () => {
  const reportedPhoto = (id, name, over = {}) => ({
    pictureId: id,
    person: { userId: `u-${id}`, name, initials: 'XX' },
    hidden: false,
    stopped: false,
    changed: false,
    reports: 2,
    reasons: { ...NO_REASONS, nudity: 2 },
    notes: [],
    reportsMark: 'd'.repeat(32),
    firstReportedAt: '2026-12-24T07:00:00.000Z',
    lastReportedAt: '2026-12-24T08:00:00.000Z',
    ...over,
  });
  const photos = () => screen.getAllByTestId('reported-photo');

  it('Remove asks first, says it goes everywhere, and takes away that person\'s photo alone', async () => {
    pics.reported.mockResolvedValueOnce({ items: [reportedPhoto('p1', 'Maya Patel', { hidden: true, notes: ['Not OK'] }), reportedPhoto('p2', 'Omar Haddad')], total: 2 });
    pics.reported.mockResolvedValue({ items: [reportedPhoto('p2', 'Omar Haddad')], total: 1 });
    pics.remove.mockResolvedValue({ removed: true });
    open();
    expect(await screen.findByText('2 reported photos to look at')).toBeTruthy();
    const [maya, omar] = photos();
    expect(within(maya).getByRole('img', { name: "Maya Patel's photo" }).getAttribute('src')).toBe('http://api.test/v1/orgs/g1/pictures/p1');
    expect(within(maya).getByText('Reported by 2 people: Nudity or sexual (2)')).toBeTruthy();
    expect(within(maya).getByText('“Not OK”')).toBeTruthy();
    expect(within(maya).getByTestId('photo-hidden-note').textContent).toContain('Hidden from your members: 5 or more people reported it.');
    expect(within(omar).queryByTestId('photo-hidden-note')).toBeNull();
    fireEvent.click(within(maya).getByRole('button', { name: 'Remove photo' }));
    const box = within(within(maya).getByRole('group', { name: "Remove Maya Patel's photo?" }));
    expect(box.getByText(/It disappears everywhere in the app, at any other place they belong to as well/)).toBeTruthy();
    expect(pics.remove).not.toHaveBeenCalled();
    fireEvent.click(box.getByRole('button', { name: 'Remove photo' }));
    expect(await screen.findByText('Photo removed. Their initials show instead.')).toBeTruthy();
    expect(pics.remove.mock.calls).toEqual([['g1', 'p1']]);
    await waitFor(() => expect(photos()).toHaveLength(1));
  });

  it('Keep answers only the reports that were shown; a report since is said and the list read again', async () => {
    pics.reported.mockResolvedValue({ items: [reportedPhoto('p1', 'Maya Patel')], total: 1 });
    pics.keep.mockRejectedValueOnce({ response: { status: 409, data: { error: 'reports_changed', message: 'The reports on this photo have changed. Read them again, then choose.' } } });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Keep photo' }));
    expect(await screen.findByText('The reports on this photo have changed. Read them again, then choose.')).toBeTruthy();
    expect(pics.keep.mock.calls).toEqual([['g1', 'p1', 'd'.repeat(32)]]);
    await waitFor(() => expect(pics.reported).toHaveBeenCalledTimes(2));
    pics.keep.mockResolvedValue({ kept: true });
    pics.reported.mockResolvedValue({ items: [], total: 0 });
    fireEvent.click(await screen.findByRole('button', { name: 'Keep photo' }));
    expect(await screen.findByText('Kept. The photo goes on showing and has left this list.')).toBeTruthy();
  });

  // Round one, H3: a person stopped from posting shows initials there, whatever is pressed.
  it('Keep on a photo of somebody stopped from posting never says members can see it', async () => {
    pics.reported.mockResolvedValueOnce({ items: [reportedPhoto('p1', 'Maya Patel', { hidden: true, stopped: true })], total: 1 });
    pics.reported.mockResolvedValue({ items: [], total: 0 });
    pics.keep.mockResolvedValue({ kept: true });
    open();
    const maya = await screen.findByTestId('reported-photo');
    expect(within(maya).getByTestId('photo-hidden-note').textContent).toBe('Hidden from your members: 5 or more people reported it.');
    fireEvent.click(within(maya).getByRole('button', { name: 'Keep photo' }));
    expect(await screen.findByText('Kept. It has left this list. Their initials show here until you let them post and comment again.')).toBeTruthy();
    expect(screen.queryByText(/can see the photo again|goes on showing and has left/)).toBeNull();
  });

  it('a photo changed since it was reported says so, beside why it is hidden', async () => {
    pics.reported.mockResolvedValue({ items: [reportedPhoto('p1', 'Maya Patel', { hidden: true, changed: true })], total: 1 });
    open();
    const maya = within(await screen.findByTestId('reported-photo'));
    expect(maya.getByText('They have changed their photo since it was first reported. A report may be about the one before.')).toBeTruthy();
    expect(maya.getByTestId('photo-hidden-note').textContent).toBe('Hidden from your members: 5 or more people reported their photo. Keep photo shows it to them again.');
  });

  it("a person's photo stands over their posts with Remove, and a photo that will not load is their initials", async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('a', 'Hello', { fromMember: true, authorId: 'u-w', author: { name: 'Wendy Writer', initials: 'WW' } })] }));
    svc.person.mockResolvedValue({ posts: [], next: null, total: 0 });
    pics.person.mockResolvedValue({ pictureId: 'p9' });
    pics.remove.mockResolvedValue({ removed: true });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /Wendy Writer/ }));
    const row = within(await screen.findByTestId('person-photo-row'));
    expect(pics.person).toHaveBeenCalledWith('g1', 'u-w');
    fireEvent.click(row.getByRole('button', { name: 'Remove photo' }));
    fireEvent.click(within(row.getByRole('group', { name: "Remove Wendy Writer's photo?" })).getByRole('button', { name: 'Remove photo' }));
    expect(await row.findByText('Photo removed. Their initials show instead.')).toBeTruthy();
    expect(pics.remove.mock.calls).toEqual([['g1', 'p9']]);
    expect(row.queryByTestId('person-photo')).toBeNull();
    cleanup();
    pics.reported.mockResolvedValue({ items: [reportedPhoto('p1', 'Maya Patel')], total: 1 });
    resetConsoleOrgs();
    open();
    fireEvent.error(await screen.findByRole('img', { name: "Maya Patel's photo" }));
    expect(within(photos()[0]).getByText('XX')).toBeTruthy();
  });
});

// The worst thing here: a nude photo put on the screen of somebody who did not choose to look, or allowed by a press on another's.
describe('photos to check (44e)', () => {
  const askedPost = (id, name, over = {}) => ({
    kind: 'post',
    askedAt: '2026-12-24T07:00:00.000Z',
    post: post(id, `From ${name}`, { fromMember: true, authorId: `u-${id}`, author: { name, initials: 'XX' }, hidden: true, photosAsked: true, photos: [{ id: `ph-${id}`, width: 800, height: 600 }], ...over }),
  });
  const askedOwn = (id, name) => ({ kind: 'own', askedAt: '2026-12-24T08:00:00.000Z', pictureId: id, person: { userId: `u-${id}`, name, initials: 'YY' } });
  const list = (...items) => ({ items, total: items.length });
  const part = () => within(screen.getByTestId('photos-to-check'));

  it('covers each photo, fetching none, and Allow waits until that one has been looked at', async () => {
    asks.list.mockResolvedValue(list(askedPost('a', 'Tom Baker'), askedOwn('p1', 'Maya Patel')));
    svc.list.mockResolvedValue(feed({ posts: [askedPost('a', 'Tom Baker').post, post('b', 'Open late')] }));
    open();
    await screen.findByText('2 photos to check');
    expect(screen.queryAllByRole('img')).toEqual([]);
    expect(screen.getAllByTestId('covered-photo')).toHaveLength(2);
    const tom = within(part().getByTestId('asked-post'));
    const maya = within(part().getByTestId('asked-photo'));
    expect(tom.getByText('Tom Baker asked you to check this')).toBeTruthy();
    expect(tom.getByTestId('hidden-note').textContent).toBe('Hidden from your members until you allow it.');
    // Drawn once, up here, and the posts below are the others'.
    await waitFor(() => expect(screen.getAllByTestId('post')).toHaveLength(1));
    expect(tom.queryByRole('button', { name: /Pin|Comment/ })).toBeNull();
    expect(tom.getByRole('button', { name: 'Allow post' }).disabled).toBe(true);
    expect(maya.getByRole('button', { name: 'Allow photo' }).disabled).toBe(true);
    expect(tom.getByText('Look at the photo before you allow it.')).toBeTruthy();

    fireEvent.click(maya.getByRole('button', { name: 'Show photo' }));
    expect(screen.getAllByRole('img').map((el) => el.getAttribute('src'))).toEqual(['http://api.test/v1/orgs/g1/pictures/p1']);
    expect(maya.getByRole('button', { name: 'Allow photo' }).disabled).toBe(false);
    expect(tom.getByRole('button', { name: 'Allow post' }).disabled).toBe(true);
  });

  it('Allow allows the one it was pressed on and says who sees it now', async () => {
    asks.list.mockResolvedValueOnce(list(askedPost('a', 'Tom Baker'), askedOwn('p1', 'Maya Patel'), askedPost('c', 'Sam Walker')));
    asks.list.mockResolvedValueOnce(list(askedPost('a', 'Tom Baker'), askedOwn('p1', 'Maya Patel')));
    asks.list.mockResolvedValue(list(askedPost('a', 'Tom Baker')));
    asks.allowPost.mockResolvedValue({ allowed: true, hidden: null });
    asks.allowPicture.mockResolvedValue({ allowed: true, hidden: 'reported' });
    open();
    await screen.findByText('3 photos to check');
    const sam = within(part().getAllByTestId('asked-post')[1]);
    fireEvent.click(sam.getByRole('button', { name: 'Show photo' }));
    fireEvent.click(sam.getByRole('button', { name: 'Allow post' }));
    expect(await screen.findByText('Allowed. Your members can see the post now.')).toBeTruthy();
    expect(asks.allowPost.mock.calls).toEqual([['g1', 'c']]);
    await screen.findByText('2 photos to check');
    const maya = within(part().getByTestId('asked-photo'));
    fireEvent.click(maya.getByRole('button', { name: 'Show photo' }));
    fireEvent.click(maya.getByRole('button', { name: 'Allow photo' }));
    // Reported by five before: allowed, and still hidden, so it never says members see it.
    expect(await screen.findByText("Allowed, but your members still can't see it: 5 or more people reported it. Answer the reports to show it.")).toBeTruthy();
    expect(asks.allowPicture.mock.calls).toEqual([['g1', 'p1']]);
    await screen.findByText('1 photo to check');
  });

  it('a photo looked at stays shown when the one above it is answered and leaves', async () => {
    asks.list.mockResolvedValueOnce(list(askedPost('a', 'Tom Baker'), askedOwn('p1', 'Maya Patel')));
    asks.list.mockResolvedValue(list(askedOwn('p1', 'Maya Patel')));
    asks.allowPost.mockResolvedValue({ allowed: true, hidden: null });
    open();
    await screen.findByText('2 photos to check');
    for (const button of part().getAllByRole('button', { name: 'Show photo' })) fireEvent.click(button);
    fireEvent.click(part().getByRole('button', { name: 'Allow post' }));
    await screen.findByText('1 photo to check');
    expect(screen.getByRole('img', { name: "Maya Patel's photo" })).toBeTruthy();
    expect(screen.queryByTestId('covered-photo')).toBeNull();
    expect(part().getByRole('button', { name: 'Allow photo' }).disabled).toBe(false);
  });

  it('Remove needs no look, asks first, and removes that one', async () => {
    asks.list.mockResolvedValueOnce(list(askedPost('a', 'Tom Baker'), askedOwn('p1', 'Maya Patel')));
    asks.list.mockResolvedValue(list(askedPost('a', 'Tom Baker')));
    pics.remove.mockResolvedValue({ removed: true });
    svc.remove.mockResolvedValue({ removed: true });
    open();
    await screen.findByText('2 photos to check');
    const maya = within(part().getByTestId('asked-photo'));
    fireEvent.click(maya.getByRole('button', { name: 'Remove photo' }));
    expect(pics.remove).not.toHaveBeenCalled();
    fireEvent.click(within(maya.getByRole('group', { name: "Remove Maya Patel's photo?" })).getByRole('button', { name: 'Remove photo' }));
    expect(await screen.findByText('Photo removed. Their initials show instead.')).toBeTruthy();
    expect(pics.remove.mock.calls).toEqual([['g1', 'p1']]);
    const tom = within(await part().findByTestId('asked-post'));
    fireEvent.click(tom.getByRole('button', { name: 'Remove post' }));
    expect(tom.getByText("The post and its photo will be deleted. Your members never saw it. This can't be undone, and Tom Baker isn't emailed.")).toBeTruthy();
    asks.list.mockResolvedValue(list());
    fireEvent.click(within(tom.getByRole('group', { name: 'Remove this post?' })).getByRole('button', { name: 'Remove post' }));
    expect(await screen.findByText('Post removed.')).toBeTruthy();
    expect(svc.remove.mock.calls).toEqual([['g1', 'a']]);
    expect(screen.queryByText(/photos? to check/)).toBeNull();
  });

  it('one its person took away meanwhile is said, and the list read again', async () => {
    asks.list.mockResolvedValueOnce(list(askedOwn('p1', 'Maya Patel')));
    asks.list.mockResolvedValue(list());
    asks.allowPicture.mockRejectedValue(refusal(404, 'This photo has been removed.'));
    open();
    const maya = within(await screen.findByTestId('asked-photo'));
    fireEvent.click(maya.getByRole('button', { name: 'Show photo' }));
    fireEvent.click(maya.getByRole('button', { name: 'Allow photo' }));
    expect(await screen.findByText('This photo has been removed.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('asked-photo')).toBeNull());
  });

  it("among a person's posts it is covered too, their own photo as well, each with Allow", async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('x', 'Hello', { fromMember: true, authorId: 'u-a', author: { name: 'Tom Baker', initials: 'TB' } })] }));
    svc.person.mockResolvedValue({ posts: [askedPost('a', 'Tom Baker').post], next: null, total: 1 });
    pics.person.mockResolvedValue({ pictureId: 'p9', asked: true });
    asks.allowPicture.mockResolvedValue({ allowed: true, hidden: null });
    asks.allowPost.mockResolvedValue({ allowed: true, hidden: null });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /Tom Baker/ }));
    const box = within(await screen.findByTestId('person-posts'));
    const own = within(await box.findByTestId('person-photo-row'));
    const theirs = within(await box.findByTestId('asked-post'));
    expect(box.queryAllByRole('img')).toEqual([]);
    expect(own.getByText('Hidden from your members until you allow it. Look at the photo before you allow it.')).toBeTruthy();
    fireEvent.click(own.getByRole('button', { name: 'Show photo' }));
    fireEvent.click(own.getByRole('button', { name: 'Allow photo' }));
    expect(await own.findByText('Allowed. Your members can see the photo now.')).toBeTruthy();
    expect(own.queryByRole('button', { name: 'Allow photo' })).toBeNull();
    fireEvent.click(theirs.getByRole('button', { name: 'Show photo' }));
    fireEvent.click(theirs.getByRole('button', { name: 'Allow post' }));
    expect(await box.findByText('Allowed. Your members can see the post now.')).toBeTruthy();
    expect([asks.allowPicture.mock.calls, asks.allowPost.mock.calls]).toEqual([[['g1', 'p9']], [['g1', 'a']]]);
    expect(box.queryByTestId('hidden-note')).toBeNull();
  });

  it('somebody stopped from posting: never "until you allow it", nor that anybody reported them', async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('x', 'Hello', { fromMember: true, authorId: 'u-a', author: { name: 'Kim Lee', initials: 'KL' } })] }));
    svc.person.mockResolvedValue({ posts: [], next: null, total: 0 });
    pics.person.mockResolvedValue({ pictureId: 'p9', asked: true, stopped: true });
    asks.allowPicture.mockResolvedValue({ allowed: true, hidden: 'stopped' });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /Kim Lee/ }));
    const own = within(await screen.findByTestId('person-photo-row'));
    expect(own.getByText("Your members see their initials, because you've stopped them posting and commenting. Look at the photo before you allow it.")).toBeTruthy();
    fireEvent.click(own.getByRole('button', { name: 'Show photo' }));
    fireEvent.click(own.getByRole('button', { name: 'Allow photo' }));
    expect(await own.findByText('Allowed. Their initials still show here until you let them post and comment again.')).toBeTruthy();
  });

  it('fifty waiting show three, then View all; a business with no plan can look and change nothing', async () => {
    asks.list.mockResolvedValue({ items: Array.from({ length: 50 }, (_, i) => askedOwn(`p${i}`, `Person ${i}`)), total: 60 });
    open({ ...ORG, subscription: null, consoleReadOnly: true });
    await screen.findByText('60 photos to check');
    expect(screen.getAllByTestId('asked-photo')).toHaveLength(3);
    expect(screen.getByText('Showing the 50 that have waited longest. 10 more will show as you answer these.')).toBeTruthy();
    expect(part().queryByRole('button', { name: /Allow|Remove|Stop/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'View all 50 photos to check' }));
    expect(screen.getAllByTestId('asked-photo')).toHaveLength(50);
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(screen.getAllByTestId('asked-photo')).toHaveLength(3);
  });
});

// 33f-i: the day and the time a post was written is the business's own, never the computer's: here the computer is in India, where it is already the 20th.
describe('for a business in another time zone', () => {
  it("says when a post was written on the business's own clock", async () => {
    svc.list.mockResolvedValue(feed({ posts: [post('p1', 'Open late tonight', { createdAt: '2026-12-20T03:30:00.000Z' })] }));
    open({ ...ORG, timezone: 'America/New_York', clockFormat: '12h' });
    await screen.findByText('Open late tonight');
    expect(cards()[0].textContent).toMatch(/19 Dec( 2026)?, 10:30 PM/);
  });
});
