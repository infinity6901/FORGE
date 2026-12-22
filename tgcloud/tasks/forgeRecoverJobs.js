import { expireDueJobs, recoverExpiredLeases } from '../lib/processing/job-store.js';
import { runRecoverySweep } from '../lib/processing/recovery-sweep.js';

// Scheduled every five minutes. SQLite is the source of truth; repeated sweeps
// are safe because each row transition is guarded by its observed state/lease.
export default async function forgeRecoverJobs(input = {}) {
  const result = await runRecoverySweep({
    expireDueJobs,
    recoverExpiredLeases,
    input: { limit: input.limit ?? 100 },
  });
  console.info('FORGE recovery sweep completed', {
    expired: result.expired,
    recovered: result.recovered,
    limit: result.limit,
  });
}
