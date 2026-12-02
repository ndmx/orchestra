import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const revision = 'eed58d198076a7e1e825f804802921c4d3804d46';
const base = `https://raw.githubusercontent.com/met4citizen/TalkingHead/${revision}/`;
const files = new Map([
  ...['talkinghead.mjs', 'dynamicbones.mjs', 'retargeter.mjs', 'lipsync-en.mjs', 'playback-worklet.js'].map(f => [`modules/${f}`, `vendor/talkinghead/${f}`]),
  ['LICENSE', 'vendor/talkinghead/LICENSE'],
  ['avatars/mpfb.glb', 'assets/person.glb'],
  // Noncommercial local comparison only; see public/credits.html.
  ['avatars/avaturn.glb', 'assets/avaturn.glb'],
]);
for (const [source, target] of files) {
  const url = new URL(`../public/${target}`, import.meta.url);
  await mkdir(fileURLToPath(new URL('.', url)), { recursive: true });
  const response = await fetch(base + source);
  if (!response.ok) throw new Error(`Asset download failed: ${source}: ${response.status}`);
  await writeFile(url, Buffer.from(await response.arrayBuffer()));
  console.log(`Prepared ${target}`);
}
const dictionaryBase = 'https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/';
for (const [source, target] of [['cmudict.dict', 'cmudict.dict'], ['LICENSE', 'cmudict-LICENSE']]) {
  const response = await fetch(dictionaryBase + source);
  if (!response.ok) throw new Error(`Dictionary download failed: ${response.status}`);
  await writeFile(new URL(`../public/assets/${target}`, import.meta.url), Buffer.from(await response.arrayBuffer()));
  console.log(`Prepared ${target}`);
}
