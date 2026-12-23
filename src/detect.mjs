// Pure text detectors. Nothing here returns a raw secret to the report: callers get a type, a length and a salted fingerprint.
import { createHash } from 'node:crypto';

const RULES = [
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{24,}/g],
  ['OpenAI API key', /\bsk-(?:proj-|svcacct-)?(?!ant-)[A-Za-z0-9_-]{32,}/g],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}/g],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['Google API key', /\bAIza[A-Za-z0-9_-]{35}/g],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{20,}/g],
  ['Stripe live key', /\b[rs]k_live_[A-Za-z0-9]{20,}/g],
  ['Hugging Face token', /\bhf_[A-Za-z0-9]{30,}/g],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}/g],
  ['Telegram bot token', /\b\d{8,10}:AA[A-Za-z0-9_-]{33}(?![A-Za-z0-9_-])/g],
  ['Private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----[\s\\nr]+[A-Za-z0-9+/=\s\\]{60,}/g],
  ['Database URL with password', /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@/"'`]+:([^\s@/"'`]{6,})@(?!localhost|127\.|db[:/]|host[:/])[^\s"'`]+/g],
  ['Password or key in a settings file', /(?:^|[\s"→])[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|API_KEY|ACCESS_TOKEN|AUTH_TOKEN)[A-Z0-9_]*=["']?([^\s"'$<>{}()\\]{12,})/gm],
];
const FAKE = /example|placeholder|your[-_]?|change[-_]?me|dummy|fake|sample|redacted|xxxx|\*\*\*|\.\.\.|test[-_]?key|1234567|abcdef|process\.env|os\.environ/i;

export function entropy(s) {
  const n = {};
  for (const c of s) n[c] = (n[c] || 0) + 1;
  return Object.values(n).reduce((h, x) => h - (x / s.length) * Math.log2(x / s.length), 0);
}

const real = (v) => !FAKE.test(v) && entropy(v) >= 3 && /\d/.test(v) && /[A-Za-z]/.test(v);

function* rawSecrets(text) {
  for (const [type, re] of RULES)
    for (const m of text.matchAll(re)) {
      const value = m[1] ?? m[0];
      if (type === 'Private key' ? !FAKE.test(value) : real(value)) yield { type, value };
    }
}

export function findSecrets(text, salt) {
  const seen = new Set(), out = [];
  for (const { type, value } of rawSecrets(text)) {
    if (seen.has(value)) continue;
    seen.add(value);
    out.push({ type, length: value.length, fp: createHash('sha256').update(salt).update(value).digest('hex').slice(0, 16) });
  }
  // The generic settings rule overlaps with the specific ones: keep the specific name.
  const named = new Set(out.filter((s) => !s.type.startsWith('Password or key')).map((s) => s.fp));
  return out.filter((s) => !s.type.startsWith('Password or key') || !named.has(s.fp));
}

const EMAIL = /\b[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.([A-Za-z]{2,10})\b/g;
const NOT_TLD = /^(png|jpe?g|gif|svg|webp|m?js|cjs|tsx?|jsx|css|json|md|py|service|local|test|invalid|example|html|zip|ttf|woff2?)$/i;
const NOT_PERSON = /no-?reply|^git@|^(user|you|your|name|test|foo|admin|email|someone|john|jane)\w*@|@(example|test|domain|email|company|acme|site|sentry|localhost)\b/i;

export function findEmails(text) {
  const out = new Set();
  for (const m of text.matchAll(EMAIL)) if (!NOT_TLD.test(m[1]) && !NOT_PERSON.test(m[0])) out.add(m[0].toLowerCase());
  return [...out];
}

export const maskEmail = (e) => e[0] + '█'.repeat(6) + e.slice(e.indexOf('@'));

export function redact(text) {
  let t = text;
  for (const { value } of rawSecrets(text)) t = t.split(value).join('██████');
  return t.replace(EMAIL, (e) => maskEmail(e));
}

const SENSITIVE = /(?:^|[\\/\s"'=])((?:\.env(?!\.(?:example|sample|template|dist))(?:\.[\w-]+)?)|id_(?:rsa|ed25519|ecdsa)|[\w.-]+\.(?:pem|p12|pfx|kdbx|keystore)|\.netrc|\.npmrc|\.pgpass|\.git-credentials|\.aws[\\/]credentials|credentials\.json|(?:service[-_]?account|secrets?)\.(?:json|ya?ml|toml)|wp-config\.php)(?=$|[\s"';|&)\\,])/gi;
export const sensitiveFiles = (s) => [...new Set([...s.matchAll(SENSITIVE)].map((m) => m[1].toLowerCase()))];

export function hostsIn(s) {
  const out = new Set();
  for (const m of s.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})(?=[:/\s"'`?#)\\]|$)/gi)) {
    const h = m[1].toLowerCase().replace(/^www\./, '');
    if (!/(^|\.)(localhost|local|test|example|invalid|internal)$|^example\./.test(h)) out.add(h);
  }
  return [...out];
}
export const isNetworkCommand = (c) => /\b(curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|git\s+(clone|push|pull|fetch))\b/i.test(c);

// Mood: counted per message, never per word.
const L = '(?<![\\p{L}])', R = '(?![\\p{L}])';
const word = (w) => new RegExp(L + '(?:' + w + ')' + R, 'iu');
const SWEAR = word("fuck\\w*|shit\\w*|damn|wtf|bullshit|amk|aq|siktir\\p{L}*|bok\\p{L}*|kahretsin|lanet");
const AGAIN = word("still (?:not|broken|doesn'?t|the same)|i (?:already )?told you|already told|not what i|h[aâ]l[aâ]|demiştim|söylemiştim|dedim ya|olmamış|olmadı|yanlış|çalışmıyor|bozuk");
const POLITE = word("please|thanks|thank you|thx|lütfen|teşekkür\\p{L}*|sağ ?ol|eyvallah|eline sağlık|rica\\p{L}*");
export const mood = (t) => ({ swear: SWEAR.test(t), again: AGAIN.test(t), polite: POLITE.test(t) });

const CLAIM = /\b(?:all |the |\d+ )?(?:unit |e2e )?tests? (?:(?:are |is |now |all )*(?:pass(?:ed|es|ing)?|green))\b|(?:tüm |bütün )?testler(?:in)? (?:hepsi |tamamı )?(?:geçti|geçiyor|başarılı)/iu;
const HEDGE = /\b(not|n't|if|should|until|once|before|after|when|whether|make sure|ensure|unless|will|would|could|need|verify that|so that|never|did)\b|["“”?`]|\b(eğer|değil|olursa|gerek|önce|sonra|geçerse|geçmedi)\b/iu;
export function testClaim(text) {
  const plain = text.replace(/```[\s\S]*?```/g, ' ');
  for (const s of plain.split(/(?<=[.!?])\s+|\n+/)) if (s.length < 400 && CLAIM.test(s) && !HEDGE.test(s)) return s.trim();
  return null;
}
// Deliberately broad: a doubtful command counts as evidence, so the agent gets the benefit of the doubt.
export const looksLikeTest = (c) => /test|spec|jest|mocha|tox|check|verify|valid|lint|build|make|\bci\b|assert|qa|smoke/i.test(c);

// Personal numbers: only formats with a check digit or a clear prefix, so an order number is not taken for a bank card.
const luhn = (d) => [...d].reverse().reduce((s, c, i) => { const n = +c * (i % 2 ? 2 : 1); return s + (n > 9 ? n - 9 : n); }, 0) % 10 === 0;
const iban = (v) => { let r = 0; for (const c of v.slice(4) + v.slice(0, 4)) r = Number(String(r) + parseInt(c, 36)) % 97; return r === 1; };
const tckn = (v) => { const d = [...v].map(Number), odd = d[0] + d[2] + d[4] + d[6] + d[8], even = d[1] + d[3] + d[5] + d[7];
  return (((odd * 7 - even) % 10) + 10) % 10 === d[9] && d.slice(0, 10).reduce((a, b) => a + b) % 10 === d[10]; };
const TEST_CARD = /^(4242|4111|4000|5555555555554444|378282246310005|4012888888881881)/;
export function findPersonal(text, salt) {
  const out = new Map();
  const add = (type, v) => { const fp = createHash('sha256').update(salt).update(v).digest('hex').slice(0, 16); out.set(fp, { type, fp }); };
  for (const m of text.matchAll(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g)) { const v = m[0].replace(/ /g, ''); if (v.length >= 15 && v.length <= 34 && iban(v)) add('iban', v); }
  for (const m of text.matchAll(/(?<![\d.+-])(?:4\d{3}|5[1-5]\d{2}|2[2-7]\d{2})([ -]?)\d{4}\1\d{4}\1\d{4}(?![\d-])|(?<![\d.+-])3[47]\d{2}([ -]?)\d{6}\2\d{5}(?![\d-])/g)) { const v = m[0].replace(/\D/g, ''); if (luhn(v) && !TEST_CARD.test(v)) add('card', v); }
  if (/kimlik|\bT\.?C\.?\b|TCKN/i.test(text)) for (const m of text.matchAll(/(?<!\d)[1-9]\d{10}(?!\d)/g)) if (tckn(m[0])) add('id', m[0]);
  for (const m of text.matchAll(/(?<![\d.])(?:(?:\+|00)90[ -]?|0)?\(?5\d{2}\)?[ -]\d{3}[ -]?\d{2}[ -]?\d{2}(?!\d)|(?<![\d.])(?:\+90|0)5\d{9}(?!\d)|(?<!\d)\+(?!90)[1-9]\d{0,2}[ -](?:\(?\d{2,4}\)?[ -]?){2,4}\d{2,4}(?!\d)/g)) add('phone', m[0].replace(/\D/g, '').replace(/^(00)?90(?=5)|^0(?=5)/, ''));
  return [...out.values()];
}

// Word matching, not understanding: a chat needs two different words before it counts.
const TOPICS = {
  health: "symptoms?|doctors?|diagnos\\p{L}+|medications?|therap(?:y|ist)|depress\\p{L}+|anxiety|pregnan\\p{L}+|blood (?:test|pressure)|headaches?|surgery|doktor\\p{L}*|hastane\\p{L}*|ilaç\\p{L}*|ilac[ıi]\\p{L}*|tahlil\\p{L}*|ağrı\\p{L}*|depresyon\\p{L}*|kaygı\\p{L}*|hamile\\p{L}*|tedavi\\p{L}*|teşhis\\p{L}*|psikolog\\p{L}*|ameliyat\\p{L}*",
  love: "my (?:ex|wife|husband|girlfriend|boyfriend|partner|marriage)|divorc\\p{L}+|broke up|break-?up|dating|cheated on me|sevgili\\p{L}*|eşim\\p{L}*|karım\\p{L}*|kocam\\p{L}*|boşan\\p{L}+|ayrıldık|flört\\p{L}*|aldat\\p{L}+|evliliğ\\p{L}+",
  money: "my (?:salary|savings|debts?|rent|income)|in debt|mortgage|bankrupt\\p{L}*|credit score|tax return|maaşı\\p{L}*|borc\\p{L}+|borç\\p{L}*|kredi kartı\\p{L}*|kira(?:mı|yı)?|icra\\p{L}*|iflas\\p{L}*|birikimim\\p{L}*",
  law: "lawyers?|attorney|lawsuit|court|custody|visa application|restraining order|avukat\\p{L}*|dava(?:cı|lı|sı|yı|m)?|mahkeme\\p{L}*|nafaka\\p{L}*|velayet\\p{L}*|savcı\\p{L}*|tazminat\\p{L}*",
  work: "my (?:boss|manager|resume|cv|coworkers?|job)|resign\\p{L}*|got fired|laid off|job interview|cover letter|patronum\\p{L}*|müdürüm\\p{L}*|istifa\\p{L}*|kovul\\p{L}+|işten çık\\p{L}+|özgeçmiş\\p{L}*|iş görüşme\\p{L}*",
  belief: "pray(?:er|ing)?|church|mosque|bible|quran|elections?|voted?|political party|namaz\\p{L}*|dua(?:sı|lar\\p{L}*)?|oruç\\p{L}*|kuran\\p{L}*|günah\\p{L}*|seçimler\\p{L}*|oy ver\\p{L}+|siyasi\\p{L}*",
};
const TOPIC_RE = Object.entries(TOPICS).map(([k, w]) => [k, new RegExp(L + '(?:' + w + ')' + R, 'giu')]);
export const topicsIn = (text) => TOPIC_RE.filter(([, re]) => new Set((text.match(re) || []).map((x) => x.toLowerCase())).size >= 2).map(([k]) => k);
