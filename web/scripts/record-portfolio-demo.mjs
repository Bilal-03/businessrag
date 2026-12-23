import { mkdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = path.resolve(webDir, '..');
const rawDir = path.join(repoDir, 'artifacts', 'portfolio-demo-raw');

if (path.relative(repoDir, rawDir) !== path.join('artifacts', 'portfolio-demo-raw')) throw new Error('Unexpected recording directory');
await rm(rawDir, { recursive: true, force: true });
await mkdir(rawDir, { recursive: true });

const child = spawn(
  process.execPath,
  [path.join(webDir, 'node_modules', '@playwright', 'test', 'cli.js'), 'test', '--config=playwright.demo.config.js'],
  { cwd: webDir, env: process.env, stdio: 'inherit' },
);

const exitCode = await new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('exit', code => resolve(code ?? 1));
});

if (exitCode !== 0) {
  process.exit(exitCode);
}

console.log(`Raw portfolio recording written under ${path.relative(repoDir, rawDir)}/`);
console.log('Run `npm run demo:convert` from web/ to export the WebM artifact.');
