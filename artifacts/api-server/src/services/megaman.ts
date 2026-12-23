// Server-only. No route accepts MCP method names, URLs or arguments from users.
const tools = [
  'codegraph_blast_radius', 'codegraph_lookup', 'get_project_status',
  'get_related_notes', 'read_megaman_doc', 'search_knowledge',
];

type Config = Record<string, string | undefined>;
const limit = 256 * 1024;

async function decode(response: Response) {
  if (!response.ok || !response.body) throw Error();
  const decoder = new TextDecoder();
  let text = '', bytes = 0;
  for await (const part of response.body) {
    bytes += part.byteLength;
    if (bytes > limit) throw Error();
    text += decoder.decode(part, { stream: true });
  }
  text += decoder.decode();
  const type = response.headers.get('content-type')?.split(';')[0].trim();
  if (type === 'application/json') return JSON.parse(text);
  if (type !== 'text/event-stream') throw Error();
  const frames = text.split(/\r?\n\r?\n/).map(frame =>
    frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
      .map(line => line.slice(5)).join('\n')).filter(Boolean);
  if (frames.length !== 1) throw Error();
  return JSON.parse(frames[0]);
}

export async function checkMegaman(env: Config = process.env) {
  if (env.MEGAMAN_ENABLED !== 'true') return { status: 'disabled' } as const;
  const url = env.MEGAMAN_STAGING_URL ?? '';
  const token = env.MEGAMAN_STAGING_TOKEN ?? '';
  const snapshot = env.MEGAMAN_SNAPSHOT_ID ?? '';
  if (!['forooshyar', 'synthetic'].includes(env.MEGAMAN_WORKSPACE ?? '')
      || !/^http:\/\/(127\.0\.0\.1|megaman-staging):[1-9]\d{0,4}\/mcp$/.test(url)
      || !/^[!-~]{32,512}$/.test(token) || !/^[\da-f-]{36}$/i.test(snapshot))
    return { status: 'configuration' } as const;
  try {
    const signal = AbortSignal.timeout(10000);
    let id = 0;
    async function rpc(method: string, params: object) {
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', signal,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
      });
      const msg = await decode(response);
      if (msg.jsonrpc !== '2.0' || msg.id !== id || msg.error || !msg.result || msg.result.isError)
        throw Error();
      return msg.result;
    }
    const listed = (await rpc('tools/list', {})).tools.map((t: {name:string}) => t.name).sort();
    if (JSON.stringify(listed) !== JSON.stringify(tools)) throw Error();
    async function call(name: string, args: object = {}) {
      if (!tools.includes(name)) throw Error();
      const result = await rpc('tools/call', { name, arguments: args });
      const text = result.content[0].text;
      return name === 'read_megaman_doc' ? text : JSON.parse(text);
    }
    const status = await call('get_project_status');
    if (status.readOnly !== true || JSON.stringify(status.documents) !== '["GUIDE.md"]') throw Error();
    const own = env.MEGAMAN_WORKSPACE === 'forooshyar';
    const module = { name: own ? 'megaman.ts' : 'example.ts' };
    const lookup = await call('codegraph_lookup', module);
    if (lookup.snapshot.snapshotId !== snapshot ||
        !lookup.results.some((hit: {name:string}) => hit.name === module.name)) throw Error();
    const blast = await call('codegraph_blast_radius', module);
    if (blast.snapshot.snapshotId !== snapshot || blast.root.name !== module.name) throw Error();
    const guide = await call('read_megaman_doc', {docName: 'GUIDE.md'});
    const hits = await call('search_knowledge', {query: own ? 'Forooshyar' : 'Synthetic'});
    const notes = await call('get_related_notes', {notePath: 'GUIDE.md'});
    if (!guide.includes(own ? 'Forooshyar staging guide' : 'Synthetic Megaman staging guide') ||
        !hits.some((hit: {filePath:string}) => hit.filePath === 'GUIDE.md') ||
        !Array.isArray(notes)) throw Error();
    return {status: 'ready', passed: tools.length, snapshot} as const;
  } catch {
    return {status: 'unavailable'} as const;
  }
}
