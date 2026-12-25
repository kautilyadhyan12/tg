// THE PHOTOS WAITING FOR A BUSINESS'S STAFF (ROADMAP Stage 5 item 44e): the check refused each, and its person asked them.
//
// The worst thing this could do to a real person: show a nude photo to a gym its staff did not allow it at. So a photo is
// allowed only by staff of the business it is to be shown at, holding `posts.manage`; allowed at one, it still waits at
// every other. Removing one is the post's or the picture's own removal.
import type { Sql } from "postgres";
import { GYM_POST_REPORTS_SHOWN, GYM_POST_WORDS, PERSON_PICTURE_WORDS, allowedPhotoResponseSchema, askedPhotosResponseSchema, type AllowedPhotoResponse, type AskedPhoto, type AskedPhotosResponse } from "@app/shared";
import { fullName } from "../leaderboard/rank.js";
import * as picturesRepo from "../pictures/repo.js";
import * as postsRepo from "../posts/repo.js";
import { staffShaped, type Limit } from "../posts/service.js";
import { insertAudit } from "../repo.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege } from "../service.js";

export interface AskedPhotosDeps {
  sql: Sql;
  now: () => Date;
}

const TICK = "posts.manage";

/** The posts and people's own photos waiting here, longest waiting first. */
export async function getAsked(deps: AskedPhotosDeps, staffId: string, gymId: string, limit: Limit): Promise<AskedPhotosResponse | null> {
  await requirePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const [posts, pictures] = await Promise.all([
    postsRepo.askedPosts(deps.sql, gymId, GYM_POST_REPORTS_SHOWN),
    picturesRepo.askedPictures(deps.sql, gymId, deps.now(), GYM_POST_REPORTS_SHOWN),
  ]);
  const shaped = await staffShaped(deps, gymId, posts.map((row) => row.post), staffId);
  const items: AskedPhoto[] = [
    ...posts.flatMap((row, i): AskedPhoto[] => {
      const post = shaped[i];
      return post === undefined ? [] : [{ kind: "post", askedAt: row.askedAt.toISOString(), post }];
    }),
    ...pictures.map((row): AskedPhoto => {
      const named = fullName(row);
      return { kind: "own", askedAt: row.askedAt.toISOString(), pictureId: row.pictureId, person: { userId: row.userId, name: named.name, initials: named.name === null ? "" : named.initials } };
    }),
  ];
  // Each list is its own first fifty, so the first fifty of both together are here.
  items.sort((a, b) => Date.parse(a.askedAt) - Date.parse(b.askedAt));
  return askedPhotosResponseSchema.parse({ items: items.slice(0, GYM_POST_REPORTS_SHOWN), total: (posts[0]?.total ?? 0) + (pictures[0]?.total ?? 0) });
}

/** The staff allow a post's photos: its members see the post, unless its reports hide it. Pressed twice, it is allowed once. */
export async function allowPost(deps: AskedPhotosDeps, staffId: string, gymId: string, postId: string, limit: Limit): Promise<AllowedPhotoResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  return await deps.sql.begin(async (tx) => {
    await postsRepo.holdPost(tx, gymId, postId);
    if (await postsRepo.allowPhotos(tx, gymId, postId)) {
      await insertAudit(tx, { actorUserId: staffId, gymId, action: "org.post_photos_allowed", targetType: "post", targetId: postId, meta: {} });
    }
    const post = await postsRepo.postById(tx, gymId, postId, "staff");
    if (post === null) throw new OrgsError(404, "post_not_found", GYM_POST_WORDS.not_found);
    return allowedPhotoResponseSchema.parse({ allowed: true, hidden: post.hidden ? "reported" : null });
  });
}

/** The staff allow a person's own photo for their own members. The one they were shown: one changed since is another question. */
export async function allowPicture(deps: AskedPhotosDeps, staffId: string, gymId: string, pictureId: string, limit: Limit): Promise<AllowedPhotoResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  return await deps.sql.begin(async (tx) => {
    const at = deps.now();
    const held = await picturesRepo.holdPicture(tx, pictureId);
    const picture = held ? await picturesRepo.pictureHere(tx, gymId, pictureId, "staff", at) : null;
    if (picture === null) throw new OrgsError(404, "picture_not_found", PERSON_PICTURE_WORDS.not_found);
    if (picture.asked && (await picturesRepo.allowPicture(tx, gymId, pictureId, at))) {
      await insertAudit(tx, { actorUserId: staffId, gymId, action: "org.picture_allowed", targetType: "user", targetId: picture.userId, meta: {} });
    }
    return allowedPhotoResponseSchema.parse({ allowed: true, hidden: picture.stopped ? "stopped" : picture.held ? "reported" : null });
  });
}
