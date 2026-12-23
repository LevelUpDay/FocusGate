// node tests/rules.test.mjs — kengaytma qoidalari (agent/core_test.go dagi Pomodoro sinovi bilan bir xil sonlar)
import assert from 'node:assert/strict';
import { pomoAt, focusOn, check, clock, now, dayKey } from '../extension/rules.js';
const m = 60000, p = { start: 1000 * m, work: 25, brk: 5, long: 15, every: 2, rounds: 3 };
const at = (x) => { const r = pomoAt(p, (1000 + x) * m); return r && [r.work, r.round, r.end / m - 1000]; };
assert.deepEqual([-1, 0, 25, 30, 55, 70, 95].map(at), [null, [true, 1, 25], [false, 1, 30], [true, 2, 55], [false, 2, 70], [true, 3, 95], null]);
const cfg = { pomo: p, calEvents: [{ s: 2000 * m, e: 2010 * m }], focusApps: [{ app: 'site:youtube', on: true }] };
assert.deepEqual([1001, 1026, 2005, 2010].map((x) => focusOn(cfg, new Date(x * m))), [true, false, true, false]);
assert.equal(check(cfg, 'site:youtube', 0, new Date(1001 * m)).reason, 'focus');
assert.equal(check(cfg, 'site:youtube', 0, new Date(1026 * m)), null);
clock.off = -864e5; assert.equal(dayKey(), dayKey(new Date(Date.now() - 864e5))); assert.ok(Math.abs(now() - Date.now() + 864e5) < 50);
console.log('rules ok');
