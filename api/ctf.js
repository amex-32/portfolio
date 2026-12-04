// Mini-CTF : 6 flags cachés dans le site, un classement par nombre de flags trouvés.
// GET  /api/ctf                -> { rows: [{ pseudo, found }], total: 6 }
// POST /api/ctf {pseudo, flag} -> { ok: true, flag, found, total, already } ou 400 { error }
const crypto = require('crypto');
const { PSEUDO } = require('./scores.js');
const { db, ensure, tooFast } = require('./_lib.js');

// Empreintes SHA-256 des flags (tools/ctf.json, vérifié par tools/test.js) : le code serveur ne contient pas les flags eux-mêmes.
const HASHES = [
  '14627e3cd1971be20fa9a39789ac43344f0268a196964c271677f5a160ffa88f',
  '50bccf4b73594e149cf54fc0d6afe1fce4de6df77fb066df6bd6783874957b43',
  '5d1939d1612c7ddc9722bd499b9989214872fa793eacd9c8239b30da599f2230',
  'eb70f11adc8017224389e38eb97169852902f3bdb6410aab22ea07ad7504b769',
  '18ec09cbc2ea31a186cfdbe28a38e8993b068c780a210a387ffa91b984819f34',
  'dc25a35ce7a1684bf1e6e9ff517d2e545911a3498ddbd8f6ed008fc7566ed0ef',
];

// Numéro du flag (0 à 5), -1 s'il est faux ou mal formé.
function flagIndex(flag) {
  if (typeof flag !== 'string' || !/^FLAG\{[A-Za-z0-9_]{1,60}\}$/.test(flag)) return -1;
  return HASHES.indexOf(crypto.createHash('sha256').update(flag).digest('hex'));
}

const schema = () => ensure('ctf', async (pool) => {
  await pool.query('CREATE DATABASE IF NOT EXISTS game_ctf');
  await pool.query(`CREATE TABLE IF NOT EXISTS game_ctf.found (
    pseudo VARCHAR(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
    flag TINYINT NOT NULL,
    found_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (pseudo, flag))`);
});

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      await schema();
      const [rows] = await db().query(
        'SELECT pseudo, COUNT(*) AS found FROM game_ctf.found GROUP BY pseudo ORDER BY found DESC, MAX(found_at) ASC LIMIT 10');
      return res.status(200).json({ rows: rows.map((r) => ({ pseudo: r.pseudo, found: Number(r.found) })), total: HASHES.length });
    }
    if (req.method === 'POST') {
      const body = req.body || {};
      if (typeof body.pseudo !== 'string' || !PSEUDO.test(body.pseudo)) return res.status(400).json({ error: 'pseudo invalide (2 à 16 lettres, chiffres, _ ou -)' });
      if (tooFast(req, 'ctf')) return res.status(429).json({ error: 'trop rapide, réessaie dans quelques secondes' });
      const i = flagIndex(body.flag);
      if (i < 0) return res.status(400).json({ error: 'flag incorrect' });
      await schema();
      const [r] = await db().execute('INSERT IGNORE INTO game_ctf.found (pseudo, flag) VALUES (?, ?)', [body.pseudo, i]);
      const [[row]] = await db().execute('SELECT COUNT(*) AS n FROM game_ctf.found WHERE pseudo = ?', [body.pseudo]);
      return res.status(200).json({ ok: true, flag: i, found: Number(row.n), total: HASHES.length, already: r.affectedRows === 0 });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'méthode non autorisée' });
  } catch (e) {
    console.error(e);
    return res.status(503).json({ error: 'classement indisponible' });
  }
}

module.exports = handler;
module.exports.flagIndex = flagIndex;
module.exports.HASHES = HASHES;
