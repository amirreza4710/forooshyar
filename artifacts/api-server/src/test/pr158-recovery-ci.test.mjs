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

// Target PR only: the protected default-branch verifier authenticates the
// owner-approved real receipt in a separate job. The candidate test merely
// cross-checks that native needs output against the actual current PR context.
// Never turn the runner's exit2 into success and never use a fallback URL.
// The hosted runner remains pinned to the old AI workflow blob; after this
// receipt adoption it is obsolete for the target ordinary gate, not a fallback.
const ci=process.env.GITHUB_ACTIONS==="true";
let event;
if(ci&&process.env.GITHUB_EVENT_PATH){
  try{event=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"))}
  catch{/* target ref still requires the gate */}
}
const targetRef="fix/recovery-acceptance-r3";
const isTarget=ci&&(event?.number===162||process.env.GITHUB_HEAD_REF===targetRef||event?.pull_request?.head?.ref===targetRef);
function validReceipt(receipt,evt,merge){
  const keys=["kind","repository","pr","head","tree","base","evidenceRunId","evidenceJobId","digest","approvalRunId","merge"];
  const hex40=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
  const hex64=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
  const id=x=>typeof x==="string"&&/^[1-9][0-9]{0,19}$/.test(x);
  const p=evt?.pull_request;
  return !!(receipt&&typeof receipt==="object"&&!Array.isArray(receipt)&&Object.keys(receipt).length===keys.length&&keys.every(k=>Object.hasOwn(receipt,k))
    &&receipt.kind==="FY162_VERIFIED_EXACT_RECEIPT_V1"&&receipt.repository==="amirreza4710/forooshyar"&&receipt.pr===162
    &&evt?.number===162&&p?.head?.ref===targetRef&&p?.head?.repo?.full_name===receipt.repository&&p?.base?.ref==="main"&&p?.base?.repo?.full_name===receipt.repository
    &&hex40(receipt.head)&&hex40(receipt.tree)&&hex40(receipt.base)&&hex40(receipt.merge)&&receipt.head===p.head.sha&&receipt.base===p.base.sha&&receipt.merge===merge
    &&hex64(receipt.digest)&&id(receipt.evidenceRunId)&&id(receipt.evidenceJobId)&&id(receipt.approvalRunId));
}
if(!isTarget)console.info("PR162 PostgreSQL gate NOT_RUN: not the approved CI PR context");
test.skipIf(!isTarget)("PR162 synthetic PostgreSQL acceptance — require verified exact receipt",()=>{
  expect(process.env.GITHUB_EVENT_NAME).toBe("pull_request");
  expect(process.env.GITHUB_REPOSITORY).toBe("amirreza4710/forooshyar");
  expect(process.env.GITHUB_REF).toBe("refs/pull/162/merge");
  let receipt;
  try{receipt=JSON.parse(process.env.FY162_VERIFIED_RECEIPT??"")}
  catch{/* missing/malformed output must fail */}
  expect(validReceipt(receipt,event,process.env.GITHUB_SHA),"PR162 exact owner-approved receipt pending, invalid or stale").toBe(true);
  console.info("PR162 exact owner-approved receipt verified by trusted preflight");
});
