# The public site

What a page of the public site can ask, without signing in. Every address goes
through the gateway: `http://localhost:8000/api/v1` + the path below.

## Stories

| Call | Answer |
|---|---|
| `GET /stories` | every published story, in the order to show them |
| `GET /stories/:category/:slug` | one story with all its photos, or `404` |
| `GET /files/:id/public?resolution=` | a photo of a published story: `high` (default), `medium` or `thumb` |

A story: `category`, `slug`, `fr` and `en` (each `title`, `description?`),
`cover`, `photoCount`, and `photos` when asked for alone. A photo: `id`, `width`,
`height`, `caption?`. The width and height are those of the `high` size, so the
page can keep its place while it loads. Without an English text, `en` holds the
French one.

Nobody but the photographer can get an original, or a photo that is not in a
published story. Browsers may keep a photo for an hour after it was withdrawn.

## Contact

`POST /contact` `{ name, email, message, website? }` answers `202`. The message
is emailed to `CONTACT_EMAIL`, or to the first of `STUDIO_EMAILS`, and replying
to it writes to the visitor. It is kept and tried again if the provider is down.

- Add a `website` field that visitors do not see. When it is filled in, the
  message is dropped without saying so.
- At most 5 messages a minute and 20 an hour from one address. Call it from the
  browser: from the website's server, all visitors would share that limit.

## Choosing what is shown (studio)

A category is a portfolio and a story is a gallery in it. There is no page for
this yet.

1. `POST /portfolios` `{ photographerId, title, urlSlug: "weddings", visibility: "public" }`.
   `unlisted` leaves its stories out of the list but keeps their address
   working; `private` hides everything.
2. Photos from a shoot are already there. Others are uploaded with
   `POST /files` and `shootId: "website"`.
3. `POST /galleries` `{ portfolioId, type: "portfolio_showcase", title, description?, en?, slug?, shootId? }`.
   Give `shootId` when the story is about one shoot: it is then deleted with it.
4. `PUT /galleries/:id/photos` `{ photos: [{ fileId, caption?, isCover? }] }`:
   the whole list, in order. Without a cover, the first photo is used.
5. `PATCH /galleries/:id` `{ isPublished: true }`. `false` takes it down.
