// Builds server/locales/<lang>.json from the translation sources in server/locales/src/*.txt.
// Each source holds "@@ <lang>" sections with one "<index>|<text>" line per interface string,
// numbered in the order of UI_KEYS, so every translation is checked against the English list.
const fs = require('fs'), path = require('path');
const { UI_KEYS } = require('../server/i18n');
const { LANGS } = require('../server/translate');
const dir = path.join(__dirname, '../server/locales'), codes = LANGS.map(l => l.code);
let bad = 0;
for (const file of fs.readdirSync(path.join(dir, 'src')).filter(f => f.endsWith('.txt'))) {
  const text = fs.readFileSync(path.join(dir, 'src', file), 'utf8').replace(/\r\n/g, '\n');
  for (const part of text.split(/^@@ /m).slice(1)) {
    const [head, ...lines] = part.split('\n'); const lang = head.trim();
    if (!codes.includes(lang)) { console.error(`${file}: unknown language ${lang}`); bad++; continue; }
    const dict = {}, seen = new Set();
    for (const line of lines.filter(l => l.trim())) {
      const m = line.match(/^(\d+)\|(.+)$/);
      if (!m || +m[1] >= UI_KEYS.length || seen.has(+m[1])) { console.error(`${lang}: bad line "${line}"`); bad++; continue; }
      seen.add(+m[1]); dict[UI_KEYS[+m[1]]] = m[2].trim();
    }
    const missing = UI_KEYS.map((_, i) => i).filter(i => !seen.has(i));
    if (missing.length) { console.error(`${lang}: missing ${missing.join(',')}`); bad++; }
    fs.writeFileSync(path.join(dir, `${lang}.json`), JSON.stringify(dict, null, 1) + '\n');
    console.log(`${lang}: ${seen.size}/${UI_KEYS.length}`);
  }
}
process.exit(bad ? 1 : 0);
