import { Board, drawStrokes, strokeInk, BOARD, PALETTE } from './board.js';
import { avatar, appIcon, bang, logo, wordmark, COLORS, EYES, MOUTHS, LOOKS, decodeLook, encodeLook } from './avatar.js';
import { sfx, isMuted, setMuted } from './sfx.js';
import { shareCard } from './card.js';
import { splatter, speedLines, edgeLine, drips, ledText } from './fx.js';

// ---------- identity ----------

const store = {
  get(k, d = null) {
    try {
      return localStorage.getItem(k) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

// One player per browser, so opening the room link again (a new tab, a reopened
// tab, a restart) takes your seat back instead of making a stranger. The newest
// tab plays; older ones step aside. To test four players in one browser, add
// ?player=2 (3, 4) to the link: each number is its own player.
const SEAT_N = (new URLSearchParams(location.search).get('player') || '').replace(/[^0-9]/g, '').slice(0, 2);
const SEAT = SEAT_N ? `.${SEAT_N}` : ''; // suffix for this seat's saved id, name and face

function browserPid() {
  const k = `sab.pid${SEAT}`;
  let pid = store.get(k);
  if (!pid || pid.length < 8) {
    pid = crypto.randomUUID();
    store.set(k, pid);
  }
  return pid;
}

const PID = browserPid();
const QS = SEAT_N ? `?player=${SEAT_N}` : '';
let myName = store.get(`sab.name${SEAT}`, '');
let myLook = Number(store.get(`sab.look${SEAT}`, String(Math.floor(Math.random() * LOOKS))));
if (!Number.isInteger(myLook)) myLook = 0;

// ---------- state ----------

const app = document.getElementById('app');
const board = new Board();
let ws = null;
let S = null; // latest state from the server
let offset = 0; // server clock − local clock
let roomCode = (location.pathname.match(/^\/r\/([A-Za-z]{4})/) || [])[1]?.toUpperCase() || null;
let wantCreate = false;
let boardKey = null; // which set is on the board
let penKey = null;
let replayed = null;
let guessDraft = '';
let typingText = '';
let lastTick = null;
let howto = false;
let faceEdit = false;
let toastTimer = null;
let retry = 0;
let lastPhaseKey = null;
let elsewhere = false; // this player is now playing in another tab
let tool = { c: PALETTE[0], w: 0, e: false }; // the pen in my hand: colour, width, eraser
let clearArmed = 0;

const ROLES = {
  setter: { label: 'Setter', cls: 'r-setter' },
  artist: { label: 'Artist', cls: 'r-artist' },
  saboteur: { label: 'Saboteur', cls: 'r-saboteur' },
  guesser: { label: 'Guesser', cls: 'r-guesser' },
};
const TEAM = { A: 'Blue', B: 'Orange' };
const REACTIONS = ['😂', '😱', '🔥', '👏', '💀', '🤔'];

// ---------- connection ----------

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  // The code in the URL lets the host route straight to the room (Cloudflare needs it; Node ignores it).
  ws = new WebSocket(`${proto}://${location.host}/ws${roomCode ? `?code=${roomCode}` : ''}`);
  ws.onopen = () => {
    retry = 0;
    const hello = { t: 'hello', pid: PID, name: myName, look: myLook };
    if (roomCode) hello.code = roomCode;
    else hello.create = true;
    ws.send(JSON.stringify(hello));
    document.body.classList.remove('offline');
  };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = (e) => {
    if (e.code === 4000) {
      // A newer tab of ours took the seat. Say so, rather than freeze.
      elsewhere = true;
      document.body.classList.remove('offline');
      return render();
    }
    if (!roomCode && !wantCreate) return;
    document.body.classList.add('offline');
    setTimeout(connect, Math.min(4000, 400 * 2 ** retry++));
  };
}

function send(m) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
}

function onMessage(m) {
  switch (m.t) {
    case 'state':
      offset = m.now - Date.now();
      if (!roomCode || roomCode !== m.code) {
        roomCode = m.code;
        history.replaceState(null, '', `/r/${m.code}${QS}`);
      }
      wantCreate = false;
      S = m;
      onState();
      break;
    case 'ink': {
      board.append(m.key, m.by, m.pts, m);
      updateMeter();
      break;
    }
    case 'unink':
      board.remove(m.key);
      updateMeter();
      break;
    case 'typing':
      typingText = m.text;
      updateTyping();
      break;
    case 'react':
      floatReaction(m.e);
      break;
    case 'error':
      roomCode = null;
      wantCreate = false;
      history.replaceState(null, '', `/${QS}`);
      ws?.close();
      S = null;
      render();
      toast(
        {
          'no-room': 'That room has closed. Start a new one.',
          full: 'That room already has four players.',
          started: 'That game has already started.',
        }[m.code] || 'Something went wrong.',
      );
      break;
  }
}

// ---------- reacting to a new state ----------

const myRole = () => S?.set?.role ?? null;
const player = (id) => S.players.find((p) => p.id === id);
const nameOf = (id) => esc(player(id)?.name ?? '—');

function onState() {
  const set = S.set;
  const key = set ? `${S.game}.${set.n}` : null;
  const phaseKey = `${key}.${S.phase}`;

  if (key !== boardKey) {
    board.clear();
    boardKey = key;
    guessDraft = '';
    typingText = '';
  }
  if (set) {
    typingText = set.typing || typingText;
    const drawing = penRole();
    if (drawing) mergeInto(set.strokes);
    else if (S.phase === 'reveal' && replayed !== key) {
      replayed = key;
      board.setStrokes(set.strokes);
      board.replay(3200);
    } else board.setStrokes(set.strokes);
    board.setTint(S.phase === 'reveal' || (S.phase === 'sabotage' && set.role === 'artist'));
  }
  setupPen();

  if (phaseKey !== lastPhaseKey) {
    lastPhaseKey = phaseKey;
    board.el.classList.remove('frozen');
    if (S.phase === 'pick' && phaseIsFresh()) roleIntro();
    else if (TIMED.includes(S.phase) && phaseIsFresh()) phaseIntro();
    if (S.phase === 'reveal') {
      (set.correct ? sfx.hold : sfx.removed)();
      if (!set.correct) flash();
    }
    else if (S.phase !== 'pick' && TIMED.includes(S.phase)) sfx.go();
    if (S.phase === 'end') confetti();
  }
  render();
}

function mergeInto(list) {
  // While I'm drawing, my own lines are the truth; add anything the server has that I don't.
  for (const s of list) if (!board.strokes.find((x) => x.key === s.key)) board.strokes.push({ ...s, pts: s.pts.slice() });
  board.render();
}

function penRole() {
  const r = myRole();
  if (S?.phase === 'draw' && r === 'artist') return 'artist';
  if (S?.phase === 'sabotage' && r === 'saboteur') return 'saboteur';
  return null;
}

function setupPen() {
  const r = penRole();
  const key = r ? `${boardKey}.${S.phase}` : null;
  if (key === penKey) return;
  penKey = key;
  if (!r) return board.setPen(null);
  tool.e = false;
  board.el.classList.remove('erasing');
  board.setPen({
    by: r,
    myId: S.you,
    tool: () => ({ c: tool.c, w: tool.w, e: r === 'artist' && tool.e }),
    inkLeft: () => S.inkMax[r] - inkUsed(r, true),
    onInk: (sid, pts, t) => send({ t: 'ink', sid, pts, c: t.c, w: t.w, e: t.e }),
    onUse: () => updateMeter(),
    onStrokeEnd: () => {
      updateMeter();
      if (S.inkMax[r] - inkUsed(r) <= 0.001) sfx.empty();
    },
    onEmpty: () => {
      sfx.empty();
      document.querySelector('.ink.mine')?.classList.add('shake');
      setTimeout(() => document.querySelector('.ink.mine')?.classList.remove('shake'), 400);
    },
  });
}

// ---------- rendering ----------

function render() {
  const focused = document.activeElement?.id;
  if (elsewhere) {
    app.innerHTML = elsewhereView();
    return;
  }
  if (!S) app.innerHTML = homeView();
  else if (S.phase === 'lobby') app.innerHTML = lobbyView();
  else if (S.phase === 'end') app.innerHTML = endView();
  else app.innerHTML = gameView();
  if (howto) app.insertAdjacentHTML('beforeend', howtoView());
  if (faceEdit) app.insertAdjacentHTML('beforeend', faceView());

  const slot = document.getElementById('board-slot');
  if (slot) {
    slot.replaceWith(board.el);
    board.resize();
  }
  drawThumbs();
  const g = document.getElementById('guess');
  if (g) {
    g.value = guessDraft;
    if (focused === 'guess' || myRole() === 'guesser') g.focus({ preventScroll: true });
  }
  updateMeter();
  syncToolbar();
  updateTyping();
  tickTimers();
  paintCode();
}

// A window: macOS title bar (only the red light is on), then the body.
function win(title, body, { cls = '' } = {}) {
  return `<section class="win ${cls}">
    <div class="win-bar"><span class="lights" aria-hidden="true"><i></i><i></i><i></i></span><span class="win-title">${title}</span></div>
    <div class="win-body">${body}</div>
  </section>`;
}

const ICONS = {
  sound: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  muted: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  eraser: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M14.5 4.5l5 5L10 19H5.5l-2-2a1.4 1.4 0 0 1 0-2z"/><path d="M9 10l5 5M10 19h10"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H12"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13"/></svg>',
  dice: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/></svg>',
  drop: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2.8c-3.9 5-6 8.5-6 11.2a6 6 0 0 0 12 0c0-2.7-2.1-6.2-6-11.2z"/></svg>',
  help: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6"/><circle cx="12" cy="17" r=".6" fill="currentColor"/></svg>',
};

function topbar() {
  const inGame = S && S.phase !== 'lobby';
  const scores = inGame
    ? `<div class="scores"><span class="team-A"><span class="tname">${TEAM.A}</span> ${S.scores.A}</span><span class="dash">–</span><span class="team-B">${S.scores.B} <span class="tname">${TEAM.B}</span></span></div>`
    : '';
  return `<header class="menubar">
    <button class="brand" data-action="home" title="Leave">${logo(30)}${wordmark()}</button>
    ${scores}
    <div class="menu-right">
      ${S && S.phase === 'lobby' ? `<span class="chip">${esc(S.code)}</span>` : ''}
      <button class="icon-btn" data-action="mute" title="Sound">${isMuted() ? ICONS.muted : ICONS.sound}</button>
      <button class="icon-btn" data-action="howto" title="How to play">${ICONS.help}</button>
    </div>
  </header>`;
}

function steps(lines) {
  return `<ol class="steps">${lines.map((l) => `<li><span>${edgeLine(l)}</span></li>`).join('')}</ol>`;
}

// A macOS-style notification, with a pixel sticker slapped on its corner.
function notif(title, text, sticker, cls = '') {
  return `<div class="notif ${cls}">
    ${sticker ? `<span class="sticker notif-sticker">${sticker}</span>` : ''}
    <span class="notif-icon">${bang(18)}</span>
    <div class="notif-text"><b>${title}</b><p>${text}</p></div>
    <span class="notif-time">now</span>
  </div>`;
}

// The home page as a comic page: a title panel, three panels that tell the game
// (a heart for "love", the saboteur makes it an apple, the partner says "an apple?"),
// then the panels you play from.
const HEART = 'M100 142C52 112 30 80 38 58c7-19 30-24 46-12 8 6 13 14 16 22 3-8 8-16 16-22 16-12 39-7 46 12 8 22-14 54-62 84z';
const STEM = 'M100 68c0-16 4-30 13-42';
const LEAF = 'M106 44c10-16 34-22 52-12-10 16-34 22-52 12z';
const doodle = (twist, all = false) => `<svg class="doodle" viewBox="0 0 200 160" aria-hidden="true">
  <path d="${HEART}" class="ink-line"/>
  ${twist ? `<path d="${STEM}" class="${all ? 'ink-line' : 'sab-line'}"/><path d="${LEAF}" class="${all ? 'ink-line' : 'sab-line'}"/>` : ''}
</svg>`;

function elsewhereView() {
  return `${topbar()}
  <main class="comic"><section class="page elsewhere">
    <div class="panel p-title">
      ${speedLines('title-lines')}
      <p class="cap">Room ${esc(roomCode || '')}</p>
      <h2 class="title">You’re in another tab.</h2>
      <p class="tagline">Same seat, same player. Only one tab can hold it.</p>
      <div class="row">
        <button class="btn primary big" data-action="play-here">Play here instead</button>
        <button class="btn link" data-action="home">Home</button>
      </div>
    </div>
  </section></main>`;
}

let homeShown = false; // the set plays its intro (TV switching on, note slapped on) once

function homeView() {
  const joining = !!roomCode;
  const intro = !homeShown;
  homeShown = true;
  const screen = joining
    ? `<p class="font-edge text-sm uppercase tracking-[4px] text-bone/70 tiny:hidden">You’re invited to room</p>
       <div class="flex gap-2">${[...roomCode].map((c) => `<span class="tile">${esc(c)}</span>`).join('')}</div>
       <button class="btn-show mt-1 h-15 w-full text-[26px] phone:h-13 phone:text-[22px] tiny:h-11 tiny:text-xl" data-action="join">Join the game</button>
       <button class="border-0 bg-transparent font-edge text-[15px] uppercase tracking-[2px] text-bone/60 underline-offset-4 hover:text-bone hover:underline tiny:text-[13px]" data-action="home">Start a new room instead</button>`
    : `<button class="btn-show h-15 w-full text-[28px] short:h-14 short:text-[25px] phone:h-13 phone:text-[22px] tiny:h-12 tiny:text-xl" data-action="create">Create a room</button>
       <p class="font-edge text-sm uppercase tracking-[3px] text-bone/55 tiny:text-xs">or join a friend’s</p>
       <form class="join-row flex w-full gap-2.5" data-form="join">
         <label class="code-boxes" aria-label="Room code, four letters">
           <input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go">
           ${'<span class="box"></span>'.repeat(4)}
         </label>
         <button class="btn-show dark h-[50px] px-5 text-xl tiny:h-11">Join</button>
       </form>`;
  // A cue card: paper, taped down at its own angle.
  const step = (n, long, short, art, tag, rot, lift, extra = '') => `
      <article class="cue rise flex min-w-0 flex-col items-center gap-1.5 px-3 pb-3 pt-4 phone:gap-1 phone:px-1.5 phone:pb-2 phone:pt-3" style="--d:${0.35 + n * 0.08}s;rotate:${rot}deg;translate:0 ${lift}px">
        <span class="tape small"></span>
        <p class="flex items-baseline gap-1.5 self-start font-chunky text-[17px] uppercase leading-none text-ink phone:text-[13px]">
          <span class="font-marquee text-[22px] normal-case text-gore phone:text-base">${n}.</span><span class="phone:hidden">${long}</span><span class="hidden phone:inline">${short}</span>
        </p>
        <div class="relative w-full max-w-[100px] short:max-w-[82px] phone:max-w-[76px] tiny:max-w-[50px]">${art}${extra}</div>
        <p class="text-center font-edge text-base uppercase leading-none tracking-wide phone:text-[11px]">${tag}</p>
      </article>`;
  return `${topbar()}
  <div class="set-stage" aria-hidden="true">${splatter(11, 'stage-splat s1')}${splatter(29, 'stage-splat s2')}</div>
  <main class="home flex min-h-[calc(100dvh-52px)] flex-col items-center justify-center gap-7 px-4 py-5 short:gap-4 short:py-3 phone:justify-start phone:gap-4 phone:px-3 phone:py-4 tiny:gap-2.5 tiny:px-2.5 tiny:py-2"${intro ? ' data-intro' : ''}>

    <header class="rise relative flex flex-col items-center" style="--d:0s">
      <p class="flex items-center gap-3 font-edge text-sm uppercase tracking-[5px] text-bone/55 phone:text-[11px] tiny:hidden"><span class="h-px w-10 bg-gore/70"></span>Tonight’s game<span class="h-px w-10 bg-gore/70"></span></p>
      <div class="relative">
        <h1 class="w-[clamp(300px,52vw,640px)] short:w-[min(52vw,540px)] phone:w-[min(86vw,420px)] tiny:w-[min(80vw,330px)]">${ledText('TWIDDLE|.INK', { cls: 'led-title', flick: 4, label: 'twiddle.ink' })}</h1>
        ${drips(5, 'title-drips')}
      </div>
      <p class="relative z-[2] mt-3 w-[clamp(150px,22vw,250px)] short:mt-2 short:w-[200px] phone:mt-2 phone:w-[170px] tiny:mt-1 tiny:w-[140px]">${ledText('WITH |PLUE', { cls: 'led-byline', flick: 6, label: 'with Plue' })}</p>
    </header>

    <div class="flex w-full max-w-[980px] items-center phone:flex-col phone:items-stretch phone:gap-3">
      <section class="index-card rise relative z-10 -mr-8 flex w-[40%] shrink-0 flex-col gap-4 px-7 pb-7 pt-[66px] rotate-[-3deg] phone:mr-0 phone:w-auto phone:rotate-[-1.2deg] phone:gap-2 phone:px-4 phone:pb-3.5 phone:pt-[58px] tiny:pb-2.5 tiny:pt-[50px]" style="--d:0.12s">
        <span class="tape"></span>${splatter(17, 'card-blood')}
        <p class="absolute left-7 top-[16px] font-chunky text-[22px] uppercase tracking-[2px] text-ink phone:left-4 phone:top-3.5 phone:text-lg">Contestant</p>
        <p class="absolute right-6 top-[21px] font-edge text-sm uppercase tracking-[2px] text-gore phone:right-4 phone:top-[18px]">No. 1</p>
        <div class="profile flex items-center gap-4">
          <button class="avatar-btn" data-action="look" title="Change your face" aria-label="Change your face">${avatar(myLook, 72)}</button>
          <label class="flex min-w-0 flex-1 flex-col">
            <span class="font-edge text-xs uppercase tracking-[3px] text-ink/50">Name</span>
            <input id="name" class="h-11 w-full border-0 border-b-2 border-dashed border-ink/40 bg-transparent px-0.5 font-chunky text-[26px] text-ink outline-none placeholder:text-ink/25 focus:border-gore phone:text-[22px]" placeholder="Your name" maxlength="14" value="${esc(myName)}" autocomplete="nickname">
          </label>
        </div>
        <p class="font-edge text-sm uppercase tracking-[2px] text-ink/45 phone:hidden">Tap your face to change it.</p>
      </section>

      <section class="tv rise min-w-0 flex-1 rotate-[0.6deg] phone:rotate-0 phone:rounded-3xl phone:p-2.5" style="--d:0.2s">
        <div class="flex h-full gap-4">
          <div class="tv-screen min-h-[272px] flex-1 short:min-h-[236px] phone:min-h-0">
            <div class="tv-on relative grid h-full place-items-center py-10 pl-14 pr-8 short:py-8 phone:px-4 phone:pb-5 phone:pt-10 tiny:pb-3 tiny:pt-7">
              <div class="tv-burst"></div>
              <span class="onair">On air</span>
              <div class="relative z-[3] flex w-full max-w-[360px] flex-col items-center gap-3 tiny:gap-2">${screen}</div>
            </div>
          </div>
          <div class="flex w-[60px] flex-col items-center gap-4 py-3 phone:hidden">
            <span class="knob" style="--r:-40deg"></span>
            <span class="knob" style="--r:65deg"></span>
            <span class="grille w-10 flex-1"></span>
          </div>
        </div>
      </section>
    </div>

    <div class="grid w-full max-w-[960px] grid-cols-4 items-start gap-4 short:gap-3 phone:grid-cols-3 phone:gap-2">
      ${step(1, 'Draw the word', 'Draw', doodle(false), '<span class="text-ink/50">The word:</span> <span class="text-ink">love</span>', -2.5, 6)}
      ${step(2, 'They <span class="text-gore">twist</span> it', '<span class="text-gore">Twist</span>', doodle(true), '<span class="text-gore">+ a stem, + a leaf</span>', 1.8, -4)}
      ${step(3, 'Partner guesses', 'Guess', doodle(true, true), '<span class="text-gore">It was love.</span>', -1, 8,
        '<span class="say -right-4 -top-1 text-[14px] phone:-right-2 phone:-top-2 phone:px-1.5 phone:py-0.5 phone:text-[10px]">An apple?</span>')}
      <aside class="note -ml-3 flex flex-col justify-between gap-2 self-stretch px-5 pb-3 pt-4 rotate-[3.5deg] phone:col-span-3 phone:ml-0 phone:rotate-[1deg] phone:flex-row phone:items-center phone:px-4 phone:py-2 tiny:py-1.5">
        <p class="font-edge text-[19px] uppercase leading-[1.05] text-ink phone:text-[15px]">Rule 4: once they draw on it, <span class="text-gore">nothing can be erased.</span></p>
        <div class="flex items-end justify-between gap-2 phone:flex-col phone:items-center">
          <button class="whitespace-nowrap border-0 bg-transparent p-0 font-edge text-[15px] uppercase tracking-[1px] text-ink/70 underline underline-offset-4 hover:text-ink phone:text-[13px]" data-action="howto">How to play</button>
          <svg class="smiley h-14 w-14 shrink-0 phone:hidden" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26"/><path d="M20 24v5"/><path d="M35 26c3-4 7-4 9 0"/><path d="M18 37c7 9 19 9 25 0"/></svg>
        </div>
      </aside>
    </div>
  </main>`;
}

function lobbyView() {
  const me = player(S.you);
  const host = S.host === S.you;
  const n = S.players.length;
  const line = S.ready ? 'Two pairs. One board. Whenever you are ready.' : "Bring three friends. I'll be waiting.";
  const link = `${location.origin}/r/${S.code}`;
  const teamWin = (t) => {
    const ps = S.players.filter((p) => p.team === t);
    const slots = [0, 1]
      .map((i) => {
        const p = ps[i];
        if (!p) return `<div class="slot empty"><span class="ghost-head"></span><span>Waiting for a player…</span></div>`;
        const you = p.id === S.you;
        return `<div class="slot ${p.connected ? '' : 'away'}">
          ${you ? `<button class="avatar-btn" data-action="look" title="Change your face" aria-label="Change your face">${avatar(p.look, 40)}</button>` : avatar(p.look, 40)}
          <span class="pname">${esc(p.name)}</span>
          ${p.id === S.host ? '<span class="tag">Host</span>' : ''}
          ${you ? '<span class="tag you">You</span>' : ''}
        </div>`;
      })
      .join('');
    const canMove = me.team !== t && ps.length < 2;
    return win(
      `<span class="team-dot team-${t}"></span>${TEAM[t]}<span class="wide"> pair</span>`,
      `${slots}${canMove ? `<button class="btn small" data-action="team" data-team="${t}">Join ${TEAM[t]}</button>` : ''}`,
      { cls: `team-win team-${t}` },
    );
  };
  return `${topbar()}
  <main class="lobby">
    ${plueSays(line)}
    ${win(
      'Invite',
      `<div class="label">Room code</div>
       <div class="code-tiles">${[...S.code].map((c) => `<span>${c}</span>`).join('')}</div>
       <div class="row center">
         <button class="btn" data-action="copy" data-link="${esc(link)}">Copy link</button>
         ${navigator.share ? `<button class="btn" data-action="share" data-link="${esc(link)}">Invite…</button>` : ''}
       </div>`,
      { cls: 'invite' },
    )}
    <section class="teams">${teamWin('A')}<div class="vs sticker">VS</div>${teamWin('B')}</section>
    <div class="start-row">
      ${
        host
          ? `<button class="btn primary big" data-action="start" ${S.ready ? '' : 'disabled'}>${S.ready ? 'Start the show' : `Waiting for players · ${n}/4`}</button>`
          : `<p class="muted">${S.ready ? `Waiting for ${nameOf(S.host)} to start.` : `Waiting for players · ${n}/4`}</p>`
      }
      <p class="tip">Playing on a call? Artists stay quiet until the reveal.</p>
    </div>
    ${win('Rules', rolesList(), { cls: 'rules-win' })}
  </main>`;
}

function rolesList() {
  return steps([
    'The <b class="r-setter">Setter</b> picks one of three words.',
    'The <b class="r-artist">Artist</b> draws it in 45 seconds, on limited ink.',
    'The <b class="r-saboteur">Saboteur</b> adds to it: 41 seconds, a little ink.',
    'The <b class="r-guesser">Guesser</b> never saw the original. One guess.',
  ]);
}

// Plue speaks like a message from a contact.
function plueSays(text) {
  return `<div class="plue">${appIcon(40)}<div class="bubble"><b>Plue</b><p>${text}</p></div></div>`;
}

function gameView() {
  const set = S.set;
  const r = set.roles;
  const d = dock();
  return `${topbar()}
  <main class="game" data-role="${set.role}" data-phase="${S.phase}">
    <aside class="players">${['artist', 'guesser', 'setter', 'saboteur'].map((k) => playerRow(r[k], k)).join('')}</aside>
    <section class="stage">
      ${tracker()}
      <div class="stage-head">${headline()}${S.phase === 'reveal' ? '' : timerBox()}</div>
      <div class="play ${d ? 'has-dock' : ''}">
        <div class="board-wrap"><div id="board-slot"></div>${overlay()}</div>
        ${d ? `<aside class="dock">${d}</aside>` : ''}
      </div>
      ${under()}
    </section>
  </main>
  ${S.phase === 'reveal' ? revealNotif() : ''}
  <div id="reactions-layer"></div>`;
}

const PHASES = [
  ['pick', 'Pick'],
  ['draw', 'Draw'],
  ['sabotage', 'Sabotage'],
  ['guess', 'Guess'],
  ['reveal', 'Reveal'],
];

/** Where we are: the set, then the five phases of it. */
function tracker() {
  const now = PHASES.findIndex(([k]) => k === S.phase);
  return `<nav class="tracker" aria-label="Progress">
    <span class="tracker-set">Set ${S.set.n}<span> of ${S.setCount}</span></span>
    <ol>${PHASES.map(([, label], i) => `<li class="${i < now ? 'done' : i === now ? 'now' : ''}" ${i === now ? 'aria-current="step"' : ''}><i></i><span>${label}</span></li>`).join('')}</ol>
  </nav>`;
}

function revealNotif() {
  const set = S.set;
  const w = esc(cap(set.word));
  return `<div class="reveal-pop">${
    set.correct
      ? notif('It holds', `${w} stays in the world. +${S.winPoints} to ${TEAM[set.def]}.`, 'HELD!', 'held')
      : notif('Not it', looksLike(set.word, set.art, false), 'NOPE!', 'lost')
  }</div>`;
}

function playerRow(id, role) {
  const p = player(id);
  const active =
    (S.phase === 'pick' && role === 'setter') ||
    (S.phase === 'draw' && role === 'artist') ||
    (S.phase === 'sabotage' && role === 'saboteur') ||
    (S.phase === 'guess' && role === 'guesser');
  return `<div class="prow ${active ? 'active' : ''} ${p.connected ? '' : 'away'}" style="--rc:var(--${role})">
    ${avatar(p.look, 36)}
    <div class="pmeta">
      <span class="pname"><span class="team-dot team-${p.team}"></span>${esc(p.name)}${p.id === S.you ? ' <span class="tag you">You</span>' : ''}</span>
      <span class="role-badge ${ROLES[role].cls}">${ROLES[role].label}</span>
    </div>
  </div>`;
}

/** The top of the stage: a small label, then the word as the challenge (or what's happening). */
function headline() {
  const set = S.set;
  const r = set.roles;
  const role = set.role;
  const word = set.word ? esc(cap(set.word)) : '';
  const n = (k) => nameOf(r[k]);
  let eyebrow = '';
  let head = '';
  let sub = '';
  let big = false;
  let tone = '';
  switch (S.phase) {
    case 'pick':
      if (role === 'setter') [eyebrow, head, sub, tone] = ['Your pick', 'Choose the word they must draw', 'Pick the one you can twist into something else.', 'setter'];
      else if (role === 'saboteur') [eyebrow, head, sub] = ['Watch', `${n('setter')} is picking`, 'Which one could you turn into something else?'];
      else [eyebrow, head, sub] = ['Wait', `${n('setter')} is picking`, 'They’re choosing what you could lose.'];
      break;
    case 'draw':
      if (role === 'artist') [eyebrow, head, sub, big, tone] = ['Draw this', word, 'Make it impossible to misread.', true, 'artist'];
      else if (role === 'guesser') [eyebrow, head, sub] = ['Look away', `${n('artist')} is drawing`, 'You’ll see it when they’re done.'];
      else
        [eyebrow, head, sub, big] = [
          'The word',
          word,
          role === 'saboteur' ? `Watch ${n('artist')}. Plan your lines. You get ${S.times.sabotage} seconds next.` : `Spot what ${n('saboteur')} could change.`,
          true,
        ];
      break;
    case 'sabotage':
      if (role === 'saboteur') [eyebrow, head, sub, big, tone] = ['Sabotage this', word, 'Add lines. Make them see something else.', true, 'saboteur'];
      else if (role === 'guesser') [eyebrow, head, sub] = ['Get ready', 'You’re up next', `${n('saboteur')} is adding to it.`];
      else [eyebrow, head, sub, big] = ['The word', word, role === 'artist' ? 'Nothing can be erased. Only added.' : `${n('saboteur')} is adding to it.`, true];
      break;
    case 'guess':
      if (role === 'guesser') [eyebrow, head, sub, tone] = ['Your guess', `What did ${n('artist')} draw?`, 'One guess. Say what you see.', 'guesser'];
      else [eyebrow, head, sub] = ['The guess', `${n('guesser')} is reading the board`, word ? `The word is <b>${word}</b>.` : ''];
      break;
    case 'reveal':
      return `<div class="headline reveal">
        <span class="eyebrow ${set.correct ? '' : 'taunt'}">${set.correct ? 'It holds' : looksLike(set.word, set.art)}</span>
        <div class="tiles-wrap">${set.correct ? '' : splatter(set.n * 31 + 7, 'behind')}${tiles(set.word, set.correct ? 'held' : 'lost')}</div>
        <p class="sub">${n('guesser')} said <b>${set.guess ? `“${esc(set.guess)}”` : 'nothing'}</b></p>
      </div>`;
  }
  return `<div class="headline">
    <span class="eyebrow ${tone ? `r-${tone}` : ''}">${eyebrow}</span>
    <h1 class="${big ? 'word' : ''}">${head}</h1>
    ${sub ? `<p class="sub">${sub}</p>` : ''}
  </div>`;
}

// The taunt for a missed word: "Don't you know what a party looks like?"
// The deck says which words take "a", "an" or "the" (words.js).
function looksLike(word, art, mark = true) {
  const shown = mark ? `<em>${esc(word)}</em>` : esc(word);
  return `Don’t you know what ${art ? `${art} ` : ''}${shown} looks like?`;
}

function timerBox() {
  return `<div class="timer" data-timer><span>--</span><div class="timer-bar"><div></div></div></div>`;
}

function tiles(word, cls = '') {
  return `<div class="tiles ${cls}" style="--n:${word.length}">${[...word.toUpperCase()]
    .map((c, i) => (c === ' ' ? '<span class="gap"></span>' : `<span style="--i:${i}">${esc(c)}</span>`))
    .join('')}</div>`;
}

function overlay() {
  const set = S.set;
  const role = set.role;
  if (S.phase === 'pick') {
    if (set.options) {
      const mine = role === 'setter';
      return `<div class="overlay pick">
        ${set.options
          .map((w, i) => `<button class="pick-card" data-action="pick" data-i="${i}" ${mine ? '' : 'disabled'}><span class="card-no">${i + 1}</span>${esc(cap(w))}</button>`)
          .join('')}
        ${mine ? '' : `<p class="muted">Tell ${nameOf(set.roles.setter)} which one.</p>`}
      </div>`;
    }
    return `<div class="overlay pick">${[0, 1, 2].map((i) => `<div class="pick-card facedown"><span class="card-no">${i + 1}</span>Hidden</div>`).join('')}</div>`;
  }
  if (role === 'guesser' && (S.phase === 'draw' || S.phase === 'sabotage')) {
    const title = S.phase === 'draw' ? 'Don’t look.' : 'Sabotage in progress.';
    return `<div class="overlay curtain">
      ${appIcon(84)}
      <h2 class="glitch" data-text="${title}">${title}</h2>
      <p>${S.phase === 'draw' ? `${nameOf(set.roles.artist)} is drawing.` : `${nameOf(set.roles.saboteur)} is adding to it.`} You’ll see it when they’re done.</p>
    </div>`;
  }
  return '';
}

/** Ink as a resource: a segmented bar with a trailing "damage" bar, a number, and a word on how it's going. */
function meterHTML(role, mine) {
  const label = mine ? 'Ink remaining' : `${nameOf(S.set.roles[role])}’s ink`;
  return `<div class="ink ${mine ? 'mine' : ''}" data-level="full">
    <div class="ink-top">${ICONS.drop}<span class="ink-label">${label}</span><span class="ink-num">100%</span></div>
    <div class="ink-bar"><div class="ink-ghost"></div><div class="ink-fill"></div></div>
    <p class="ink-status">${INK_STATUS.full[mine ? 0 : 1]}</p>
  </div>`;
}

const INK_STATUS = {
  full: ['Plenty of ink remaining.', 'Plenty of ink left.'],
  half: ['About half left. Make every line count.', 'About half left.'],
  low: ['Running low. Choose your lines.', 'Running low.'],
  critical: ['Almost dry.', 'Almost dry.'],
  out: ['Out of ink.', 'Out of ink.'],
};

const WIDTH_NAMES = ['Fine', 'Medium', 'Bold'];
const COLOUR_NAMES = ['Chalk', 'Grey', 'Black', 'Red', 'Orange', 'Yellow', 'Lime', 'Green', 'Teal', 'Sky', 'Blue', 'Violet', 'Pink', 'Peach'];

/** The drawer's dock, beside the board: ink, colours, brushes, fixes, lock in. */
function dock() {
  const role = S.set.role;
  if (S.phase === 'draw' && role === 'artist') return toolbar(true);
  if (S.phase === 'sabotage' && role === 'saboteur') return toolbar(false);
  return '';
}

function toolbar(artist) {
  const brush = (n, i) =>
    `<button class="brush" data-action="width" data-w="${i}" title="${n} (${i + 1})" aria-label="${n} brush">
      <svg viewBox="0 0 56 24" aria-hidden="true"><path d="M6 15c6-8 11-9 16-3s10 7 16 0 9-6 12-2" style="stroke-width:${[2, 4.5, 8.5][i]}"/></svg><span>${n}</span>
    </button>`;
  return `<div class="toolbar" style="--pen:${tool.c}">
    ${meterHTML(artist ? 'artist' : 'saboteur', true)}
    <section class="tool-sec">
      <h3>Colour</h3>
      <div class="swatches">${PALETTE.map(
        (col, i) => `<button class="swatch" style="--sw:${col}" data-action="colour" data-c="${col}" title="${COLOUR_NAMES[i]}" aria-label="${COLOUR_NAMES[i]}"></button>`,
      ).join('')}</div>
    </section>
    <div class="tool-pair">
      <section class="tool-sec"><h3>Brush</h3><div class="brushes">${WIDTH_NAMES.map(brush).join('')}</div></section>
      ${
        artist
          ? `<section class="tool-sec"><h3>Fix</h3><div class="actions">
          <button class="act" data-action="eraser" title="Eraser (E)">${ICONS.eraser}<span>Eraser</span></button>
          <button class="act" data-action="undo" title="Undo (⌘Z)">${ICONS.undo}<span>Undo</span></button>
          <button class="act" data-action="clear" title="Clear the board">${ICONS.trash}<span>Clear</span></button>
        </div></section>`
          : ''
      }
    </div>
    <button class="btn primary big lock" data-action="done">${artist ? 'Lock in drawing' : 'Lock in'}</button>
  </div>`;
}

/** Show the pen in hand without re-rendering the page. */
function syncToolbar() {
  const bar = document.querySelector('.toolbar');
  board.el.classList.toggle('erasing', tool.e);
  if (!bar) return;
  bar.style.setProperty('--pen', tool.c);
  bar.querySelectorAll('.swatch[data-c]').forEach((b) => b.classList.toggle('on', b.dataset.c === tool.c && !tool.e));
  bar.querySelectorAll('.brush').forEach((b) => b.classList.toggle('on', Number(b.dataset.w) === tool.w));
  bar.querySelector('[data-action=eraser]')?.classList.toggle('on', tool.e);
  bar.querySelector('[data-action=clear]')?.classList.toggle('armed', Date.now() < clearArmed);
}

/** Below the board: someone else's ink, the guess, or the reveal's reactions. */
function under() {
  const set = S.set;
  const role = set.role;
  const host = S.host === S.you;
  let html = '';
  switch (S.phase) {
    case 'draw':
      if (role === 'setter' || role === 'saboteur') html = meterHTML('artist', false);
      break;
    case 'sabotage':
      if (role === 'setter' || role === 'artist') html = meterHTML('saboteur', false);
      break;
    case 'guess':
      html =
        role === 'guesser'
          ? `<form class="guess-form" data-form="guess">
          <label class="type-tiles" for="guess"></label>
          <input id="guess" class="field" placeholder="Type your guess" maxlength="32" autocomplete="off" autocapitalize="off" enterkeyhint="send">
          <button class="btn primary">Lock in guess</button>
        </form>`
          : `<div class="typing"><span class="muted">${nameOf(set.roles.guesser)} is typing…</span><div class="type-tiles"></div></div>`;
      break;
    case 'reveal':
      html = `<div class="react-bar">${REACTIONS.map((e) => `<button class="react" data-action="react" data-e="${e}">${e}</button>`).join('')}</div>
        <div class="row center">
          <button class="btn" data-action="save" data-n="${set.n}">Save board</button>
          ${host ? `<button class="btn primary" data-action="next">Next set <span class="soft" data-timer-text></span></button>` : `<span class="muted">Next set in <span data-timer-text></span></span>`}
        </div>`;
      break;
  }
  return html ? `<div class="under">${html}</div>` : '';
}

function endView() {
  const { A, B } = S.scores;
  const winner = A === B ? null : A > B ? 'A' : 'B';
  const host = S.host === S.you;
  const line = winner ? 'Thank you, all four of you. Some of it is still here.' : 'A tie. Nobody leaves with more than anyone else.';
  const rows = S.history
    .map((s, i) => {
      const n = (id) => nameOf(id);
      return win(
        `Set ${s.n}`,
        `<div class="result-row">
          <canvas class="thumb" data-thumb="${i}" width="220" height="220"></canvas>
          <div class="result-meta">
            ${tiles(s.word, s.correct ? 'held small' : 'lost small')}
            <p>${n(s.roles.artist)} drew it. ${n(s.roles.saboteur)} sabotaged it. ${n(s.roles.guesser)} said <b>${s.guess ? `“${esc(s.guess)}”` : 'nothing'}</b>.</p>
            <button class="btn small" data-action="save" data-n="${s.n}">Save board</button>
          </div>
        </div>`,
        { cls: 'result' },
      );
    })
    .join('');
  const removed = S.removed.length
    ? win(
        'Missed',
        `<h3>Don’t you know what these look like?</h3><p class="removed-list">${S.removed.map((r) => `<s>${esc(cap(r.word))}</s>`).join(' · ')}</p>`,
        { cls: 'removed' },
      )
    : '';
  return `${topbar()}
  <main class="end">
    ${win(
      'Result',
      `<div class="headline"><h2>${winner ? `${TEAM[winner]} wins.` : 'A tie.'}</h2><span class="sticker">${winner ? 'GG!' : 'DRAW!'}</span></div>
       <div class="final"><span class="team-A">${A}</span><span class="dash">–</span><span class="team-B">${B}</span></div>
       ${plueSays(line)}`,
      { cls: `winner ${winner ? `team-${winner}` : ''}` },
    )}
    <section class="results">${rows}</section>
    ${removed}
    <div class="row center">
      <button class="btn" data-action="share-results">Share results</button>
      ${host ? `<button class="btn" data-action="lobby">Change pairs</button><button class="btn primary" data-action="start" ${S.ready ? '' : 'disabled'}>Play again</button>` : `<span class="muted">Waiting for ${nameOf(S.host)}.</span>`}
    </div>
  </main>
  <div id="reactions-layer"></div>`;
}

function setLook(look) {
  myLook = look;
  store.set(`sab.look${SEAT}`, String(myLook));
  if (S) send({ t: 'profile', look: myLook });
  render();
}

/** Pick a colour, eyes and a mouth. Each option is shown on your own face. */
function faceView() {
  const f = decodeLook(myLook);
  const row = (label, k, names, show) => `<div class="face-row"><span class="face-label">${label}</span><div class="face-opts" style="--n:${names.length}">${names
    .map((n, i) => `<button class="face-opt ${f[k] === i ? 'on' : ''}" data-action="face" data-k="${k}" data-v="${i}" title="${n}" aria-label="${n}">${show(i)}</button>`)
    .join('')}</div></div>`;
  const face = (k, i, px = 34) => avatar(encodeLook({ ...f, [k]: i }), px);
  return `<div class="modal-back" data-action="close-face">
    <div class="modal face-modal" role="dialog" aria-label="Your face">
      ${win(
        'Your face',
        `<div class="face-preview">${avatar(myLook, 104)}</div>
        ${row('Colour', 'color', COLORS.map((_, i) => `Colour ${i + 1}`), (i) => `<span class="face-swatch" style="--c:${COLORS[i]}"></span>`)}
        ${row('Eyes', 'eyes', EYES, (i) => face('eyes', i))}
        ${row('Mouth', 'mouth', MOUTHS, (i) => face('mouth', i))}
        <div class="row center">
          <button class="btn" data-action="face-random">${ICONS.dice} Shuffle</button>
          <button class="btn primary" data-action="close-face">Done</button>
        </div>`,
      )}
    </div>
  </div>`;
}

function howtoView() {
  return `<div class="modal-back" data-action="close-howto">
    <div class="modal" role="dialog" aria-label="How to play">
      ${win(
        'How to play',
        `<button class="icon-btn close" data-action="close-howto" title="Close">✕</button>
        <h2 class="sticker">HOW TO PLAY</h2>
        <p class="sub">Two pairs. One board. Their lines can’t be erased.</p>
        ${steps([
          'The <b class="r-setter">Setter</b> picks one of three words for the other pair.',
          'The <b class="r-artist">Artist</b> draws it in 45 seconds, with ink for one good drawing. Their partner looks away.',
          'The <b class="r-saboteur">Saboteur</b> adds lines for 41 seconds, until their ink runs out. Same pens, same colours. No eraser.',
          'The <b class="r-guesser">Guesser</b> sees the finished board and gets one guess.',
        ])}
        <p>Right, and the artist's pair scores ${S?.winPoints ?? 3} points. Wrong, and nobody scores. Plue will ask if you even know what it looks like.</p>
        <h3>Example</h3>
        <p>The word is <b>shark</b>: a fin above water. The saboteur adds a hull, a mast and two passengers. The guesser says <b>boat</b>.</p>
        <h3>Tips</h3>
        <ul>
          <li>Both of you have limited ink. Spend it on what makes the word unmistakable, or on a backup clue.</li>
          <li>No letters or numbers. That one is on trust.</li>
          <li>Scribbling over something shows where it was.</li>
          <li>Artists: pick a colour and a width, erase with E, undo with ⌘Z. Bolder pens use more ink.</li>
          <li>Four sets: everyone plays every role once. Ties go to extra sets.</li>
        </ul>`,
      )}
    </div>
  </div>`;
}

function drawThumbs() {
  if (!S?.history) return;
  document.querySelectorAll('canvas[data-thumb]').forEach((c) => {
    const s = S.history[Number(c.dataset.thumb)];
    const g = c.getContext('2d');
    g.fillStyle = BOARD;
    g.fillRect(0, 0, c.width, c.height);
    drawStrokes(g, c.width, s.strokes, { tint: true });
  });
}

// ---------- live bits: timers, meter, typing ----------

const TIMED = ['draw', 'sabotage', 'guess'];
let timesUpKey = null;

function tickTimers() {
  if (!S || !S.deadline) return;
  const left = Math.max(0, S.deadline - (Date.now() + offset));
  const span = S.span || 1;
  const secs = Math.ceil(left / 1000);
  document.querySelectorAll('[data-timer]').forEach((el) => {
    el.querySelector('span').textContent = `0:${String(secs).padStart(2, '0')}`;
    el.querySelector('.timer-bar div').style.width = `${(100 * left) / span}%`;
    el.classList.toggle('low', secs <= 5);
  });
  document.querySelectorAll('[data-timer-text]').forEach((el) => (el.textContent = `${secs}s`));
  const timed = TIMED.includes(S.phase);
  // The last five seconds: the board's edge pulses. Red is kept for moments like this.
  document.querySelector('.board-wrap')?.classList.toggle('critical', timed && secs <= 5 && left > 0);
  // Ticking from ten seconds; sharper from five.
  const tickable = (timed && secs <= 10) || (S.phase === 'pick' && penRoleOrGuess() && secs <= 5);
  if (tickable && secs > 0 && lastTick !== `${lastPhaseKey}.${secs}`) {
    lastTick = `${lastPhaseKey}.${secs}`;
    (secs <= 5 ? sfx.tickHi : sfx.tick)();
  }
  if (timed && left <= 0 && timesUpKey !== lastPhaseKey) {
    timesUpKey = lastPhaseKey;
    timesUp();
  }
}

/** Time ran out: freeze the board and say so. The server moves on a moment later. */
function timesUp() {
  board.setPen(null);
  board.el.classList.add('frozen');
  document.querySelector('.board-wrap')?.classList.remove('critical');
  const g = document.getElementById('guess');
  if (g) g.disabled = true;
  sfx.timesUp();
  showCard(
    `${speedLines()}${splatter(Date.now() % 97, 'center')}
    <hr class="rule"><h2 class="timesup-text">Time’s up</h2><hr class="rule">`,
    1300,
    { cls: 'timesup' },
  );
}

// ---------- role and phase introductions ----------

const fxLayer = document.createElement('div');
fxLayer.id = 'fx-layer';
document.body.append(fxLayer);
let fxQueue = Promise.resolve();

/** A full-screen card, one at a time. Some can be tapped away. A card whose phase has passed is dropped. */
function showCard(html, ms, { cls = '', skippable = false, style = '' } = {}) {
  const key = lastPhaseKey;
  fxQueue = fxQueue.then(
    () =>
      new Promise((done) => {
        if (key !== lastPhaseKey) return done();
        const el = document.createElement('div');
        el.className = `fx-card ${cls}`;
        if (style) el.setAttribute('style', style);
        el.innerHTML = html;
        fxLayer.append(el);
        let gone = false;
        const end = () => {
          if (gone) return;
          gone = true;
          el.classList.add('out');
          setTimeout(() => {
            el.remove();
            done();
          }, 250);
        };
        if (skippable) el.addEventListener('click', end);
        setTimeout(end, ms);
      }),
  );
}

/** Only introduce a phase that has just begun, not one we reconnected into. */
function phaseIsFresh() {
  if (!S.deadline || !S.span) return false;
  return S.span - (S.deadline - (Date.now() + offset)) < 1500;
}

const PARTNER = { setter: 'saboteur', saboteur: 'setter', artist: 'guesser', guesser: 'artist' };
// The threat in each mission is marked *like this* and shows in red.
const MISSION = {
  setter: 'Pick the word they could *lose*.',
  artist: 'Draw it so clearly nothing can *ruin* it.',
  saboteur: 'Add lines. Make them *see something else*.',
  guesser: 'Name what they drew. You never see *the original*.',
};

/** The start of a set: who you are this time, Among Us style. */
function roleIntro() {
  const set = S.set;
  const role = set.role;
  const r = set.roles;
  const attacking = role === 'setter' || role === 'saboteur';
  const mate = PARTNER[role];
  const foes = attacking ? ['artist', 'guesser'] : ['setter', 'saboteur'];
  const cast = (k, me) => {
    const p = player(r[k]);
    return `<div class="cast ${me ? 'me' : ''}">${avatar(p.look, me ? 88 : 64)}<b>${esc(p.name)}${me ? ' (you)' : ''}</b><span class="${ROLES[k].cls}">${ROLES[k].label}</span></div>`;
  };
  const seed = set.n * 4 + Object.keys(PARTNER).indexOf(role);
  sfx.intro();
  showCard(
    `${speedLines()}${splatter(seed, 's1')}${splatter(seed + 50, 's2')}
    <hr class="rule">
    <p class="intro-kicker">Set ${set.n} of ${S.setCount} <span>/</span> ${attacking ? 'Your pair attacks' : 'Your pair defends'}</p>
    <hr class="rule">
    <p class="intro-pre">You are the</p>
    <h2 class="intro-role ${ROLES[role].cls}">${ROLES[role].label}</h2>
    <p class="intro-mission">${edgeLine(MISSION[role])}</p>
    <div class="intro-cast">${cast(role, true)}${cast(mate, false)}</div>
    <p class="intro-foes">Against ${foes.map((k) => nameOf(r[k])).join(' and ')}</p>
    <p class="intro-skip">Tap to continue</p>`,
    2800,
    { cls: 'intro', skippable: true, style: `--rc: var(--${role})` },
  );
}

/** The start of a turn: a short card, see-through to clicks so no time is lost. */
function phaseIntro() {
  const set = S.set;
  const actor = { draw: 'artist', sabotage: 'saboteur', guess: 'guesser' }[S.phase];
  const mine = set.role === actor;
  const who = nameOf(set.roles[actor]);
  const secs = S.times[S.phase];
  const verb = { draw: 'Draw', sabotage: 'Sabotage', guess: 'Guess' }[S.phase];
  let sub;
  if (mine) sub = S.phase === 'draw' ? `${esc(cap(set.word))} · ${secs} seconds` : S.phase === 'sabotage' ? `${secs} seconds. *Nothing can be erased.*` : 'One guess.';
  else if (set.role === 'guesser') sub = 'Look away.';
  else sub = `${who} has ${secs} seconds.`;
  showCard(
    `${speedLines('soft')}
    <p class="intro-kicker">${mine ? 'Your turn' : `${who}’s turn`}</p>
    <h2 class="intro-role ${ROLES[actor].cls}">${mine ? verb : ROLES[actor].label}</h2>
    <hr class="rule short">
    <p class="intro-mission">${edgeLine(sub)}</p>`,
    1300,
    { cls: 'intro brief', style: `--rc: var(--${actor})` },
  );
}

function penRoleOrGuess() {
  const r = myRole();
  return (
    (S.phase === 'pick' && r === 'setter') ||
    (S.phase === 'draw' && r === 'artist') ||
    (S.phase === 'sabotage' && r === 'saboteur') ||
    (S.phase === 'guess' && r === 'guesser')
  );
}

setInterval(tickTimers, 100);

/** Ink spent by a role, read straight off the board (so undo gives it back). */
function inkUsed(role, skipActive = false) {
  return board.strokes
    .filter((s) => s.by === role && !(skipActive && s.key === board.active?.key))
    .reduce((a, s) => a + strokeInk(s), 0);
}

let inkWarned = null; // the phase the low-ink warning last sounded in

function updateMeter() {
  const role = S?.phase === 'draw' ? 'artist' : S?.phase === 'sabotage' ? 'saboteur' : null;
  const el = document.querySelector('.ink');
  if (!el || !role) return;
  const left = Math.max(0, 1 - inkUsed(role) / S.inkMax[role]);
  const level = left <= 0.001 ? 'out' : left < 0.15 ? 'critical' : left < 0.35 ? 'low' : left < 0.65 ? 'half' : 'full';
  const mine = el.classList.contains('mine');
  const fill = el.querySelector('.ink-fill');
  const ghost = el.querySelector('.ink-ghost');
  const w = `${(left * 100).toFixed(1)}%`;
  // Spending: the ghost lingers, then drains after it, like damage on a health bar. Refunds snap back.
  fill.style.width = w;
  if (parseFloat(ghost.style.width || '100') < left * 100) {
    ghost.style.transition = 'none';
    ghost.style.width = w;
    ghost.offsetWidth;
    ghost.style.transition = '';
  } else ghost.style.width = w;
  el.querySelector('.ink-num').textContent = `${level === 'out' ? 0 : Math.max(1, Math.round(left * 100))}%`;
  if (el.dataset.level !== level) {
    el.dataset.level = level;
    el.querySelector('.ink-status').textContent = INK_STATUS[level][mine ? 0 : 1];
  }
  if (mine && (level === 'critical' || level === 'out') && inkWarned !== lastPhaseKey) {
    inkWarned = lastPhaseKey;
    sfx.low();
  }
}

function updateTyping() {
  const el = document.querySelector('.type-tiles');
  if (!el) return;
  const text = myRole() === 'guesser' ? guessDraft : typingText;
  el.innerHTML = text
    ? [...text.toUpperCase()].map((c) => (c === ' ' ? '<span class="gap"></span>' : `<span>${esc(c)}</span>`)).join('')
    : '<span class="empty"></span>';
}

// ---------- events ----------

document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-action]');
  if (!a || a.disabled) return;
  const act = a.dataset.action;
  if (act === 'close-howto' && e.target !== a && !e.target.closest('.close')) return;
  if (act === 'close-face' && a.classList.contains('modal-back') && e.target !== a) return;
  sfx.pop();
  switch (act) {
    case 'create':
    case 'join':
      if (!saveName()) return;
      wantCreate = act === 'create';
      if (wantCreate) roomCode = null;
      connect();
      break;
    case 'home':
      if (S && !elsewhere && !confirm('Leave this room?')) return;
      location.href = `/${QS}`;
      break;
    case 'play-here':
      elsewhere = false;
      retry = 0;
      connect();
      render();
      break;
    case 'look':
      faceEdit = true;
      render();
      break;
    case 'face':
      setLook(encodeLook({ ...decodeLook(myLook), [a.dataset.k]: Number(a.dataset.v) }));
      break;
    case 'face-random':
      setLook(Math.floor(Math.random() * LOOKS));
      break;
    case 'close-face':
      faceEdit = false;
      render();
      break;
    case 'team':
      send({ t: 'team', team: a.dataset.team });
      break;
    case 'start':
      send({ t: 'start' });
      break;
    case 'lobby':
      send({ t: 'lobby' });
      break;
    case 'pick':
      send({ t: 'pick', i: Number(a.dataset.i) });
      break;
    case 'undo':
      undoLast();
      break;
    case 'colour':
      tool.c = a.dataset.c;
      tool.e = false;
      syncToolbar();
      break;
    case 'width':
      tool.w = Number(a.dataset.w);
      syncToolbar();
      break;
    case 'eraser':
      tool.e = !tool.e;
      syncToolbar();
      break;
    case 'clear':
      clearArt();
      break;
    case 'done':
      board.setPen(null);
      send({ t: 'done' });
      break;
    case 'next':
      send({ t: 'next' });
      break;
    case 'react':
      send({ t: 'react', e: a.dataset.e });
      break;
    case 'copy':
      navigator.clipboard?.writeText(a.dataset.link).then(() => toast('Link copied.'));
      break;
    case 'share':
      navigator.share?.({ title: 'twiddle.ink', text: 'Plue has a board for us. Room ' + S.code, url: a.dataset.link }).catch(() => {});
      break;
    case 'save':
      saveBoard(Number(a.dataset.n));
      break;
    case 'share-results':
      shareResults();
      break;
    case 'mute':
      setMuted(!isMuted());
      render();
      break;
    case 'howto':
      howto = true;
      render();
      break;
    case 'close-howto':
      howto = false;
      render();
      break;
  }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === 'join') {
    const code = document.getElementById('code').value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) return toast('Room codes are four letters.');
    if (!saveName()) return;
    roomCode = code;
    connect();
  }
  if (f === 'guess') {
    const text = document.getElementById('guess').value.trim();
    if (!text) return;
    send({ t: 'guess', text });
  }
});

// The room code is one real input laid over four boxes, so paste, backspace and
// phone keyboards behave normally; the boxes just show what's typed.
function paintCode() {
  const input = document.getElementById('code');
  if (!input) return;
  const v = input.value;
  const focused = document.activeElement === input;
  input.closest('.code-boxes').querySelectorAll('.box').forEach((b, i) => {
    b.textContent = v[i] || '';
    b.classList.toggle('filled', !!v[i]);
    b.classList.toggle('active', focused && i === Math.min(v.length, 3));
  });
}
document.addEventListener('focusin', (e) => e.target.id === 'code' && paintCode());
document.addEventListener('focusout', (e) => e.target.id === 'code' && paintCode());
document.addEventListener('selectionchange', () => {
  const c = document.getElementById('code');
  if (c && document.activeElement === c && c.selectionStart !== c.value.length) c.setSelectionRange(c.value.length, c.value.length);
});

let typingTimer = null;
document.addEventListener('input', (e) => {
  if (e.target.id === 'name') myName = e.target.value;
  if (e.target.id === 'code') {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    paintCode();
    // The fourth letter joins, as long as there's a name to join with.
    if (e.target.value.length === 4 && myName.trim()) e.target.form.requestSubmit();
  }
  if (e.target.id === 'guess') {
    guessDraft = e.target.value;
    updateTyping();
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => send({ t: 'typing', text: guessDraft }), 120);
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'z' && penRole() === 'artist') {
    e.preventDefault();
    undoLast();
  }
  // Pen shortcuts: 1–3 widths, E eraser, B back to the pen.
  const pen = penRole();
  if (pen && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) {
    if (['1', '2', '3'].includes(e.key)) tool.w = Number(e.key) - 1;
    else if (e.key.toLowerCase() === 'e' && pen === 'artist') tool.e = !tool.e;
    else if (e.key.toLowerCase() === 'b') tool.e = false;
    else return;
    syncToolbar();
  }
  if (e.key === 'Escape' && (howto || faceEdit)) {
    howto = faceEdit = false;
    render();
  }
});

function undoLast() {
  const mine = board.strokes.filter((s) => s.by === 'artist');
  const last = mine[mine.length - 1];
  if (!last) return;
  board.remove(last.key);
  updateMeter();
  send({ t: 'undo' });
}

/** Clear asks twice: the first tap arms it for two seconds. */
function clearArt() {
  if (Date.now() > clearArmed) {
    clearArmed = Date.now() + 2000;
    syncToolbar();
    toast('Tap again to clear the board.');
    setTimeout(syncToolbar, 2050);
    return;
  }
  clearArmed = 0;
  for (const s of board.strokes.filter((x) => x.by === 'artist')) board.remove(s.key);
  updateMeter();
  syncToolbar();
  send({ t: 'clear' });
}

function saveName() {
  const v = (document.getElementById('name')?.value ?? myName).trim();
  if (!v) {
    toast('Pick a name first.');
    document.getElementById('name')?.focus();
    return false;
  }
  myName = v.slice(0, 14);
  store.set(`sab.name${SEAT}`, myName);
  return true;
}

function saveBoard(n) {
  const s = S.history?.find((x) => x.n === n) ?? (S.set?.n === n ? S.set : null);
  if (!s || !s.word) return;
  shareCard(s, {
    artist: player(s.roles.artist)?.name ?? '?',
    saboteur: player(s.roles.saboteur)?.name ?? '?',
    guesser: player(s.roles.guesser)?.name ?? '?',
  });
}

function shareResults() {
  const grid = S.history.map((s) => (s.correct ? '🟩' : '🟥')).join('');
  const removed = S.removed.length ? `\nMissed: ${S.removed.map((r) => r.word).join(', ')}` : '';
  const text = `twiddle.ink\n${TEAM.A} ${S.scores.A} – ${S.scores.B} ${TEAM.B}\n${grid}${removed}\n${location.origin}`;
  if (navigator.share) navigator.share({ text }).catch(() => {});
  else navigator.clipboard?.writeText(text).then(() => toast('Results copied.'));
}

// ---------- flourishes ----------

function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function floatReaction(e) {
  const layer = document.getElementById('reactions-layer');
  if (!layer) return;
  const el = document.createElement('span');
  el.className = 'float-react';
  el.textContent = e;
  el.style.left = `${15 + Math.random() * 70}%`;
  layer.append(el);
  setTimeout(() => el.remove(), 1800);
}

function confetti() {
  const layer = document.createElement('div');
  layer.className = 'confetti';
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = i % 3 ? '#f5f5f7' : '#ff453a';
    p.style.animationDelay = `${Math.random() * 0.8}s`;
    layer.append(p);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 3500);
}

function flash() {
  document.body.classList.remove('flash');
  void document.body.offsetWidth;
  document.body.classList.add('flash');
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

// ---------- boot ----------

render();
// A heartbeat, so idle connections aren't dropped along the way.
setInterval(() => {
  if (ws && ws.readyState === 1) ws.send('{"t":"ping"}');
}, 30000);

if (roomCode && myName) connect(); // returning to a room link with a name: rejoin straight away
