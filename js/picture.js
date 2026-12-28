// Draws the final results as a picture to share in a group chat.
// Everything is drawn in the player's browser; nothing is uploaded anywhere.

const W = 1080, PAD = 64, ROW = 104;
const SERIF = '"DM Serif Display", Georgia, serif', SANS = 'Figtree, system-ui, sans-serif';

function rounded(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Shorten with "…" to fit, without cutting an emoji in half. */
function clip(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  const chars = Array.from(text);
  while (chars.length && g.measureText(`${chars.join('')}…`).width > max) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/** Break text into lines at spaces. */
function wrap(g, text, max) {
  const lines = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && g.measureText(`${last} ${word}`).width <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Draw text as large as fits between two sizes, then shorten it if it still doesn't. */
function fitted(g, text, x, y, max, size, min, font) {
  for (; size > min; size -= 2) { g.font = font(size); if (g.measureText(text).width <= max) break; }
  g.font = font(size);
  g.fillText(clip(g, text, max), x, y);
}

/**
 * d: { sub, headline, points, rows: [{ badge, name, score, hits }], ace: { title, detail } | null, link }
 * Resolves to { jpeg, png }: the JPEG is far smaller, for sharing; browsers can only copy PNGs.
 */
export async function resultsPicture(d) {
  // Use the site's fonts if they're available; the fallbacks look fine too.
  await Promise.race([
    Promise.all([`80px ${SERIF}`, `600 40px ${SANS}`, `800 40px ${SANS}`].map((f) => document.fonts.load(f))).catch(() => {}),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  // The shout-out goes on as many lines as its names need.
  const aceFont = `800 40px ${SANS}`;
  g.font = aceFont;
  const aceLines = d.ace ? wrap(g, `🎯 ${d.ace.title}`, W - 2 * PAD) : [];
  const top = 440, aceH = d.ace ? 104 + aceLines.length * 52 : 0;
  const H = top + d.rows.length * ROW + 36 + aceH + 96;
  c.width = W; c.height = H;
  g.textBaseline = 'alphabetic';

  // Felt, with faint suits in the corner
  const bg = g.createRadialGradient(W / 2, 200, 80, W / 2, 200, Math.max(W, H));
  bg.addColorStop(0, '#1f7a50'); bg.addColorStop(0.45, '#124a32'); bg.addColorStop(1, '#08251a');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.font = `54px ${SANS}`;
  ['♠', '♥', '♣', '♦'].forEach((s, i) => { g.fillStyle = i % 2 ? 'rgba(255,110,118,.75)' : 'rgba(245,241,230,.6)'; g.fillText(`${s}\uFE0E`, W - PAD - 26 - (3 - i) * 66, 122); });

  g.textAlign = 'left';
  g.fillStyle = '#f5f1e6'; g.font = `80px ${SERIF}`; g.fillText('Judgement', PAD, 126);
  g.fillStyle = '#bcd6c8'; g.font = `600 32px ${SANS}`; g.fillText(clip(g, d.sub, W - 2 * PAD), PAD, 180);

  // Winner
  g.textAlign = 'center';
  g.fillStyle = '#f2c14e'; fitted(g, `👑 ${d.headline}`, W / 2, 304, W - 2 * PAD, 92, 52, (s) => `${s}px ${SERIF}`);
  g.fillStyle = '#f5f1e6'; g.font = `600 42px ${SANS}`; g.fillText(d.points, W / 2, 372);

  // Everyone, highest score first
  d.rows.forEach((r, i) => {
    const y = top + i * ROW, mid = y + (ROW - 12) / 2, first = r.badge === '👑';
    rounded(g, PAD, y, W - 2 * PAD, ROW - 12, 20);
    g.fillStyle = first ? 'rgba(242,193,78,.20)' : 'rgba(0,0,0,.28)'; g.fill();
    if (first) { g.strokeStyle = '#f2c14e'; g.lineWidth = 3; g.stroke(); }
    g.textAlign = 'center'; g.fillStyle = '#bcd6c8'; g.font = `800 40px ${SANS}`; g.fillText(r.badge, PAD + 56, mid + 15);
    g.textAlign = 'right'; g.fillStyle = r.score < 0 ? '#ffb3a8' : '#f5f1e6'; g.font = `800 50px ${SANS}`;
    const score = String(r.score).replace('-', '−'); g.fillText(score, W - PAD - 30, mid + 18);
    g.fillStyle = '#bcd6c8'; g.font = `600 28px ${SANS}`; g.fillText(r.hits, W - PAD - 190, mid + 10);
    const room = W - PAD - 190 - g.measureText(r.hits).width - 28 - (PAD + 108);
    g.textAlign = 'left'; g.fillStyle = '#f5f1e6'; g.font = `800 42px ${SANS}`; g.fillText(clip(g, r.name, room), PAD + 108, mid + 15);
  });

  let y = top + d.rows.length * ROW + 24;
  g.textAlign = 'center';
  if (d.ace) {
    g.fillStyle = '#f5f1e6'; g.font = aceFont;
    aceLines.forEach((line, i) => g.fillText(line, W / 2, y + 54 + i * 52));
    g.fillStyle = '#bcd6c8'; g.font = `600 32px ${SANS}`; g.fillText(d.ace.detail, W / 2, y + 50 + aceLines.length * 52);
    y += aceH;
  }
  g.fillStyle = '#bcd6c8'; g.font = `600 30px ${SANS}`; g.fillText(clip(g, `Play at ${d.link}`, W - 2 * PAD), W / 2, y + 48);

  const blob = (type, quality) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made'))), type, quality));
  const [jpeg, png] = await Promise.all([blob('image/jpeg', 0.92), blob('image/png')]);
  return { jpeg, png };
}
