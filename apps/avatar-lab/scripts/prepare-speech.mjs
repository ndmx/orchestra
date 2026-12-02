import { mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (process.platform !== 'darwin') throw new Error('Native speech requires macOS 13 or later.');
const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(root + '.cache', { recursive: true });
execFileSync('/usr/bin/swiftc', ['-O', root + 'native/speech.swift', '-o', root + '.cache/speech'], { stdio: 'inherit' });
console.log('Prepared native speech with audio-synchronized word markers.');
