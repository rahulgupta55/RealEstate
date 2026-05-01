const { all } = require('../src/db');
const fs = require('fs');
const path = require('path');

(async () => {
  try {
    const rows = await all('SELECT * FROM listings ORDER BY id DESC LIMIT 200');
    const outPath = path.join(__dirname, '..', 'public', 'listings-test.json');
    fs.writeFileSync(outPath, JSON.stringify({ listings: rows }, null, 2), 'utf8');
    console.log('Exported', rows.length, 'listings to', outPath);
    process.exit(0);
  } catch (err) {
    console.error('Export failed', err);
    process.exit(1);
  }
})();
