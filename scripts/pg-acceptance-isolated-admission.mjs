// SYNTHETIC QA ONLY. Pure checking functions below never connect to a database.
// Actual admission reads only the fixed trusted bootstrap files and local runtime.
// The manifest is a consistency witness, never independent owner/host authorization.
import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ISOLATED_ROOT="/candidate/repo";
export const ISOLATED_PATH="/opt/fy-bin:/usr/local/bin:/usr/bin:/bin";
export const ISOLATED_LIBS="/opt/node-libs";
export const ISOLATED_HOME="/tmp/fy162-candidate-home";
const CONTEXT_DIR="/run/fy-gate";
const CONTROL_DB="postgres",CONTROL_ROLE="fy_iso_control";
const DATA_DIRECTORY="/var/lib/postgresql/data/fy162";
const LOCK_SHA="30a9cf8b70f7a86634f0f6e08f7792b7d52ef45cb756b610644fa33771163979";
const SHA40=/^[a-f0-9]{40}$/;
const SHA64=/^[a-f0-9]{64}$/;
const SOURCE_EXTRA=["scripts/pg-acceptance-ci-runner.mjs","scripts/pg-acceptance-ci-preflight.mjs","scripts/pg-acceptance-isolated-admission.mjs","scripts/pg-acceptance-isolated-runner.mjs"];
const CTX_KEYS=["kind","schemaVersion","runId","runAttempt","workflowRevision","candidateHead","candidateTree","reviewedBase","imageId","lockSha256","clusterSystemIdentifier","dataDirectory","controlDb","controlRole","sourcePins"];
const REQUIRED_ENV={PATH:ISOLATED_PATH,HOME:ISOLATED_HOME,CI:"true",NODE_ENV:"test",TZ:"UTC",LD_LIBRARY_PATH:ISOLATED_LIBS};
const OPTIONAL_ENV={LANG:["C","C.UTF-8"],LC_ALL:["C","C.UTF-8"],PWD:[ISOLATED_ROOT]};
const sha256=x=>createHash("sha256").update(x).digest("hex");
const demand=(ok,msg)=>{if(!ok)throw Error("isolated admission refused: "+msg)};
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exactKeys=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));

// Exported pure format validator for negative controls; no credentials, runtime
// facts, independent approval or authority are conveyed by a successful return.
export function parseRunContext(raw,expectedSources,expectedBase){
  demand(typeof raw==="string"&&raw.length<=65536,"context size");
  let x;try{x=JSON.parse(raw)}catch{throw Error("isolated admission refused: context JSON")}
  demand(exactKeys(x,CTX_KEYS),"context fields");
  demand(x.kind==="FY162_ISOLATED_CANDIDATE"&&x.schemaVersion===1,"context version");
  demand(typeof x.runId==="string"&&/^[1-9][0-9]{0,19}$/.test(x.runId)&&x.runAttempt===1,"run identity");
  for(const v of [x.workflowRevision,x.candidateHead,x.candidateTree,x.reviewedBase])demand(typeof v==="string"&&SHA40.test(v),"commit/tree identity");
  demand(x.reviewedBase===expectedBase&&SHA40.test(expectedBase),"reviewed base");
  demand(x.workflowRevision===x.reviewedBase,"workflow revision differs from reviewed base");
  demand(typeof x.imageId==="string"&&/^sha256:[a-f0-9]{64}$/.test(x.imageId),"image identity");
  demand(x.lockSha256===LOCK_SHA,"lock identity");
  demand(typeof x.clusterSystemIdentifier==="string"&&/^[1-9][0-9]{0,19}$/.test(x.clusterSystemIdentifier)&&BigInt(x.clusterSystemIdentifier)<=18446744073709551615n,"cluster identity");
  demand(x.dataDirectory===DATA_DIRECTORY&&x.controlDb===CONTROL_DB&&x.controlRole===CONTROL_ROLE,"control identity");
  const required=[...Object.keys(expectedSources),...SOURCE_EXTRA];
  demand(exactKeys(x.sourcePins,required),"source pin scope");
  for(const [name,digest] of Object.entries(x.sourcePins))demand(typeof digest==="string"&&SHA64.test(digest),"source digest");
  for(const [name,digest] of Object.entries(expectedSources))demand(x.sourcePins[name]===digest,"fixed source pin mismatch");
  return x;
}

export function validateLaunchEnvironment(env){
  demand(object(env),"environment absent");
  for(const [key,value] of Object.entries(REQUIRED_ENV))demand(env[key]===value,"required environment mismatch");
  for(const [key,value] of Object.entries(env))demand(Object.hasOwn(REQUIRED_ENV,key)||Object.hasOwn(OPTIONAL_ENV,key)&&OPTIONAL_ENV[key].includes(value),"unexpected ambient environment");
}
export function validateRuntimeFacts(facts){
  demand(facts.platform==="linux"&&facts.arch==="x64","runtime platform");
  demand([facts.uid,facts.euid,facts.gid,facts.egid].every(x=>x===65534)&&Array.isArray(facts.groups)&&facts.groups.every(x=>x===65534),"runtime user");
  demand(facts.cwd===ISOLATED_ROOT&&facts.root===ISOLATED_ROOT,"candidate root");
  const n=facts.interfaces;
  demand(exactKeys(n,["lo"])&&Array.isArray(n.lo)&&n.lo.some(a=>a.address==="127.0.0.1"),"loopback absent");
  demand(n.lo.every(a=>a.internal===true&&["127.0.0.1","::1"].includes(a.address)),"non-loopback address");
  for(const name of ["CapEff","CapPrm","CapInh","CapBnd","CapAmb"])demand(typeof facts.status[name]==="string"&&/^0+$/.test(facts.status[name]),"capabilities present");
  demand(facts.status.NoNewPrivs==="1","no-new-privileges absent");
  demand(facts.rootReadOnly===true&&facts.contextTmpfs===true,"mount policy");
}

function readRuntimeFacts(root){
  const status=Object.fromEntries(fs.readFileSync("/proc/self/status","utf8").split("\n").filter(s=>s.includes(":")).map(s=>[s.split(":",1)[0],s.slice(s.indexOf(":")+1).trim()]));
  const mounts=fs.readFileSync("/proc/self/mountinfo","utf8").split("\n").filter(Boolean).map(line=>{
    const [prefix,suffix]=line.split(" - ");
    const parts=prefix.split(" ");
    return {mount:parts[4],opts:parts[5]?.split(",")??[],type:suffix?.split(" ")[0]};
  });
  const rootMount=mounts.filter(m=>m.mount==="/"),ctxMount=mounts.filter(m=>m.mount===CONTEXT_DIR);
  return {platform:process.platform,arch:process.arch,uid:process.getuid?.(),euid:process.geteuid?.(),gid:process.getgid?.(),egid:process.getegid?.(),groups:process.getgroups?.(),cwd:process.cwd(),root,interfaces:os.networkInterfaces(),status,rootReadOnly:rootMount.length===1&&rootMount[0].opts.includes("ro"),contextTmpfs:ctxMount.length===1&&ctxMount[0].type==="tmpfs"};
}

// All ancestors are real root-owned directories, not writable to candidate.
// This also blocks group/world writable directories and symlink traversal.
function checkParents(file){
  let d=path.dirname(file);
  while(true){
    const st=fs.lstatSync(d);
    demand(st.isDirectory()&&!st.isSymbolicLink()&&st.uid===0&&(st.mode&0o022)===0,"immutable path");
    const parent=path.dirname(d);if(parent===d)break;d=parent;
  }
}
function readImmutable(file,limit,secretContext=false){
  checkParents(file);
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const before=fs.fstatSync(fd);
    const mode=before.mode&0o7777;
    demand(before.isFile()&&before.uid===0&&before.nlink===1&&before.size>=1&&before.size<=limit,"immutable file");
    if(secretContext)demand((mode===0o440&&before.gid===65534)||mode===0o444,"context file mode");
    else demand((mode&0o022)===0,"writable source file");
    const b=Buffer.alloc(before.size);
    let off=0;
    while(off<b.length){const n=fs.readSync(fd,b,off,b.length-off,null);demand(n>0,"short file");off+=n}
    const extra=Buffer.alloc(1);
    demand(fs.readSync(fd,extra,0,1,null)===0,"file grew");
    const after=fs.fstatSync(fd);
    const current=fs.lstatSync(file);
    for(const v of [after,current])demand(v.dev===before.dev&&v.ino===before.ino&&v.size===before.size&&v.mode===before.mode&&v.uid===before.uid&&v.gid===before.gid&&v.ctimeMs===before.ctimeMs&&v.mtimeMs===before.mtimeMs&&v.nlink===1,"file changed");
    return b;
  }finally{fs.closeSync(fd)}
}

// No arbitrary path, connection URL, supplied runtime facts, or generic mutable
// API. The owning workflow must independently attest and admit the same run.
// This function deliberately makes no database calls.
export function readIsolatedAdmission(root,expectedSources,expectedBase){
  validateLaunchEnvironment(process.env);
  validateRuntimeFacts(readRuntimeFacts(root));
  const x=parseRunContext(readImmutable(CONTEXT_DIR+"/run-context.json",65536,true).toString("utf8"),expectedSources,expectedBase);
  demand(sha256(readImmutable(ISOLATED_ROOT+"/pnpm-lock.yaml",8*1024*1024))===LOCK_SHA,"actual lock differs");
  for(const [name,digest] of Object.entries(x.sourcePins))demand(sha256(readImmutable(path.join(ISOLATED_ROOT,name),8*1024*1024))===digest,"actual source differs");
  const password=readImmutable(CONTEXT_DIR+"/control-password",49,true).toString("utf8").replace(/\n$/,"");
  demand(/^[a-f0-9]{48}$/.test(password),"synthetic password shape");
  const adminUrl="postgresql://"+CONTROL_ROLE+":"+password+"@127.0.0.1:5432/"+CONTROL_DB;
  const provenance={executionMode:"isolated-owner-reviewed-candidate",runId:x.runId,attempt:x.runAttempt,workflowRevision:x.workflowRevision,reviewedHead:x.candidateHead,candidateTree:x.candidateTree,base:x.reviewedBase,imageId:x.imageId,lockSha256:x.lockSha256,sourcePins:x.sourcePins,serviceIPs:["127.0.0.1"],trustedExternalEvidence:"UNVERIFIED",externalConnectionAttempts:"UNVERIFIED"};
  return {runtime:"isolated",provenance,adminUrl,password,controlDb:CONTROL_DB,controlRole:CONTROL_ROLE,dataDirectory:DATA_DIRECTORY,clusterSystemIdentifier:x.clusterSystemIdentifier};
}

// Pure comparison for the first read-only SQL observations. Caller must obtain
// these from the actual local synthetic cluster; test data cannot authorize a run.
export function checkControlIdentity(identity,admission){
  demand(isDeepStrictEqual(identity,[{db:admission.controlDb,role:admission.controlRole,version:150020,address:"127.0.0.1",client:"127.0.0.1",port:5432,listen:"127.0.0.1",directory:admission.dataDirectory,systemId:admission.clusterSystemIdentifier}] ),"isolated control identity differs");
}
export function checkFreshControlWitness(witness,admission){
  checkControlIdentity(witness.identity,admission);
  demand(isDeepStrictEqual(witness.roles,[{name:admission.controlRole,super:true,createdb:true,createrole:true,login:true}]),"unexpected control cluster role");
  demand(isDeepStrictEqual(witness.databases,[{name:"postgres",owner:admission.controlRole,template:false,permit:true},{name:"template0",owner:admission.controlRole,template:true,permit:false},{name:"template1",owner:admission.controlRole,template:true,permit:true}]),"unexpected control cluster database");
  demand(isDeepStrictEqual(witness.schemas,[]),"unexpected control schema");
  demand(isDeepStrictEqual(witness.relations,[{n:0}]),"control database is not empty");
}
