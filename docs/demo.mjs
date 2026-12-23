// Renders the report with invented data, for the README picture: node docs/demo.mjs <file.html> [en|tr]
import { writeFileSync } from 'node:fs';
import { render } from '../src/report.mjs';
const d = (m, day) => new Date(2026, m, day).getTime();
writeFileSync(process.argv[2], render({ user: 'ada', from: d(8, 3), to: d(11, 20), agents: ['claude', 'codex', 'chatgpt'], prompts: 2314, code: true, chats: 640, uploads: 57, notes: '', topics: [['work', 83], ['health', 41], ['money', 36], ['love', 22]], privateChats: 148, personal: [['phone', 3], ['iban', 1]], personalCount: 4, days: 71, projectCount: 12, level: 'high', night: 0.23, peak: 23,
  hours: [96, 88, 71, 40, 12, 4, 3, 9, 38, 92, 121, 134, 80, 97, 141, 150, 138, 110, 84, 77, 101, 143, 167, 172],
  secrets: [{ type: 'GitHub token', length: 40, count: 6, last: d(11, 18), via: 'typed' }, { type: 'Database URL with password', length: 24, count: 11, last: d(11, 9), via: 'file', src: '.env' }, { type: 'Stripe live key', length: 60, count: 2, last: d(10, 27), via: 'output' }],
  sensitive: [['.env', 38], ['id_ed25519', 2]], sensitiveCount: 2, emails: 41, topEmails: [['a██████@example.com', 19], ['b██████@example.org', 7]],
  outside: 63, hostCount: 48, commands: 9120, files: 1377, hosts: [['github.com', 61], ['registry.npmjs.org', 22], ['stackoverflow.com', 14]],
  polite: 187, again: 264, swear: 31, repeated: [['continue', 58], ['yes', 41]], projects: [['shop', 1204], ['blog', 388]],
  claims: 86, unbacked: 9, unknown: 12, claimList: [{ quote: 'All 42 tests pass.', state: 'stale', ts: d(11, 12) }] }, process.argv[3] || 'en', 'demo'));
