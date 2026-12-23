// Node 24. No application bootstrap, migrations, or customer database.
import { checkMegaman } from '../src/services/megaman.ts';
import { pathToFileURL } from 'node:url';

export async function probe(env) {
  const result = await checkMegaman(env);
  if (result.status !== 'ready') throw Error(result.status);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(await probe(process.env)); }
  catch { console.error('MegaMan staging check failed'); process.exitCode = 1; }
}
