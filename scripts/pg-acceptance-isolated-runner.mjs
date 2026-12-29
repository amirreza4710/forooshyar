// Synthetic QA only. Never an independently accepted recovery result.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runIsolatedAcceptance } from "./pg-acceptance-ci-runner.mjs";
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length!==2){
    console.error("PR162 isolated acceptance: NOT_RUN: arguments refused");
    process.exitCode=1;
  }else{
    runIsolatedAcceptance().then(result=>{
      console.log(JSON.stringify(result));
      process.exitCode=result.realPgAcceptanceStatus==="REQUIRES_INDEPENDENT_REVIEW"?2:1;
    }).catch(()=>{
      // No context or credential details; refusal occurs before driver load.
      console.error("PR162 isolated acceptance: NOT_RUN: admission failed; no acceptance claimed");
      process.exitCode=1;
    });
  }
}
