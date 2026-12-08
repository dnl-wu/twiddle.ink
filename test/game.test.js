import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room, SAB_INK, ART_INK, COST, WIN_POINTS, inkLength } from '../game.js';
import { safeColour } from '../public/colour.js';

function setup() {
  const inbox = new Map();
  let clock = 1_000_000;
  const room = new Room('TEST', {
    send: (pid, m) => (inbox.get(pid) ?? inbox.set(pid, []).get(pid)).push(m),
    timeScale: 1000, // timers never fire during a test; we drive the phases
    rng: () => 0.1,
    now: () => clock,
  });
  for (const [pid, name] of [['pa0', 'Ana'], ['pb0', 'Ben'], ['pa1', 'Cai'], ['pb1', 'Dee']]) room.join(pid, name, 0);
  const last = (pid) => inbox.get(pid).filter((m) => m.t === 'state').at(-1);
  const pidOf = (id) => room.players.find((p) => p.id === id).pid;
  return { room, inbox, last, pidOf, tick: (ms) => (clock += ms) };
}

test('teams fill alternately and the host can start with 2v2', () => {
  const { room, last } = setup();
  assert.deepEqual(room.players.map((p) => p.team), ['A', 'B', 'A', 'B']);
  room.handle('pb0', { t: 'start' }); // not host
  assert.equal(room.phase, 'lobby');
  room.handle('pa0', { t: 'start' });
  assert.equal(room.phase, 'pick');
  assert.equal(last('pa0').set.role, 'artist');
  room.close();
});

test('every player plays every role once over four sets', () => {
  const { room, pidOf } = setup();
  room.handle('pa0', { t: 'start' });
  const seen = new Map(room.players.map((p) => [p.id, new Set()]));
  for (let i = 0; i < 4; i++) {
    const s = room.current;
    for (const [role, id] of Object.entries(s.roles)) seen.get(id).add(role);
    assert.notEqual(room.byId(s.roles.artist).team, room.byId(s.roles.saboteur).team);
    assert.equal(room.byId(s.roles.artist).team, room.byId(s.roles.guesser).team);
    room.handle(pidOf(s.roles.setter), { t: 'pick', i: 0 });
    room.handle(pidOf(s.roles.artist), { t: 'done' });
    room.handle(pidOf(s.roles.saboteur), { t: 'done' });
    room.handle(pidOf(s.roles.guesser), { t: 'guess', text: i % 2 ? s.word.w : 'nope' });
    room.handle('pa0', { t: 'next' });
  }
  for (const roles of seen.values()) assert.equal(roles.size, 4);
  room.close();
});

test('the guesser never sees the word or the ink before the guess', () => {
  const { room, inbox, last, pidOf } = setup();
  room.handle('pa0', { t: 'start' });
  const s = room.current;
  const g = pidOf(s.roles.guesser);
  assert.equal(last(g).set.options, null);
  room.handle(pidOf(s.roles.setter), { t: 'pick', i: 1 });
  assert.equal(last(g).set.word, null);
  assert.ok(last(pidOf(s.roles.artist)).set.word);
  room.handle(pidOf(s.roles.artist), { t: 'ink', sid: 's1', pts: [100, 100, 500, 100] });
  room.handle(pidOf(s.roles.artist), { t: 'done' });
  room.handle(pidOf(s.roles.saboteur), { t: 'ink', sid: 's1', pts: [100, 200, 200, 200] });
  assert.ok(!inbox.get(g).some((m) => m.t === 'ink'), 'no live ink to the guesser');
  assert.deepEqual(last(g).set.strokes, []);
  room.handle(pidOf(s.roles.saboteur), { t: 'done' });
  const view = last(g).set;
  assert.equal(view.strokes.length, 2);
  assert.ok(view.strokes.every((x) => x.by === undefined), 'whose lines are whose stays hidden');
  assert.equal(view.word, null);
  room.handle(g, { t: 'guess', text: 'boat' });
  assert.equal(last(g).set.word, s.word.w);
  assert.ok(last(g).set.strokes.some((x) => x.by === 'saboteur'));
  room.close();
});

test('the ink meter cuts the saboteur off', () => {
  const { room, pidOf } = setup();
  room.handle('pa0', { t: 'start' });
  const s = room.current;
  room.handle(pidOf(s.roles.setter), { t: 'pick', i: 0 });
  room.handle(pidOf(s.roles.artist), { t: 'done' });
  const sab = pidOf(s.roles.saboteur);
  // Zig-zag across the board many times: far more than the budget.
  for (let k = 0; k < 10; k++) room.handle(sab, { t: 'ink', sid: `z${k}`, pts: [0, k * 100, 1000, k * 100 + 50] });
  const used = s.strokes.filter((x) => x.by === 'saboteur').reduce((a, x) => a + inkLength(x.pts), 0);
  assert.ok(Math.abs(used - SAB_INK) < 0.01, `used ${used}`);
  assert.ok(Math.abs(s.sabInk - SAB_INK) < 0.001);
  const before = s.strokes.length;
  room.handle(sab, { t: 'ink', sid: 'more', pts: [10, 10, 20, 20] });
  assert.equal(s.strokes.length, before, 'no ink left, nothing added');
  room.close();
});

test('the artist has a meter too, and undo gives the ink back', () => {
  const { room, pidOf } = setup();
  room.handle('pa0', { t: 'start' });
  const s = room.current;
  room.handle(pidOf(s.roles.setter), { t: 'pick', i: 0 });
  const art = pidOf(s.roles.artist);
  const artistInk = () => s.strokes.filter((x) => x.by === 'artist').reduce((a, x) => a + inkLength(x.pts), 0);
  for (let k = 0; k < 10; k++) room.handle(art, { t: 'ink', sid: `a${k}`, pts: [0, k * 100, 1000, k * 100 + 50] });
  assert.ok(Math.abs(artistInk() - ART_INK) < 0.01, `used ${artistInk()}`);
  const before = s.strokes.length;
  room.handle(art, { t: 'ink', sid: 'more', pts: [10, 10, 20, 20] });
  assert.equal(s.strokes.length, before, 'no ink left, nothing added');
  const last = inkLength(s.strokes.at(-1).pts);
  room.handle(art, { t: 'undo' });
  assert.ok(Math.abs(s.artInk - (ART_INK - last)) < 0.01, 'undo refunds the last line');
  room.handle(art, { t: 'ink', sid: 'again', pts: [10, 10, 400, 10] });
  assert.equal(s.strokes.length, before, 'the refunded ink can be used again');
  room.close();
});

test('pens: shared colours and widths, bold costs more, only the artist erases, clear refunds', () => {
  const { room, pidOf } = setup();
  room.handle('pa0', { t: 'start' });
  const s = room.current;
  room.handle(pidOf(s.roles.setter), { t: 'pick', i: 0 });
  const art = pidOf(s.roles.artist);
  room.handle(art, { t: 'ink', sid: 'b', pts: [0, 0, 1000, 0], c: '#4C8DFF', w: 2 });
  assert.equal(s.strokes[0].c, '#4c8dff', 'any colour from the wheel');
  assert.ok(Math.abs(s.artInk - COST[2]) < 0.001, 'a bold line costs more');
  room.handle(art, { t: 'ink', sid: 'x', pts: [0, 10, 1000, 10], c: 'javascript:alert(1)', w: 9 });
  const bad = s.strokes.find((x) => x.key.endsWith('.x'));
  assert.deepEqual([bad.c, bad.w], ['#f7f3ec', 0], 'bad pens fall back to the default');
  const before = s.artInk;
  room.handle(art, { t: 'ink', sid: 'e', pts: [0, 0, 1000, 1000], e: true });
  assert.equal(s.artInk, before, 'the eraser is free');
  room.handle(art, { t: 'clear' });
  assert.equal(s.strokes.length, 0);
  assert.equal(s.artInk, 0, 'clear gives all the ink back');
  room.handle(art, { t: 'ink', sid: 'a', pts: [0, 500, 300, 500] });
  room.handle(art, { t: 'done' });
  const sab = pidOf(s.roles.saboteur);
  room.handle(sab, { t: 'ink', sid: 's', pts: [0, 0, 100, 100], c: '#ff9f0a', w: 1, e: true });
  const line = s.strokes.find((x) => x.by === 'saboteur');
  assert.equal(line.e, false, 'the saboteur cannot erase');
  assert.deepEqual([line.c, line.w], ['#ff9f0a', 1], 'the saboteur has the same pens');
  room.handle(sab, { t: 'clear' });
  assert.equal(s.strokes.length, 2, 'the saboteur cannot clear');
  room.close();
});

test('only the right player can draw, and nothing can be erased', () => {
  const { room, pidOf } = setup();
  room.handle('pa0', { t: 'start' });
  const s = room.current;
  room.handle(pidOf(s.roles.setter), { t: 'pick', i: 0 });
  room.handle(pidOf(s.roles.saboteur), { t: 'ink', sid: 'x', pts: [1, 1, 9, 9] });
  room.handle(pidOf(s.roles.guesser), { t: 'ink', sid: 'x', pts: [1, 1, 9, 9] });
  assert.equal(s.strokes.length, 0);
  room.handle(pidOf(s.roles.artist), { t: 'ink', sid: 'a', pts: [1, 1, 9, 9] });
  room.handle(pidOf(s.roles.artist), { t: 'done' });
  room.handle(pidOf(s.roles.saboteur), { t: 'undo' });
  assert.equal(s.strokes.length, 1, 'the saboteur cannot undo the artist');
  room.close();
});

test('scoring, removal and tie-breaks', () => {
  const { room, pidOf } = setup();
  room.handle('pa0', { t: 'start' });
  const play = (right) => {
    const s = room.current;
    room.handle(pidOf(s.roles.setter), { t: 'pick', i: 0 });
    room.handle(pidOf(s.roles.artist), { t: 'done' });
    room.handle(pidOf(s.roles.saboteur), { t: 'done' });
    room.handle(pidOf(s.roles.guesser), { t: 'guess', text: right ? s.word.w : 'zzz' });
    room.handle('pa0', { t: 'next' });
  };
  play(true); // A +3
  play(true); // B +3
  play(false); // A miss: removed
  play(false); // B miss
  assert.equal(WIN_POINTS, 3);
  assert.deepEqual(room.scores, { A: 3, B: 3 }, 'each win is worth 3 points');
  assert.equal(room.removed.length, 2);
  assert.equal(room.phase, 'pick', 'tied after four sets: a tie-break pair starts');
  play(true);
  assert.equal(room.phase, 'pick', 'the pair is always finished');
  play(false);
  assert.equal(room.phase, 'end');
  assert.deepEqual(room.scores, { A: 6, B: 3 });
  room.close();
});

test('a player who reconnects gets their seat back', () => {
  const { room, last } = setup();
  room.handle('pa0', { t: 'start' });
  room.disconnect('pb1');
  assert.equal(room.byPid('pb1').connected, false);
  const r = room.join('pb1', 'Dee');
  assert.ok(r.player);
  assert.equal(last('pb1').phase, 'pick');
  assert.equal(room.join('stranger', 'X').error, 'full');
  room.close();
});

test('pen colours: any hex passes, red included; anything else becomes the default', () => {
  assert.equal(safeColour('#30d158'), '#30d158');
  assert.equal(safeColour('#ff0000'), '#ff0000', 'red is allowed');
  assert.equal(safeColour('#FF3B30'), '#ff3b30', 'hex is lowercased');
  assert.equal(safeColour('#ff00'), '#f7f3ec');
  assert.equal(safeColour('red'), '#f7f3ec');
  assert.equal(safeColour(7), '#f7f3ec');
});
