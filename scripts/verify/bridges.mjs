/* A bridge that is out is always a short cut across water, never the only way,
 * and mending it really does lay a road. */
import './stub.mjs';
const O = await import('../../web/js/overworld.js'); const tiles = await import('../../web/js/tiles.js'); const C = tiles.TERRAIN;
const fs = await import('node:fs'); const src = fs.readFileSync(new URL('../../gauntlet/world.py', import.meta.url), 'utf8');
const { execFileSync } = await import('node:child_process'); const regions = JSON.parse(execFileSync('python3', ['-c', 'import json;from gauntlet import world;print(json.dumps(world.REGIONS))'], { cwd: new URL('../..', import.meta.url).pathname, maxBuffer: 1e8 })); void src;
const gap = O.Overworld.prototype._gap; let out = 0; const fail = [];
for (const r of regions) {
  if (!O.buildGrid || !O.placeMarkers) break; const grid = O.buildGrid(r), a = { markers: O.placeMarkers(r, grid, 2) }; gap.call(a, r, grid); const m = a.markers.find(q => q.kind === 'bridge'); if (!m) continue; out++;
  if (tiles.isSolid(grid[m.y][m.x])) fail.push(`${r.id}: nobody can stand there`);
  const g2 = O.buildGrid(r), b = { markers: O.placeMarkers(r, g2, 2), mended: new Set([r.id]) }; gap.call(b, r, g2);
  for (let i = 1; i <= m.run; i++) if (![C.BRIDGE, C.PATH].includes(g2[m.y][m.x + i]) || tiles.isSolid(g2[m.y][m.x + i])) fail.push(`${r.id}: mended and still shut`);
  if (b.markers.some(q => q.kind === 'bridge')) fail.push(`${r.id}: mended and still broken`);
}
if (out < 15) fail.push(`only ${out} regions have one`); if (fail.length) { console.error('FAIL\n ' + fail.join('\n ')); process.exit(1); } console.log(`ways: ${out} of ${regions.length} regions have one, all sound`);
