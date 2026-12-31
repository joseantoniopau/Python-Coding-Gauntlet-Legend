/* No two creatures say the same thing. */
import './stub.mjs';
import { execFileSync } from 'node:child_process';
const { voiceOf } = await import('../../web/js/audio.js');
const names = JSON.parse(execFileSync('python3', ['-c', 'import json;from gauntlet import adventure;print(json.dumps(sorted(adventure.CREATURES)))'], { cwd: new URL('../..', import.meta.url).pathname }));
const seen = new Map(), bad = [];
for (const n of names) { const v = JSON.stringify(voiceOf(n)); if (seen.has(v)) bad.push(`${n} = ${seen.get(v)}`); seen.set(v, n); if (v !== JSON.stringify(voiceOf(n))) bad.push(`${n} changes its mind`); }
if (bad.length) { console.error('FAIL ' + bad.join(', ')); process.exit(1); } console.log(`voices: ${names.length} creatures, ${seen.size} voices`);
