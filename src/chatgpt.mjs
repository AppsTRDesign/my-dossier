// Reads a ChatGPT data export: the zip, the unpacked folder, or conversations.json itself.
import { statSync, readdirSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { withZip } from './zip.mjs';
import { findSecrets, findEmails, findPersonal, sensitiveFiles, mood, redact, topicsIn } from './detect.mjs';

const CHATS = /(^|\/)conversations[^/]*\.json$/i; // large exports may be split into several files

function eachFile(path, fn) {
  if (statSync(path).isDirectory()) {
    const names = readdirSync(path, { recursive: true }).map((n) => n.replace(/\\/g, '/')).filter((n) => CHATS.test(n));
    if (fn) for (const n of names) fn(readFileSync(join(path, n)));
    return names.length;
  }
  if (/\.json$/i.test(path)) { fn?.(readFileSync(path)); return 1; }
  return withZip(path, (entries, unpack) => {
    const hits = entries.filter((e) => CHATS.test(e.name));
    if (fn) for (const e of hits) fn(unpack(e));
    return hits.length;
  });
}

export function openExport(path) {
  let size;
  try { size = statSync(path).size; } catch { throw new Error(`Cannot find ${path}`); }
  if (!eachFile(path)) throw new Error(`No ChatGPT conversations in ${basename(path)}. Pass the zip file you got from ChatGPT.`);
  return { kind: 'chatgpt', file: path, size: size || 1 };
}

// Yields one chat at a time: a whole file can be longer than the longest string JavaScript allows.
export function* items(buf) {
  let depth = 0, start = -1, str = false, i = 0;
  if (buf[0] === 0xef) i = 3; // byte order mark
  while (buf[i] <= 32) i++;
  if (buf[i] !== 91) throw new Error('This file is not a list of ChatGPT conversations.');
  for (; i < buf.length; i++) {
    const c = buf[i];
    if (str) { if (c === 92) i++; else if (c === 34) str = false; continue; }
    if (c === 34) str = true;
    else if (c === 123 || c === 91) { if (++depth === 2) start = i; }
    else if ((c === 125 || c === 93) && --depth === 1) yield JSON.parse(buf.toString('utf8', start, i + 1));
  }
  if (depth) throw new Error('The conversations file is incomplete. Download the export again.');
}

export function parseExport(path, salt) {
  const ev = [];
  eachFile(path, (buf) => {
    for (const chat of items(buf)) {
      if (!chat?.mapping) continue;
      const chatId = chat.conversation_id || chat.id || 'chat' + ev.length, said = [];
      let last = (chat.create_time || 0) * 1000;
      // Every branch counts: an edited or regenerated message was still sent.
      for (const [nodeId, node] of Object.entries(chat.mapping)) {
        const m = node?.message, c = m?.content;
        if (!c) continue;
        const id = m.id || nodeId, ts = (m.create_time || chat.create_time || 0) * 1000;
        const add = (k, key, d) => ev.push({ k, id: key, ts, ...d });
        const notes = c.content_type === 'user_editable_context' ? [c.user_profile, c.user_instructions].filter(Boolean).join('\n') : c.content_type === 'model_editable_context' ? c.model_set_context : '';
        if (notes) { add('notes', id, { text: redact(String(notes)).slice(0, 1500) }); continue; }
        if (m.author?.role !== 'user' || m.metadata?.is_visually_hidden_from_conversation) continue;
        for (const [n, a] of (m.metadata?.attachments || []).entries()) {
          add('upload', id + n, {});
          for (const f of sensitiveFiles(String(a?.name || ''))) add('sensitive', id + f, { f });
        }
        const text = (Array.isArray(c.parts) ? c.parts : [c.text]).map((p) => (typeof p === 'string' ? p : p?.text || '')).filter((p) => typeof p === 'string' && p).join('\n').trim();
        if (!text) { if (m.metadata?.attachments?.length) add('prompt', id, { ...mood(''), len: 0, cwd: '', short: '' }); continue; }
        last = Math.max(last, ts);
        said.push(text);
        add('prompt', id, { ...mood(text), len: text.length, cwd: '', short: text.length <= 40 ? redact(text) : '' });
        for (const x of findSecrets(text, salt)) add('secret', id + x.fp, { ...x, via: 'typed', src: 'ChatGPT' });
        for (const x of findPersonal(text, salt)) add('personal', id + x.fp, x);
        for (const e of findEmails(text)) add('email', id + e, { e });
      }
      if (said.length) ev.push({ k: 'chat', id: chatId, ts: last, topics: topicsIn(said.join('\n')) });
    }
  });
  return ev;
}
