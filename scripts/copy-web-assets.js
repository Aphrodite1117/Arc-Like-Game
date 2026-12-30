const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const web = path.join(root, 'www');
const entries = ['index.html', 'style.css', 'main.js', 'data', 'assets'];

fs.rmSync(web, { recursive: true, force: true });
fs.mkdirSync(web, { recursive: true });

for (const entry of entries) {
  const source = path.join(root, entry);
  const destination = path.join(web, entry);
  fs.cpSync(source, destination, { recursive: true });
}

console.log('Copied web assets to www/');
