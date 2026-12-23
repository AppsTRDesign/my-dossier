import { maskEmail } from './detect.mjs';

const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);
const bump = (map, k, n = 1) => map.set(k, (map.get(k) || 0) + n);
const base = (p) => (p || '').split(/[\\/]/).filter(Boolean).pop() || '';

export function summarize(events, logs, user = '') {
  // Resumed and forked sessions repeat old entries: the id decides.
  const seen = new Set(), by = {};
  for (const e of events.sort((a, b) => a.ts - b.ts)) {
    const key = e.k + '|' + e.id;
    if (seen.has(key)) continue;
    seen.add(key);
    (by[e.k] ??= []).push(e);
  }
  const of = (k) => by[k] || [];
  const prompts = of('prompt'), hours = Array(24).fill(0), days = new Set(), projects = new Map(), short = new Map();
  for (const p of prompts) {
    if (p.ts) { const d = new Date(p.ts); hours[d.getHours()]++; days.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`); }
    if (p.cwd) bump(projects, base(p.cwd));
    if (p.short) bump(short, p.short.toLowerCase().replace(/[.!\s]+$/, ''));
  }
  const secrets = new Map();
  for (const x of of('secret')) {
    const s = secrets.get(x.fp) || { type: x.type, length: x.length, count: 0, first: x.ts, last: x.ts, via: x.via, src: x.src };
    s.count++; s.last = x.ts;
    if (s.type.startsWith('Password or key')) s.type = x.type;
    secrets.set(x.fp, s);
  }
  const count = (k, f) => { const m = new Map(); for (const e of of(k)) bump(m, e[f]); return m; };
  const emails = count('email', 'e'), hosts = count('host', 'h'), sensitive = count('sensitive', 'f'), models = count('model', 'm');
  const outsideFiles = new Set(of('file').filter((f) => f.out).map((f) => f.f.toLowerCase()));
  const personal = new Map(), topics = new Map();
  for (const p of of('personal')) personal.set(p.fp, p.type);
  for (const c of of('chat')) for (const t of c.topics) bump(topics, t);
  const personalTypes = new Map();
  for (const t of personal.values()) bump(personalTypes, t);
  const claims = of('claim');
  const bad = claims.filter((c) => c.state === 'none' || c.state === 'failed' || c.state === 'stale');
  const times = [...prompts, ...of('command')].map((p) => p.ts).filter(Boolean);
  const from = times.reduce((a, b) => Math.min(a, b), Infinity), to = times.reduce((a, b) => Math.max(a, b), 0);
  const night = hours.slice(0, 6).reduce((a, b) => a + b, 0);
  return {
    user, from: times.length ? from : 0, to, logs: logs.length, bytes: logs.reduce((n, l) => n + l.size, 0),
    agents: [...new Set(logs.map((l) => l.kind))],
    prompts: prompts.length, chars: prompts.reduce((n, p) => n + p.len, 0), days: days.size, hours, night: prompts.length ? night / prompts.length : 0,
    peak: hours.indexOf(Math.max(...hours)),
    projects: top(projects, 8), projectCount: projects.size, repeated: top(short, 6).filter((x) => x[1] > 1),
    swear: prompts.filter((p) => p.swear).length, again: prompts.filter((p) => p.again).length, polite: prompts.filter((p) => p.polite).length,
    secrets: [...secrets.values()].sort((a, b) => b.last - a.last),
    emails: emails.size, topEmails: top(emails, 4).map(([e, n]) => [maskEmail(e), n]),
    hosts: top(hosts, 14), hostCount: hosts.size, sensitive: top(sensitive, 10), sensitiveCount: sensitive.size,
    commands: of('command').length, files: new Set(of('file').map((f) => f.f.toLowerCase())).size, outside: outsideFiles.size,
    code: logs.some((l) => l.kind !== 'chatgpt'), chats: of('chat').length, uploads: of('upload').length, notes: of('notes').at(-1)?.text || '',
    topics: top(topics, 6), privateChats: of('chat').filter((c) => c.topics.length).length, personal: top(personalTypes, 4), personalCount: personal.size,
    models: top(models, 5), claims: claims.length, unbacked: bad.length, unknown: claims.filter((c) => c.state === 'unknown').length, claimList: bad.slice(-6).reverse(),
    level: secrets.size ? 'high' : sensitive.size || outsideFiles.size || personal.size || topics.size ? 'medium' : 'low',
  };
}
