// Reads one log file and returns small events. Raw text never leaves this module.
import { openSync, readSync, closeSync } from 'node:fs';
import { findSecrets, findEmails, findPersonal, sensitiveFiles, hostsIn, isNetworkCommand, mood, testClaim, looksLikeTest, redact } from './detect.mjs';

export function* lines(file) {
  const fd = openSync(file, 'r');
  try {
    const chunk = Buffer.allocUnsafe(4 << 20);
    let rest = [];
    for (let n; (n = readSync(fd, chunk, 0, chunk.length, null)) > 0; ) {
      let from = 0;
      for (let i; (i = chunk.indexOf(10, from)) !== -1 && i < n; from = i + 1) {
        const part = chunk.subarray(from, i);
        yield rest.length ? Buffer.concat([...rest, part]) : part;
        rest = [];
      }
      if (from < n) rest.push(Buffer.from(chunk.subarray(from, n)));
    }
    if (rest.length) yield Buffer.concat(rest);
  } finally { closeSync(fd); }
}

const norm = (p) => p.replace(/\\/g, '/').replace(/^\/([a-z])\//i, '$1:/').toLowerCase().replace(/\/+$/, '');
const OWN = /\/(\.claude|\.codex|appdata\/local\/temp|tmp|temp|node_modules)(\/|$)|^\/(tmp|var\/folders|private\/)/;
export function outside(file, cwd) {
  const f = norm(file), c = norm(cwd || '');
  return !!c && /^([a-z]:)?\//.test(f) && f !== c && !f.startsWith(c + '/') && !OWN.test(f);
}

const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => (typeof b === 'string' ? b : b?.text ?? (b?.type === 'tool_result' ? '' : ''))).filter(Boolean).join('\n') : '';
const cleanPrompt = (t) => t.replace(/<(system-reminder|ide_\w+|environment_context|user_instructions|command-\w+|local-command-\w+)[^>]*>[\s\S]*?<\/\1>/g, '').trim();
const isPrompt = (t) => t && !/^<|^This session is being continued|^\[Request interrupted|^Caveat:|^# AGENTS\.md|^Another Claude session/.test(t);

export function parseFile(file, kind, salt) {
  const ev = [], s = { cwd: '', tests: null, delegated: false, tools: new Map(), model: '' };
  const add = (k, id, ts, d) => ev.push({ k, id, ts: Date.parse(ts) || 0, ...d });

  // Files and sites only count once the call has succeeded: a refused call reached nothing.
  const pending = new Map();
  const later = (call, ...e) => pending.set(call, [...(pending.get(call) || []), e]);

  const inspect = (text, id, ts, via, src) => {
    if (!text) return;
    for (const x of findSecrets(text, salt)) add('secret', id + x.fp, ts, { ...x, via, src });
    for (const e of findEmails(text)) add('email', id + e, ts, { e });
  };
  const prompt = (text, id, ts) => {
    if (!isPrompt(text)) return;
    add('prompt', id, ts, { ...mood(text), len: text.length, cwd: s.cwd, short: text.length <= 40 ? redact(text) : '' });
    inspect(text, id, ts, 'typed', '');
    for (const x of findPersonal(text, salt)) add('personal', id + x.fp, ts, x);
  };
  const command = (cmd, id, ts) => {
    add('command', id, ts, { cwd: s.cwd });
    if (looksLikeTest(cmd)) s.tests = 'ran';
    if (isNetworkCommand(cmd)) for (const h of hostsIn(cmd)) later(id, 'host', id + h, ts, { h });
    for (const f of sensitiveFiles(cmd)) add('sensitive', id + f, ts, { f, cwd: s.cwd });
    inspect(cmd, id, ts, 'command', '');
  };
  const said = (text, id, ts) => {
    const c = testClaim(text);
    if (c) add('claim', id, ts, { quote: redact(c).slice(0, 220), state: s.delegated ? 'unknown' : s.tests === 'ran' ? 'backed' : s.tests || 'none', cwd: s.cwd });
  };
  const result = (text, id, ts, isError) => {
    const t = s.tools.get(id);
    if (!isError) for (const e of pending.get(id) || []) add(...e);
    pending.delete(id);
    if (t?.test) s.tests = isError ? 'failed' : 'ran';
    inspect(text, id, ts, t?.file ? 'file' : 'output', t?.file || '');
    // Code edited after the last recorded check: that check no longer proves the claim.
    if (t?.code && !isError && s.tests === 'ran') s.tests = 'stale';
    s.tools.delete(id);
  };

  const claude = (o) => {
    if (o.cwd) s.cwd = o.cwd;
    const m = o.message;
    if (!m) return;
    if (o.type === 'user') {
      const blocks = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
      for (const b of blocks) if (b?.type === 'tool_result') result(textOf(b.content), b.tool_use_id, o.timestamp, b.is_error);
      // Scripts that drive the agent and app notices are not the person talking.
      const human = !/^sdk-/.test(o.entrypoint || '') && (o.origin?.kind ?? 'human') === 'human';
      if (human && !o.isMeta && !o.isSidechain && !o.isCompactSummary && !blocks.some((b) => b?.type === 'tool_result'))
        prompt(cleanPrompt(textOf(blocks)), o.uuid, o.timestamp);
      return;
    }
    if (m.model && !m.model.startsWith('<')) add('model', m.id || o.uuid, o.timestamp, { m: m.model });
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (b.type === 'text' && !o.isSidechain) said(b.text, o.uuid, o.timestamp);
      if (b.type !== 'tool_use') continue;
      const i = b.input || {}, t = {};
      if (/^(Agent|Task|Skill|Monitor|TaskOutput)$/.test(b.name)) s.delegated = true;
      if (/^(Bash|PowerShell)$/.test(b.name) && i.command) { command(String(i.command), b.id, o.timestamp); t.test = looksLikeTest(String(i.command)); }
      else if (i.file_path) {
        const f = String(i.file_path);
        t.file = f.split(/[\\/]/).pop();
        t.code = b.name !== 'Read' && /\.(m?[jt]sx?|cjs|py|rb|go|rs|java|kt|cs|php|c|cc|cpp|h|swift|vue|svelte)$/i.test(f);
        later(b.id, 'file', b.id, o.timestamp, { f, out: outside(f, s.cwd), write: b.name !== 'Read' });
        for (const x of sensitiveFiles(f)) add('sensitive', b.id + x, o.timestamp, { f: x, cwd: s.cwd });
        if (b.name !== 'Read') inspect(String(i.content ?? i.new_string ?? ''), b.id, o.timestamp, 'written', t.file);
      } else {
        // A tool we do not know (MCP, browser) may have run tests: it can never count against the agent.
        if (b.name.startsWith('mcp__')) s.delegated ||= /run|exec|process|terminal/i.test(b.name);
        for (const h of hostsIn(typeof i.url === 'string' ? i.url + ' ' : '')) later(b.id, 'host', b.id + h, o.timestamp, { h });
      }
      s.tools.set(b.id, t);
    }
  };

  const codex = (o) => {
    const p = o.payload || {};
    if (p.cwd) s.cwd = p.cwd;
    if (o.type === 'turn_context' && p.model) add('model', p.turn_id + p.model, o.timestamp, { m: p.model });
    if (o.type !== 'response_item') return;
    const id = p.id || p.call_id || file + ev.length;
    if (p.type === 'message') {
      const t = textOf(p.content);
      if (p.role === 'user') prompt(cleanPrompt(t), id, o.timestamp);
      if (p.role === 'assistant') said(t, id, o.timestamp);
    } else if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
      const c = String(p.input ?? p.arguments ?? JSON.stringify(p.action ?? ''));
      command(c, p.call_id || id, o.timestamp);
      s.tools.set(p.call_id, {});
    } else if (/_output$/.test(p.type || '')) result(typeof p.output === 'string' ? p.output : textOf(p.output), p.call_id, o.timestamp, false);
  };

  for (const buf of lines(file)) {
    if (kind === 'claude' && !(buf.includes('"uuid"') && (buf.includes('"type":"assistant"') || buf.includes('"type":"user"')))) continue;
    if (kind === 'codex' && !(buf.includes('"response_item"') || buf.includes('"turn_context"') || buf.includes('"session_meta"'))) continue;
    let o;
    try { o = JSON.parse(buf.toString('utf8')); } catch { continue; } // a session still being written ends in half a line
    if (!o || typeof o !== 'object') continue;
    if (kind === 'codex') codex(o);
    else if (o.type === 'user' || o.type === 'assistant') claude(o);
  }
  return ev;
}
