import {
  addedGymPostResponseSchema,
  addedStaffGymPostCommentResponseSchema,
  blockedGymPosterResponseSchema,
  blockedGymPostersResponseSchema,
  gymPostCommentSettingsSchema,
  gymPostReactionResponseSchema,
  gymPostReactorsResponseSchema,
  gymPostSettingsSchema,
  gymPosterStoppedResponseSchema,
  gymPostsResponseSchema,
  keptGymPostResponseSchema,
  personGymPostsResponseSchema,
  removedGymPostCommentResponseSchema,
  removedGymPostResponseSchema,
  reportedGymPostCommentsResponseSchema,
  reportedGymPostResponseSchema,
  reportedGymPostsResponseSchema,
  keptPersonPictureResponseSchema,
  allowPersonPicturePath,
  allowPostPhotosPath,
  allowedPhotoResponseSchema,
  askedPhotosPath,
  askedPhotosResponseSchema,
  personPicturePath,
  personPicturesPath,
  removedPersonPictureResponseSchema,
  reportedPersonPicturesResponseSchema,
  staffPersonPictureResponseSchema,
  staffGymPostCommentsResponseSchema,
  staffGymPostResponseSchema,
  staffGymPostsResponseSchema,
  staffPersonGymPostsResponseSchema,
  stoppedGymPostersResponseSchema,
} from '@app/shared';
import authApi from './authApi';

// A GYM'S UPDATES (spec Part 3 §15.2, §15.3; ROADMAP 19b-i, 19b-ii-a). Every answer is read through its
// contract, so a body this screen cannot read is an error, never an empty list.
function contractError(what) {
  const err = new Error(`response for ${what} did not match its contract`);
  err.isContractError = true;
  return err;
}

async function readThrough(schema, what, request) {
  const res = await request;
  const parsed = schema.safeParse(res.data);
  if (!parsed.success) throw contractError(what);
  return parsed.data;
}

const gymPath = (gymId) => `/v1/orgs/${encodeURIComponent(gymId)}/posts`;
const postPath = (gymId, postId) => `${gymPath(gymId)}/${encodeURIComponent(postId)}`;
const from = (before) => (before === undefined || before === null ? {} : { params: { before } });

/** Where a post's photo is shown from. Used as an <img> address, so it is the api's full
 *  address; the browser sends the sign-in cookie with it. */
export function postPhotoUrl({ gymId, postId, photoId }) {
  return `${authApi.defaults.baseURL ?? ''}${postPath(gymId, postId)}/photos/${encodeURIComponent(photoId)}`;
}

export const postsService = {
  /** A page of the gym's posts, for a member; `before` is the last answer's `next`. */
  list: (gymId, before) => readThrough(gymPostsResponseSchema, 'the updates', authApi.get(gymPath(gymId), from(before))),
  /** A page of the posts one person made as a member, for their profile. */
  person: (gymId, userId, before) =>
    readThrough(personGymPostsResponseSchema, 'their posts', authApi.get(`${gymPath(gymId)}/people/${encodeURIComponent(userId)}`, from(before))),
  /** The member's one reaction to a post, or null to take it off. */
  react: (gymId, postId, reaction) =>
    readThrough(gymPostReactionResponseSchema, 'your reaction', authApi.put(`${postPath(gymId, postId)}/reaction`, { reaction })),
  /** The member's own post, where the gym lets its members post; one key is one post. */
  add: (gymId, postKey, body, photos) => readThrough(addedGymPostResponseSchema, 'your post', authApi.post(`${gymPath(gymId)}/mine`, { postKey, body, photos })),
  /** Removes the member's own post. */
  removeOwn: (gymId, postId) => readThrough(removedGymPostResponseSchema, 'the change', authApi.delete(`${gymPath(gymId)}/mine/${encodeURIComponent(postId)}`)),
  /** Reports a post to the gym's staff, with why and anything the member typed. */
  report: (gymId, postId, reason, note) =>
    readThrough(
      reportedGymPostResponseSchema,
      'your report',
      authApi.post(`${postPath(gymId, postId)}/report`, note.trim() === '' ? { reason } : { reason, note: note.trim() }),
    ),
  /** Blocks whoever wrote this post: the member is sent none of their posts or reactions. */
  block: (gymId, postId) => readThrough(blockedGymPosterResponseSchema, 'the change', authApi.put(`${postPath(gymId, postId)}/block`)),
  /** The people the member has blocked at this gym. */
  blocked: (gymId) => readThrough(blockedGymPostersResponseSchema, "who you've blocked", authApi.get(`${gymPath(gymId)}/blocked`)),
  unblock: (gymId, blockId) => readThrough(blockedGymPosterResponseSchema, 'the change', authApi.delete(`${gymPath(gymId)}/blocked/${encodeURIComponent(blockId)}`)),
};

// THE CONSOLE'S UPDATES PAGE: for staff holding `posts.manage`. The server refuses anyone
// else whatever a screen shows.
export const staffPostsService = {
  list: (gymId, before) => readThrough(staffGymPostsResponseSchema, 'the updates', authApi.get(`${gymPath(gymId)}/staff`, from(before))),
  /** A page of the posts one of the gym's people made as a member. */
  person: (gymId, userId, before) =>
    readThrough(staffPersonGymPostsResponseSchema, 'their posts', authApi.get(`${gymPath(gymId)}/staff/people/${encodeURIComponent(userId)}`, from(before))),
  /** Who gave one reaction to a post, by name. */
  reactors: (gymId, postId, reaction) =>
    readThrough(gymPostReactorsResponseSchema, 'who reacted', authApi.get(`${postPath(gymId, postId)}/reactions`, { params: { reaction } })),
  /** A new post: its words and photos (base64, already shrunk), under the key it was
   *  written under, so sending it again after a lost reply makes no second post. */
  add: (gymId, postKey, body, photos) => readThrough(staffGymPostResponseSchema, 'your post', authApi.post(gymPath(gymId), { postKey, body, photos })),
  setPinned: (gymId, postId, pinned) => readThrough(staffGymPostResponseSchema, 'the change', authApi.put(`${postPath(gymId, postId)}/pin`, { pinned })),
  remove: (gymId, postId) => readThrough(removedGymPostResponseSchema, 'the change', authApi.delete(postPath(gymId, postId))),
  /** The reported posts nobody has answered yet, longest waiting first. */
  reported: (gymId) => readThrough(reportedGymPostsResponseSchema, 'the reported posts', authApi.get(`${gymPath(gymId)}/reported`)),
  /** Keeps a reported post, while its reports are exactly the ones the list item counted
   *  (its `allReports` and `reportsMark`): when another has arrived since, none is
   *  answered and `waiting` says how many. */
  keep: (gymId, postId, { allReports, reportsMark }) =>
    readThrough(keptGymPostResponseSchema, 'the change', authApi.post(`${postPath(gymId, postId)}/keep`, { allReports, reportsMark })),
  /** The gym's switch: whether its members may post. */
  setMembersCanPost: (gymId, membersCanPost) => readThrough(gymPostSettingsSchema, 'the change', authApi.put(`${gymPath(gymId)}/settings`, { membersCanPost })),
  /** The people this gym has stopped posting. */
  stopped: (gymId) => readThrough(stoppedGymPostersResponseSchema, 'who is stopped from posting', authApi.get(`${gymPath(gymId)}/stopped`)),
  /** Stops one person posting, or lets them post again. */
  setStopped: (gymId, userId, stopped) =>
    readThrough(
      gymPosterStoppedResponseSchema,
      'the change',
      stopped ? authApi.put(`${gymPath(gymId)}/stopped/${encodeURIComponent(userId)}`) : authApi.delete(`${gymPath(gymId)}/stopped/${encodeURIComponent(userId)}`),
    ),
};

// A POST'S COMMENTS IN THE CONSOLE (ROADMAP Stage 5 17e-ii), for staff holding `posts.manage`.
const commentsPath = (gymId) => `/v1/orgs/${encodeURIComponent(gymId)}/post-comments`;
const commentPath = (gymId, commentId) => `${commentsPath(gymId)}/${encodeURIComponent(commentId)}`;
const after = (cursor) => (cursor === undefined || cursor === null ? {} : { params: { after: cursor } });

export const staffCommentsService = {
  list: (gymId, postId, cursor) => readThrough(staffGymPostCommentsResponseSchema, 'the comments', authApi.get(`${postPath(gymId, postId)}/comments/staff`, after(cursor))),
  replies: (gymId, commentId, cursor) => readThrough(staffGymPostCommentsResponseSchema, 'the replies', authApi.get(`${commentPath(gymId, commentId)}/replies/staff`, after(cursor))),
  /** A comment or reply from staff; one key is one comment. */
  add: (gymId, postId, commentKey, body, replyTo) =>
    readThrough(addedStaffGymPostCommentResponseSchema, 'your comment', authApi.post(`${postPath(gymId, postId)}/comments/staff`, { commentKey, body, ...(replyTo === undefined ? {} : { replyTo }) })),
  remove: (gymId, commentId) => readThrough(removedGymPostCommentResponseSchema, 'the change', authApi.delete(`${commentPath(gymId, commentId)}/staff`)),
  /** Who gave one reaction to a comment, by name. */
  reactors: (gymId, commentId, reaction) => readThrough(gymPostReactorsResponseSchema, 'who reacted', authApi.get(`${commentPath(gymId, commentId)}/reactions`, { params: { reaction } })),
  /** The reported comments nobody has answered yet, longest waiting first. */
  reported: (gymId) => readThrough(reportedGymPostCommentsResponseSchema, 'the reported comments', authApi.get(`${commentsPath(gymId)}/reported`)),
  /** Keeps a reported comment, while its reports are exactly the ones the list item counted. */
  keep: (gymId, commentId, { allReports, reportsMark }) => readThrough(keptGymPostResponseSchema, 'the change', authApi.post(`${commentPath(gymId, commentId)}/keep`, { allReports, reportsMark })),
  /** The gym's switch: whether its members may comment. */
  setMembersCanComment: (gymId, membersCanComment) => readThrough(gymPostCommentSettingsSchema, 'the change', authApi.put(`${commentsPath(gymId)}/settings`, { membersCanComment })),
};

// PEOPLE'S OWN PHOTOS IN THE CONSOLE (ROADMAP Stage 5 item 44d), for staff holding `posts.manage`.
/** Where a person's photo is shown from: an <img> address, as a post's is. */
export const personPhotoUrl = ({ gymId, pictureId }) => `${authApi.defaults.baseURL ?? ''}${personPicturePath(gymId, pictureId)}`;

/** The photos the check refused whose person asked the staff (44e), for staff holding `posts.manage`. */
export const askedPhotosService = {
  /** The ones waiting, longest waiting first. */
  list: (gymId) => readThrough(askedPhotosResponseSchema, 'the photos to check', authApi.get(askedPhotosPath(gymId))),
  allowPost: (gymId, postId) => readThrough(allowedPhotoResponseSchema, 'the change', authApi.post(allowPostPhotosPath(gymId, postId))),
  allowPicture: (gymId, pictureId) => readThrough(allowedPhotoResponseSchema, 'the change', authApi.post(allowPersonPicturePath(gymId, pictureId))),
};

export const staffPicturesService = {
  /** The reported photos nobody has answered yet, longest waiting first. */
  reported: (gymId) => readThrough(reportedPersonPicturesResponseSchema, 'the reported photos', authApi.get(`${personPicturesPath(gymId)}/reported`)),
  /** One of the business's people's photo: its id, or null; `asked`: these staff have not allowed it yet (44e). */
  person: (gymId, userId) => readThrough(staffPersonPictureResponseSchema, 'their photo', authApi.get(`${personPicturesPath(gymId)}/staff/people/${encodeURIComponent(userId)}`)),
  /** Keeps a reported photo, while its reports are exactly the ones the list item was sent with. */
  keep: (gymId, pictureId, reportsMark) => readThrough(keptPersonPictureResponseSchema, 'the change', authApi.post(`${personPicturePath(gymId, pictureId)}/keep`, { reportsMark })),
  remove: (gymId, pictureId) => readThrough(removedPersonPictureResponseSchema, 'the change', authApi.delete(personPicturePath(gymId, pictureId))),
};
