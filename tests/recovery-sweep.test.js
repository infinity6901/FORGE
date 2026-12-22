import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRecoverySweepInput,
  runRecoverySweep,
} from '../tgcloud/lib/processing/recovery-sweep.js';

test('recovery sweep applies bounded defaults', () => {
  assert.deepEqual(normalizeRecoverySweepInput({ now: 123 }), { now: 123, limit: 100 });
});

test('recovery sweep clamps oversized batches', () => {
  assert.deepEqual(normalizeRecoverySweepInput({ now: 123, limit: 900 }), { now: 123, limit: 500 });
});

test('recovery sweep rejects invalid limits and timestamps', () => {
  assert.throws(() => normalizeRecoverySweepInput({ limit: 0 }), /positive safe integer/);
  assert.throws(() => normalizeRecoverySweepInput({ now: -1 }), /non-negative safe integer/);
});

test('recovery sweep runs expiry and stale-lease recovery with the same bound', async () => {
  const calls = [];
  const result = await runRecoverySweep({
    input: { now: 5000, limit: 25 },
    expireDueJobs: async (now, limit) => { calls.push(['expire', now, limit]); return 3; },
    recoverExpiredLeases: async (now, limit) => { calls.push(['recover', now, limit]); return 2; },
  });
  assert.deepEqual(calls, [['expire', 5000, 25], ['recover', 5000, 25]]);
  assert.deepEqual(result, { expired: 3, recovered: 2, limit: 25, now: 5000 });
});

test('recovery sweep fails closed when either operation is missing or malformed', async () => {
  await assert.rejects(() => runRecoverySweep({ input: {}, expireDueJobs: async () => 0 }), /both durable recovery operations/);
  await assert.rejects(() => runRecoverySweep({
    input: {}, expireDueJobs: async () => -1, recoverExpiredLeases: async () => 0,
  }), /invalid count/);
});
