import { randomBytes } from 'node:crypto';
import { T } from './i18n.mjs';

// Log content is untrusted: everything that reaches the page goes through esc().
export const esc = (s) => String(s).replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
:root{--desk:#8f9f8a;--tab:#a9b7a3;--paper:#f3f4ee;--ink:#1d211d;--soft:#566055;--line:#c4cabd;--red:#b3261e;--type:"Courier New",Courier,"Liberation Mono",monospace}
*{box-sizing:border-box}body{margin:0;background:var(--desk);color:var(--ink);font:16px/1.55 var(--type);padding:32px 16px 64px}
main{max-width:860px;margin:auto}.tab{display:inline-block;background:var(--tab);padding:10px 26px 14px;border-radius:8px 8px 0 0;font-weight:700}
.folder{background:var(--tab);padding:14px;border-radius:0 8px 8px 8px}.sheet{background:var(--paper);padding:clamp(22px,6vw,60px);position:relative;overflow:hidden}
.sheet+.sheet{margin-top:14px}h1{font:700 clamp(34px,7.4vw,64px)/1.02 var(--type);letter-spacing:-.05em;margin:0 0 28px;max-width:11ch;text-wrap:balance}
.tr h1{max-width:13ch;font-size:clamp(30px,6.4vw,54px)}
h2{font:700 26px/1.2 var(--type);letter-spacing:-.03em;margin:0 0 18px}h3{font:700 16px/1.4 var(--type);margin:32px 0 10px}p{max-width:64ch;margin:0 0 14px}
.stamp{position:absolute;right:clamp(14px,5vw,50px);top:clamp(200px,30vw,230px);border:5px double var(--red);color:var(--red);font:700 clamp(20px,4.6vw,38px)/1 var(--type);padding:12px 16px;transform:rotate(-11deg);opacity:.82;text-transform:uppercase;mix-blend-mode:multiply}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 22px;margin:0 0 26px}dt{color:var(--soft)}dd{margin:0;font-weight:700;overflow-wrap:anywhere}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:560px}th{text-align:left;color:var(--soft);font-weight:400}th,td{padding:9px 14px 9px 0;border-bottom:1px solid var(--line);vertical-align:top}
.bar{display:inline-block;background:var(--ink);height:1em;vertical-align:-.14em;margin-top:4px}
.nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:22px;margin:0 0 8px}.nums b{display:block;font-size:38px;line-height:1.1;letter-spacing:-.05em}.nums span{color:var(--soft)}
ul.plain{list-style:none;padding:0;margin:0;columns:2 260px;column-gap:36px}ul.plain li{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding:5px 0;break-inside:avoid}ul.plain span{overflow-wrap:anywhere;min-width:0}
.hours{display:grid;grid-template-columns:repeat(24,1fr);gap:3px;height:130px;align-items:end;border-bottom:2px solid var(--ink)}.hours i{background:var(--soft);min-height:1px}.hours i.n{background:var(--red)}
.axis{display:flex;justify-content:space-between;color:var(--soft);margin:4px 0 12px}
blockquote{margin:0 0 16px;padding:0 0 14px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}blockquote small{display:block;color:var(--red);font-size:15px;margin-top:4px}
canvas{width:100%;height:auto;display:block;margin-bottom:16px}button{font:700 16px var(--type);background:var(--ink);color:var(--paper);border:0;padding:13px 20px;cursor:pointer}button:hover{background:var(--red)}button:focus-visible{outline:3px solid var(--red);outline-offset:3px}
ol{padding-left:1.4em;max-width:64ch}li{margin-bottom:8px}ul.plain li{margin:0}footer{margin-top:18px}
@media(max-width:560px){body{padding:14px 6px 40px}.folder{padding:7px}.stamp{position:static;display:inline-block;margin:0 0 24px}}
@media print{body{background:#fff;padding:0}button{display:none}}`;

export function render(s, lang = 'en', version = '') {
  const t = T[lang] || T.en, nonce = randomBytes(16).toString('base64');
  const nf = new Intl.NumberFormat(lang), num = (n) => nf.format(n);
  const day = (ms) => ms ? new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(ms) : '–';
  const list = (rows) => `<ul class="plain">${rows.map(([k, n]) => `<li><span>${esc(k)}</span><b>${num(n)}</b></li>`).join('')}</ul>`;
  const block = (h, rows) => rows.length ? `<h3>${h}</h3>${list(rows)}` : '';
  const nums = (rows) => `<div class="nums">${rows.map(([n, l]) => `<div><b>${num(n)}</b><span>${l}</span></div>`).join('')}</div>`;
  const max = Math.max(1, ...s.hours), pct = Math.round(s.night * 100);
  const where = [s.projectCount && t.folders(num(s.projectCount)), s.chats && t.chats(num(s.chats))].filter(Boolean).join(t.and) || '–';
  const label = (names, rows) => rows.map(([k, n]) => [names[k], n]);
  const todo = [s.secrets.length && t.todos.secret, s.code && s.sensitiveCount && t.todos.file, s.chats && t.todos.chat, t.todos.keep].filter(Boolean);
  const card = { title: t.title, stamp: t.stamp, font: lang === 'tr' ? 50 : 62, cmd: 'npx my-dossier',
    rows: [[num(s.prompts), t.c.msgs], [num(s.secrets.length), t.c.sec], s.code ? [num(s.outside), t.c.out] : [num(s.chats), t.c.chats], s.code ? [num(s.hostCount), t.c.web] : [num(s.uploads), t.c.up], [lang === 'tr' ? `%${pct}` : `${pct}%`, t.c.night], s.chats ? [num(s.privateChats), t.c.priv] : [num(s.unbacked), t.c.claims]] };
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src data: blob:; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex"><title>${t.title}</title><style>${CSS}</style></head>
<body class="${lang}"><main><div class="tab">${t.label}</div><div class="folder">
<section class="sheet"><h1>${t.title}</h1><div class="stamp">${t.stamp}</div>
<dl><dt>${t.subject}</dt><dd>${esc(s.user || '–')}</dd><dt>${t.period}</dt><dd>${day(s.from)} – ${day(s.to)}</dd><dt>${t.sources}</dt><dd>${s.agents.map((a) => ({ claude: 'Claude Code', codex: 'Codex', chatgpt: 'ChatGPT' })[a]).join(', ')}</dd><dt>${t.exposure}</dt><dd>${t.levels[s.level]}: ${t.why[s.level]}</dd></dl>
<p>${t.lead(num(s.prompts), num(s.days), where)}</p></section>

<section class="sheet"><h2>${t.seen}</h2>${s.secrets.length ? `<h3>${t.secrets(num(s.secrets.length))}</h3><div class="scroll"><table><tr><th>${t.kind}</th><th>${t.how}</th><th>${t.times}</th><th>${t.last}</th></tr>
${s.secrets.slice(0, 30).map((x) => `<tr><td>${esc(x.type)}<br><span class="bar" style="width:${Math.min(22, Math.round(x.length / 3) + 4)}ch"></span></td><td>${t.via[x.via]}${x.src ? `<br>${esc(x.src)}` : ''}</td><td>${num(x.count)}</td><td>${day(x.last)}</td></tr>`).join('')}</table></div>` : `<p>${t.noSecrets}</p>`}
${block(t.sensitive, s.sensitive)}${s.emails ? `${block(t.emails(num(s.emails)), s.topEmails)}<p style="margin-top:12px">${s.code ? t.emailsNote : t.emailsTyped}</p>` : ''}${block(t.personal, label(t.personalTypes, s.personal))}${s.uploads ? `<div style="margin-top:32px">${nums([[s.uploads, t.uploads]])}</div>` : ''}</section>

${s.code ? `<section class="sheet"><h2>${t.went}</h2>${nums([[s.outside, t.outside], [s.hostCount, t.sites], [s.commands, t.commands], [s.files, t.files]])}${block(t.sites[0].toUpperCase() + t.sites.slice(1), s.hosts)}</section>` : ''}

<section class="sheet"><h2>${t.know}</h2>${s.topics.length ? `${block(t.topics, label(t.topicTypes, s.topics))}<p style="margin-top:12px">${t.topicsNote}</p>` : ''}${s.notes ? `<h3>${t.notes}</h3><blockquote style="white-space:pre-wrap">${esc(s.notes)}</blockquote>` : ''}<h3>${t.clock}</h3><div class="hours" role="img" aria-label="${esc(t.clockNote(s.peak + ':00', pct))}">${s.hours.map((n, h) => `<i${h < 6 ? ' class="n"' : ''} style="height:${(n / max) * 100}%" title="${h}:00 – ${num(n)}"></i>`).join('')}</div>
<div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div><p>${t.clockNote(String(s.peak).padStart(2, '0') + (lang === 'tr' ? '.00' : ':00'), pct)}</p>
<h3>${t.mood}</h3>${nums([[s.polite, t.polite], [s.again, t.again], [s.swear, t.swear]])}${block(t.repeated, s.repeated)}${block(`${t.projects} (${t.messages})`, s.projects)}</section>

${s.code ? `<section class="sheet"><h2>${t.claims}</h2><p>${s.claims ? t.claimsLead(num(s.claims), num(s.unbacked), s.unknown && num(s.unknown)) : t.noClaims}</p>${s.claimList.map((c) => `<blockquote>${esc(c.quote)}<small>${t.states[c.state]}, ${day(c.ts)}</small></blockquote>`).join('')}</section>` : ''}

<section class="sheet"><h2>${t.todo}</h2><ol>${todo.map((x) => `<li>${x}</li>`).join('')}</ol><h3>${t.limits}</h3><p>${t.limitsText}</p></section>

<section class="sheet"><h2>${t.card}</h2><canvas id="card" width="1200" height="630" role="img" aria-label="${esc(card.rows.map((r) => r.join(' ')).join(', '))}"></canvas><button id="save">${t.save}</button></section>
</div><footer>${t.foot} my-dossier ${esc(version)}</footer></main>
<script nonce="${nonce}">
const d=${JSON.stringify(card).replace(/</g, '\\u003c')},c=document.getElementById('card'),x=c.getContext('2d'),F='"Courier New",Courier,"Liberation Mono",monospace';
x.fillStyle='#a9b7a3';x.fillRect(0,0,1200,630);x.fillStyle='#f3f4ee';x.fillRect(24,24,1152,582);
x.fillStyle='#1d211d';x.textBaseline='alphabetic';let f=d.font;do{x.font='700 '+f+'px '+F}while(x.measureText(d.title).width>1070&&--f>20);x.fillText(d.title,64,118);
d.rows.forEach((r,i)=>{const X=64+(i%3)*362,Y=250+Math.floor(i/3)*165;x.fillStyle='#1d211d';x.font='700 66px '+F;x.fillText(r[0],X,Y);x.fillStyle='#566055';x.font='22px '+F;let l='',y=Y+34;for(const w of r[1].split(' ')){if(x.measureText(l+w).width>320){x.fillText(l.trim(),X,y);l='';y+=26}l+=w+' '}x.fillText(l.trim(),X,y)});
x.fillStyle='#1d211d';x.font='700 26px '+F;x.fillText(d.cmd,64,572);
x.save();x.translate(1010,545);x.rotate(-.13);x.strokeStyle=x.fillStyle='#b3261e';x.globalAlpha=.85;x.font='700 40px '+F;const s=d.stamp.toLocaleUpperCase(document.documentElement.lang),w=x.measureText(s).width;x.lineWidth=5;x.strokeRect(-w/2-18,-38,w+36,58);x.fillText(s,-w/2,5);x.restore();
document.getElementById('save').onclick=()=>c.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='my-dossier.png';a.click()});
</script></body></html>`;
}
