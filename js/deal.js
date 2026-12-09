// Dealing animation: card backs fly from the dealer's seat to every player,
// round-robin starting left of the dealer, with a "Dealing round N" label.
// It draws in its own layer outside the table, so the table can redraw underneath.

const PER_PLAYER_MAX = 3; // cards drawn per player (dealing all 10 x 8 would take too long)
const GAP = 70; // ms between cards
const FLIGHT = 420; // ms per card

let layer = null;
let cleanup = 0;

function getLayer() {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'deal-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  return layer;
}

const centre = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2 + window.scrollX, y: r.top + r.height / 2 + window.scrollY };
};

/** Animate dealing round `round` for n players from seat `dealer`. Returns the time it takes, in ms. */
export function animateDeal(dealer, n, round) {
  const table = document.querySelector('.table');
  const from = document.querySelector(`.seat[data-p="${dealer}"]`);
  if (!table || !from) return 0;
  const L = getLayer();
  L.innerHTML = '';
  clearTimeout(cleanup);

  const mid = centre(table);
  const label = document.createElement('div');
  label.className = 'deal-label';
  label.textContent = `Dealing round ${round}`;
  label.style.left = `${mid.x}px`;
  label.style.top = `${mid.y}px`;
  L.appendChild(label);

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const each = Math.min(round, PER_PLAYER_MAX);
  const total = reduced ? 0 : each * n;
  const start = centre(from);
  for (let k = 0; k < total; k++) {
    const p = (dealer + 1 + k) % n;
    const seat = document.querySelector(`.seat[data-p="${p}"]`);
    if (!seat) continue;
    const to = centre(seat);
    const c = document.createElement('div');
    c.className = 'card back deal-card';
    c.style.left = `${start.x}px`;
    c.style.top = `${start.y}px`;
    L.appendChild(c);
    const spin = (k % 2 ? 1 : -1) * (8 + (k % 3) * 6);
    c.animate([
      { transform: 'translate(-50%, -50%) rotate(0deg) scale(.8)', opacity: 0 },
      { transform: 'translate(-50%, -50%) rotate(0deg) scale(.9)', opacity: 1, offset: 0.12 },
      { transform: `translate(calc(-50% + ${to.x - start.x}px), calc(-50% + ${to.y - start.y}px)) rotate(${spin}deg) scale(.7)`, opacity: 1, offset: 0.85 },
      { transform: `translate(calc(-50% + ${to.x - start.x}px), calc(-50% + ${to.y - start.y}px)) rotate(${spin}deg) scale(.6)`, opacity: 0 },
    ], { duration: FLIGHT, delay: k * GAP, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
  }
  const ms = Math.max(900, total * GAP + FLIGHT);
  cleanup = setTimeout(() => { L.innerHTML = ''; }, ms + 150);
  return ms;
}

export function stopDeal() {
  clearTimeout(cleanup);
  if (layer) layer.innerHTML = '';
}
