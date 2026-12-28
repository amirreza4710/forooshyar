// First-party PR158 only. Existing API CI discovers this test without a
// workflow edit. Other runs explicitly skip real PostgreSQL acceptance.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { test, expect } from "vitest";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../../../..");
// Pure tests are discovered by existing API CI even outside the real recovery
// gate; the child gets no DB URL or other ambient connection configuration.
test("PR162 accounting source and synthetic fixture contracts (no DB)",()=>{
  const r=spawnSync(process.execPath,["--test",
    path.join(root,"scripts/customer-balance-check.test.mjs"),
    path.join(root,"scripts/pg-acceptance-accounting-fixtures.test.mjs"),
  ],{cwd:root,env:{CI:"true",TZ:"UTC"},timeout:10_000,shell:false,encoding:"utf8",maxBuffer:256*1024});
  if(r.stdout)console.info(r.stdout);
  if(r.stderr)console.error(r.stderr);
  expect(r.error).toBeUndefined();expect(r.signal).toBeNull();
  expect(r.status,"pure accounting tests failed or did not complete").toBe(0);
});

const ci=process.env.GITHUB_ACTIONS==="true";
let eventHeadRef;
if(ci&&process.env.GITHUB_EVENT_PATH){
  try{eventHeadRef=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,"utf8")).pull_request?.head?.ref}
  catch{/* a PR158 ref still forces the fail-closed runner */}
}
const isTarget=ci&&(process.env.GITHUB_HEAD_REF==="fix/recovery-acceptance-r3"||eventHeadRef==="fix/recovery-acceptance-r3");
if(!isTarget)console.info("PR158 PostgreSQL gate NOT_RUN: not the approved CI PR context");
test.skipIf(!isTarget)("PR158 synthetic PostgreSQL acceptance — require independently reviewable evidence",()=>{
  const hints=Object.keys(process.env).filter(k=>/^(PG|DATABASE_URL_|DB_URL|POSTGRES_)/.test(k));
  expect(hints).toEqual([]);
  // Only explicit CI metadata and the existing public synthetic fixture URL.
  const env=Object.fromEntries([
    "PATH","HOME","CI","GITHUB_ACTIONS","GITHUB_REPOSITORY","GITHUB_EVENT_NAME",
    "GITHUB_WORKFLOW","GITHUB_JOB","GITHUB_REF","GITHUB_HEAD_REF","GITHUB_BASE_REF","GITHUB_SHA","GITHUB_RUN_ID",
    "GITHUB_RUN_ATTEMPT","GITHUB_EVENT_PATH","GITHUB_WORKSPACE","RUNNER_ENVIRONMENT",
    "DATABASE_URL",
  ].filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
  const r=spawnSync(process.execPath,[path.join(root,"scripts/pg-acceptance-ci-runner.mjs")],{
    cwd:root,env,timeout:600_000,shell:false,encoding:"utf8",maxBuffer:2*1024*1024,
  });
  // Runner redacts known connection data and emits only synthetic fixture evidence.
  if(r.stdout)console.info(r.stdout);
  if(r.stderr)console.error(r.stderr);
  expect(r.error).toBeUndefined();
  expect(r.signal).toBeNull();
  // Exit 2 is deliberately not green: real observations need independent review
  // and all required evidence. It must not be promoted to PASS merely by CI.
  expect(r.status,"PR158 real acceptance unverified, failed or requires independent review").toBe(0);
},650_000);
