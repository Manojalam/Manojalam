import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--outDir', '.tmp/save-retry-test', '--module', 'commonjs', '--target', 'ES2020', '--skipLibCheck', 'src/lib/storage/save-retry.ts'], { stdio: 'inherit' });
const { retryBoardSave } = createRequire(import.meta.url)('../.tmp/save-retry-test/save-retry.js');
const delays = [];
let calls = 0;
const acknowledgement = { updated_at: 'confirmed-revision' };
assert.equal(await retryBoardSave(async () => {
  if (++calls < 3) throw { message: 'upstream request timeout' };
  return acknowledgement;
}, async ms => { delays.push(ms); }), acknowledgement);
assert.deepEqual(delays, [1000, 2000]);
for (const error of [{ code: 'PT409', status: 504 }, { code: '40001' }, { code: '42501' }, { code: 'PGRST202' }, { message: 'Invalid object part.' }]) {
  calls = 0;
  await assert.rejects(retryBoardSave(async () => { calls++; throw error; }, async () => assert.fail('must not retry')), e => e === error);
  assert.equal(calls, 1);
}
for (const error of [{ status: 504 }, { code: '57014' }, { message: 'Failed to fetch' }]) {
  calls = 0;
  await assert.rejects(retryBoardSave(async () => { calls++; throw error; }, async () => {}), e => e === error);
  assert.equal(calls, 3, 'persistent outages must stop without acknowledging a save');
}
console.log('Save retry tests passed: recovery, bounded failures, and non-retryable errors.');
