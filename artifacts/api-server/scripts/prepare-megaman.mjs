// Build only a fresh, explicitly allowlisted synthetic workspace, outside this checkout.
import { mkdir, writeFile, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const source = await realpath(path.resolve(root, '../..'));
const name = process.argv[2];
if (!name) throw Error('Missing output directory');
const target = path.join(await realpath(path.dirname(name)), path.basename(name));
if (target === source || target.startsWith(source + path.sep)) throw Error('Use a separate workspace');
await mkdir(target, { mode: 0o700 });
await mkdir(path.join(target, 'docs'));
for (const [from, to] of [
  ['src/services/megaman.ts', 'megaman.ts'],
  ['megaman-workspace/docs/GUIDE.md', 'docs/GUIDE.md'],
]) {
  const file = path.join(root, from);
  if (await realpath(file) !== file) throw Error('Unexpected link');
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > 16384) throw Error('Unexpected input');
    await writeFile(path.join(target, to), await handle.readFile(), {flag:'wx', mode:0o600});
  } finally { await handle.close(); }
}
