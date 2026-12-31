/* Into the fight: the field you were standing in rushes at you and breaks.
 *
 * It lies over the battle screen, which is already there and already live, so
 * it costs nobody a frame of waiting and takes no clicks. */
export function battleWipe(source, { boss = false } = {}) {
  try {
    const W = 960, H = 540, r = source.getBoundingClientRect(); if (!r.width || !r.height) return;
    const shot = document.createElement('canvas'); shot.width = W; shot.height = H; shot.getContext('2d').drawImage(source, 0, 0, W, H);
    const c = document.createElement('canvas'); c.width = W; c.height = H; c.setAttribute('aria-hidden', 'true');
    c.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:60;pointer-events:none`; document.body.appendChild(c);
    const x = c.getContext('2d'), N = boss ? 9 : 7, t0 = performance.now(), A = boss ? 620 : 380, B = boss ? 620 : 430;
    const frame = (now) => {
      const t = now - t0; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
      if (t < A) {
        const k = t / A, z = 1 + k * k * .55;
        for (let i = 0; i < 6; i++) { const q = z * (1 + i * .028 * k); x.globalAlpha = i ? .3 : 1; x.setTransform(q, 0, 0, q, W / 2 * (1 - q), H * .52 * (1 - q)); x.drawImage(shot, 0, 0); }
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = Math.max(0, Math.sin(k * Math.PI * (boss ? 3 : 2))) * .55; x.fillStyle = boss ? '#ff4a3c' : '#fff4d8'; x.fillRect(0, 0, W, H); x.globalAlpha = 1;
      } else if (t < A + B) {
        const k = (t - A) / B, z = 1.55;
        for (let i = 0; i < N; i++) {
          const e = Math.min(1, Math.max(0, k * 1.5 - i / N * .5)), d = e * e * W * 1.3 * (i % 2 ? 1 : -1), y0 = i / N * H, y1 = (i + 1) / N * H + 1, s = 46;
          x.save(); x.translate(d, 0); x.beginPath(); x.moveTo(-40, y0 + s); x.lineTo(W + 40, y0 - s); x.lineTo(W + 40, y1 - s); x.lineTo(-40, y1 + s); x.clip();
          x.save(); x.transform(z, 0, 0, z, W / 2 * (1 - z), H * .52 * (1 - z)); x.drawImage(shot, 0, 0); x.restore();
          x.strokeStyle = boss ? 'rgba(255,120,90,.9)' : 'rgba(255,236,190,.9)'; x.lineWidth = 3; x.beginPath(); x.moveTo(-40, y0 + s); x.lineTo(W + 40, y0 - s); x.stroke(); x.restore();
        }
      } else { c.remove(); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame); setTimeout(() => c.remove(), A + B + 1500);
  } catch (e) { /* a cut is a perfectly good transition */ }
}
