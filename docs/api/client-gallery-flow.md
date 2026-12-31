# From shoot to downloaded photos

The main path through the backend, for anyone building a page on it. Every
address goes through the gateway: `http://localhost:8000/api/v1` + the path below.
The whole path is tested in
`services/common/tests/e2e-inprocess/02-shoot-to-gallery.e2e.test.ts`.

## Signing in (ADR-003)

| Call | Who | Answer |
|---|---|---|
| `POST /magic-links` `{ "email" }` | anyone | Always `202`, whether or not the address is known. At most 3 links a minute per address. |
| `GET /magic-links/:token` | anyone | `200` with `accessToken`, `expiresIn`, `role`, `shootId`, `shootIds` (their own), `guestShootIds` (shared with them) |

The emailed link opens the website at `/auth/magic-link/:token`; that page makes
the `GET` call. A link waits 7 days, works once, and signs the person in for 90
days with all their shoots. A refused link answers `401` with a `code`:

- `EXPIRED`, `USED`: offer to send a new one (`POST /magic-links`)
- `REPLACED`: a newer email exists, look for that one
- `INVALID`: unknown link

Send the session as `Authorization: Bearer <accessToken>` or as an `auth_token`
cookie. Images need the cookie, since an `<img>` cannot send a header.

### Signed-in devices

| Call | Who | Answer |
|---|---|---|
| `GET /sessions` | client, photographer | their own devices: `id`, `device`, `signedInAt`, `expiresAt`, `isCurrent` |
| `GET /sessions?email=…` | photographer | the devices of that person; a client always gets their own |
| `DELETE /sessions/:id` | client for their own, photographer for any | `204`; that device is signed out |

Signing out the current device is the same call, with the entry marked
`isCurrent`. The other services learn of it through `session.ended`, normally
within a second. While Kafka is down, they keep accepting the device until it is
back. `device` is the browser's user agent, so a website that opens the link from
its server must pass on the visitor's `User-Agent`.

## The gallery

| Call | Who |
|---|---|
| `POST /shoots` `{ title, clientEmail, photographerId, scheduledDate?, location? }` | photographer; invites the client |
| `POST /files` (multipart: `shootId`, optional repeated `tags`, then one or more `file` parts) | photographer |
| `PATCH /shoots/:id` `{ "status": "delivered" }` | photographer; opens the gallery and emails a fresh link |
| `GET /shoots/:id/gallery` | client, once delivered; photographer, always |
| `PUT` / `DELETE /shoots/:id/favourites/:photoId` | client or photographer |
| `GET /files/:photoId/download?resolution=thumb\|medium\|high` | client; without `resolution`, the original |
| `POST /files/archives` `{ shootId, type: "jpeg"\|"raw"\|"complete", fileIds? }` | Client or photographer. Queue the whole gallery or a selection in the supplied order. |
| `GET /files/archives/:id` | Poll for `pending`, `processing`, `completed` or `failed`. A failure includes `failureCode`. |
| `GET /files/archives/:id/download` | Download the ZIP. Returns `404 ARCHIVE_NOT_READY` until ready and `410 ARCHIVE_EXPIRED` after expiry, until cleanup. |

The same selection reuses the first ZIP and its order while queued, in progress or ready.

When the ZIP is ready, each requester gets an email with its size, expiry date and a button
linking to `${APP_BASE_URL}/galleries/<shootId>?zip=<archiveId>`. Both IDs are URL-encoded.
The gallery uses the `zip` query parameter to offer the download. The link contains no sign-in
token. Use the existing 90-day session or offer a new sign-in link if the session has expired.

Deleting a photo also deletes the finished ZIPs that hold it. One still being made starts again without it.

A ZIP expires seven days after completion by default. To resume, send `Range: bytes=<offset>-`
and the original `ETag` in `If-Range`. Append a `206` response or replace the partial file on `200`.
After failure or expiry, POST again for a new ZIP. For `NO_SPACE`, ask the studio to free disk space first.

Send all fields before the first file. A missing or late `shootId` or late
`tags` returns `400 SHOOT_ID_FIRST`. A form without files returns `400 INVALID_FILE`.

The gateway accepts up to 1 GiB per request, so a page sends a whole shoot in batches.

- `201` returns `{ success: true, data: FileModel[] }`, even for a single file.
- `207` returns `{ success: false, data: FileModel[], failed: [{ filename, code }] }`.
  Completed files stay saved. Retry only the failed files.
- `413` uses the same response with empty `data` when every file exceeds the
  1 GiB per-file limit (`FILE_TOO_LARGE`).

The gallery answers `{ data: { shoot, viewer, photos: [{ id, shootId, filename, width, height, isFavourite }] } }`,
in shooting order. `width` and `height` are those of the largest web version. `viewer` is
`photographer`, `client` or `guest`.

Until a shoot is delivered, its gallery and files answer the client as if they did
not exist. Sidecars and Photoshop files never reach clients.

A RAW photo gets web versions from its largest usable embedded JPEG if the long
side is at least 1000 pixels. Without one, the RAW stays out of the gallery.
RAW originals remain in `raw` and `complete` ZIPs.

When a shoot contains `DSC_1.NEF` and `dsc_1.JPG`, only the JPEG appears.
Any non-RAW photo with the same name before the last extension hides the RAW,
ignoring case. Deleting the JPEG reveals the RAW again if it has web versions.
Favourites and the delivery email count follow the same rule.

## Family and friends (scenario 3)

The client can share a gallery with guests, and so can the photographer.

| Call | Answer |
|---|---|
| `POST /invitations/guests` `{ shootId, email }` | `201` with `{ id, shootId, email, invitedAt }`, and emails the guest a link. Calling it again sends a fresh link. |
| `GET /invitations/guests?shootId=` | the guests of that shoot |
| `DELETE /invitations/guests/:id` | `204`. Access ends within moments, even on a device already signed in. |

Refusals carry a `code`: `ALREADY_CLIENT` (409), `TOO_MANY_GUESTS` (409, 50 per
shoot), `TOO_MANY_EMAILS` (429, 3 a minute per address), `SHOOT_NOT_FOUND` (404).

A guest signs in with the same kind of link as a client. They can open
`GET /shoots/:id/gallery`, without the client's favourites (`isFavourite` is
absent), and `GET /files/:photoId/download` with `resolution=thumb|medium|high`.
This includes web versions of RAW photos. Guests cannot get originals or ZIPs
or choose favourites. The same person can be the client of one shoot and a guest
of another.

## Correcting the client's address (studio)

`PATCH /shoots/:id` with a new `clientEmail` takes the shoot away from the
previous address: its invitation, unused links and signed-in devices that could
open it, and every guest. The new address is invited, or sent straight to the
photos when they are delivered. The previous client keeps their other shoots.
The other services learn of it through `shoot.client-changed`.

## Deleting a shoot (studio)

`DELETE /api/v1/shoots/{shootId}` cannot be undone. The gallery closes for
everyone within moments, even on devices already signed in. Each service learns
of it through `shoot.deleted` and deletes its own part:

| Service | What goes |
| --- | --- |
| shoot | the shoot, its gallery, favourites and guests |
| file | originals, web sizes and ZIPs, in the background and until the disk accepts |
| invitation | invitations and sign-in links, used or not |
| portfolio | the story made from it, and its photos in other stories |
| notification | its emails, with their addresses; those still waiting are not sent |

Each keeps the id of the deleted shoot and nothing else about it, so an event
that arrives late cannot bring anything back. The client's account and their
other shoots stay.

Its photos also leave the public site. A photo meant to stay there longer than
the shoot has to be uploaded for the site itself (see [the public site](public-site.md)).

## Language of the emails

`POST /shoots` and `PATCH /shoots/:id` take `language`: `fr` (when left out) or `en`.
Every email about a shoot, guests included, is written in its language. The
photographer's own sign-in email is in French. The texts are in
`services/notification-service/src/templates/emails.ts`.

## Emails that did not go out (studio)

Every email is saved before it is sent. When the provider is down, or our API key
is wrong, it is tried again after 1, 2, 4... minutes, at most an hour apart, for 24
hours. A refused address fails at once. For the photographer only:

| Call | Answer |
|---|---|
| `GET /emails?status=&shootId=` | the last 100, newest first: `{ data: [{ id, recipient, type, shootId, status, attempts, lastError, createdAt, nextAttemptAt, sentAt }] }` |
| `POST /emails/:id/retry` | tries for another 24 hours. `404 NOT_FOUND`, `409 NOT_FAILED`, or `409 LINK_EXPIRED`: the link inside no longer works, so invite the person again. |

`status` is `pending`, `sent`, `failed` or `simulated`. `sent` means the provider
accepted the email, not that it arrived. `simulated` means `RESEND_API_KEY` is not
set and nobody received it. The answer never contains the link or the text of an email.
