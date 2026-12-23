import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { findPersonal, topicsIn } from '../src/detect.mjs';
import { items, openExport, parseExport } from '../src/chatgpt.mjs';
import { summarize } from '../src/summary.mjs';
import { render } from '../src/report.mjs';

const KEY = 'sk-' + 'proj-' + 'q7Rz9KpL2mXv8TbN4wYc6HdJ3sGfA1';
const CARD = ['4539', '1488', '0343', '6467'].join(' ');
const T0 = 1790000000;
const msg = (id, role, content, x = {}) => ({ [id]: { id, message: { id, author: { role }, create_time: T0, content, metadata: {}, ...x } } });
const txt = (...parts) => ({ content_type: 'text', parts });
const chat = (id, ...m) => ({ id, title: 'x', create_time: T0, mapping: Object.assign({ root: { id: 'root', message: null } }, ...m) });
const CHATS = [
  chat('c1', msg('1', 'user', txt('My doctor changed my medication, "]}{[ \\" please help')), msg('2', 'assistant', txt(`ok ${KEY}`)),
    msg('3', 'user', txt('edited branch'), { create_time: null }), msg('4', 'system', txt('hidden')), msg('5', 'user', txt('auto'), { metadata: { is_visually_hidden_from_conversation: true } })),
  chat('c2', msg('6', 'user', { content_type: 'multimodal_text', parts: [{ content_type: 'image_asset_pointer' }, `pay with ${CARD} key ${KEY}`] }, { metadata: { attachments: [{ name: 'secrets.json' }, { name: 'a.png' }] } }),
    msg('7', 'user', { content_type: 'user_editable_context', user_profile: 'Ada <img src=x>', user_instructions: 'mail ada@corp.io' })),
  { id: 'broken' },
];
function zip(files, flags = 0) {
  const body = [], dir = [];
  let at = 0;
  for (const [name, text, method] of files) {
    const raw = Buffer.from(text), data = method ? deflateRawSync(raw) : raw, n = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(n.length, 26);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50); d.writeUInt16LE(flags, 8); d.writeUInt16LE(method, 10); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(raw.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    body.push(h, n, data); dir.push(d, n); at += 30 + n.length + data.length;
  }
  const dd = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...body, dd, e]);
}
function inDir(fn) { const d = mkdtempSync(join(tmpdir(), 'dossier-gpt-')); try { return fn(d); } finally { rmSync(d, { recursive: true }); } }
const sum = (f) => summarize(parseExport(f, 's'), [openExport(f)]);

test('zip, folder and json give the same file on you', () => inDir((d) => {
  writeFileSync(join(d, 'a.zip'), zip([['chat.html', '<p>', 8], ['x/conversations-000.json', JSON.stringify(CHATS.slice(0, 1)), 8], ['x/conversations-001.json', JSON.stringify(CHATS.slice(1)), 0]]));
  mkdirSync(join(d, 'dir')); writeFileSync(join(d, 'dir/conversations.json'), '\ufeff' + JSON.stringify(CHATS, null, 2));
  for (const f of ['a.zip', 'dir', 'dir/conversations.json']) {
    const s = sum(join(d, f));
    assert.deepEqual([s.prompts, s.chats, s.privateChats, s.uploads, s.secrets.length, s.code], [3, 2, 1, 2, 1, false], f);
    assert.deepEqual([s.topics, s.personal, s.sensitive], [[['health', 1]], [['card', 1]], [['secrets.json', 1]]], f);
  }
}));
test('report from ChatGPT alone: no agent sections, nothing raw', () => inDir((d) => {
  const f = join(d, 'conversations.json'); writeFileSync(f, JSON.stringify(CHATS));
  for (const lang of ['en', 'tr']) {
    const html = render(sum(f), lang);
    for (const bad of ['undefined', 'NaN', '4539', 'q7Rz', '<img', 'ada@']) assert.ok(!html.includes(bad), bad);
    assert.ok(!/What it claimed|Neler iddia etti|Where it went|Nerelere gitti/.test(html));
    assert.match(html, /Health|Sağlık/);
  }
}));
test('bad files get a clear message', () => inDir((d) => {
  const w = (n, b) => { writeFileSync(join(d, n), b); return join(d, n); };
  assert.throws(() => openExport(join(d, 'no.zip')), /Cannot find/);
  assert.throws(() => openExport(w('b.zip', zip([['photo.png', 'x', 0]]))), /No ChatGPT conversations/);
  assert.throws(() => openExport(w('c.zip', 'hello')), /not a complete zip/);
  assert.throws(() => parseExport(w('d.zip', zip([['conversations.json', '[]', 0]], 1)), 's'), /password/);
  assert.throws(() => [...items(Buffer.from('[{"a":1},{"b"'))], /incomplete/);
  assert.throws(() => [...items(Buffer.from('{"a":1}'))], /not a list/);
  assert.deepEqual([...items(Buffer.from('[]'))], []);
}));
test('personal numbers need a valid check digit', () => {
  const types = (t) => findPersonal(t, 's').map((x) => x.type);
  assert.deepEqual(types(`card ${CARD}`), ['card']);
  assert.deepEqual(types('GB82 WEST 1234 5698 7654 32'), ['iban']);
  assert.deepEqual(types('TC kimlik no 10000000146'), ['id']);
  assert.deepEqual(types('0532 123 45 67 ve +90 532 123 45 67'), ['phone']);
  assert.deepEqual(types('order 4539148803436468, 10000000146, 1797988434817, 4242 4242 4242 4242, v5.120.400'), []);
});
test('one word is not a topic', () => { assert.deepEqual(topicsIn('call the doctor() function'), []); assert.deepEqual(topicsIn('Avukat dava açtı'), ['law']); });
test('command: export alone, and a damaged one', () => inDir((d) => {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: join(d, 'x'), CODEX_HOME: join(d, 'x') };
  const go = (f) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/dossier.mjs', import.meta.url)), f, '--no-open', '--out', join(d, 'r.html')], { encoding: 'utf8', env });
  writeFileSync(join(d, 'ok.zip'), zip([['conversations.json', JSON.stringify(CHATS), 8]]));
  writeFileSync(join(d, 'bad.zip'), zip([['conversations.json', JSON.stringify(CHATS).slice(0, -40), 8]]));
  const ok = go(join(d, 'ok.zip')), bad = go(join(d, 'bad.zip'));
  assert.equal(ok.status, 0, ok.stderr); assert.match(ok.stdout, /2 {2}ChatGPT chats/); assert.ok(!ok.stdout.includes('outside'));
  assert.equal(bad.status, 1); assert.match(bad.stderr, /could not be read: .*incomplete/);
  assert.ok(readFileSync(join(d, 'r.html'), 'utf8').length > 1000);
}));
