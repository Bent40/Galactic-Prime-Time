// node --experimental-detect-module client/src/api.test.mjs
import { staleTokenKeys } from './staleToken.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const store = o => ({ getItem: k => (k in o ? o[k] : null) });
const exp = { error: 'Invalid or expired token' };
ok(staleTokenKeys(store({ token: 'p' }), 'p', exp).join() === 'token,username,userId', 'player token dropped');
ok(staleTokenKeys(store({ adminToken: 'a' }), 'a', exp).join() === 'adminToken,adminUsername', 'admin token dropped');
ok(staleTokenKeys(store({ token: 'p', adminToken: 'a' }), 'a', exp).join() === 'adminToken,adminUsername', 'only the rejected one');
ok(staleTokenKeys(store({ token: 'p' }), 'other', exp).length === 0, 'a token not stored is ignored (no reload loop)');
ok(staleTokenKeys(store({ token: 'p' }), 'p', { error: 'You are not seated at this table' }).length === 0, '403-style errors ignored');
ok(staleTokenKeys(store({ token: 'p' }), 'p', { error: 'No token provided' }).length === 3, 'no-token body counts');
ok(staleTokenKeys(store({ token: 'p' }), 'p', null).length === 0, 'null body');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
