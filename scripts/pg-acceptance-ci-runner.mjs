// PR158/162 acceptance candidate. Hosted entry admits ONLY the existing CI
// disposable postgres service. Separate isolated entry requires its own strict
// local admission and independent owner-reviewed same-run observer.
// Never run against a production, development or shared business database.
// No caller-supplied database names, URLs or SQL; all test resources are fresh.
// This runner is NOT_RUN until reviewed and actually executed in that CI job.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { evaluateCiPreflight, PRECHECK_ONLY, APPROVED_HEAD_REF } from "./pg-acceptance-ci-preflight.mjs";
import { readIsolatedAdmission, checkControlIdentity, checkFreshControlWitness, ISOLATED_PATH, ISOLATED_LIBS } from "./pg-acceptance-isolated-admission.mjs";
import { MANAGED_TABLES, SERIAL_TABLES, makeSyntheticRows } from "./pg-acceptance-ci-fixtures.mjs";
import { ACCOUNTING_CASES, makeAccountingRows } from "./pg-acceptance-accounting-fixtures.mjs";
import { canonicalRows,compareRows,expectedSequenceState,compareSequenceState,makeSnapshot,sqlColumn } from "./pg-acceptance-ci-oracle.mjs";

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const SOURCE_PINS=Object.freeze({
  "scripts/restore-db.mjs":"b0f96ce2a2c26d3530ff5daf8ba617293d97777f7e8babe6931c8c2c14d0e7d9",
  "scripts/restore-db.test.mjs":"72c865e457da75a8af8d2cc5c635b96fa787e78a79e778fc68da42f955426134",
  "scripts/backup-db.mjs":"491605a06962f214d2cf200820f5ee03841e1e85473398776ce43772ca59369c",
  "scripts/verify-integrity.mjs":"89bc9116a3af47c6b98d5da3e83bb643d41160a25e018203349d19b16b89c6ea",
  "scripts/customer-balance-check.mjs":"6ddc06b33d4422fe99f7e034f3f66ee173b1a5f67aa339af780847494c35f07c",
  "scripts/customer-balance-check.test.mjs":"86bf451dca41a32fb78fcb668ba04f3bb28f152db8fb6d11c49811620f59948d",
  "scripts/pg-acceptance-accounting-fixtures.mjs":"83ba11dfc4ba8b111619b7f3790d98ce46bfc9b12e04d82b575f229c873da8be",
  "scripts/pg-acceptance-accounting-fixtures.test.mjs":"9518446599dc0efffce9280c47a5ed0890875c1b3ea3e21a4570731a34ee1f97",
  "scripts/pg-acceptance-ci-fixtures.mjs":"ce498f1262fb78ed560bd77a785babfb0cefd67a86ee8178b5f7cca1451299a9",
  "scripts/pg-acceptance-ci-oracle.mjs":"ff19e4f74fb8e9b01fbd0e8af29c1fd9f419c062b951615c0b7ac2c0d45e316d",
  "scripts/db-recovery-manifest.mjs":"c709026f67a27c3dde7d69e24478f7ec4b4dfbac8d560869186ae55fb2f96eb6",
});
const WORKFLOW_BLOB="1dfada2580959b1d8ff6dc66667d8d6948e7cb8c";
const REVIEWED_BASE="17626d1a481b81da6ae062e2d8c6907bdc8de088";
const CI_CONTROL_URL_SHA="5e7fa3cf076fcbfae304254ed5ed9f2b24ac553270c29a9ea4d80819e14e0157";
const sha256=x=>createHash("sha256").update(x).digest("hex");
const uniq=()=>randomBytes(12).toString("hex");
const dbIdentifier=/^fy_r158_[0-9a-f]{24}_[ab]$/;
const roleIdentifier=/^fy_r158_[0-9a-f]{24}_[ab]_role$/;
const quoteName=s=>{
  assert.match(s,/^[a-z_][a-z0-9_]*$/);
  return '"'+s+'"';
};
const tableName=t=>{assert.ok(MANAGED_TABLES.includes(t));return "public."+quoteName(t)};
const jsonKeys=new Set(["items","returnedItems"]);
let prerequisiteStage="not-started";

function command(bin,args,{env,cwd=ROOT,timeout=45_000}={}) {
  const r=spawnSync(bin,args,{cwd,env,timeout,shell:false,encoding:"utf8",maxBuffer:2*1024*1024});
  const executionStatus=r.error||r.signal||!Number.isInteger(r.status)?"INCOMPLETE_CHILD":"COMPLETED";
  return {executionStatus,exitCode:Number.isInteger(r.status)?r.status:null,signal:r.signal??null,errorCode:r.error?.code??null,stdout:r.stdout??"",stderr:r.stderr??""};
}
function checked(bin,args,opts) {
  const r=command(bin,args,opts);
  if(r.executionStatus!=="COMPLETED"||r.exitCode!==0)throw Error("required precondition/child failed: "+bin+" exit="+r.exitCode);
  return r.stdout.trim();
}
function baseEnv(home,runtime) {return {PATH:runtime==="isolated"?ISOLATED_PATH:process.env.PATH??"",HOME:home,CI:"true",NODE_ENV:"test",TZ:"UTC",...(runtime==="isolated"?{LD_LIBRARY_PATH:ISOLATED_LIBS}:{})}}
function redact(text,values){let out=text;for(const v of values)if(v)out=out.replaceAll(v,"[REDACTED]");return out}
function checkHostAndService() {
  const localEnv={PATH:process.env.PATH??"",HOME:os.tmpdir()};
  prerequisiteStage="checkout-sha";
  const actualSha=checked("git",["rev-parse","HEAD"],{env:localEnv});
  prerequisiteStage="ci-context";
  const preflight=evaluateCiPreflight(process.env,actualSha);
  assert.equal(preflight.status,PRECHECK_ONLY,"CI preflight failed; no DB contact");
  assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.equal(path.resolve(process.env.GITHUB_WORKSPACE??""),ROOT);
  prerequisiteStage="fixture-url-pin";
  assert.equal(sha256(process.env.DATABASE_URL??""),CI_CONTROL_URL_SHA,"not approved synthetic service");
  prerequisiteStage="source-and-workflow-pins";
  for(const [file,expected] of Object.entries(SOURCE_PINS))assert.equal(sha256(fs.readFileSync(path.join(ROOT,file))),expected,"source pin differs: "+file);
  assert.equal(checked("git",["hash-object",".github/workflows/ai-pr-check.yml"],{env:localEnv}),WORKFLOW_BLOB);
  prerequisiteStage="pull-request-event";
  const event=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"));
  const prNumber=event.pull_request?.number;
  assert.ok(Number.isSafeInteger(prNumber)&&prNumber>0);
  assert.equal(process.env.GITHUB_REF,"refs/pull/"+prNumber+"/merge");
  assert.equal(event.pull_request?.head?.ref,APPROVED_HEAD_REF);
  assert.equal(event.pull_request?.base?.sha,REVIEWED_BASE);
  const reviewedHead=event.pull_request?.head?.sha;
  assert.match(reviewedHead??"",/^[a-f0-9]{40}$/);
  const rawCommit=checked("git",["cat-file","-p","HEAD"],{env:localEnv}).split("\n\n",1)[0];
  const parents=[...rawCommit.matchAll(/^parent ([a-f0-9]{40})$/gm)].map(m=>m[1]);
  assert.deepEqual(parents,[REVIEWED_BASE,reviewedHead],"merge parents differ from reviewed base and PR head");
  assert.equal(event.pull_request?.base?.ref,"main");
  assert.equal(event.pull_request?.base?.repo?.full_name,"amirreza4710/forooshyar");
  assert.equal(event.pull_request?.head?.repo?.full_name,"amirreza4710/forooshyar");
  prerequisiteStage="disposable-service-inspection";
  const ids=checked("docker",["ps","--filter","ancestor=postgres:15-alpine","--format","{{.ID}}"],{env:localEnv}).split("\n").filter(Boolean);
  assert.equal(ids.length,1,"expected exactly one disposable PostgreSQL service");
  assert.match(ids[0],/^[0-9a-f]{12,64}$/);
  assert.equal(checked("docker",["inspect","--format","{{.Config.Image}}",ids[0]],{env:localEnv}),"postgres:15-alpine");
  assert.equal(checked("docker",["inspect","--format","{{.State.Running}}",ids[0]],{env:localEnv}),"true");
  const ports=JSON.parse(checked("docker",["inspect","--format","{{json .NetworkSettings.Ports}}",ids[0]],{env:localEnv}));
  assert.ok(Array.isArray(ports?.["5432/tcp"])&&ports["5432/tcp"].some(p=>p.HostPort==="5432"),"service port not attested");
  assert.equal(checked("docker",["inspect","--format","{{.State.Health.Status}}",ids[0]],{env:localEnv}),"healthy");
  const networks=JSON.parse(checked("docker",["inspect","--format","{{json .NetworkSettings.Networks}}",ids[0]],{env:localEnv}));
  const serviceIPs=Object.values(networks??{}).flatMap(n=>[n.IPAddress,n.GlobalIPv6Address]).filter(Boolean);
  assert.ok(serviceIPs.length>0,"no service network address attested");
  prerequisiteStage="driver-load";
  return {actualSha,prNumber,reviewedHead,base:REVIEWED_BASE,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,serviceId:ids[0],serviceIPs,sourcePins:SOURCE_PINS};
}
async function serverIdentity(c,db,role,serviceIPs) {
  const q=await c.query("SELECT current_database() AS db, current_user AS role, current_setting('server_version_num')::int AS version, host(inet_server_addr()) AS address");
  assert.equal(q.rows.length,1);
  assert.equal(q.rows[0].db,db);assert.equal(q.rows[0].role,role);
  assert.ok(q.rows[0].version>=150000&&q.rows[0].version<160000,"not PostgreSQL 15");
  assert.ok(serviceIPs.includes(q.rows[0].address),"PostgreSQL endpoint not the attested CI service address");
}
async function databaseRecord(admin,name) {
  return (await admin.query("SELECT d.oid::text AS oid, r.rolname AS owner FROM pg_database d JOIN pg_roles r ON d.datdba=r.oid WHERE d.datname=$1",[name])).rows;
}
async function roleRecord(admin,name) {
  return (await admin.query("SELECT oid::text AS oid, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname=$1",[name])).rows;
}
async function assertNoWritePrivilege(observer,role){
  assert.match(role,roleIdentifier);
  const schema=await observer.query("SELECT has_schema_privilege($1,'public','CREATE') AS may_create",[role]);
  assert.deepEqual(schema.rows,[{may_create:false}],"unexpected schema write authority");
  const table=await observer.query("SELECT count(*)::int AS writable FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND has_table_privilege($1,c.oid,'INSERT, UPDATE, DELETE, TRUNCATE')",[role]);
  assert.deepEqual(table.rows,[{writable:0}],"role may mutate out-of-scope tables");
}
async function createDisposableImpl(admin,Client,session,suffix,resources,home,serviceIPs,runtime) {
  const name="fy_r158_"+session+"_"+suffix,role=name+"_role",password=randomBytes(24).toString("hex");
  assert.match(name,dbIdentifier);assert.match(role,roleIdentifier);
  assert.equal((await databaseRecord(admin,name)).length,0,"database name collision");
  assert.equal((await roleRecord(admin,role)).length,0,"role name collision");
  const rec={name,role,password,roleOid:null,dbOid:null,client:null,serviceIPs};
  resources.push(rec);
  // Names are generated here; no caller input. Restrict target role privileges.
  await admin.query("CREATE ROLE "+quoteName(role)+" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '"+password+"'");
  const rr=await roleRecord(admin,role);assert.equal(rr.length,1);assert.equal(rr[0].rolsuper,false);assert.equal(rr[0].rolcreatedb,false);assert.equal(rr[0].rolcreaterole,false);rec.roleOid=rr[0].oid;
  await admin.query("CREATE DATABASE "+quoteName(name)+" OWNER "+quoteName(role)+" TEMPLATE template0");
  const dr=await databaseRecord(admin,name);assert.equal(dr.length,1);assert.equal(dr[0].owner,role);rec.dbOid=dr[0].oid;
  rec.url="postgresql://"+role+":"+password+"@127.0.0.1:5432/"+name;
  const env={...baseEnv(home,runtime),DATABASE_URL:rec.url};
  checked("pnpm",["--filter","@workspace/db","run","push"],{env,timeout:90_000});
  rec.client=new Client({connectionString:rec.url,connectionTimeoutMillis:5000,statement_timeout:10000});
  await rec.client.connect();
  await attestTarget(admin,rec);
  const schema=(await rec.client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name")).rows.map(x=>x.table_name);
  assert.deepEqual(schema,[...MANAGED_TABLES].sort());
  const other=(await rec.client.query("SELECT schemaname FROM pg_tables WHERE schemaname NOT IN ('public','pg_catalog','information_schema') AND schemaname NOT LIKE 'pg_%'")).rows;
  assert.equal(other.length,0,"unexpected scope outside public");
  return rec;
}
async function attestTarget(admin,r){
  assert.match(r.name,dbIdentifier);assert.match(r.role,roleIdentifier);
  const d=await databaseRecord(admin,r.name);const u=await roleRecord(admin,r.role);
  assert.deepEqual(d,[{oid:r.dbOid,owner:r.role}]);assert.equal(u.length,1);
  assert.equal(u[0].oid,r.roleOid);assert.equal(u[0].rolsuper,false);assert.equal(u[0].rolcreatedb,false);assert.equal(u[0].rolcreaterole,false);
  await serverIdentity(r.client,r.name,r.role,r.serviceIPs);
}
async function cleanup(admin,resources){
  const receipts=[];
  for(const r of [...resources].reverse()){
    const receipt={name:r.name,role:r.role,databaseAbsent:false,roleAbsent:false,errors:[]};
    try{if(r.client)await r.client.end()}catch{receipt.errors.push("client close failed")}
    try{
      if(receipt.errors.length)throw Error("client closure uncertain");
      if(r.dbOid){
        assert.match(r.name,dbIdentifier);
        assert.deepEqual(await databaseRecord(admin,r.name),[{oid:r.dbOid,owner:r.role}]);
        // No FORCE: unexpected active connections cause failure, not escalation.
        await admin.query("DROP DATABASE "+quoteName(r.name));
      }
      assert.equal((await databaseRecord(admin,r.name)).length,0);
      receipt.databaseAbsent=true;
    }catch{receipt.errors.push("database absence not confirmed")}
    try{
      if(!receipt.databaseAbsent)throw Error("database identity or cleanup uncertain");
      if(r.roleOid){
        assert.match(r.role,roleIdentifier);
        const rows=await roleRecord(admin,r.role);assert.equal(rows.length,1);assert.equal(rows[0].oid,r.roleOid);
        await admin.query("DROP ROLE "+quoteName(r.role));
      }
      assert.equal((await roleRecord(admin,r.role)).length,0);
      receipt.roleAbsent=true;
    }catch{receipt.errors.push("role absence not confirmed")}
    receipts.push(receipt);
  }
  return receipts;
}
async function populate(r,rows){
  canonicalRows(rows);
  // Only a new verified empty target is populated, using fixed synthetic fixture.
  for(const table of MANAGED_TABLES){
    const existing=await r.client.query("SELECT COUNT(*)::int AS n FROM "+tableName(table));assert.equal(existing.rows[0].n,0);
    for(const row of rows[table]){
      const entries=Object.entries(row);
      const cols=entries.map(([k])=>quoteName(sqlColumn(k))).join(",");
      const placeholders=entries.map((_,i)=>"$"+(i+1)).join(",");
      const values=entries.map(([k,v])=>jsonKeys.has(k)?JSON.stringify(v):v);
      await r.client.query("INSERT INTO "+tableName(table)+" ("+cols+") VALUES ("+placeholders+")",values);
    }
  }
  // Explicit nontrivial fixture sequence states. Not a production sequence.
  for(const table of SERIAL_TABLES){
    const max=Math.max(...rows[table].map(x=>x.id));
    await r.client.query("SELECT setval(pg_get_serial_sequence($1,'id'),$2,true)",["public."+table,max+100]);
  }
}
async function readRows(r){
  const out={};
  for(const table of MANAGED_TABLES)out[table]=(await r.client.query("SELECT to_jsonb(t) AS item FROM "+tableName(table)+" t")).rows.map(x=>x.item);
  return canonicalRows(out,true);
}
async function readSequences(r){
  const out={};
  for(const table of SERIAL_TABLES){
    const name=(await r.client.query("SELECT pg_get_serial_sequence($1,'id') AS seq",["public."+table])).rows[0].seq;
    assert.equal(name,"public."+table+"_id_seq","sequence identity differs from known schema");
    const row=(await r.client.query("SELECT last_value::text,is_called FROM public."+quoteName(table+"_id_seq"))).rows[0];
    assert.match(row.last_value,/^[0-9]+$/);const lastValue=Number(row.last_value);
    assert.ok(Number.isSafeInteger(lastValue)&&typeof row.is_called==="boolean");
    out[table]={lastValue,isCalled:row.is_called};
  }
  return out;
}
async function stats(admin,r){
  // PG15 statistics are eventually consistent. Read twice after quiet wait.
  async function once(){
    await admin.query("SELECT pg_stat_clear_snapshot()");
    const q=(await admin.query("SELECT sessions::text AS sessions,xact_rollback::text AS rollbacks FROM pg_stat_database WHERE datid=$1::oid",[r.dbOid])).rows;
    assert.equal(q.length,1);
    const out=Object.fromEntries(Object.entries(q[0]).map(([k,v])=>[k,Number(v)]));
    assert.ok(Object.values(out).every(x=>Number.isSafeInteger(x)&&x>=0));return out;
  }
  await delay(1200);const a=await once();await delay(1200);const b=await once();
  assert.deepEqual(a,b,"target server statistics not stable");return b;
}
function childImpl(script,args,target,home,redactions,runtime){
  const cli=path.join(ROOT,"scripts/node_modules/tsx/dist/cli.mjs");
  assert.ok(fs.existsSync(cli),"tsx dependency absent");
  const env={...baseEnv(home,runtime),DATABASE_URL:target.url,RESTORE_DISPOSABLE_TARGET:"1"};
  const r=command(process.execPath,[cli,script,...args],{env,timeout:45_000});
  return {...r,stdout:redact(r.stdout,redactions),stderr:redact(r.stderr,redactions)};
}
function assertPreserved(beforeRows,beforeSeq,afterRows,afterSeq){
  assert.deepEqual(compareRows(beforeRows,afterRows),[],"row preservation failed");
  assert.deepEqual(compareSequenceState(beforeSeq,afterSeq),[],"sequence preservation failed");
}
async function negativeImpl(admin,r,id,args,home,redactions,expectRollback,observations,runtime){
  await attestTarget(admin,r);
  const beforeRows=await readRows(r),beforeSeq=await readSequences(r),beforeStats=await stats(admin,r);
  const observed=childImpl(path.join(ROOT,"scripts/restore-db.mjs"),args,r,home,redactions,runtime);
  const evidence={id,observed,beforeStats,beforeRows,beforeSeq};
  observations.push(evidence); // preserve child receipt even if later observation fails
  assert.equal(observed.executionStatus,"COMPLETED","child timeout/spawn failure is not a valid negative result");
  const afterStats=await stats(admin,r);evidence.afterStats=afterStats;
  const afterRows=await readRows(r);evidence.afterRows=afterRows;
  const afterSeq=await readSequences(r);evidence.afterSeq=afterSeq;
  assert.notEqual(observed.exitCode,0);
  const diagnostic={
    A:/unconfirmed target/i,
    B:/--seed is refused/i,
    C:/Invalid backup snapshot.*missing/i,
    D:/Restore failed, transaction rolled back:[\s\S]*insert into[\s\S]*customers/i,
    D2:/Count mismatch after restore/i,
  }[id];
  assert.ok(diagnostic,"unknown negative control");
  assert.match(observed.stderr,diagnostic,"unexpected refusal/failure path");
  if(expectRollback)assert.ok(afterStats.rollbacks>beforeStats.rollbacks,"no independent server rollback evidence");
  else assert.equal(afterStats.sessions,beforeStats.sessions,"unexpected server sessions");
  assertPreserved(beforeRows,beforeSeq,afterRows,afterSeq);
  return evidence;
}
export async function runCiAcceptance(){
  // Hosted admission remains exactly the existing path, never a fallback.
  const provenance=checkHostAndService();
  return runAcceptance({runtime:"hosted",provenance,adminUrl:process.env.DATABASE_URL,controlDb:"farakhorasan_db",controlRole:"farakhorasan"});
}
export async function runIsolatedAcceptance(){
  // Reads actual fixed local context and source pins, never trusts caller values.
  // Host observer and owner approval remain separate external proof obligations.
  const admission=readIsolatedAdmission(ROOT,SOURCE_PINS,REVIEWED_BASE);
  return runAcceptance(admission);
}
async function attestFreshIsolatedControl(admin,admission){
  // The entire first witness is read-only. No CREATE/INSERT/cleanup of
  // pre-existing resources until the exact local disposable control identity
  // and empty synthetic cluster baseline are independently checked here.
  const read=async sql=>(await admin.query(sql)).rows;
  const identity=await read("SELECT current_database() AS db,current_user AS role,current_setting('server_version_num')::int AS version,host(inet_server_addr()) AS address,host(inet_client_addr()) AS client,inet_server_port() AS port,current_setting('listen_addresses') AS listen,current_setting('data_directory') AS directory,system_identifier::text AS \"systemId\" FROM pg_catalog.pg_control_system()");
  // Stop at first location/cluster mismatch before inspecting other details.
  checkControlIdentity(identity,admission);
  const roles=await read("SELECT rolname AS name,rolsuper AS \"super\",rolcreatedb AS createdb,rolcreaterole AS createrole,rolcanlogin AS login FROM pg_catalog.pg_roles WHERE rolname !~ '^pg_' ORDER BY rolname");
  const databases=await read("SELECT d.datname AS name,r.rolname AS owner,d.datistemplate AS template,d.datallowconn AS permit FROM pg_catalog.pg_database d JOIN pg_catalog.pg_roles r ON d.datdba=r.oid ORDER BY d.datname");
  const schemas=await read("SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname !~ '^pg_' AND nspname NOT IN ('public','information_schema') ORDER BY nspname");
  const relations=await read("SELECT count(*)::int AS n FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'");
  checkFreshControlWitness({identity,roles,databases,schemas,relations},admission);
}

// Private shared A-F execution; no generic exported admission API.
async function runAcceptance(admission){
  // No database module import, network or resource creation before admission.
  const {provenance,runtime,adminUrl}=admission;
  const child=(...args)=>childImpl(...args,runtime);
  const createDisposable=(...args)=>createDisposableImpl(...args,runtime);
  const negative=(...args)=>negativeImpl(...args,runtime);
  const require=createRequire(path.join(ROOT,"lib/db/package.json"));
  const {Client}=require("pg");
  const admin=new Client({connectionString:adminUrl,connectionTimeoutMillis:5000,statement_timeout:10000});
  const resources=[];
  const observations=[];
  let home,cleanupReceipts=[],failure=null,isolation=null,identityConfirmed=runtime==="hosted";
  try{
    home=fs.mkdtempSync(path.join(os.tmpdir(),"fy-r158-gate-"));
    await admin.connect();
    if(runtime==="isolated"){
      await attestFreshIsolatedControl(admin,admission);
      identityConfirmed=true;
    }else await serverIdentity(admin,admission.controlDb,admission.controlRole,provenance.serviceIPs);
    const session=uniq();
    const a=await createDisposable(admin,Client,session,"a",resources,home,provenance.serviceIPs);
    const b=await createDisposable(admin,Client,session,"b",resources,home,provenance.serviceIPs);
    // Read-only independent ACL inspection: neither target role can write the
    // CI control database or the other synthetic database.
    await assertNoWritePrivilege(admin,a.role);
    await assertNoWritePrivilege(admin,b.role);
    await assertNoWritePrivilege(a.client,b.role);
    await assertNoWritePrivilege(b.client,a.role);
    isolation={host:"127.0.0.1",endpointMatchesService:true,freshDatabases:[{db:a.name,role:a.role,oid:a.dbOid},{db:b.name,role:b.role,oid:b.dbOid}],controlAndCrossTargetWritePrivilegesAbsent:true,postgresMajor:15,exactPublicTables:[...MANAGED_TABLES].sort()};
    const redactions=[adminUrl,admission.password,...resources.flatMap(r=>[r.url,r.password])];
    const baseline=makeSyntheticRows("baseline"),snapshot=makeSyntheticRows("snapshot");
    await attestTarget(admin,a);await populate(a,baseline);
    await attestTarget(admin,b);await populate(b,snapshot);
    assert.deepEqual(compareRows(baseline,await readRows(a)),[]);
    assert.deepEqual(compareRows(snapshot,await readRows(b)),[]);
    const confirm="--confirm-target=127.0.0.1/"+a.name;
    const write=(file,val)=>{const p=path.join(home,file);fs.writeFileSync(p,JSON.stringify(val));return p};
    const normal=makeSnapshot(snapshot,"2026-01-15T10:00:00.000Z");
    const validFile=write("valid.json",normal);
    await negative(admin,a,"A",[validFile],home,redactions,false,observations);
    await negative(admin,a,"B",["--seed",confirm],home,redactions,false,observations);
    const invalid=structuredClone(normal);delete invalid.data.orders;const invalidFile=write("invalid.json",invalid);
    await negative(admin,a,"C",[invalidFile,confirm],home,redactions,false,observations);
    const failed=structuredClone(normal);
    // A deterministic NOT NULL failure in the fresh synthetic fixture, after
    // parent rows insert; demonstrates the real transaction rollback path.
    failed.data.customers[0].name=null;
    const failedFile=write("rollback.json",failed);
    await negative(admin,a,"D",[failedFile,confirm],home,redactions,true,observations);
    // D2: deterministic post-insert count mismatch in a fresh test database.
    // The fixed test trigger is created and removed ONLY after identity attestation.
    // Unlike D, this reaches the sequence reset/count verification boundary.
    await attestTarget(admin,a);
    assert.equal((await a.client.query("SELECT tgname FROM pg_trigger WHERE tgname='fy_gate_skip_product'")).rowCount,0);
    assert.equal((await a.client.query("SELECT to_regprocedure('public.fy_gate_skip_product()') AS fn")).rows[0].fn,null);
    let functionCreated=false,triggerCreated=false;
    try{
      await a.client.query("CREATE FUNCTION public.fy_gate_skip_product() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NULL; END;'");
      functionCreated=true;
      await a.client.query("CREATE TRIGGER fy_gate_skip_product BEFORE INSERT ON public.products FOR EACH ROW WHEN (NEW.id=31) EXECUTE FUNCTION public.fy_gate_skip_product()");
      triggerCreated=true;
      const d2=await negative(admin,a,"D2",[validFile,confirm],home,redactions,true,observations);
      assert.match(d2.observed.stderr,/Count mismatch after restore/,"post-reset count check not observed");

    }finally{
      await attestTarget(admin,a);
      if(triggerCreated)await a.client.query("DROP TRIGGER fy_gate_skip_product ON public.products");
      if(functionCreated)await a.client.query("DROP FUNCTION public.fy_gate_skip_product()");
      assert.equal((await a.client.query("SELECT tgname FROM pg_trigger WHERE tgname='fy_gate_skip_product'")).rowCount,0);
      assert.equal((await a.client.query("SELECT to_regprocedure('public.fy_gate_skip_product()') AS fn")).rows[0].fn,null);
    }
    // Backup in its own temporary root: existing backup files are never pruned.
    const backupScripts=path.join(home,"backup-src","scripts");fs.mkdirSync(backupScripts,{recursive:true});
    for(const f of ["backup-db.mjs","db-recovery-manifest.mjs"])fs.copyFileSync(path.join(ROOT,"scripts",f),path.join(backupScripts,f));
    fs.symlinkSync(path.join(ROOT,"scripts/node_modules"),path.join(backupScripts,"node_modules"),"dir");
    await attestTarget(admin,b);
    const backupBefore=await readRows(b);const backupSeqBefore=await readSequences(b);
    const eEvidence={id:"E",steps:[]};observations.push(eEvidence);
    const backed=child(path.join(backupScripts,"backup-db.mjs"),[],b,home,redactions);eEvidence.steps.push({operation:"backup",...backed});
    assert.equal(backed.executionStatus,"COMPLETED");
    assert.equal(backed.exitCode,0);
    assertPreserved(backupBefore,backupSeqBefore,await readRows(b),await readSequences(b));
    const backupDir=path.join(home,"backup-src","backups");const files=fs.readdirSync(backupDir);
    assert.equal(files.length,1);assert.match(files[0],/^backup-[A-Za-z0-9-]+\.json$/);
    const backupFile=path.join(backupDir,files[0]),saved=JSON.parse(fs.readFileSync(backupFile,"utf8"));
    assert.deepEqual(compareRows(snapshot,saved.data),[],"backup differs from independent oracle");
    await attestTarget(admin,a);
    const beforeRows=await readRows(a),beforeSeq=await readSequences(a);
    const restored=child(path.join(ROOT,"scripts/restore-db.mjs"),[backupFile,confirm],a,home,redactions);eEvidence.steps.push({operation:"restore",...restored});
    assert.equal(restored.executionStatus,"COMPLETED");
    assert.equal(restored.exitCode,0);
    const afterRows=await readRows(a),afterSeq=await readSequences(a);
    assert.deepEqual(compareRows(snapshot,afterRows),[]);
    assert.deepEqual(compareSequenceState(expectedSequenceState(snapshot),afterSeq),[]);
    const verified=child(path.join(ROOT,"scripts/verify-integrity.mjs"),[],a,home,redactions);
    eEvidence.steps.push({operation:"verify",...verified});Object.assign(eEvidence,{snapshotSha256:sha256(fs.readFileSync(backupFile)),beforeRows,beforeSeq,afterRows,afterSeq});
    assert.equal(verified.executionStatus,"COMPLETED");
    assert.equal(verified.exitCode,0,"synthetic fixture integrity verification failed");
    assertPreserved(afterRows,afterSeq,await readRows(a),await readSequences(a));
    // The fixture-source database is independent and must be unchanged.
    assertPreserved(backupBefore,backupSeqBefore,await readRows(b),await readSequences(b));

    // Separate accounting witness F, only after the original A-E/D2 evidence.
    // Reuse the already attested disposable target A. B remains unchanged.
    for(const spec of ACCOUNTING_CASES){
      await attestTarget(admin,a);
      const rows=makeAccountingRows(spec.id);
      const f={id:"F",case:spec.id,expected:spec,steps:[]};observations.push(f);
      const fixtureFile=write("accounting-"+spec.id+".json",makeSnapshot(rows,"2026-01-15T10:00:00.000Z"));
      f.snapshotSha256=sha256(fs.readFileSync(fixtureFile));
      const loaded=child(path.join(ROOT,"scripts/restore-db.mjs"),[fixtureFile,confirm],a,home,redactions);
      f.steps.push({operation:"fixture-load",...loaded});
      assert.equal(loaded.executionStatus,"COMPLETED");
      assert.equal(loaded.exitCode,0,"synthetic accounting fixture failed to load");
      await attestTarget(admin,a);
      f.beforeRows=await readRows(a);f.beforeSeq=await readSequences(a);
      assert.deepEqual(compareRows(rows,f.beforeRows),[]);
      assert.deepEqual(compareSequenceState(expectedSequenceState(rows),f.beforeSeq),[]);
      const checkedAccounting=child(path.join(ROOT,"scripts/verify-integrity.mjs"),[],a,home,redactions);
      f.steps.push({operation:"accounting-verify",...checkedAccounting});
      assert.equal(checkedAccounting.executionStatus,"COMPLETED");
      f.afterRows=await readRows(a);f.afterSeq=await readSequences(a);
      assertPreserved(f.beforeRows,f.beforeSeq,f.afterRows,f.afterSeq);
      assert.equal(checkedAccounting.exitCode,spec.exitCode,"unexpected accounting verifier result");
      const output=checkedAccounting.stdout;
      assert.ok(output.includes(spec.noOrder+" customer(s) without scoped order history retain the opening-balance exception"),"opening-balance witness missing");
      if(spec.drift){
        assert.ok(output.includes(spec.drift+" of "+(spec.matched+spec.drift)+" checked customer(s) have balance drift"),"wrong-balance witness missing");
      }else{
        assert.ok(output.includes(spec.matched+" checked customer(s) match the scoped ledger"),"scoped ledger witness missing");
      }
      if(spec.unverified){
        assert.ok(output.includes(spec.unverified+" customer(s) cannot be verified because relevant organization data is missing"),"legacy organization witness missing");
      }
      if(spec.exitCode===0){
        assert.ok(output.includes("[INTEGRITY] PASSED"),"positive verifier witness missing");
      }else{
        assert.ok(output.includes("[INTEGRITY] FAILED — 1 check(s) failed."),"unexpected additional verifier failure");
      }
    }
    assertPreserved(backupBefore,backupSeqBefore,await readRows(b),await readSequences(b));
  }catch(e){
    failure=identityConfirmed?redact(String(e?.message??e),[adminUrl,admission.password,...resources.flatMap(r=>[r.url,r.password])]):"isolated control witness failed before mutation";
  }finally{
    try{cleanupReceipts=await cleanup(admin,resources);if(cleanupReceipts.some(r=>r.errors.length||!r.databaseAbsent||!r.roleAbsent))failure=(failure??"")+"; partial cleanup recorded";}catch{failure=(failure??"")+"; cleanup could not be independently confirmed";}
    try{await admin.end()}catch{failure=(failure??"")+"; admin connection cleanup failed";}
    if(home){try{fs.rmSync(home,{recursive:true,force:false})}catch{failure=(failure??"")+"; temporary cleanup failed";}}
  }
  return {
    evidenceKind:"isolated-pg-real-candidate",
    provenance,isolation,observations,cleanupReceipts,
    // Structural witness does not alone prove provenance or all server-side evidence.
    // D and D2 test insert-failure and post-sequence-reset rollback; actual CI is not yet run.
    realPgAcceptanceStatus:failure?"FAIL":"REQUIRES_INDEPENDENT_REVIEW",
    outstanding:["independent server-log/outbound corroboration","independent SQLSTATE/constraint witness for D if driver omits cause","integrity verifier coverage beyond fixture scope"],
    failure,
  };
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  runCiAcceptance().then(result=>{
    // Output contains synthetic fixture data and redacted command logs only.
    console.log(JSON.stringify(result));
    process.exitCode=result.realPgAcceptanceStatus==="REQUIRES_INDEPENDENT_REVIEW"?2:1; // Limited evidence never means green acceptance.
  }).catch(()=>{
    // Refuse before network; never print target URLs or credentials.
    console.error("PR158 CI acceptance: NOT_RUN: prerequisite failed at "+prerequisiteStage+"; no acceptance claimed");
    process.exitCode=1;
  });
}
