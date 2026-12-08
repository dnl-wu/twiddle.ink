# twiddle.ink

A 2v2 drawing game in the browser, hosted by Plue. It began as the home edition of Plue's show Sabotage, and the rules follow the show.

Each set has four roles:

- **Setter** (attacking pair): picks one of three words. Never types one.
- **Artist** (defending pair): draws it in 45 seconds with a fixed amount of ink. Has an eraser (free), undo and clear; bolder widths cost more ink. No letters or numbers (on trust).
- **Saboteur** (attacking pair): adds lines for 20 seconds. They use the same pens (12 quick colours, a colour wheel, 3 widths), have a fixed amount of ink, and cannot erase.
- **Guesser** (defending pair): never sees the original. Gets one guess.

A correct guess wins the set: 3 points to the defending pair. A wrong one scores nothing, and Plue asks: “Don’t you know what a bone looks like?”

There are four sets, so everyone plays every role once. A tie goes to extra sets, played in pairs, up to eight sets in all.

## Run it

```sh
npm install
npm start            # http://localhost:3000
npm run dev          # restarts on change
npm test             # rules, visibility, ink, scoring, guess matching
```

Open four tabs or devices. One player creates a room and shares the link (`/r/CODE`).

| Env var | Default | Use |
|---|---|---|
| `PORT` | 3000 | HTTP and WebSocket port |
| `SABOTAGE_TIME_SCALE` | 1 | Multiplies every timer. For example, 0.2 for fast local testing. |

**Deploying.** It is one Node process holding rooms in memory. It needs a host that keeps WebSockets open, such as Fly.io, Render or Railway. A static host won't work. `/healthz` reports how many rooms are open.

## How it is built

- **`server.js`**: the static server, the WebSocket at `/ws`, and room codes.
- **`game.js`**: the `Room` class is the referee.
  - It owns the timers, the rotation and the scoring.
  - It decides who sees what. The guesser gets no strokes or word until the guess phase, and then gets the strokes without the author.
  - It enforces the saboteur's ink limit by cutting points off.
  - It handles reconnects: each tab keeps a secret id in sessionStorage.
- **`match.js`**: guess matching. It drops filler words ("my guess is"), handles plurals and aliases, and allows one typo on words of five letters or more.
- **`words.js`**: about 190 nouns that are easy to draw.
- **`public/`**: the client, with no build step.
  - `app.js`: the views.
  - `board.js`: the canvas, the pen and the reveal replay.
  - `wheel.js` and `colour.js`: the colour wheel, and the colour check shared with the server. Any colour is allowed, red included: the reveal fades the artist's lines and makes the sabotage glow red, so a red pen can't pass for sabotage.
  - `card.js`: the share image.
  - `avatar.js`: player faces (8 colours × 8 eyes × 8 mouths), the twiddle.ink logo, Plue's pixel TV and the "!" icon.
  - `sfx.js`: WebAudio sounds.

## Look

The brand is twiddle.ink: a black T with legs and white spiral eyes, with no background, on a white menu bar (`logo()` in `avatar.js`), and the wordmark in the system font. The favicon (`icon.svg`) keeps a paper tile so it shows in dark tab bars.

The game screen is one flat stage:
- a phase tracker (Pick, Draw, Sabotage, Guess, Reveal);
- the word, large, as the challenge;
- a charcoal board, as big as the screen allows, with the drawer's dock beside it (below on phones);
- the dock holds the ink meter, colours, the wheel, brushes with previews, fixes and "Lock in";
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
