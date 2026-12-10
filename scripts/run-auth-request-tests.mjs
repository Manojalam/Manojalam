import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const exports = {};
new Function('exports', ts.transpileModule(readFileSync('src/lib/supabase/verified-user.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(exports);
const { getVerifiedUser } = exports;
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
function fixture() {
  let session = { access_token: 'first-token', user: { id: 'first-user' } };
  let sessionError = null;
  let gate = null;
  const calls = [];
  const client = { auth: {
    getSession: async () => ({ data: { session }, error: sessionError }),
    getUser: async () => {
      const captured = session;
      calls.push(captured?.access_token);
      if (gate) await gate.promise;
      return captured ? { data: { user: captured.user }, error: null }
        : { data: { user: null }, error: new Error('No session') };
    },
  } };
  return { client, calls, setSession: value => { session = value; }, setError: value => { sessionError = value; }, setGate: value => { gate = value; } };
}

const first = fixture();
const gate = deferred();
first.setGate(gate);
const concurrent = Array.from({ length: 6 }, () => getVerifiedUser(first.client));
await Promise.resolve();
assert.equal(first.calls.length, 1, 'six simultaneous account checks share one server verification');
gate.resolve();
assert.ok((await Promise.all(concurrent)).every(result => result.data.user.id === 'first-user'));
await getVerifiedUser(first.client);
assert.equal(first.calls.length, 2, 'completed results are not cached');

const changing = fixture();
const oldGate = deferred();
changing.setGate(oldGate);
const oldRequest = getVerifiedUser(changing.client);
await Promise.resolve();
changing.setSession({ access_token: 'second-token', user: { id: 'second-user' } });
const newRequest = getVerifiedUser(changing.client);
await Promise.resolve();
assert.equal(changing.calls.length, 2, 'another account does not inherit the previous in-flight result');
changing.setGate(null);
oldGate.resolve();
assert.equal((await oldRequest).data.user.id, 'second-user', 'the old request also rejects a stale account identity');
assert.equal((await newRequest).data.user.id, 'second-user');

const failedAccountGate = deferred();
let currentAccount = { access_token: 'old-account', user: { id: 'old-user' } };
const failedAccountClient = { auth: {
  getSession: async () => ({ data: { session: currentAccount }, error: null }),
  getUser: async () => {
    if (currentAccount.access_token === 'old-account') {
      await failedAccountGate.promise;
      return { data: { user: null }, error: new Error('Old session expired') };
    }
    return { data: { user: currentAccount.user }, error: null };
  },
} };
const failedOldAccount = getVerifiedUser(failedAccountClient);
await Promise.resolve();
currentAccount = { access_token: 'new-account', user: { id: 'new-user' } };
failedAccountGate.resolve();
assert.equal((await failedOldAccount).data.user.id, 'new-user', 'an expired old request must not hide a newly signed-in account');

const signingOut = fixture();
const signOutGate = deferred();
signingOut.setGate(signOutGate);
const pendingSignOut = getVerifiedUser(signingOut.client);
await Promise.resolve();
signingOut.setSession(null);
signingOut.setGate(null);
signOutGate.resolve();
assert.equal((await pendingSignOut).data.user, null, 'sign-out during verification cannot restore the previous account');

const failed = fixture();
const failedGate = deferred();
failed.setGate(failedGate);
const rejected = getVerifiedUser(failed.client);
await Promise.resolve();
failedGate.reject(new Error('Network failed'));
await assert.rejects(rejected, /Network failed/);
failed.setGate(null);
assert.equal((await getVerifiedUser(failed.client)).data.user.id, 'first-user');
assert.equal(failed.calls.length, 2, 'a failed request does not poison later verification');
const authFailure = new Error('Session unavailable');
failed.setError(authFailure);
assert.equal((await getVerifiedUser(failed.client)).error, authFailure);
assert.equal(failed.calls.length, 2, 'a failed session read does not attempt an unauthenticated fallback');

const isolatedA = fixture();
const isolatedB = fixture();
await Promise.all([getVerifiedUser(isolatedA.client), getVerifiedUser(isolatedB.client)]);
assert.equal(isolatedA.calls.length, 1);
assert.equal(isolatedB.calls.length, 1, 'separate clients never share pending verification');
console.log('PASS: concurrent auth request deduplication; no completed-result cache; account change/sign-out races; failure retry; session errors; client isolation.');
