// aapt2 on Windows stores nested asset paths with backslashes ("assets/css\app.css"),
// which Android's AssetManager cannot resolve. This rewrites those separators to '/'
// in place (same byte length, so offsets/compression stay untouched).
const fs = require('fs');

const file = process.argv[2];
if (!file) { console.error('usage: node fix-asset-paths.js <apk>'); process.exit(1); }

const b = fs.readFileSync(file);

let eocd = -1;
for (let i = b.length - 22; i >= 0; i--) {
  if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { eocd = i; break; }
}
if (eocd < 0) { console.error('no EOCD'); process.exit(1); }

const count = b.readUInt16LE(eocd + 10);
const cdOff = b.readUInt32LE(eocd + 16);

function unescapeName(buf) {
  let n = 0;
  for (let i = 0; i < buf.length; i++) if (buf[i] === 0x5C) { buf[i] = 0x2F; n++; }
  return n;
}

let p = cdOff;
let fixed = 0;
for (let k = 0; k < count; k++) {
  if (b[p] !== 0x50 || b[p + 1] !== 0x4b || b[p + 2] !== 1 || b[p + 3] !== 2) {
    console.error('bad central directory signature at', p);
    process.exit(1);
  }
  const nl = b.readUInt16LE(p + 28);
  const el = b.readUInt16LE(p + 30);
  const cl = b.readUInt16LE(p + 32);
  const lho = b.readUInt32LE(p + 42);

  fixed += unescapeName(b.subarray(p + 46, p + 46 + nl));

  const lnl = b.readUInt16LE(lho + 26);
  const lel = b.readUInt16LE(lho + 28);
  const nameStart = lho + 30;
  fixed += unescapeName(b.subarray(nameStart, nameStart + lnl));
  // extra field may repeat the name (Zip64 / unicode path extra field) - normalize for safety
  unescapeName(b.subarray(nameStart + lnl, nameStart + lnl + lel));

  p += 46 + nl + el + cl;
}

fs.writeFileSync(file, b);
console.log('fixed asset path separators:', fixed);