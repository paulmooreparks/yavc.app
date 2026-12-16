// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Writes qps-ploc.json beside each given applet's en.json: accented letters,
// about 40 percent longer, wrapped in brackets, with {placeholders}, ICU
// keywords and # left alone.  Usage: node scripts/pseudo-locale.mjs apps/docs/locales ...
import fs from 'node:fs';
import path from 'node:path';

const MAP = {a:'å',b:'ƀ',c:'č',d:'đ',e:'é',f:'ƒ',g:'ğ',h:'ĥ',i:'î',j:'ĵ',k:'ķ',l:'ļ',m:'ɱ',n:'ñ',o:'ô',p:'þ',q:'ǫ',r:'ř',s:'š',t:'ţ',u:'ü',v:'ṽ',w:'ŵ',x:'ẍ',y:'ý',z:'ž',
  A:'Å',B:'Ɓ',C:'Č',D:'Đ',E:'É',F:'Ƒ',G:'Ğ',H:'Ĥ',I:'Î',J:'Ĵ',K:'Ķ',L:'Ļ',M:'Ṁ',N:'Ñ',O:'Ô',P:'Þ',Q:'Ǫ',R:'Ř',S:'Š',T:'Ţ',U:'Ü',V:'Ṽ',W:'Ŵ',X:'Ẍ',Y:'Ý',Z:'Ž'};
const PAD = 'ôöüéàñ';

function accent(text) {
  return text.replace(/[A-Za-z]/g, (c) => MAP[c] || c);
}

// Walks the message; text inside braces that is placeholder or keyword syntax is kept,
// text inside a plural or select branch is transformed.
function pseudo(message) {
  let out = '', literal = 0, i = 0;
  const stack = [];
  while (i < message.length) {
    const c = message[i];
    if (c === '{') {
      const end = message.indexOf('}', i), inner = message.slice(i + 1, end < 0 ? message.length : end);
      if (/^\s*\w+\s*(,\s*(plural|select|selectordinal)\s*,)?/.test(inner) && /^[^{]*$/.test(inner.split('{')[0]) ) {
        const m = /^\s*\w+\s*(,\s*(?:plural|select|selectordinal)\s*,\s*)?/.exec(message.slice(i + 1));
        if (m[1]) { out += message.slice(i, i + 1 + m[0].length); i += 1 + m[0].length; stack.push('b'); continue; }
        out += message.slice(i, end + 1); i = end + 1; continue;
      }
    }
    if (stack.length && /[\s]/.test(c)) { out += c; i++; continue; }
    if (stack.length && c !== '{' && c !== '}') {
      // branch name such as one, other, =0
      const m = /^(=\d+|zero|one|two|few|many|other|[a-zA-Z_]+)(?=\s*\{)/.exec(message.slice(i));
      if (m) { out += m[0]; i += m[0].length; continue; }
    }
    if (c === '{') { stack.push('r'); out += c; i++; continue; }
    if (c === '}') { stack.pop(); out += c; i++; continue; }
    if (c === '#') { out += c; i++; continue; }
    out += accent(c); literal++; i++;
  }
  const extra = Math.max(1, Math.round(literal * 0.4));
  let pad = '';
  while (pad.length < extra) pad += PAD[pad.length % PAD.length];
  return '[' + out + ' ' + pad + ']';
}

for (const dir of process.argv.slice(2)) {
  const en = JSON.parse(fs.readFileSync(path.join(dir, 'en.json'), 'utf8')), out = {};
  for (const key of Object.keys(en).sort()) out[key] = pseudo(String(en[key]));
  fs.writeFileSync(path.join(dir, 'qps-ploc.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(dir + ': ' + Object.keys(out).length + ' keys');
}
