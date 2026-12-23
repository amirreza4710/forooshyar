import {afterEach, expect, it, vi} from 'vitest';
import {checkMegaman} from './megaman';

const snapshot = '12345678-1234-1234-1234-123456789012';
const env = { MEGAMAN_ENABLED:'true', MEGAMAN_STAGING_URL:'http://megaman-staging:8080/mcp',
  MEGAMAN_STAGING_TOKEN:'x'.repeat(48), MEGAMAN_WORKSPACE:'forooshyar', MEGAMAN_SNAPSHOT_ID:snapshot };
afterEach(() => { vi.unstubAllGlobals(); });

it('requires explicit activation and trusted configuration', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect((await checkMegaman({})).status).toBe('disabled');
  for (const bad of [{MEGAMAN_STAGING_URL:'http://other:8080/mcp'}, {MEGAMAN_STAGING_TOKEN:''},
    {MEGAMAN_WORKSPACE:'other'}, {MEGAMAN_SNAPSHOT_ID:''}])
    expect((await checkMegaman({...env,...bad})).status).toBe('configuration');
  expect(fetch).not.toHaveBeenCalled();
});

it.each(['offline','size','auth','invalid','tools','docs','snapshot','success'])('handles %s', async mode => {
  const values = {
    get_project_status:{readOnly:true,documents:[mode==='docs'?'OTHER.md':'GUIDE.md']},
    codegraph_lookup:{snapshot:{snapshotId:mode==='snapshot'?'wrong':snapshot},results:[{name:'megaman.ts'}]},
    codegraph_blast_radius:{snapshot:{snapshotId:snapshot},root:{name:'megaman.ts'}},
    read_megaman_doc:'Forooshyar staging guide', search_knowledge:[{filePath:'GUIDE.md'}], get_related_notes:[]
  };
  const fetch = vi.fn(async (_url:string, opts:RequestInit) => {
    if(mode==='offline') throw Error(env.MEGAMAN_STAGING_TOKEN);
    if(mode==='auth') return new Response('',{status:401});
    const {id,params,method} = JSON.parse(String(opts.body));
    const names = Object.keys(values);
    if(mode==='tools') names.push('sync_megaman_branch');
    const value = values[params.name as keyof typeof values];
    const result = method==='tools/list' ? {tools:names.map(name=>({name}))} :
      {content:[{text:typeof value==='string'?value:JSON.stringify(value)}]};
    const data = JSON.stringify({id,jsonrpc:'2.0',result});
    return new Response(mode==='invalid'?'?':(mode==='size'?' '.repeat(262145):'')+data,
      {headers:{'content-type':'application/json'}});
  });
  vi.stubGlobal('fetch',fetch);
  const result = await checkMegaman(env);
  expect(result.status).toBe(mode==='success'?'ready':'unavailable');
  expect(JSON.stringify(result)).not.toContain(env.MEGAMAN_STAGING_TOKEN);
  expect(fetch).toHaveBeenCalledTimes(mode==='success'?7:mode==='snapshot'?3:mode==='docs'?2:1);
  expect(fetch.mock.calls[0][1].redirect).toBe('error');
});
