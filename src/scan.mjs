import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, availableParallelism } from 'node:os';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseFile } from './parse.mjs';
import { parseExport } from './chatgpt.mjs';

export function findLogs(home = homedir(), env = process.env) {
  const roots = [['claude', join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects')], ['codex', join(env.CODEX_HOME || join(home, '.codex'), 'sessions')]];
  const out = [];
  for (const [kind, root] of roots) {
    if (!existsSync(root)) continue;
    for (const e of readdirSync(root, { withFileTypes: true, recursive: true }))
      if (e.isFile() && e.name.endsWith('.jsonl')) {
        const file = join(e.parentPath ?? e.path, e.name);
        try { out.push({ kind, file, size: statSync(file).size }); } catch { /* deleted meanwhile */ }
      }
  }
  return out.sort((a, b) => b.size - a.size);
}

export function scan(logs, onProgress = () => {}) {
  const salt = randomBytes(16).toString('hex'); // new every run: fingerprints cannot be compared between reports
  const queue = [...logs], events = [], skipped = [];
  const total = logs.reduce((n, l) => n + l.size, 0);
  let done = 0;
  const size = Math.max(1, Math.min(4, availableParallelism() - 1, logs.length));
  return Promise.all(Array.from({ length: size }, () => new Promise((resolve, reject) => {
    if (!queue.length) return resolve();
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { dossier: salt } });
    let job;
    const next = () => { job = queue.shift(); if (job) w.postMessage(job); else w.terminate().then(resolve); };
    w.on('message', (r) => {
      if (r.error) skipped.push({ ...job, error: r.error }); else for (const e of r.events) events.push({ ...e, a: job.kind });
      done += job.size; onProgress(done / (total || 1)); next();
    });
    w.on('error', reject);
    next();
  }))).then(() => ({ events, skipped }));
}

if (!isMainThread && workerData?.dossier)
  parentPort.on('message', ({ file, kind }) => {
    try { parentPort.postMessage({ events: kind === 'chatgpt' ? parseExport(file, workerData.dossier) : parseFile(file, kind, workerData.dossier) }); }
    catch (e) { parentPort.postMessage({ error: String(e?.message || 'read error') }); }
  });
