# Sitemap

Each page has a tag (`#fe-<page>`) to use in tickets, commits and conversations.
Addresses are written without their language prefix: see [Language](#language).

## Public site

For everyone. Menu: Portfolio, Services, About, Contact, with Client area set apart.

| Page | Address | Tag | Notes |
|---|---|---|---|
| Home | `/` | `#fe-home` | |
| Portfolio | `/portfolio` | `#fe-portfolio` | |
| A category | `/portfolio/[category]` | `#fe-portfolio-category` | Weddings and portraits first, the others once there are enough images |
| A story | `/portfolio/[category]/[slug]` | `#fe-story` | One shoot told in 20 to 50 images, with the client's consent |
| Services | `/services` | `#fe-services` | Two entry points: For you, For your business |
| A service | `/services/[slug]` | `#fe-service` | One page template for every service |
| About | `/about` | `#fe-about` | |
| Contact | `/contact` | `#fe-contact` | |
| Legal notice and privacy | `/legal` | `#fe-legal` | In the footer |

Services:

- **For you:** weddings, portraits, parties, aftermovies
- **For your business:** commercial, events, team building, fashion, workshops, retouching, video editing

## Client area

For clients and their guests. Access is by magic link, without a password.

| Page | Address | Tag | Notes |
|---|---|---|---|
| Request a link | `/login` | `#fe-login` | |
| Arrival from the link | `/auth/magic-link/[token]` | `#fe-magic-link` | Including expired, already used and invalid links |
| My galleries | `/galleries` | `#fe-galleries` | Skipped when there is only one |
| A gallery | `/galleries/[id]` | `#fe-gallery` | Downloads, raw files included |
| A photo | `/galleries/[id]/[photo]` | `#fe-photo` | |
| Invite someone | `/galleries/[id]/guests` | `#fe-guests` | After v1 |

## Studio

For the photographer.

| Page | Address | Tag | Notes |
|---|---|---|---|
| Dashboard | `/dashboard` | `#fe-dashboard` | |
| Shoots | `/shoots` | `#fe-shoots` | |
| New shoot | `/shoots/new` | `#fe-shoot-new` | |
| A shoot | `/shoots/[id]` | `#fe-shoot` | Three tabs: images, client access, activity |
| Clients | `/clients` | `#fe-clients` | After v1 |
| Public portfolio | `/portfolio-editor` | `#fe-portfolio-editor` | After v1. Choose what the site shows |
| Messages | `/messages` | `#fe-messages` | Technical tool, to take out of the menu |

## Labo

At `labo.tempsdarret.studio`, linked from the footer of the public site.

Labo is the platform: the backbone that every tempsdarret.studio site relies on, offering B2B and
B2B2C services and authentication. Its own pages come after v1.

| Page | Address | Tag | Notes |
|---|---|---|---|
| Labo home | `/` | `#fe-labo-home` | |
| How it works | `/how-it-works` | `#fe-labo-how` | From upload to the gallery their client opens |
| Pricing | `/pricing` | `#fe-labo-pricing` | |
| Sign up | `/signup` | `#fe-labo-signup` | |
| Log in | `/login` | `#fe-labo-login` | By e-mail link, like the client area |
| Settings | `/settings` | `#fe-labo-settings` | Their name and logo, shown to their clients |
| Subscription | `/settings/billing` | `#fe-labo-billing` | |

Photographers on Labo get the same pages as Studio and Client area above. They see only their own
shoots and clients, and their galleries carry their own name.

## Language

The address decides the language. Every page exists under `/fr` and `/en`, for example
`/fr/portfolio` and `/en/portfolio`.

1. **The address.** A shared link always opens in its own language.
2. **The FR/EN switch** swaps `/fr` and `/en` on the same page. The choice is remembered.
3. **The browser.** When the address has no language, as on a first visit to the home page, the
   site uses the remembered choice, then the browser language, then French.

Details are in [`frontend/DESIGN.md`](frontend/DESIGN.md), section 8.

## Changes from the July 2025 version

| Before | Now |
|---|---|
| `/private/events`, `/private/video-aftermovie` | Services, under For you |
| `/professional-services/*` | `/services/[slug]` |
| `/portfolio{projectid}` | `/galleries/[id]`, to keep private and public apart |
