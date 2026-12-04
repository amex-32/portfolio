// Vérifie la logique pure des mini-jeux : node tools/test.js
const assert = require('assert');
const { marks, shuffle, secretCode, caesar } = require('../js/games.js');

assert.deepStrictEqual(marks('1234', '1234'), ['hit', 'hit', 'hit', 'hit']);
assert.deepStrictEqual(marks('1234', '4321'), ['near', 'near', 'near', 'near']);
assert.deepStrictEqual(marks('1234', '1567'), ['hit', 'miss', 'miss', 'miss']);
assert.deepStrictEqual(marks('1234', '5678'), ['miss', 'miss', 'miss', 'miss']);
assert.deepStrictEqual(marks('1234', '1243'), ['hit', 'hit', 'near', 'near']);

const s = shuffle([1, 2, 3, 4, 5], Math.random);
assert.deepStrictEqual(s.slice().sort(), [1, 2, 3, 4, 5]);
for (let i = 0; i < 200; i++) {
  const c = secretCode(Math.random);
  assert(/^\d{4}$/.test(c) && new Set(c).size === 4, c);
}
assert.strictEqual(caesar('PARE FEU', 3), 'SDUH IHX');
assert.strictEqual(caesar('XYZ', 3), 'ABC');
assert.strictEqual(caesar(caesar('MOT DE PASSE', 11), -11), 'MOT DE PASSE');
assert.strictEqual(caesar('ABC', 26), 'ABC');
console.log('jeux : ok');

// La CSP de vercel.json n'autorise que les scripts inline dont elle connaît l'empreinte : après un changement du script "boot" de build.py, recopier la nouvelle empreinte.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const csp = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const pages = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => path.join(dir, f));
for (const f of ['', 'en', 'projects', 'en/projects'].flatMap((d) => pages(path.join(root, d)))) {
  for (const [, js] of fs.readFileSync(f, 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    const hash = "'sha256-" + crypto.createHash('sha256').update(js).digest('base64') + "'";
    assert(csp.includes(hash), `${f} : script inline absent de la CSP, ajouter ${hash} dans vercel.json`);
  }
}
console.log('csp : ok');

// Mini-CTF : chaque flag est caché à sa place (sous la forme attendue), et n'apparaît en clair dans aucun autre fichier déployé.
const { flags } = require('./ctf.json');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 65 : 97) + (c.toLowerCase().charCodeAt(0) - 97 + 13) % 26));
assert(read('index.html').includes(flags[0]) && read('en/index.html').includes(flags[0]), 'flag 1 : code source de l\'accueil');
assert(JSON.parse(read('vercel.json')).headers[0].headers.some((h) => h.key === 'X-Flag' && h.value.endsWith(flags[1])), 'flag 2 : en-tête X-Flag');
assert(read('robots.txt').includes(Buffer.from(flags[2]).toString('base64')), 'flag 3 : base64 dans robots.txt');
assert(read('js/site.js').includes(rot13(flags[3])), 'flag 4 : ROT13 dans la console');
assert(read('js/site.js').includes(flags[4].split('').reverse().join('')), 'flag 5 : code Konami');
assert(fs.readFileSync(path.join(root, 'img/gallery/clive-mugshot.jpg')).includes(flags[5]), 'flag 6 : commentaire JPEG du mugshot');
assert.strictEqual(flags.length, 6);
// Cloudflare lit _headers, pas vercel.json : mêmes en-têtes des deux côtés.
for (const { key, value } of JSON.parse(read('vercel.json')).headers[0].headers) assert(read('_headers').includes(`  ${key}: ${value}\n`), `_headers : ${key} différent de vercel.json`);
// Avatar : le modèle est là et le bundle a été reconstruit depuis src/avatar3d.js.
assert(fs.existsSync(path.join(root, 'model/avatar.glb')) && read('js/psp3d.js').includes('akAvatar'), 'avatar : modèle ou bundle absent');
// Union des deux listes : rien de ce qui est ignoré ne doit être nécessaire, ni contenir un flag, quel que soit l'hébergeur.
const ignored = (read('.vercelignore') + '\n' + read('.assetsignore')).split('\n').map((l) => l.trim().replace(/\/$/, '')).filter((l) => l && !l.startsWith('#'));
const deployed = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
  const rel = path.posix.join(dir, e.name);
  if (ignored.includes(rel) || ignored.some((p) => p.startsWith('*') && rel.endsWith(p.slice(1))) || ['.git', 'node_modules'].includes(rel)) return [];
  return e.isDirectory() ? deployed(rel) : [rel];
});
const allowed = { [flags[0]]: ['index.html', 'en/index.html'], [flags[1]]: ['vercel.json', '_headers'] };
for (const f of deployed('')) {
  if (!/\.(html|js|css|json|txt|xml|svg)$/.test(f)) continue;
  const text = read(f);
  for (const flag of flags) assert(!text.includes(flag) || (allowed[flag] || []).includes(f), `${f} : contient ${flag} en clair`);
}
console.log('ctf : ok');

// Liens internes : chaque fichier visé par une page (src, href, data-full, morceaux du lecteur) existe et sera déployé.
const served = new Set(deployed(''));
let links = 0;
for (const f of deployed('').filter((x) => x.endsWith('.html'))) {
  const html = read(f), base = /<base href="\/">/.test(html) ? '' : path.posix.dirname(f);
  const urls = [...html.replace(/<base [^>]*>/, '').matchAll(/(?:src|href|data-full)="([^"]+)"/g)].map((m) => m[1]);
  const tracks = html.match(/<script type="application\/json" id="tracks">([^<]*)<\/script>/);
  if (tracks) urls.push(...JSON.parse(tracks[1]).map((t) => t.u));
  for (const u of urls) {
    if (/^(https?:|mailto:|#|\/_vercel\/)/.test(u)) continue;
    const target = path.posix.normalize(path.posix.join(base, u.split('#')[0].split('?')[0]));
    assert(served.has(target), `${f} : lien cassé vers ${u}`);
    links++;
  }
}
console.log(`liens : ok (${links})`);
