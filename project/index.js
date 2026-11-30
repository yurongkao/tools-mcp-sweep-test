const fs = require('fs');

const input = fs.readFileSync('README.md', 'utf8');
const firstNonEmpty = input.split('\n').find(line => line.trim() !== '');
fs.writeFileSync('native-tool-smoke.txt', firstNonEmpty + '\n', 'utf8');
console.log('Done. Wrote:', firstNonEmpty);
