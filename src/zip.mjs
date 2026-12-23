// Minimal zip reader: lists entries and unpacks one at a time, so an export with gigabytes of pictures stays cheap.
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

export function withZip(file, fn) {
  const fd = openSync(file, 'r');
  const read = (pos, len) => {
    const b = Buffer.alloc(len);
    let got = 0;
    while (got < len) { const n = readSync(fd, b, got, len - got, pos + got); if (!n) throw new Error('The zip file is incomplete. Download it again.'); got += n; }
    return b;
  };
  try {
    const size = fstatSync(fd).size, tailLen = Math.min(size, 65557), tail = read(size - tailLen, tailLen);
    const end = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
    if (end < 0) throw new Error('This is not a complete zip file. Download it again.');
    let count = tail.readUInt16LE(end + 10), len = tail.readUInt32LE(end + 12), pos = tail.readUInt32LE(end + 16);
    if (count === 0xffff || len === 0xffffffff || pos === 0xffffffff) { // zip64
      const loc = tail.lastIndexOf(Buffer.from('PK\x06\x07', 'latin1'), end);
      if (loc >= 0) { const z = read(Number(tail.readBigUInt64LE(loc + 8)), 56); count = Number(z.readBigUInt64LE(32)); len = Number(z.readBigUInt64LE(40)); pos = Number(z.readBigUInt64LE(48)); }
    }
    const dir = read(pos, len), entries = [];
    for (let p = 0, i = 0; i < count && p + 46 <= dir.length; i++) {
      const [nl, xl, cl] = [28, 30, 32].map((o) => dir.readUInt16LE(p + o));
      const e = { name: dir.toString('utf8', p + 46, p + 46 + nl), flags: dir.readUInt16LE(p + 8), method: dir.readUInt16LE(p + 10), packed: dir.readUInt32LE(p + 20), size: dir.readUInt32LE(p + 24), at: dir.readUInt32LE(p + 42) };
      for (let x = p + 46 + nl, stop = x + xl; x + 4 <= stop; x += 4 + dir.readUInt16LE(x + 2)) {
        if (dir.readUInt16LE(x) !== 1) continue;
        let q = x + 4;
        for (const k of ['size', 'packed', 'at']) if (e[k] === 0xffffffff) { e[k] = Number(dir.readBigUInt64LE(q)); q += 8; }
      }
      entries.push(e);
      p += 46 + nl + xl + cl;
    }
    return fn(entries, (e) => {
      if (e.flags & 1) throw new Error('This zip file has a password. Unpack it first and pass the folder.');
      const h = read(e.at, 30), raw = read(e.at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), e.packed);
      if (e.method === 0) return raw;
      if (e.method === 8) return inflateRawSync(raw, { maxOutputLength: Math.max(1, e.size) });
      throw new Error('This zip file uses a compression this tool cannot read. Unpack it first and pass the folder.');
    });
  } finally { closeSync(fd); }
}
