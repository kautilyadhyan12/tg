# The test server (getkwazo.com)

ROADMAP Stage 5 item 21a-i. One AWS machine runs everything for Google's closed test, free from
AWS's credit until publishing (21e), when the paid server is chosen.

| What | Value |
|---|---|
| Machine | AWS EC2 `kwazo-test`, t4g.small (2 vCPU Arm, 2 GB, 2 GB swap), Ubuntu 24.04, 30 GB encrypted disk |
| Region | Sydney (`ap-southeast-2`): the free plan allows no other (Kd, 2026-11-09) |
| Fixed address | `13.237.195.91` (Elastic IP) |
| Names | `api.getkwazo.com` (the api) and `getkwazo.com` (the console), Cloudflare DNS, **DNS only** (grey cloud) so Caddy makes its own certificates |
| Doors | AWS security group and `ufw`: 22, 80, 443 only. SSH by key alone (`~/.ssh/kwazo_oracle` on Kd's laptop); no passwords, no root |
| Code | `/srv/kwazo/app` (a `git archive` of the branch, not a clone) |
| Settings, never in git | `/srv/kwazo/app/infra/api.env`, `db.env` (mode 600) and `.env` |
| Data | the `pgdata` and `redisdata` volumes; photos and height pieces in `/srv/kwazo/photos`, `/srv/kwazo/heights` |

**Never publish another port** in a compose file: Docker's published ports go around `ufw`, and only
AWS's security group would still stop them (measured 2026-11-09: Redis published on `0.0.0.0:6379`
read shut from outside only because of it). Check after any change:
`node tools/check-test-server.mjs --inside` (every door from outside, the https answers and their
headers, secret files, and what the machine itself listens on, read over SSH).

**Never** put the database's password, `api.env` or any key in a terminal's output, a commit or a
message. Read them on the machine when a command needs them. **Never run `$C config`** on the
machine: it prints every value of `api.env` and `db.env`.

## Signing in to the machine

```
ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91
```

The compose command, from `/srv/kwazo/app`:

```
C="sudo docker compose -f infra/docker-compose.yml -f infra/docker-compose.selfhost.yml"
$C ps
$C logs --tail 100 api
```

## Putting a new version on it

**First:** `SPEED_OWED` in `apps/web/tools/website-speed-limits.mjs` must be empty. A website style named there has not had its speed test
(ROADMAP Stage 5 item 10a): run that first.

**The server and the app go out together** (Kd, 2026-12-05, `rulings/2026-12-05-14e-i.md`): new code goes on this machine
only with a store version built from the same commit, sent to Google Play the same day. A phone still on the older app
talks to a server that no longer understands it (14e-i: the old app's setup cannot finish and it never asks a date of birth).
The same goes for a new day on the Privacy Policy or the Terms (`LEGAL_UPDATED_ON`): an app built before that day cannot sign up
anybody new, it says to update. While a version is at Apple or Google, compare its day with `master`'s before updating the server.

From the repository on the laptop, at the commit to send:

```
git archive --format=tar HEAD | ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 'rm -rf /srv/kwazo/app.new && mkdir /srv/kwazo/app.new && tar -x -C /srv/kwazo/app.new'
ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 "echo $(git rev-parse HEAD) > /srv/kwazo/app.new/DEPLOYED"
```

A fresh folder, so a file taken out of the repository is gone from the machine too; `DEPLOYED` says
which commit runs. Then on the machine, carrying over what is not in git (the settings and the
console) and swapping the folders:

```
cd /srv/kwazo && for f in api.env db.env .env; do cp -p app/infra/$f app.new/infra/; done && cp -a app/infra/web app.new/infra/web
rm -rf app.old && mv app app.old && mv app.new app && cd app
$C build api && $C up -d --no-deps --force-recreate caddy api live worker
```

`--no-deps` leaves Postgres and Redis running (41k-iv: the compose file pins Postgres's image, and the running one is an
earlier pull of the same tag). Run the migrations after the build and before the `up`, so the old code meets the new tables for
seconds only. The api, worker and live share one image. Caddy is recreated as well: it reads its two files through
single-file mounts, and an update that writes a new file leaves the running Caddy on the old one,
even after a reload. `app.old` is the way back until the next update.

**The console** is built on the laptop (the machine has 2 GB) and copied across. The empty settings
matter: Vite otherwise takes them from the laptop's own `apps/web/.env`, the console then calls
`localhost:8000` and `localhost:3001`, and Chrome asks every visitor to let getkwazo.com "access other
apps and services on this device" (21a-ii; the outside check now fails on it):

```
VITE_API_URL=https://api.getkwazo.com VITE_AUTH_API_URL= VITE_ML_API_URL= VITE_WS_URL= VITE_TRACE_RECORD= corepack pnpm --filter web exec vite build --outDir <scratch>/web-dist --emptyOutDir
grep -rhoE "(https?|wss?)://(localhost|127\.0\.0\.1):[0-9]+" <scratch>/web-dist   # must print nothing
node tools/check-web-locally.mjs <scratch>/web-dist   # the server's web settings over this build, in Docker: all must pass
cd <scratch>/web-dist && tar -cf - . | ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 'mkdir -p /srv/kwazo/app/infra/web && find /srv/kwazo/app/infra/web -mindepth 1 -delete && tar -x -C /srv/kwazo/app/infra/web'
ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 'cd /srv/kwazo/app && sudo docker compose -f infra/docker-compose.yml -f infra/docker-compose.selfhost.yml up -d --force-recreate caddy api'
node tools/check-test-server.mjs --inside   # all must pass
```

Caddy is recreated after every new console: it holds the folder it started with, so a folder removed and
made again answers 404 for every page until then (seen 2026-11-15, 21c-i: 9 of 40 checks failed, all
passed after the recreate). The folder is emptied in place and the api recreated with it (Q6): the api reads the business
websites' built page (`gym.html`) from the same folder, and the file that page names, `website-draw-….mjs`, which draws a
website before it is sent (Q14-a). The build makes both; copy the whole folder, never `gym.html` alone. Without the file the
websites still open, slower, and the api's log says "websites are sent undrawn".

## The business websites' own address (Q6, kwazo.fyi)

A business's website is `https://kwazo.fyi/{name}` (Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`): an address of its
own, so a warning Google puts on one business's page never reaches the console, the app, sign-in or payments. Caddy serves
it (`infra/Caddyfile.selfhost`, the `{$PAGES_DOMAIN}` site); the api writes each page's head and answers its data, photos
and form on that address alone. Before the first version with Q6 goes on the machine, once: step 4, or the compose
file refuses to start anything. Steps 1 to 3 wait until businesses are approached (Kd, 2026-12-12: *"will do it later when
we actually be approaching businesses now there is no user"*); until then Caddy keeps trying for kwazo.fyi's certificate
while the console and the api answer (tried with Caddy 2 in Docker on 2026-12-12), the websites do not open, and an old
`/gyms/` link goes to kwazo.fyi.

1. Kd buys `kwazo.fyi` on Cloudflare (Domain Registration, Register Domains; about $5.20 a year, renewing at the same price).
2. Cloudflare, `kwazo.fyi`, DNS, Records, Add record: type `A`, name `@`, IPv4 `13.237.195.91`, Proxy status **DNS only**
   (grey cloud), as getkwazo.com's are, so Caddy makes its own certificate.
3. Cloudflare, Turnstile, the site the robot check uses: add `kwazo.fyi` to its hostnames (each website's form uses it).
4. On the machine, `infra/.env` gains `PAGES_DOMAIN=kwazo.fyi`. The compose file gives the api `PAGES_ORIGIN` and
   `WEBSITE_PAGE_FILE` from it; nothing goes in `api.env`.
5. After the new version is up: `https://kwazo.fyi/sitemap.xml` lists every live website, and an old link,
   `https://getkwazo.com/gyms/{name}`, goes to `https://kwazo.fyi/{name}`.
6. Google Search Console (search.google.com/search-console, signed in as Kd), Add property, Domain, `kwazo.fyi`: add the
   TXT record it gives in Cloudflare's DNS, press Verify, then Sitemaps, `https://kwazo.fyi/sitemap.xml`, Submit. Google
   emails that account if it finds a harmful page there.

A complaint about a website (Report this page, Google, Cloudflare, AWS) reaches support@getkwazo.com or Kd's Gmail; Take
this website down on the admin page takes it offline at once.

## Migrations, seeds and the food table

Postgres listens on the machine's own loopback only. From `apps/api` on the laptop, through a tunnel.
The password goes into the address as it is, so it is made of letters, digits, `-` and `_` only
(base64url, as the first one was); a new one is made the same way, never with `/`, `+`, `@` or `#`.

```
ssh -i ~/.ssh/kwazo_oracle -f -N -o ServerAliveInterval=30 -L 15432:127.0.0.1:5432 ubuntu@13.237.195.91
PW=$(ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 "grep ^POSTGRES_PASSWORD= /srv/kwazo/app/infra/db.env | cut -d= -f2-")
DATABASE_URL="postgres://kwazo:${PW}@localhost:15432/kwazo" corepack pnpm run migrate
DATABASE_URL="postgres://kwazo:${PW}@localhost:15432/kwazo" corepack pnpm run seed
```

**Once, on the update that brings the new rewards (ROADMAP 45a and 45b, migration `rewards`):** straight after that seed, from the same
folder and tunnel, work everybody's streak, badges and points out. Without it the first workout a tester saves says it earned every badge
their whole history reaches, and their phone is told of them all. It tells nobody anything, and a second run changes nothing:

```
DATABASE_URL="postgres://kwazo:${PW}@localhost:15432/kwazo" corepack pnpm exec tsx tools/settle-rewards.ts
```

The seed also publishes the Exercise Library (`packages/shared/library/`). After an update that changes an
exercise's file or the Library's word lists, run it as soon as the new api is up: until then phones are served
the copy published before (63a: a copy is served as it was made, so this is a delay, never a refusal).

`DATABASE_URL` goes on the same line every time: drizzle-kit otherwise reads `apps/api/.env`, which
is Kd's Neon data. Every statement crosses India to Sydney, so the first full migration took
minutes. Then the USDA table, `RUNBOOK/load-usda-food-table.md`, against the same tunnel address.
Close the tunnel afterwards (`taskkill` the `ssh.exe` holding port 15432).

## The Exercise Library's pictures and clips

(Each exercise's voice is neither: it is in git and in the image, `packages/movement/voice/clips`, and needs no copying, 53k. The
seed publishes which is whose, so run it after an update that adds recordings; and an app version that downloads the voice goes
to the stores only once the online server has 53k, or its coach leaves the names and how-tos unsaid.)

The pictures and clips are not in git and not in the image (job 62a): the laptop command writes them to `media/library/` of an exercise
folder, each named by its own sha256. On the machine they live in `/srv/kwazo/photos/library-media/`, which the api
reaches as `/data/photos/library-media` through the photo folder's mount (`LIBRARY_MEDIA_DIR` in `api.env`, since
2026-11-30); nothing removes a file there but by its name, and the nightly backup carries them. When an exercise's file
names a new picture or clip, copy the files the Library names before the seed (the sha256 of each must be its name). Since
53m-i each exercise also names its small picture for the lists and its camera question's picture, made in exercise folder 1;
run it from the exercise folder that made the newest files, and copy into it first, by name, any it says is missing (from the
other folder's `media/library`: each is named by its sha256, so a copy that is not those bytes is refused by the server):

```
cd /d/Projects/ai-home-gym-ex1/media/library   # or ai-home-gym-ex2, the folder that made the newest
names=$(grep -rhoE '[0-9a-f]{64}\.(mp4|webp)' ../../packages/shared/library | sort -u)
for n in $names; do [ -f "$n" ] || echo "missing here: $n"; done
tar -cf - $names | ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 'tar -x -C /srv/kwazo/photos/library-media && chmod 644 /srv/kwazo/photos/library-media/*'
```

A file the server lacks answers 404 and the phone shows the app's own picture; a request that is not signed in gets 401.
Until Cloudflare R2 (Stage 4 item 4).

## The phone on the online server

The copy already installed reads the server's addresses when its bundler starts:

```
$env:PHONE_SERVER='https://api.getkwazo.com'; $env:PHONE_WEBSITE='https://getkwazo.com'; corepack pnpm --filter mobile start
```

Both or neither; each must be a bare https address.

## Who is the admin

`ADMIN_USER_ID` in `api.env` is Kd's own account on THIS server (its users are not the laptop's):
after he signs in once, read his id with `psql` on the machine, add the line and `$C up -d api`.

## Errors: Sentry

`SENTRY_DSN` in `api.env` (21a-ii): Kd's free Sentry account, organization `kwazo`, project
`kwazo-server` (United States), errors only. The api and the worker send a fault nobody expected
with its request id and nothing of the request (`apps/api/src/sentry.ts`). Measured 2026-11-09 from
the machine, the real SDK and the real address: a planted sign-in code, cookie, email and name were
in none of what was sent. Kd gets an email for each new issue.

## The OpenAI key

Meal photos and label photos are read by OpenAI with the key on the `OPENAI_API_KEY` line of
`/srv/kwazo/app/infra/api.env`. The api and the worker both read it.

**Members' photos are checked for nudity with the same key** (44e), at OpenAI's moderation endpoint, which is free. With no
key, or one OpenAI refuses, no member can add a photo: they read "Try again in a minute", and Sentry sends
`photo check refused: HTTP 401`. An outage is only logged: `$C logs api | grep photo_check`.

**Once, on the first version with 44e** (owed until then): photos members added before it were never checked. After the
switch: `$C exec api node --import tsx src/modules/orgs/photoCheck/checkOldPhotos.ts`. It changes nothing and prints ids only.
"fine" and nothing else is done; for one it names, tell Kd, and it is removed on that business's Updates page. Since 41n a
photo whose person has not agreed to AI Photo Analysis is not sent, and is named "not agreed": look at it on that page.

**On the first version with 41n** the server refuses every photo of somebody who has not agreed, and only an app of that
version or later can ask them: put both apps out the same day. An older app says "Photo scanning didn't work. Try again."

- **Make it with no expiry**: on platform.openai.com, API keys, Create new secret key, and leave its
  expiry at "Never". The first key had a 30-day life, expired on 27 Nov 2026, and every photo scan
  answered "try again later" for three days before anyone knew.
- **To change it**, put the new key on that line on the machine (typed there, never pasted into a
  terminal's output, a message or a commit), then `$C up -d --force-recreate api worker`. A key costs
  nothing; the credit is the account's.
- **How Kd hears of a bad key** (33d): a scan OpenAI refuses (a key wrong, expired or revoked, a model it
  no longer serves) goes to Sentry as `meal scanner refused: vision HTTP 401` (or 403, 404), and the worker
  asks OpenAI about the key once a day at 06:54 UTC (12:24 in India) and sends `meal scanner check: HTTP 401`
  when it is refused. Each arrives as Sentry's email for a new issue. An outage at OpenAI (its rate limit,
  its credit used up, a fault of its own) is only logged: `$C logs worker | grep scanner_check`.

## Backups

Every night at 21:30 UTC (03:00 in India) `/etc/cron.d/kwazo-backup` (from `infra/kwazo-backup.cron`)
runs `infra/backup-selfhost.sh` as root: the database (`pg_dump -Fc`, the two packaged-food lists'
rows left out: they are public files, loaded again with `load-packaged-food-lists.md`) and the photo
folders go to the S3 bucket `kwazo-backups-8abb72` in Sydney, as `db/<day>.dump` and
`files/<day>.tar.gz`. Its log: `/var/log/kwazo-backup.log`. Each copy is made in `/srv/kwazo/backup-tmp`
(removed after every run), read back in full (`pg_restore -f /dev/null`, which refuses a copy cut short
anywhere; `-l` passed one cut in half) and only then sent, so **a night Sentry marks failed sent nothing**
and the newest name in the bucket is a whole copy (tried 2026-11-09 with a dump that fails half-way).

- **Who may do what.** The machine's role `kwazo-backup-writer` may add and read, never delete
  (measured: `s3 rm` refused, "not authorized to perform: s3:DeleteObject"). The bucket blocks public
  access, has versioning on, and its rule `keep-14-days` deletes a copy after 14 days and an earlier
  version 14 days after that, so an overwrite cannot destroy a copy. Also refused, measured 2026-11-09:
  changing versioning or the public-access block, reading the rule, deleting an earlier version. The
  privacy policy says up to 30 days (`BACKUP_MOST_DAYS`, section 10.5: S3 rounds each period up to a
  midnight and removes a little later). **The rule and `BACKUP_KEEP_DAYS` change together**: the role
  cannot read the rule, so no check can catch them apart.
- **A missed or failed night.** The script checks in with Sentry's cron monitor `kwazo-backup`
  (started, ok or error), so a failure or a night with no run emails Kd. A `SENTRY_DSN` it cannot read
  is written to the log as "no Sentry check-in". Seen by Kd on 2026-11-09: the failing test run's check-in emailed him.
- **Restore** (tried 2026-11-09: 185 tables, 2 people, 13,225 USDA foods, 228 migrations, the same as
  live). On the machine, into a throwaway database first:

```
A="sudo docker run --rm -i --network host amazon/aws-cli:2.17.0@sha256:643507c10ada7964ca6157b3d799f030b90577643da9955d319a77399ed80d73 --region ap-southeast-2"
$A s3 ls s3://kwazo-backups-8abb72/db/
sudo docker run -d --name restore-test --network none -e POSTGRES_PASSWORD=x -e POSTGRES_USER=kwazo -e POSTGRES_DB=kwazo pgvector/pgvector:pg16@sha256:484e838076e04939d27d3e176e91c86eea96236126023be8d3059761122e579f
$A s3 cp s3://kwazo-backups-8abb72/db/<day>.dump - > /tmp/r.dump
sudo docker exec -i restore-test pg_restore -U kwazo -d kwazo --no-owner < /tmp/r.dump
# ... compare counts with live, then leave no copy of everyone's data behind:
sudo docker rm -f restore-test && rm -f /tmp/r.dump
```

  The photos: `$A s3 cp s3://kwazo-backups-8abb72/files/<day>.tar.gz - | sudo tar -xz -C /srv/kwazo`
  (it holds `photos/` and `heights/`).

  To put it back for real, stop the api, worker and live, then `pg_restore --clean --if-exists` into the
  `postgres` service the same way, start them, and load the packaged-food lists again.
- `docker run -i` reads its input: in a script fed through `bash -s`, it swallows the rest of the
  script. Copy a script to the machine and run the file.

## Google's reviewers' sign-in (Stage 5 21c-i)

Play Console asks an app that signs in by a one-time code for "reusable login credentials that can bypass these
requirements". One address signs in with a code that never changes: `REVIEW_EMAIL` and `REVIEW_CODE` in `infra/api.env`,
set together (`apps/api/src/config.ts`; the rule is `reviewersCode` in `modules/auth/codes.ts`).

- **The address is the protection.** Every ordinary rule of a code still holds there, so a stranger who knows it can spend
  its day (five wrong tries end a code; three unused codes, then the robot check, then tomorrow) and keep Google's
  reviewers out. Make one nobody can guess, and a random code, on the laptop, into a file outside every folder:
  `node -e "const c=require('crypto');require('fs').writeFileSync(require('os').homedir()+'/.kwazo/review.txt','REVIEW_EMAIL=play-'+c.randomBytes(5).toString('hex')+'@getkwazo.com\nREVIEW_CODE='+String(c.randomInt(0,1e6)).padStart(6,'0')+'\n',{mode:0o600})"`
- Add those two lines to the server's `infra/api.env` (copied, never printed), then `$C up -d --force-recreate api`.
  Kd types the same two into Play Console, App content, Sign-in details. Nowhere else: not git, not a message.
- The address needs no inbox. Signing in emails it nothing; a deletion code sent to it goes nowhere, so a reviewer
  cannot delete the reviewers' account and lock the next one out for the 14 days of undo. It never opens the admin's
  account, even if the setting names its address.
- If the address is ever seen anywhere else, make a new pair and change both places.

## Apple's reviewers' sign-ins (Stage 5 41q)

Apple's reviewer signs in as three made-up people: Alex (KWAZO alone), Sam (a member of KWAZO Demo Gym) and Jordan (a former
member). `APPLE_REVIEW_SIGN_INS` in `infra/api.env` holds them, `address:six digits` with a comma between
(`apps/api/src/config.ts`; the rule is `reviewersCode` in `modules/auth/codes.ts`).

- Each code signs in its own address and, unlike Google's, deletes its account from Settings too: Apple asks that an account
  can be deleted in the app (5.1.1(v)) and its reviewer tries it. No code is emailed for either; after a deletion the undo email still goes to that
  address, which has no inbox.
- Online, only an address at getkwazo.com is taken, so a slip can never give a real person's address a fixed code; never the
  admin's account. The addresses are made as Google's is, `apple-<name>-<random>@getkwazo.com`, each with a random code, on
  the laptop in `~/.kwazo/apple-review.txt`; the line is copied into the server's `infra/api.env`, never printed, then
  `$C up -d --force-recreate api worker` (a running server keeps its old settings); given to Apple in the Notes alone.
- **After a reviewer deletes one,** it cannot sign in until it is put back (14 days at most), and nobody is told: the api's log says
  `auth.code.reviewers` with `purpose` `delete_account`. So **every day while the app is in review**, on the machine, in
  `/srv/kwazo/app`: `$C run --rm --no-deps -T -v /srv/kwazo/app/apps/api/tools:/app/apps/api/tools:ro api node --import tsx tools/reviewers-again.ts`
  (the image leaves `tools` out, so the folder is lent to it for the run; tried 2027-01-01). It brings back each deleted one with the membership
  the deletion ended, says what is wrong with one it cannot (its email changed, its account gone), prints no address and no code, and
  run again changes nothing. A class it had booked is booked again by hand.

## Phone notifications: Firebase

`FIREBASE_SERVICE_ACCOUNT_FILE=/run/kwazo-secrets/firebase.json` in `api.env`: the file is
`/srv/kwazo/secrets/firebase.json` on the machine (folder 700, file 600, owned by `ubuntu`, which is the
image's `node` user), mounted read-only into the worker alone (the api never reads it). Kd's laptop copy is
`infra/secrets/firebase.json`, ignored by git. The worker's log says `worker.push_off` when it is missing.

## iPhone notifications: Apple (41j-ii)

Apple's notification key is `/srv/kwazo/secrets/apns.p8` on the machine (file 600, owned by `ubuntu`), in the same
folder as Firebase's, so the worker alone reads it. Kd made it on 2026-12-16 at developer.apple.com (Keys, "KWAZO
notifications", Apple Push Notifications service, Sandbox & Production, team scoped); Apple downloads it once, so his
copies are `~/.kwazo/apns-<Key ID>.p8` on the laptop and his Google Drive. It goes on the machine with the first server
update that carries 41j-ii's code (the server and the app go out together, above):

```
scp -i ~/.ssh/kwazo_oracle ~/.kwazo/apns-<Key ID>.p8 ubuntu@13.237.195.91:/srv/kwazo/secrets/apns.p8
ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 'chmod 600 /srv/kwazo/secrets/apns.p8'
```

Then three lines in `api.env`, the IDs read from the key's file name and `~/.kwazo/app-store-connect.json`'s `teamId`
(an ID is not a secret, but is still copied, not typed): `APNS_KEY_FILE=/run/kwazo-secrets/apns.p8`,
`APNS_KEY_ID=<the key's ten characters>`, `APNS_TEAM_ID=<the team's ten characters>`. `APNS_TOPIC` stays unset: it is
`com.kwazo.app`. The worker's log says `worker.push_off_iphone` while any of the three is missing, and stops at boot if the
file is not Apple's P-256 key. To try the key against Apple from the laptop, with nobody's iPhone:
`corepack pnpm --filter api exec tsx tools/apple-push-check.ts` with the three set (Apple answering BadDeviceToken
means it took the key).

## Sign in with Apple (41k-i)

Apple's Sign in with Apple key goes in a folder of its own, `/srv/kwazo/secrets/apple-sign-in/apple-sign-in.p8` (file
600, owned by `ubuntu`), which both the api and the worker mount read-only at `/run/kwazo-sign-in`
(`infra/docker-compose.selfhost.yml`): the api asks Apple for each sign-in's token with it, the worker gives tokens back
when an account is deleted. Kd made it on 2026-12-16 (Keys, "KWAZO Sign in with Apple", Sign in with Apple, primary App ID
`com.kwazo.app`); his copies are `~/.kwazo/signin-<Key ID>.p8` and his Google Drive. It goes on the machine with the first
server update that carries 41k-i's code (41k-iv), before the api is started, since production refuses to start without it:

```
ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 'mkdir -p /srv/kwazo/secrets/apple-sign-in && chmod 700 /srv/kwazo/secrets/apple-sign-in'
scp -i ~/.ssh/kwazo_oracle ~/.kwazo/signin-<Key ID>.p8 ubuntu@13.237.195.91:/srv/kwazo/secrets/apple-sign-in/apple-sign-in.p8
ssh -i ~/.ssh/kwazo_oracle ubuntu@13.237.195.91 'chmod 600 /srv/kwazo/secrets/apple-sign-in/apple-sign-in.p8'
```

Then four lines in `api.env`: `APPLE_SIGN_IN_KEY_FILE=/run/kwazo-sign-in/apple-sign-in.p8`,
`APPLE_SIGN_IN_KEY_ID=<the key's ten characters, from its file name>`, `APPLE_SIGN_IN_TEAM_ID=<the team's, from
~/.kwazo/app-store-connect.json>`, and `APPLE_SIGN_IN_TOKENS_KEY=<32 random bytes, base64>`, made once
(`openssl rand -base64 32`): it locks Apple's tokens in the database, and under another one every token kept so far is
unreadable. **Keep a copy** beside Kd's other keys (`~/.kwazo` and his Google Drive), never in a chat, a log or git: a
server rebuilt from a backup needs the same one. If the worker logs `auth.apple.forget_unreadable`, the key is not the one
the tokens were locked with: they wait 40 days for it to be put back. `APPLE_SIGN_IN_CLIENT_ID` stays unset: it is `com.kwazo.app`. To try the
key from the laptop: `corepack pnpm --filter api exec tsx tools/apple-signin-check.ts` with the first three set. Apple reads
a code before the key, so only the first real Apple sign-in proves it; the api's log says `auth.apple.token_not_kept` with
`key_refused` if Apple refuses the key, and the person is signed in all the same. Apple answers yes to a forget whatever
the key (measured 2026-12-16), so the worker's forgets prove nothing about it. **Replacing the key:** make the new one,
put it on the machine with its ID, and revoke the old one at Apple only once `SELECT count(*) FROM sign_in_revokes` is 0:
a forget sent with a revoked key may be answered yes and done without Apple forgetting anything.

## Support mail

support@getkwazo.com is forwarded to Kd's Gmail by Cloudflare Email Routing (getkwazo.com, Email).
`SUPPORT_EMAIL` in `api.env` and `LEGAL_FACTS.supportEmail` name it.

## Paying in the app: RevenueCat (21e-i, 41l)

The first server update that carries paying (21e-i on Android, 41l on the iPhone; the server and the app go out together,
above) needs two lines in `api.env`, set together or the server refuses to start:
`REVENUECAT_SECRET_KEY=<RevenueCat's V1 secret key, sk_…>` (Kd's, `~/.kwazo/revenuecat-secret.txt`, copied, never printed)
and `REVENUECAT_WEBHOOK_SECRET=<the webhook's signing secret, below>`. Then `$C up -d --force-recreate api worker`.

RevenueCat → KWAZO → Integrations → Webhooks, one webhook for the whole project:

- URL `https://api.getkwazo.com/v1/webhooks/revenuecat`, signing on, its secret the line above.
- **Every app**: Google Play's and the App Store's. Where RevenueCat offers a choice of apps, both are ticked, and a webhook
  made before the App Store app was added is opened again once it is (41l's round one: a webhook that leaves out an app
  sends the server none of its cancellations, failed payments or refunds, and a yearly plan would stay paid until its
  end).
- **Both environments**, Production and Sandbox: Google's licence testers, TestFlight's testers and Apple's reviewers buy
  in the sandbox.
- **Transferring purchases** (Project settings → General) stays **Transfer to new App User ID**.
- A person is known there by their store id alone (`store_people.store_id` in the live database), never their KWAZO id: that is
  the customer to search for, to read a record or to give somebody KWAZO Pro.
- **Send test event**: the api's log says `webhook.revenuecat_dropped` with `type` `TEST`.

Proved after the first sandbox purchase on each phone, with nobody pressing Check again: turning auto-renew off in the
store's own subscriptions page reaches the server within a minute (the worker's log says `store_plan.cancel_scheduled`;
Settings says "Ends on …").
