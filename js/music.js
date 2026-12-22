// Background music: a small YouTube player that starts when you sit down at a table.
// Each player's browser plays it on its own; it isn't synced between players.
// Browsers may block sound that starts without a click, so a Play button appears if that happens.

// What plays, by table type (chosen when the table is created):
// - private (Tam version): your group's YouTube Music playlist
//   (music.youtube.com/playlist?list=OLAK5uy_lFcm10yvi8qRycgNZCYYs8zRSVYamePy8)
// - public (Gen version): a YouTube Music playlist
//   (music.youtube.com/playlist?list=RDCLAK5uy_kb7EBi6y3GrtJri4_ZH56Ms786DFEimbM)
const SOURCES = {
  private: { list: 'OLAK5uy_lFcm10yvi8qRycgNZCYYs8zRSVYamePy8' },
  public: { list: 'RDCLAK5uy_kb7EBi6y3GrtJri4_ZH56Ms786DFEimbM' },
};
let mode = 'private';
const VOLUME = 40;

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

let apiReady = null;
let player = null;
let dock = null;
let errors = 0;
let muted = store.get('judgement.muted') === '1';
let off = store.get('judgement.music') === 'off';

function loadApi() {
  if (apiReady) return apiReady;
  apiReady = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) { resolve(); return; }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiReady = null; reject(new Error('YouTube could not load')); };
    document.head.appendChild(s);
  });
  return apiReady;
}

function buildDock() {
  dock = document.createElement('aside');
  dock.className = 'music';
  dock.setAttribute('aria-label', 'Background music');
  dock.innerHTML = `
    <div class="music-bar">
      <span class="music-title">♪ Table music</span>
      <span class="music-msg" role="status"></span>
      <button class="mbtn" data-m="play" hidden>▶ Play</button>
      <button class="mbtn" data-m="mute"></button>
      <button class="mbtn" data-m="off" aria-label="Turn music off">Off</button>
      <button class="mbtn" data-m="on" hidden>Turn music on</button>
    </div>
    <div class="music-frame"><div id="yt-player"></div></div>`;
  document.body.appendChild(dock);
  dock.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    const a = b.dataset.m;
    if (a === 'play') tryPlay();
    if (a === 'mute') setMuted(!muted);
    if (a === 'off') { off = true; store.set('judgement.music', 'off'); destroyPlayer(); paint(); }
    if (a === 'on') { off = false; store.set('judgement.music', 'on'); createPlayer(); paint(); }
  });
}

function q(sel) { return dock && dock.querySelector(sel); }

function paint(msg = '') {
  if (!dock) return;
  dock.classList.toggle('is-off', off);
  q('[data-m=mute]').textContent = muted ? 'Unmute' : 'Mute';
  q('[data-m=mute]').hidden = off;
  q('[data-m=off]').hidden = off;
  q('[data-m=on]').hidden = !off;
  q('.music-msg').textContent = msg;
  if (off) q('[data-m=play]').hidden = true;
}

function setMuted(m) {
  muted = m;
  store.set('judgement.muted', m ? '1' : '0');
  if (player) {
    try { if (m) player.mute(); else { player.unMute(); player.setVolume(VOLUME); } } catch { /* not ready */ }
  }
  paint();
}

async function createPlayer() {
  if (player) return;
  errors = 0;
  // The YouTube API replaces this element with its iframe, so give it a fresh one.
  q('.music-frame').innerHTML = '<div id="yt-player"></div>';
  try { await loadApi(); } catch { paint('Music couldn’t load.'); return; }
  if (off || !dock || player) return;
  const src = SOURCES[mode] || SOURCES.private;
  const vars = { autoplay: 1, playsinline: 1, rel: 0 };
  if (src.list) Object.assign(vars, { list: src.list, listType: 'playlist', loop: 1 });
  player = new window.YT.Player('yt-player', {
    width: '100%', height: '100%',
    ...(src.video ? { videoId: src.video } : {}),
    playerVars: vars,
    events: {
      onReady: (e) => {
        if (muted) e.target.mute(); else { e.target.unMute(); e.target.setVolume(VOLUME); }
        e.target.playVideo();
        setTimeout(checkPlaying, 2000);
      },
      onStateChange: (e) => {
        if (e.data === 1) { errors = 0; setTimeout(checkPlaying, 300); }
        // When the playlist ends, start again from the first song.
        if (e.data === 0) { try { if ((SOURCES[mode] || {}).list) player.playVideoAt(0); else player.playVideo(); } catch { /* ignore */ } }
      },
      onError: () => {
        errors++;
        if (errors > 3) { paint('This playlist can’t play here.'); return; }
        try { player.nextVideo(); } catch { /* ignore */ }
      },
    },
  });
}

// ---- Autoplay unblocking ----
// Browsers only allow sound after the person has clicked or tapped the page.
// If the music was blocked, start it on their next tap anywhere (bidding,
// playing a card...) and show a prompt at the top of the screen until then.
let nudge = null;
let armed = false;
let tries = 0;

function isPlaying() {
  try {
    const s = player.getPlayerState();
    return (s === 1 || s === 3) && (muted || !player.isMuted());
  } catch { return false; }
}

function checkPlaying() {
  if (!player || off) return;
  if (isPlaying()) { unblock(); return; }
  blocked();
}

function blocked() {
  if (!nudge) {
    nudge = document.createElement('button');
    nudge.className = 'music-nudge';
    nudge.type = 'button';
    nudge.addEventListener('click', (e) => { e.stopPropagation(); tryPlay(true); });
    document.body.appendChild(nudge);
  }
  nudge.textContent = tries > 1 ? '♪ Tap the music video at the bottom to start it' : '♪ Tap anywhere to start the table music';
  if (dock) q('[data-m=play]').hidden = false;
  paint('Music is waiting for a tap.');
  if (!armed) {
    armed = true;
    for (const ev of ['pointerdown', 'keydown', 'touchend']) document.addEventListener(ev, onAnyTap, true);
  }
}

function onAnyTap(e) {
  if (e.target.closest && e.target.closest('.music-nudge')) return;
  tryPlay(false);
}

function tryPlay(fromNudge) {
  if (!player) return;
  tries++;
  try {
    if (!muted) { player.unMute(); player.setVolume(VOLUME); }
    player.playVideo();
  } catch { /* not ready yet */ }
  setTimeout(() => {
    if (isPlaying()) { unblock(); return; }
    // Some phones (iPhones especially) only start a video tapped directly.
    if (fromNudge && dock) dock.scrollIntoView({ behavior: 'smooth', block: 'center' });
    blocked();
  }, 1200);
}

function unblock() {
  tries = 0;
  if (armed) {
    armed = false;
    for (const ev of ['pointerdown', 'keydown', 'touchend']) document.removeEventListener(ev, onAnyTap, true);
  }
  if (nudge) { nudge.remove(); nudge = null; }
  if (dock) { q('[data-m=play]').hidden = true; paint(); }
}

function destroyPlayer() {
  unblock();
  if (player) { try { player.destroy(); } catch { /* ignore */ } player = null; }
  const f = q('.music-frame');
  if (f) f.innerHTML = '';
}

/**
 * Show the music player and play the music for this table type ('private' or 'public'),
 * unless the person turned music off. Safe to call often: it only acts when something changed.
 */
export function start(tableMode = 'private') {
  const m = tableMode === 'public' ? 'public' : 'private';
  if (dock && m === mode) return;
  if (m !== mode) destroyPlayer();
  mode = m;
  if (!dock) buildDock();
  paint();
  if (!off) createPlayer();
}

/** Leaving the table: stop the music and remove the player. */
export function stop() {
  destroyPlayer();
  if (dock) { dock.remove(); dock = null; }
}
