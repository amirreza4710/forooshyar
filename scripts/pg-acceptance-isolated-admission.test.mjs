// Pure validators + ordinary CLI refusal only. No pg import, actual DB or network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseRunContext,validateLaunchEnvironment,validateRuntimeFacts,checkControlIdentity,checkFreshControlWitness,ISOLATED_ROOT,ISOLATED_PATH,ISOLATED_LIBS,ISOLATED_HOME } from "./pg-acceptance-isolated-admission.mjs";

const h40="a".repeat(40),h64="b".repeat(64);
const expected={"scripts/restore-db.mjs":h64};
const sourcePins={...expected,...Object.fromEntries(["scripts/pg-acceptance-ci-runner.mjs","scripts/pg-acceptance-ci-preflight.mjs","scripts/pg-acceptance-isolated-admission.mjs","scripts/pg-acceptance-isolated-runner.mjs"].map(x=>[x,h64]))};
const context={kind:"FY162_ISOLATED_CANDIDATE",schemaVersion:1,runId:"123",runAttempt:1,workflowRevision:h40,candidateHead:h40,candidateTree:h40,reviewedBase:h40,imageId:"sha256:"+h64,lockSha256:"30a9cf8b70f7a86634f0f6e08f7792b7d52ef45cb756b610644fa33771163979",clusterSystemIdentifier:"123456789",dataDirectory:"/var/lib/postgresql/data/fy162",controlDb:"postgres",controlRole:"fy_iso_control",sourcePins};
const parse=x=>parseRunContext(JSON.stringify(x),expected,h40);
const env={PATH:ISOLATED_PATH,HOME:ISOLATED_HOME,CI:"true",NODE_ENV:"test",TZ:"UTC",LD_LIBRARY_PATH:ISOLATED_LIBS};
const facts={platform:"linux",arch:"x64",uid:65534,euid:65534,gid:65534,egid:65534,groups:[65534],cwd:ISOLATED_ROOT,root:ISOLATED_ROOT,interfaces:{lo:[{address:"127.0.0.1",internal:true},{address:"::1",internal:true}]},status:{CapEff:"0000",CapPrm:"0000",CapInh:"0000",CapBnd:"0000",CapAmb:"0000",NoNewPrivs:"1"},rootReadOnly:true,contextTmpfs:true};
const witness={identity:[{db:"postgres",role:"fy_iso_control",version:150020,address:"127.0.0.1",client:"127.0.0.1",port:5432,listen:"127.0.0.1",directory:context.dataDirectory,systemId:context.clusterSystemIdentifier}],roles:[{name:"fy_iso_control",super:true,createdb:true,createrole:true,login:true}],databases:[{name:"postgres",owner:"fy_iso_control",template:false,permit:true},{name:"template0",owner:"fy_iso_control",template:true,permit:false},{name:"template1",owner:"fy_iso_control",template:true,permit:true}],schemas:[],relations:[{n:0}]};

test("context pure format only, no status/credentials",()=>{
  assert.deepEqual(parse(context),context);
  for(const k of ["password","adminUrl","independentApproval","realPgAcceptanceStatus","DATABASE_URL"])assert.throws(()=>parse({...context,[k]:"forbidden"}),/context fields/);
});
test("wrong reviewed base, tree format, runAttempt, lock or fixed source refused",()=>{
  for(const patch of [{reviewedBase:"c".repeat(40)},{candidateTree:"branch"},{runAttempt:2},{lockSha256:h64},{sourcePins:{...sourcePins,"scripts/restore-db.mjs":"c".repeat(64)}}])assert.throws(()=>parse({...context,...patch}),/refused/);
  assert.throws(()=>parse({...context,sourcePins:{...sourcePins,"../../etc/passwd":h64}}),/source pin scope/);
});
test("valid-hex but mismatched workflow revision cannot match reviewed base",()=>{
  assert.throws(()=>parse({...context,workflowRevision:"c".repeat(40)}),/workflow revision differs from reviewed base/);
});
test("wrong control target, cluster id, extra/missing context refused",()=>{
  for(const patch of [{controlDb:"business"},{controlRole:"postgres"},{dataDirectory:"/var/lib/postgresql/data/live"},{clusterSystemIdentifier:"0"},{clusterSystemIdentifier:"18446744073709551616"}])assert.throws(()=>parse({...context,...patch}),/refused/);
  const partial={...context};delete partial.candidateTree;
  assert.throws(()=>parse(partial),/context fields/);
});
test("ambient URL, PostgreSQL hint, GitHub context, proxy and altered path refused",()=>{
  validateLaunchEnvironment(env);
  for(const k of ["DATABASE_URL","DB_URL","PGHOST","PGDATA","POSTGRES_PASSWORD","GITHUB_TOKEN","HTTP_PROXY","NODE_OPTIONS","BASH_ENV"])assert.throws(()=>validateLaunchEnvironment({...env,[k]:"bad"}),/unexpected ambient/);
  assert.throws(()=>validateLaunchEnvironment({...env,PATH:"/tmp"}),/required environment/);
});
test("ordinary runtime, extra network, privileged capabilities, writable root, no tmpfs refused",()=>{
  validateRuntimeFacts(facts);
  for(const patch of [{uid:0},{cwd:"/tmp"},{groups:[0,65534]},{interfaces:{...facts.interfaces,eth0:[]}},{interfaces:{lo:[{address:"192.0.2.1",internal:false}]}},{status:{...facts.status,CapEff:"0001"}},{status:{...facts.status,NoNewPrivs:"0"}},{rootReadOnly:false},{contextTmpfs:false}])assert.throws(()=>validateRuntimeFacts({...facts,...patch}),/refused/);
});
test("read-only witness pure comparison rejects wrong PostgreSQL identity before other data",()=>{
  checkControlIdentity(witness.identity,context);
  for(const patch of [{db:"business"},{role:"postgres"},{version:160000},{address:"192.0.2.1"},{client:"192.0.2.1"},{listen:"*"},{port:5433},{directory:"/tmp"},{systemId:"9"}])assert.throws(()=>checkControlIdentity([{...witness.identity[0],...patch}],context),/control identity differs/);
});
test("read-only witness pure comparison rejects pre-existing roles, databases, schema or relations",()=>{
  checkFreshControlWitness(witness,context);
  for(const patch of [{roles:[...witness.roles,{name:"business"}]},{databases:[...witness.databases,{name:"business"}]},{schemas:[{nspname:"business"}]},{relations:[{n:1}]}])assert.throws(()=>checkFreshControlWitness({...witness,...patch},context),/refused/);
});
test("standalone CLI refuses ordinary cwd before loading driver (no pg installed)",()=>{
  const entry=fileURLToPath(new URL("./pg-acceptance-isolated-runner.mjs",import.meta.url));
  const r=spawnSync(process.execPath,[entry],{env,encoding:"utf8",timeout:10000});
  assert.equal(r.status,1,r.stderr);assert.equal(r.stdout,"");
  assert.match(r.stderr,/NOT_RUN: admission failed/);
  const extra=spawnSync(process.execPath,[entry,"--anything"],{env,encoding:"utf8",timeout:10000});
  assert.equal(extra.status,1,extra.stderr);assert.equal(extra.stdout,"");assert.match(extra.stderr,/arguments refused/);
});
