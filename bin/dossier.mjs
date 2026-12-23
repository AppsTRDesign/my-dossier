#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { findLogs, scan } from '../src/scan.mjs';
import { openExport } from '../src/chatgpt.mjs';
import { summarize } from '../src/summary.mjs';
import { render } from '../src/report.mjs';

const HELP = `my-dossier: AI has a file on you. Read it.

Usage: npx my-dossier [chatgpt-export.zip] [options]

  --lang en|tr   Language of the report (default: your system language)
  --out <file>   Where to save it (default: ~/my-dossier/dossier.html)
  --no-open      Do not open it in the browser
  --version      Show the version
  --help         Show this help

Reads Claude Code and Codex logs on this computer. Sends nothing.
For ChatGPT, pass your data export (Settings > Data controls > Export data):
the zip file, the unpacked folder or conversations.json.`;

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
let o, files;
try {
  ({ values: o, positionals: files } = parseArgs({ allowPositionals: true, options: { lang: { type: 'string' }, out: { type: 'string' }, 'no-open': { type: 'boolean' }, version: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }));
  if (o.lang && !['en', 'tr'].includes(o.lang)) throw new Error('--lang must be en or tr');
} catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(2); }
if (o.help) { console.log(HELP); process.exit(0); }
if (o.version) { console.log(version); process.exit(0); }

const lang = o.lang || (Intl.DateTimeFormat().resolvedOptions().locale.startsWith('tr') ? 'tr' : 'en');
const logs = findLogs();
try { for (const f of files) logs.push(openExport(resolve(f))); } catch (e) { console.error(e.message); process.exit(1); }
if (!logs.length) { console.error('No Claude Code or Codex logs found on this computer, so there is no file on you here.\nChatGPT user? Export your data (Settings > Data controls > Export data) and run: npx my-dossier <export.zip>'); process.exit(1); }

const tty = process.stdout.isTTY;
const { events, skipped } = await scan(logs, (p) => tty && process.stdout.write(`\rReading ${logs.length} logs: ${Math.round(p * 100)}%`));
if (tty) process.stdout.write('\r\x1b[K');
const broken = skipped.find((x) => x.kind === 'chatgpt');
if (broken) { console.error(`The ChatGPT export could not be read: ${broken.error}`); process.exit(1); }
let user = '';
try { user = userInfo().username; } catch { /* no user entry, e.g. in a container */ }
const s = summarize(events, logs, user);
const out = resolve(o.out || join(homedir(), 'my-dossier', 'dossier.html'));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, render(s, lang, version), { mode: 0o600 });
try { chmodSync(out, 0o600); } catch { /* not supported on every file system */ }

const line = (n, l) => console.log(`${String(n).padStart(8)}  ${l}`);
console.log('AI has a file on you.\n');
line(s.prompts, 'messages you sent');
line(s.secrets.length, 'passwords and keys it saw');
if (s.chats) {
  line(s.chats, 'ChatGPT chats');
  line(s.privateChats, 'of them mention private matters');
  line(s.uploads, 'files and pictures you uploaded');
}
if (s.code) {
  line(s.outside, 'files it opened outside the project');
  line(s.hostCount, 'websites it contacted');
  line(s.unbacked, 'claims of "tests pass" without proof');
}
if (skipped.length) console.log(`\n${skipped.length} log files could not be read and are not included.`);
console.log(`\nRead it: ${out}\nKeep it private. Nothing was sent anywhere.`);

if (!o['no-open'] && tty) {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [out]] : process.platform === 'darwin' ? ['open', [out]] : ['xdg-open', [out]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}
