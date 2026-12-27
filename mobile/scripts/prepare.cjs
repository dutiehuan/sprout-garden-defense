const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const mobileRoot = path.resolve(__dirname, '..');
const projectRoot = path.resolve(mobileRoot, '..');
const sourceHtml = path.join(projectRoot, '萌芽保卫战.html');
const webDir = path.join(mobileRoot, 'www');
const targetHtml = path.join(webDir, 'index.html');

if (!fs.existsSync(sourceHtml)) {
  throw new Error(`Missing built web entry: ${sourceHtml}`);
}

fs.mkdirSync(webDir, { recursive: true });
fs.copyFileSync(sourceHtml, targetHtml);

const capacitorCli = path.join(mobileRoot, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
const result = spawnSync(process.execPath, [capacitorCli, 'sync'], {
  cwd: mobileRoot,
  stdio: 'inherit',
  shell: false,
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

console.log(`Prepared Capacitor web assets from ${path.basename(sourceHtml)}`);
