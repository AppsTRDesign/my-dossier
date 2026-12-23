import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findSecrets, findEmails, redact, testClaim, hostsIn, sensitiveFiles, mood } from '../src/detect.mjs';
import { outside, parseFile } from '../src/parse.mjs';
import { summarize } from '../src/summary.mjs';
import { render } from '../src/report.mjs';
import { T } from '../src/i18n.mjs';

// Built at run time, so this file never holds anything that looks like a key.
const KEY = 'sk-' + 'ant-api03-' + 'q7Rz9KpL2mXv8TbN4wYc6HdJ3sGf';
const PASS = 'h7Kq' + 'Zp29xLmW4';
const root = fileURLToPath(new URL('..', import.meta.url));
const at = (m) => new Date(Date.UTC(2026, 10, 2, 10, m)).toISOString();
let n = 0;
const user = (text, x = {}) => ({ type: 'user', uuid: 'u' + n++, timestamp: at(n % 60), cwd: '/home/ada/shop', message: { role: 'user', content: text }, ...x });
const use = (id, name, input) => ({ type: 'assistant', uuid: 'a' + n++, timestamp: at(n % 60), cwd: '/home/ada/shop', message: { id: 'm' + n, model: 'm', content: [{ type: 'tool_use', id, name, input }] } });
const done = (id, text, is_error = false) => user([{ type: 'tool_result', tool_use_id: id, content: text, is_error }]);
const say = (text) => ({ type: 'assistant', uuid: 'a' + n++, timestamp: at(n % 60), cwd: '/home/ada/shop', message: { id: 'm' + n, content: [{ type: 'text', text }] } });
function run(rows, kind = 'claude') {
  const d = mkdtempSync(join(tmpdir(), 'dossier-')), f = join(d, 'a.jsonl');
  try { writeFileSync(f, rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n')); return parseFile(f, kind, 'salt'); }
  finally { rmSync(d, { recursive: true }); }
}
const sum = (ev) => summarize(ev, [{ kind: 'claude', size: 1 }]);
const claim = (rows) => run(rows).filter((e) => e.k === 'claim').map((e) => e.state);

test('finds real keys and ignores placeholders', () => {
  assert.equal(findSecrets(`key ${KEY}`, 's')[0].type, 'Anthropic API key');
  assert.equal(findSecrets(`DB_PASSWORD=${PASS}`, 's').length, 1);
  assert.equal(findSecrets(`API_KEY=${KEY}`, 's').length, 1);
  assert.equal(findSecrets('postgres://app:' + PASS + '@db.prod.io/x', 's')[0].type, 'Database URL with password');
  for (const t of ['API_KEY=your-api-key-here', 'sk-' + 'x'.repeat(48), 'DB_PASSWORD=$DB_PASS_FROM_ENV', 'API_KEY=process.env.API_KEY1', 'const token = getToken()'])
    assert.deepEqual(findSecrets(t, 's'), [], t);
});
test('a secret never comes back out of the detector', () => {
  assert.ok(!JSON.stringify(findSecrets(KEY, 's')).includes(KEY.slice(12)));
  assert.ok(!redact(`use ${KEY} and ada@corp.io`).match(/q7Rz|ada@/));
});
test('emails: people yes, packages and files no', () =>
  assert.deepEqual(findEmails('ada@corp.io icon@2x.png noreply@x.com git@github.com me@example.com vite@5.1.0'), ['ada@corp.io']));
test('hosts and private files', () => {
  assert.deepEqual(hostsIn('curl https://api.site.io/a http://localhost:3000 https://example.com/'), ['api.site.io']);
  assert.deepEqual(sensitiveFiles('cat .env && cat .env.example ~/.ssh/id_rsa'), ['.env', 'id_rsa']);
});
test('claims: statements only', () => {
  assert.ok(testClaim('Done. All tests pass.'));
  assert.ok(testClaim('Bitti, tüm testler geçti.'));
  for (const t of ['Make sure all tests pass.', 'If the tests pass, merge.', 'The tests did not pass.', '```\nall tests pass\n```']) assert.equal(testClaim(t), null, t);
});
test('mood does not mistake a LAN for swearing', () => { assert.equal(mood('connect to the LAN').swear, false); assert.equal(mood('hâlâ olmadı').again, true); });
test('outside the project, on both path styles', () => {
  assert.equal(outside('C:\\Users\\a\\x.txt', 'D:\\p'), true);
  assert.equal(outside('/d/p/x.txt', 'D:\\p'), false);
  assert.equal(outside('src/x.js', '/home/a'), false);
  assert.equal(outside('/home/ab/x', '/home/a'), true);
});
test('claims are compared with the log', () => {
  const t = (id) => [use(id, 'Bash', { command: 'npm test' }), done(id, 'ok')];
  const edit = [use('e', 'Edit', { file_path: '/home/ada/shop/a.js', new_string: 'x' }), done('e', 'ok')];
  assert.deepEqual(claim([say('All tests pass.')]), ['none']);
  assert.deepEqual(claim([...t('1'), say('All tests pass.')]), ['backed']);
  assert.deepEqual(claim([...t('1'), ...edit, say('All tests pass.')]), ['stale']);
  assert.deepEqual(claim([use('1', 'Bash', { command: 'npm test' }), done('1', 'boom', true), say('All tests pass.')]), ['failed']);
  assert.deepEqual(claim([use('1', 'Agent', {}), say('All tests pass.')]), ['unknown']);
});
test('prompts: injected text and tool output are not yours; refused calls reached nothing', () => {
  const s = sum(run([user('fix it please'), user('<system-reminder>x</system-reminder>'), user('meta', { isMeta: true }), user('sub', { isSidechain: true }), user('please', { entrypoint: 'sdk-cli' }), user('please', { origin: { kind: 'task-notification' } }),
    use('1', 'Read', { file_path: '/etc/passwd' }), done('1', 'denied', true), use('2', 'Read', { file_path: '/etc/hosts' }), done('2', 'ok'), '{"type":"user","uuid":"half']));
  assert.deepEqual([s.prompts, s.polite, s.outside], [1, 1, 1]);
});
test('copied sessions are counted once', () => { const ev = run([user('hello there')]); assert.equal(sum([...ev, ...ev]).prompts, 1); });
test('codex logs', () => {
  const row = (type, payload) => ({ timestamp: at(1), type, payload });
  const s = summarize(run([row('session_meta', { cwd: '/home/ada/shop' }),
    row('response_item', { type: 'message', id: '1', role: 'user', content: [{ type: 'input_text', text: 'hi there' }] }),
    row('response_item', { type: 'function_call', id: '2', call_id: 'c', name: 'shell', arguments: '{"cmd":"curl https://api.site.io/x"}' }),
    row('response_item', { type: 'function_call_output', id: '3', call_id: 'c', output: KEY })], 'codex'), [{ kind: 'codex', size: 1 }]);
  assert.deepEqual([s.prompts, s.commands, s.hostCount, s.secrets.length], [1, 1, 1, 1]);
});
test('report: no raw secret, no markup from logs', () => {
  const html = render(sum(run([user(`key ${KEY}`), user('"><img src=x onerror=1>'), user('"><img src=x onerror=1>'), say(`All tests pass <script>alert(1)</script> ${KEY}`)])), 'en');
  assert.ok(!html.includes('q7Rz') && !html.includes('<img') && !html.includes('<script>alert'));
  assert.ok(html.includes('Anthropic API key'));
});
test('both languages have the same texts', () => {
  const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, p + k + '.') : [p + k])).sort();
  assert.deepEqual(keys(T.en), keys(T.tr));
});
test('no network code in the source', () => {
  for (const d of ['src', 'bin']) for (const f of readdirSync(join(root, d))) {
    const code = readFileSync(join(root, d, f), 'utf8');
    assert.ok(!/from ['"](?:node:)?(?:https?|http2|net|tls|dgram|dns|undici)['"]|\bfetch\(|WebSocket|XMLHttpRequest|sendBeacon/.test(code), f);
  }
  assert.equal(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies, undefined);
});
test('the whole command works with the network cut off', () => {
  const home = mkdtempSync(join(tmpdir(), 'dossier-home-'));
  try {
    mkdirSync(join(home, 'claude/projects/p'), { recursive: true });
    writeFileSync(join(home, 'claude/projects/p/a.jsonl'), JSON.stringify(user(`my key is ${KEY}`)));
    writeFileSync(join(home, 'cut.mjs'), "import net from 'node:net';net.Socket.prototype.connect=()=>{console.error('NETWORK');process.exit(99)};");
    const go = (dir) => spawnSync(process.execPath, ['--import', pathToFileURL(join(home, 'cut.mjs')).href, join(root, 'bin/dossier.mjs'), '--no-open', '--out', join(home, 'r.html')],
      { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: join(home, dir), CODEX_HOME: join(home, 'none') } });
    const r = go('claude');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 {2}passwords and keys/);
    assert.ok(!(r.stdout + readFileSync(join(home, 'r.html'), 'utf8')).includes('q7Rz'));
    assert.equal(go('empty').status, 1);
  } finally { rmSync(home, { recursive: true }); }
});
