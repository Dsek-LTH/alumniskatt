# Alumniskatt

Live leaderboards for Zettle sales. A board tracks the products you pick in the hub at
`/hub` (see below) and ranks their variants or the products themselves, e.g. which
committee an *alumniskatt* went to, or which cocktail sold the most. The bartender can
write the buyer's name as the row comment, and the board shows who bought the most.
The screens show whichever board is picked in the hub.

A Bun server fetches the evening's sales from Zettle every minute, and at once when
Zettle's webhook reports a purchase. It sums them in memory and serves a React page meant
for the Asta screens, pushing every change to them as it happens. Sales are never stored;
Zettle is the source of truth, so a restart just refetches. The only thing on disk is the
hub's boards, in `data/boards.json`.

## Setup

```bash
bun install
cp .env.example .env   # fill in the Zettle credentials and EVENT_START
```

## Running

| Command | What it does |
|---|---|
| `bun run demo` | Fake data, no Zettle needed. Control panel at http://localhost:5173/dev |
| `bun run dev` | Real Zettle data with hot reload at http://localhost:5173 |
| `bun run build && bun run start` | Production on http://localhost:3000 |
| `docker compose up -d --build` | Production in Docker |
| `bun test` / `bun run typecheck` | Tests and type checks |
| `bun run inspect` | Prints recent Zettle purchases, to check comments and variants |
| `bun run webhook list` | Lists the Zettle webhooks (see below) |

## Live updates

Without a webhook a donation shows up on the next poll, up to a minute later. With one,
Zettle tells the server about each purchase and the board updates within seconds:

1. With the server running at its public address, subscribe from your machine:
   `bun run webhook subscribe https://alumniskatt.dsek.se/api/zettle/webhook <your email>`
   (Zettle emails that address if deliveries fail)
2. Set the printed `ZETTLE_WEBHOOK_SIGNING_KEY` on the server and restart it.

`bun run webhook list` and `bun run webhook delete <uuid>` manage the subscription.
The poll keeps running, so a missed webhook only delays a donation until the next one.

## The hub

`/hub` is where boards are set up. There is no login, so anyone who can reach the server
can change them. The preview on the right shows every change as you type, before it is
saved: on tonight's sales, the last 30 days', or sales you simulate there (they never reach Zettle). Each board has:

- a title, a theme and its own wording on the screens
- the Zettle products whose sales count, or **all products**: then everything sold
  counts, and the board lists only what has sold, not the whole library
- whether the board ranks their **variants** (e.g. one committee per variant) or the
  **products** themselves (e.g. one per cocktail)
- prefixes to remove from the names, so "s0 - Drink - Mojito" shows as "Mojito"
- whether it ranks by **kronor** or by **items sold** (two drinks in one purchase count
  2), and whether it shows kronor, items sold or both
- an address, `/b/<board>`, which can be changed later; the old one then stops working

Every board has a donor board too: the top list of who bought the most, by the name the
bartender writes as the row comment. Names stay optional: purchases without one count,
but not on the donor board. `/committees` shows a board without it.

Each row shows its product's picture from Zettle. Zettle has no pictures for variants, so
rows that are variants, and products without a picture, get a badge with their initials.

*Visa på skärmarna* makes a board the one on `/`, and every screen switches within a few
seconds. `/b/<board>` (and `/b/<board>/rotate` etc.) shows a board without making it
active, e.g. two boards on two screens the same evening.

The first start creates an empty `data/boards.json`, and `/` says to set up a board in
the hub; the first board made goes on the screens. In Docker the boards live on a
volume at `/app/data` (compose sets one up); on OKD, mount a PVC there, or the boards
are gone on every new pod. The hub warns when it can't save.

## Views

- `/` shows both boards, `/committees` and `/donors` show one each.
- `/rotate` switches between the two boards every 20 seconds, for screens too small
  for both. `?interval=30` changes how often.
- `/demo`, `/demo/committees`, `/demo/donors` and `/demo/rotate` show the same views on
  fake committees with the active board's texts, with a donation every few seconds, for checking how the board looks on the
  real screens. It starts over once the board is full, and the footer says "Demo" instead of "Live".
- Every view is dark in the evening (18–06) and light otherwise. `?theme=dark` or
  `?theme=light` fixes the theme.
- `?from=2026-11-14&to=2026-11-15` shows sales in that date range (both days included,
  Swedish time) instead of the configured event window. Without `?to` it runs until now,
  and `?from=2026-11-14&to=2026-11-14` is that one day. Full date-times such as
  `2026-11-14T18:00` work too. The footer shows the range instead of "Live". The server
  syncs a range only while someone is looking at it.

Each new donation is shown in a banner across the screen for a few seconds, and the
latest ones scroll by in the *Senaste* band above the footer.

In Asta, add a `WEBSITE` item pointing at e.g. `http://<server>:3000/`.

## Layout

- `server/` – Bun server: Zettle client, poller, in-memory store, API and demo server (`demo.ts`)
- `server/boards.ts`, `server/hub.ts` – the boards file and the hub's API; `server/feeds.ts`
  runs a store and poller per board and date range in use
- `server/presets.ts` – the default texts, and what a new board starts as
- `web/src/hub/` – the hub page
- `web/src/themes/` – board themes. Each is a React component with its own markup and CSS
  (D-sek's neobrutalism, and *Jul*: a modern Nordic Christmas with Santa's list, an
  advent calendar and snow); `index.ts` says how to add one. Rows on a board grouped by
  product show the product's picture from Zettle when it has one
- `server/types.ts` – the API types, shared with the web app
- `web/` – the leaderboard page (Vite, React, Motion)
