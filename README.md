# twiddle.ink

A 2v2 drawing game in the browser, hosted by Plue. It began as the home edition of Plue's show Sabotage, and the rules follow the show.

Each set has four roles:

- **Setter** (attacking pair): picks one of three words. Never types one.
- **Artist** (defending pair): draws it in 45 seconds with a fixed amount of ink. Has an eraser (free), undo and clear; bolder widths cost more ink. No letters or numbers (on trust).
- **Saboteur** (attacking pair): adds lines for 41 seconds. They use the same pens (14 colours, 3 widths), have a fixed amount of ink, and cannot erase.
- **Guesser** (defending pair): never sees the original. Gets one guess.

A correct guess wins the set: 3 points to the defending pair. A wrong one scores nothing, and Plue asks: “Don’t you know what a bone looks like?”

There are four sets, so everyone plays every role once. A tie goes to extra sets, played in pairs, up to eight sets in all.

## Run it

```sh
npm install
npm start            # builds the CSS, then http://localhost:3000
npm run dev          # restarts on change
npm run build:watch  # rebuilds the CSS as you edit styles/ or public/*.js
npm test             # rules, visibility, ink, scoring, guess matching
```

Open four devices or browsers. One player creates a room and shares the link (`/r/CODE`). To play all four seats from one browser, add `?player=2`, `?player=3` and `?player=4` to the link in the other tabs: each number is its own player.

| Env var | Default | Use |
|---|---|---|
| `PORT` | 3000 | HTTP and WebSocket port |
| `SABOTAGE_TIME_SCALE` | 1 | Multiplies every timer. For example, 0.2 for fast local testing. |

## Deploy on Cloudflare (free)

`worker.js` runs the game on Cloudflare Workers. Each room is its own Durable Object, running the same referee (`game.js`) as the Node server. The Workers Free plan covers a few hundred games a day.

```sh
npx wrangler login     # once: opens the browser to sign in to Cloudflare
npm run deploy         # → https://twiddle-ink.<your-subdomain>.workers.dev
npm run cf:dev         # the Cloudflare version locally, on http://localhost:8787
```

`npm run deploy` and `cf:dev` build the CSS first (`[build]` in `wrangler.toml`).

Deploying drops any games in progress, because rooms live in memory. A room closes itself 10 minutes after everyone has left, or after 30 minutes with no messages, so a forgotten tab doesn't keep it running.

**Elsewhere.** `server.js` is the same game as one plain Node process (`npm start`), for any host that keeps WebSockets open, such as Render or Fly.io. A static host won't work. `/healthz` reports how many rooms are open.

## How it is built

- **`server.js`**: the Node server: the static files, the WebSocket at `/ws`, and room codes.
- **`worker.js`** and **`wrangler.toml`**: the same for Cloudflare Workers, with one Durable Object per room.
- **`game.js`**: the `Room` class is the referee.
  - It owns the timers, the rotation and the scoring.
  - It decides who sees what. The guesser gets no strokes or word until the guess phase, and then gets the strokes without the author.
  - It enforces the saboteur's ink limit by cutting points off.
  - It handles reconnects: each browser keeps a secret player id in localStorage, so opening the room link again (a new tab, a reopened tab) takes back the same seat. The newest tab plays; the older one shows "You're in another tab" with a button to play there instead.
- **`match.js`**: guess matching. It drops filler words ("my guess is"), handles plurals and aliases, and allows one typo on words of five letters or more.
- **`words.js`**: about 150 abstract words (feelings, qualities, ideas and states: trust, a lie, nostalgia, the future) that can be drawn, and twisted, many ways.
- **`styles/`**: the CSS source, built by Tailwind v4 into `public/styles.css` (`npm run build`; the output isn't committed).
  - `app.css`: the entry: the theme (colours, fonts) and the layer order.
  - `legacy.css`: the hand-written styles from before Tailwind, in a layer below the utilities, so a Tailwind class always wins. Screens move to Tailwind one at a time; the home page has.
  - `set.css`: the home page's set pieces too fiddly for utilities (the TV, paper, tiles, the LED sign), and the `phone`, `short` and `tiny` screen variants.
- **`public/`**: the client. Plain ES modules; the only build step is the CSS.
  - `app.js`: the views. The home page is written in Tailwind classes.
  - `board.js`: the canvas, the 14-colour palette, the pen (with light smoothing) and the reveal replay.
  - `colour.js`: the colour check shared with the server. Any colour is allowed, red included: the reveal fades the artist's lines and makes the sabotage glow red, so a red pen can't pass for sabotage.
  - `card.js`: the share image.
  - `fx.js`: blood splatter, drips, speed lines and the LED dot-matrix sign (`ledText`).
  - `avatar.js`: player faces (8 colours × 8 eyes × 8 mouths), the twiddle.ink logo, Plue's pixel TV and the "!" icon.
  - `sfx.js`: WebAudio sounds.

## Look

The home page is the show's set, in the show's colours (black, bone, blood). The title is an LED dot-matrix sign, TWIDDLE in white and .INK in red, "WITH PLUE" under it, with blood running off it. Below it: a contestant's index card (face and name) tucked against a CRT TV, where you create or join (four letter tiles for the code). Then three taped cue cards tell the game, and a sticky note with a winking smiley gives Rule 4. It fits one screen, down to a 375×667 phone.

The brand is twiddle.ink: a black T with legs and white spiral eyes, with no background, on a white menu bar (`logo()` in `avatar.js`), and the wordmark in the system font. The favicon (`icon.svg`) keeps a paper tile so it shows in dark tab bars.

The game screen is one flat stage:
- a phase tracker (Pick, Draw, Sabotage, Guess, Reveal);
- the word, large, as the challenge;
- a charcoal board, as big as the screen allows, with the drawer's dock beside it (below on phones);
- the dock holds the ink meter, the 14 colours, brushes with previews, fixes and "Lock in";
- role cards: a full one at the start of each set, a short one at each turn.

Red is kept for critical moments: low ink, the last five seconds, time's up, and the reveal.

The show's edge comes from horror manhwa: the Squada One display face in capitals, manga speed lines, blood splatter and white rules, with the threat in each line in red. It appears on the role and turn cards, time's up, the word, the timer and the reveal. It never appears on the board while someone is drawing. The splatter and lines are drawn in code (`fx.js`).

The rest of the look is dark macOS, with the horror kept as a signature:

- **System layer (most of the interface).** Glass windows, simple vector face avatars, the system font, sentence case, a menu bar, notifications, an iMessage-style bubble for Plue, and tapback reactions.
- **Signature layer.**
  - Only the red traffic light is ever lit.
  - Only the window of missed words bleeds red.
  - Pixel art appears only as accents: Plue's TV app icon, the "!" alert icon, and small rotated stickers (NEW!, NOPE!, GG!).

Pixel lettering is never used for body text.
