// Verifies hi.js and pa.js contain exactly the same keys and placeholders as en.js
import en from '../src/i18n/en.js';
import hi from '../src/i18n/hi.js';
import pa from '../src/i18n/pa.js';
let bad = 0;
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
for (const [name, d] of [['hi', hi], ['pa', pa]]) {
  for (const k of Object.keys(en)) {
    if (!(k in d)) { console.log(`${name}: missing ${k}`); bad++; }
    else if (ph(en[k]) !== ph(d[k])) { console.log(`${name}: placeholder mismatch in ${k}`); bad++; }
  }
  for (const k of Object.keys(d)) if (!(k in en)) { console.log(`${name}: extra ${k}`); bad++; }
}
console.log(bad ? `${bad} problem(s)` : `OK: ${Object.keys(en).length} keys in en/hi/pa`);
process.exit(bad ? 1 : 0);
