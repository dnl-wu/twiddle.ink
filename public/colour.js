// Pen colours, shared by the server and the client. The client offers a fixed
// palette (board.js); the server accepts any hex and turns anything else into
// the default. Red is allowed: the reveal marks sabotage by fading the artist's
// lines and making the sabotage glow, not by colour alone (see board.js).

export const DEFAULT = '#f7f3ec';
const HEX = /^#[0-9a-f]{6}$/;

/** A pen colour: a lowercase hex, or the default for anything else. */
export function safeColour(c) {
  if (typeof c !== 'string' || !HEX.test(c.toLowerCase())) return DEFAULT;
  return c.toLowerCase();
}
