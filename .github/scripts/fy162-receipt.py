"""FY162 trusted receipt verification. Read-only GitHub API; no candidate execution.
A successful record requires owner exact post-run digest approval and fresh exact source.
Canonical v1: Python json.dumps(sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).
"""
import base64, datetime, hashlib, json, os, pathlib, re, sys, urllib.error, urllib.parse, urllib.request
REPO="amirreza4710/forooshyar"; OWNER=81428749; LOGIN="amirreza4710"; PR=162
BRANCH="fix/recovery-acceptance-r3"
ISOLATED=".github/workflows/recovery-isolated-acceptance.yml"
APPROVER=".github/workflows/recovery-receipt-verifier.yml"
ISOLATED_BLOB="158ceb525cf118facef8170315650cdb41136415"
RUNNER="scripts/pg-acceptance-ci-runner.mjs"
HISTORIC_BASE="baf30609ae84975c4943b2e3b43fda0160e5b7d9"
HISTORIC_RUNNER_SHA="7152f827d31541de03cd9a3e2848120b366411a02e7f2d13f9591d52f0ccefec"
LOCK="30a9cf8b70f7a86634f0f6e08f7792b7d52ef45cb756b610644fa33771163979"
FIXED_PINS={"scripts/restore-db.mjs":"b0f96ce2a2c26d3530ff5daf8ba617293d97777f7e8babe6931c8c2c14d0e7d9","scripts/restore-db.test.mjs":"72c865e457da75a8af8d2cc5c635b96fa787e78a79e778fc68da42f955426134","scripts/backup-db.mjs":"491605a06962f214d2cf200820f5ee03841e1e85473398776ce43772ca59369c","scripts/verify-integrity.mjs":"89bc9116a3af47c6b98d5da3e83bb643d41160a25e018203349d19b16b89c6ea","scripts/customer-balance-check.mjs":"6ddc06b33d4422fe99f7e034f3f66ee173b1a5f67aa339af780847494c35f07c","scripts/customer-balance-check.test.mjs":"86bf451dca41a32fb78fcb668ba04f3bb28f152db8fb6d11c49811620f59948d","scripts/pg-acceptance-accounting-fixtures.mjs":"83ba11dfc4ba8b111619b7f3790d98ce46bfc9b12e04d82b575f229c873da8be","scripts/pg-acceptance-accounting-fixtures.test.mjs":"9518446599dc0efffce9280c47a5ed0890875c1b3ea3e21a4570731a34ee1f97","scripts/pg-acceptance-ci-fixtures.mjs":"ce498f1262fb78ed560bd77a785babfb0cefd67a86ee8178b5f7cca1451299a9","scripts/pg-acceptance-ci-oracle.mjs":"ff19e4f74fb8e9b01fbd0e8af29c1fd9f419c062b951615c0b7ac2c0d45e316d","scripts/db-recovery-manifest.mjs":"c709026f67a27c3dde7d69e24478f7ec4b4dfbac8d560869186ae55fb2f96eb6","scripts/pg-acceptance-ci-preflight.mjs":"fbcbde0d870626821d392cde09f1e73a31d329d448dfedc12093428b4e1646f7","scripts/pg-acceptance-isolated-admission.mjs":"ac505b3946f5c1bafb43e0c74a5d0072343c6dde5bc158843895b86cef2c3e6d","scripts/pg-acceptance-isolated-runner.mjs":"35109551c6df317a7422b76e4e578c9cc7819a904582d75a1d8adbb6937dd31d"}
# Frozen independent oracle, reviewed actual run 52229499864/job161513830068.
# These are five unique canonical {rows,seq} witnesses, not acceptance of a new run.
WITNESSES=("e5f75a45c946e95c7a3608d9e5c157093a21efbbd2eb8ed47a0f709abd9d96ae","c212a6196594ee02343a0f74a885475a0c3b8741c8e5e3af2e5f6b25e9aff53f","ce554eebdbb6fbb42159fde5bec048d9912f8945ee7e5e8c5a3bb44c84d1865d","95234e09a2048ad1a9203f2d8cf4e19a5ca43d680a816f39f7ab9e96844b48ee","00fd07c801fe9a2d3e1eac5b9d79d79b3f9a1c552ea1c5d263b693cf487c1045")
OFFLINE=("home-create","store-create","store-copy","store-permissions","cache-create","cache-copy","cache-permissions","lock-check","pnpm-offline-install","drizzle-entrypoint")
POLICY={"networkMode":"none","observedLoopbackOnly":True,"candidateUid":65534,"readonlyRoot":True,"noHostMounts":True,"noPublishedPorts":True,"noEffectiveCapabilities":True,"noNewPrivileges":True}
ALLOWED={"CHANGELOG.md","artifacts/api-server/src/test/pr158-recovery-ci.test.mjs","scripts/customer-balance-check.mjs","scripts/customer-balance-check.test.mjs","scripts/package.json","scripts/pg-acceptance-accounting-fixtures.mjs","scripts/pg-acceptance-accounting-fixtures.test.mjs","scripts/pg-acceptance-ci-fixtures.mjs","scripts/pg-acceptance-ci-fixtures.test.mjs","scripts/pg-acceptance-ci-oracle.mjs","scripts/pg-acceptance-ci-oracle.test.mjs","scripts/pg-acceptance-ci-preflight.mjs","scripts/pg-acceptance-ci-preflight.test.mjs",RUNNER,"scripts/restore-db.mjs","scripts/restore-db.test.mjs","scripts/verify-integrity.mjs","scripts/pg-acceptance-isolated-runner.mjs","scripts/pg-acceptance-isolated-admission.mjs","scripts/pg-acceptance-isolated-admission.test.mjs"}
MODIFIED={"CHANGELOG.md","scripts/package.json","scripts/restore-db.mjs","scripts/verify-integrity.mjs"}
EVIDENCE_STEPS=("Set up job","Check owner-only context","Read fixed trusted base as inert input only","Read reviewed candidate branch as inert input","Build then collect isolated synthetic evidence","Post Read reviewed candidate branch as inert input","Post Read fixed trusted base as inert input only","Complete job")
APPROVAL_STEPS=("Set up job","Read trusted default branch only","Verify exact owner approval","Post Read trusted default branch only","Complete job")
TABLES={"audit_logs","collections","customers","deliveries","error_events","invoice_sequences","orders","organizations","products","refresh_tokens","settings","targets","user_organizations","users","visits"}
F_EXPECTED=(
    {"id":"positive","exitCode":0,"matched":3,"drift":0,"noOrder":1,"unverified":0},
    {"id":"wrong-balance","exitCode":1,"matched":2,"drift":1,"noOrder":1,"unverified":0},
    {"id":"legacy-organization","exitCode":1,"matched":1,"drift":0,"noOrder":1,"unverified":2},
)
# Frozen deterministic raw diagnostic and fixture hashes from independently
# reviewed run 52229499864/job161513830068. Dynamic names/timestamps are
# verified separately rather than hashing them into a future expectation.
EMPTY_SHA="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
NEGATIVE_TEXT=(('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', None), ('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', '98b74580cf4a488cc705f081a17e9fcbe4a42cc76242666eda307602584e6503'), ('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'f460174d116282ac5a8bd51055e6681b1354ecb13913931d9ea48691b8f8ad98'), ('7a1c06df6ae28bf90a5838fcec4ef6088b613b58ea44c0cafc60fcb902e85b90', 'b5bdf6867b1b673a968559e226fc2f45fe05f2259cec48ed4bf657e463ecde07'), ('b4ceee77e476bba593669676d641e7bf69a313a3344a7e5d2bcae8aa861aee57', '4476adf9e4a836e7231a753c808d3d2da656e5b30d0edc085c274e2e2d4a750a'))
F_DIAGNOSTICS=(('9a8d99ced9be5173fb66ebf2fe2ae2e7e23c4aa7cb60f4b36914ff8103a8d308', 'cb20e3f7abd9c21d98d3700aa070c685d33688689da0c3792d57e4ac327dd261', 'c1abd894e09ab0ffec880e199af8f79590bc50b953900ca417d481f2e8496566'), ('52e073a8db4e0d8a4232ab32abf73fa9e243b77de57ae69d5251515ff891aeaa', 'd0830f7834499dfad3df8e89f402ad5c858300907e8142ec7711f6a137902b08', 'f7a221355a0dbf33adabcb54d27ad52def861c2dd99dee9a86057fb65d41d762'), ('6744ff9a077b26b969a6d4345c8b7e2f16a871c63bfa6f38c76190432f726025', '67d05bfc28188ff6345cb087ab0335bb7d184519347b0130f5477021c9f467cf', '4e80f513b152bec1a7f55bd947e0494f13371713eae68e9387c43026229b917b'))
MAX_LOG=4_000_000; MAX_API=3_000_000; MAX_APPROVAL_RUNS=30
class Refused(Exception): pass
# Coarse, static diagnostics only: never render exception text or API inputs.
_DIAGNOSTIC_STAGES=frozenset((
    "entry","approval-context","approval-inputs","candidate-pr","candidate-main",
    "candidate-tree","candidate-scope","final-binding","pin-sources","pin-lock-workflow",
    "evidence-run","evidence-job","evidence-logs","evidence-validation","approval-digest",
    "preflight-context","preflight-merge","preflight-approvals","preflight-approval-run",
    "preflight-approval-job","preflight-approval-log","preflight-approval-match",
    "preflight-approval-digest","preflight-output",
))
_diagnostic_stage="entry"
def mark(stage):
    global _diagnostic_stage
    _diagnostic_stage=stage if stage in _DIAGNOSTIC_STAGES else "entry"
def diagnostic(error):
    if isinstance(error,Refused): category="guard-refused"
    elif isinstance(error,urllib.error.HTTPError):
        category={401:"http-401",403:"http-403",404:"http-404",429:"http-429"}.get(error.code,"http-other") if type(error.code) is int else "http-other"
    elif isinstance(error,urllib.error.URLError): category="transport"
    elif isinstance(error,TimeoutError): category="timeout"
    elif isinstance(error,(KeyError,TypeError,ValueError,UnicodeError)): category="data-or-context"
    elif isinstance(error,OSError): category="io"
    else: category="unexpected"
    return "FY162 trusted receipt diagnostic stage="+(_diagnostic_stage if _diagnostic_stage in _DIAGNOSTIC_STAGES else "entry")+" category="+category
def need(ok,stage):
    if not ok: raise Refused(stage)
def sha(b): return hashlib.sha256(b).hexdigest()
def canonical(x): return json.dumps(x,sort_keys=True,separators=(",",":"),ensure_ascii=True,allow_nan=False).encode("ascii")
def strict(raw,limit=MAX_API):
    need(isinstance(raw,bytes) and len(raw)<=limit,"JSON bound")
    def pairs(xs):
        d={}
        for k,v in xs:
            need(k not in d,"duplicate JSON key"); d[k]=v
        return d
    def constant(_): raise Refused("nonfinite JSON")
    try: return json.loads(raw,object_pairs_hook=pairs,parse_constant=constant)
    except (ValueError,UnicodeError) as e: raise Refused("invalid JSON") from None
def hex40(v): return isinstance(v,str) and re.fullmatch(r"[a-f0-9]{40}",v) is not None
def hex64(v): return isinstance(v,str) and re.fullmatch(r"[a-f0-9]{64}",v) is not None
def ident(v): return isinstance(v,str) and re.fullmatch(r"[1-9][0-9]{0,19}",v) is not None
def oid(v): return type(v) is int and ident(str(v))
def owner(v): return isinstance(v,dict) and v.get("id")==OWNER and v.get("login")==LOGIN and v.get("type")=="User"
def timestamp(v):
    need(isinstance(v,str) and v.endswith("Z"),"server time")
    return datetime.datetime.fromisoformat(v.replace("Z","+00:00"))
def records(log,keys):
    need(isinstance(log,bytes) and len(log)<=MAX_LOG,"log bound")
    found={}
    for line in log.decode("utf8",errors="strict").splitlines():
        prefix,sep,body=line.partition(" ")
        if not sep or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z",prefix):continue
        for k in keys:
            if body.startswith('{"'+k+'":'):
                need(k not in found,"duplicate receipt record")
                obj=strict(body.encode("utf8"),3_000_000)
                need(type(obj) is dict and set(obj)=={k} and type(obj[k]) is dict,"receipt record shape")
                found[k]=obj[k]
    need(set(found)==set(keys),"missing receipt record")
    return found
def run_metadata(r,rid,base,workflow,conclusion):
    need(ident(rid) and type(r.get("id")) is int and r["id"]==int(rid) and type(r.get("run_attempt")) is int and r["run_attempt"]==1,"run id/attempt")
    need(r.get("event")=="workflow_dispatch" and r.get("head_branch")=="main" and r.get("head_sha")==base,"run revision/event")
    need(r.get("path") in (workflow,workflow+"@refs/heads/main") and r.get("status")=="completed" and r.get("conclusion")==conclusion,"run path/status")
    need(owner(r.get("actor")) and owner(r.get("triggering_actor")),"owner first run")
    need(r.get("repository",{}).get("full_name")==REPO and r.get("head_repository",{}).get("full_name")==REPO,"run repo")
    need(timestamp(r.get("created_at"))<=timestamp(r.get("updated_at")),"run time")
def job_metadata(j,rid,jid,base,name,failed_step=None):
    need(ident(jid) and type(j.get("id")) is int and j["id"]==int(jid) and type(j.get("run_id")) is int and j["run_id"]==int(rid) and j.get("head_sha")==base and j.get("name")==name and j.get("status")=="completed","job identity")
    need(j.get("conclusion")==("failure" if failed_step else "success"),"job conclusion")
    steps=j.get("steps"); need(isinstance(steps,list) and steps and len(steps)<=20,"job steps")
    names=tuple(s.get("name") for s in steps)
    need(names==(EVIDENCE_STEPS if failed_step else APPROVAL_STEPS),"exact ordered trusted steps")
    need(failed_step in (None,"Build then collect isolated synthetic evidence"),"known evidence step")
    need(all(s.get("status")=="completed" and s.get("conclusion")==("failure" if failed_step and s.get("name")==failed_step else "success") for s in steps),"job step conclusions")
    need(timestamp(j.get("started_at"))<=timestamp(j.get("completed_at")),"job time")
def result_step(step,operation,code):
    need(step.get("operation")==operation and step.get("executionStatus")=="COMPLETED" and type(step.get("exitCode")) is int and step["exitCode"]==code and step.get("signal") is None,"candidate child result")
def source_scope(diff,base):
    files=diff.get("files",[])
    need(diff.get("behind_by")==0 and diff["merge_base_commit"]["sha"]==base and len(files)==len(ALLOWED)==20,"candidate scope/ancestry")
    byname={f.get("filename"):f for f in files}
    need(set(byname)==ALLOWED and all(f.get("status")==("modified" if n in MODIFIED else "added") and not f.get("previous_filename") for n,f in byname.items()),"exact A/M paths")
def merge_binding(commit,base,head,tree):
    need([x["sha"] for x in commit.get("parents",[])]==[base,head] and commit.get("tree",{}).get("sha")==tree,"exact merge parents and reviewed tree")
def target_context(e):
    p=e.get("pull_request",{})
    need(e.get("number")==PR and e.get("repository",{}).get("full_name")==REPO and p.get("head",{}).get("ref")==BRANCH and p.get("head",{}).get("repo",{}).get("full_name")==REPO and p.get("base",{}).get("ref")=="main" and p.get("base",{}).get("repo",{}).get("full_name")==REPO,"ordinary exact same-repo main PR")
def candidate_resources(c):
    iso=c.get("isolation",{})
    need(iso.get("host")=="127.0.0.1" and iso.get("postgresMajor")==15 and iso.get("endpointMatchesService") is True and iso.get("controlAndCrossTargetWritePrivilegesAbsent") is True and iso.get("exactPublicTables")==sorted(TABLES),"DB target policy/public tables")
    dbs=iso.get("freshDatabases",[]);clean=c.get("cleanupReceipts",[])
    need(len(dbs)==len(clean)==2 and len({d.get("db") for d in dbs})==2 and len({d.get("role") for d in dbs})==2 and len({d.get("oid") for d in dbs})==2,"two distinct DBs/roles/OIDs")
    byname={d["db"]:d for d in dbs};names=sorted(byname)
    need(all(re.fullmatch(r"fy_r158_[0-9a-f]{24}_[ab]",n) and byname[n].get("role")==n+"_role" and ident(byname[n].get("oid")) for n in names) and names[0][:-1]==names[1][:-1] and names[0].endswith("_a") and names[1].endswith("_b"),"linked run-owned synthetic identities")
    need({(d["db"],d["role"]) for d in dbs}=={(d["name"],d["role"]) for d in clean} and all(d.get("databaseAbsent") is True and d.get("roleAbsent") is True and d.get("errors")==[] for d in clean),"DB role cleanup")
    return names[0]
def textsha(x):
    need(isinstance(x,str),"diagnostic text")
    return sha(x.encode("utf8"))
def counts_in_text(s,prefix,expected):
    need(isinstance(s,str),"count text")
    got=re.findall(r"^  ✓ "+prefix+r" '([a-z_]+)': ([0-9]+) rows$",s,re.MULTILINE)
    need(len(got)==15 and {k:int(v) for k,v in got}==expected,"all 15 exact table count diagnostics")
def evidence(c,h,head,tree,base,rid,jid,pins):
    need(c.get("evidenceKind")=="isolated-pg-real-candidate" and c.get("realPgAcceptanceStatus")=="REQUIRES_INDEPENDENT_REVIEW" and c.get("failure") is None,"candidate pending review")
    need(h.get("status")=="INTEGRATED_EVIDENCE_REQUIRES_INDEPENDENT_REVIEW" and type(h.get("candidateExitCode")) is int and h["candidateExitCode"]==2 and h.get("candidateCrossBinding") is True,"host pending review")
    need(h.get("runId")==rid and type(h.get("runAttempt")) is int and h["runAttempt"]==1 and h.get("workflowRevision")==base and h.get("candidateHead")==head and h.get("candidateTree")==tree,"host exact provenance")
    image=h.get("imageId"); need(isinstance(image,str) and re.fullmatch(r"sha256:[a-f0-9]{64}",image),"image")
    need(c.get("provenance")=={"executionMode":"isolated-owner-reviewed-candidate","runId":rid,"attempt":1,"workflowRevision":base,"reviewedHead":head,"candidateTree":tree,"base":base,"imageId":image,"lockSha256":LOCK,"sourcePins":pins,"serviceIPs":["127.0.0.1"],"trustedExternalEvidence":"UNVERIFIED","externalConnectionAttempts":"UNVERIFIED"},"candidate exact provenance")
    need(h.get("sourcePins")==pins and len(pins)==15 and h.get("beforeSourcePinsVerified")==15 and h.get("afterSourcePinsVerified")==15,"source pins")
    need(h.get("beforePolicy")==POLICY and h.get("afterPolicy")==POLICY,"isolation policy")
    need(h.get("externalConnectionAttempts")=="UNVERIFIED" and h.get("packageFetchDestinationCoverage")=="UNVERIFIED" and h.get("independentRevisionApproval")=="UNVERIFIED_BY_WORKFLOW" and h.get("pr162AcceptanceStatus")=="NOT_RUN","honest limitations")
    offline=h.get("offlineStepReceipts",[])
    need([x.get("step") for x in offline]==list(OFFLINE) and all(x.get("status")=="COMPLETED" and type(x.get("exitCode")) is int and x["exitCode"]==0 for x in offline) and h.get("offlineInstall")=="COMPLETED" and h.get("nativeDependencies")=="DRIZZLE_ENTRYPOINT_COMPLETED_ONLY","offline steps")
    sql=h.get("beforeSql",{});need(sql==h.get("afterSql") and sql.get("version")==150020 and sql.get("database")=="postgres" and sql.get("role")=="fy_iso_control" and sql.get("dataDirectory")=="/var/lib/postgresql/data/fy162" and sql.get("listenAddresses")=="127.0.0.1" and sql.get("port")=="5432" and ident(sql.get("systemIdentifier")) and sql.get("userSchemas")==[] and sql.get("publicRelations")==0,"SQL identity/cleanup")
    need(len(sql.get("databases",[]))==3 and {tuple(x[1:]) for x in sql.get("databases",[])}=={("postgres","fy_iso_control",False,True),("template0","fy_iso_control",True,False),("template1","fy_iso_control",True,True)},"SQL DB baseline")
    need([x[1:] for x in sql.get("roles",[]) if not x[1].startswith("pg_")]==[["fy_iso_control",True,True,True,True]],"SQL role baseline")
    need(all(h.get(k) is True for k in ("postgresStopped","containerAbsent","volumeAbsent")) and type(h.get("serverNotNullWitnessCount")) is int and h["serverNotNullWitnessCount"]>=1,"server witness/cleanup")
    target_a=candidate_resources(c)
    obs=c.get("observations",[]); need([(o.get("id"),o.get("case")) for o in obs]==[("A",None),("B",None),("C",None),("D",None),("D2",None),("E",None),("F","positive"),("F","wrong-balance"),("F","legacy-organization")],"scenario order")
    for i,o in enumerate(obs):
        want=(0,0) if i<5 else (0,1) if i==5 else (i-4,i-4)
        got=tuple(sha(canonical({"rows":o[s+"Rows"],"seq":o[s+"Seq"]})) for s in ("before","after"))
        need(got==(WITNESSES[want[0]],WITNESSES[want[1]]),"frozen row/sequence oracle")
        if i<5:
            step=o.get("observed",{});need(step.get("executionStatus")=="COMPLETED" and type(step.get("exitCode")) is int and step["exitCode"]==1 and step.get("signal") is None,"negative child result")
            a,b=o["beforeStats"],o["afterStats"];need(all(type(s.get(k)) is int and s[k]>=0 for s in (a,b) for k in ("sessions","rollbacks")),"stats")
            need(b["sessions"]==a["sessions"]+(0 if i<3 else 1) and b["rollbacks"]==a["rollbacks"]+(0 if i<3 else 1),"exact negative server witness")
            if i:need(a==obs[i-1]["afterStats"],"continuous negative server witness")
            out_hash,err_hash=NEGATIVE_TEXT[i]
            need(textsha(step.get("stdout"))==out_hash,"negative stdout diagnostic")
            if i==0:
                need(step.get("stderr")=="[RESTORE] Refusing destructive restore against unconfirmed target '127.0.0.1/"+target_a+"': pass --confirm-target=127.0.0.1/"+target_a+".\n","negative target refusal")
            else:need(textsha(step.get("stderr"))==err_hash,"negative stderr diagnostic")
        else:
            steps=o.get("steps",[]);need(hex64(o.get("snapshotSha256")),"snapshot digest")
            if i==5:
                need(len(steps)==3,"recovery step count")
                for s,n in zip(steps,("backup","restore","verify")):
                    result_step(s,n,0);need(s.get("stderr")=="","E unexpected stderr")
                expected={k:len(v) for k,v in o["afterRows"].items()}
                need(set(expected)==TABLES and sum(expected.values())==29,"E table count scope")
                counts_in_text(steps[0]["stdout"],"Table",expected);counts_in_text(steps[1]["stdout"],"Restored",expected)
                backup_names=[m.group(1) for line in steps[0]["stdout"].splitlines() if (m:=re.fullmatch(r"\[BACKUP\] Successfully created (backup-[A-Za-z0-9-]+\.json) \(.+, 29 total records\)\.",line))]
                restore_names=[m.group(1) for line in steps[1]["stdout"].splitlines() if (m:=re.fullmatch(r"\[RESTORE\] Restoring snapshot (backup-[A-Za-z0-9-]+\.json) \(29 records\)\.\.\.",line))]
                need(len(backup_names)==1 and backup_names==restore_names and "[RESTORE] Restore complete — row counts verified inside transaction." in steps[1]["stdout"],"E backup/restore diagnostic and file linkage")
                need(textsha(steps[2]["stdout"])=="844b4a75b5659a32f0fe9a9f461a840c8ac9d32d3c7c1939db1b352e84bb5fe3" and "[INTEGRITY] PASSED — all checks green." in steps[2]["stdout"],"E verified PASS")
            else:
                need(len(steps)==2,"accounting step count")
                expected=F_EXPECTED[i-6];snap,load_hash,verify_hash=F_DIAGNOSTICS[i-6]
                need(o.get("expected")==expected and o["snapshotSha256"]==snap,"F exact accounting metadata/snapshot")
                result_step(steps[0],"fixture-load",0);result_step(steps[1],"accounting-verify",expected["exitCode"])
                need(steps[0].get("stderr")==steps[1].get("stderr")=="" and textsha(steps[0].get("stdout"))==load_hash and textsha(steps[1].get("stdout"))==verify_hash,"F exact diagnostics")
    envelope={"schema":"FY162_EVIDENCE_V1","repository":REPO,"pr":PR,"head":head,"tree":tree,"base":base,"runId":rid,"jobId":jid,"attempt":1,"workflowRevision":base,"workflowBlob":ISOLATED_BLOB,"candidateEvidence":c,"hostObserver":h}
    return sha(canonical(envelope))

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
def opener(): return urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
def bounded(response,limit):
    b=response.read(limit+1);need(len(b)<=limit,"HTTP response bound");return b
def api_req(suffix):
    u=urllib.parse.urlsplit(suffix)
    need(suffix.startswith("/") and not suffix.startswith("//") and not u.scheme and not u.netloc and not u.fragment and not any(x in (".","..") for x in u.path.split("/")) and "\\" not in suffix and not any(ord(c)<32 for c in suffix),"fixed API path")
    return urllib.request.Request("https://api.github.com/repos/"+REPO+suffix,headers={"Authorization":"Bearer "+os.environ["GH_TOKEN"],"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"FY162-trusted-receipt"})
def api(suffix):
    with opener().open(api_req(suffix),timeout=30) as r:return strict(bounded(r,MAX_API))
def logs(jid):
    need(ident(jid),"job ID")
    req=api_req("/actions/jobs/"+jid+"/logs")
    try:
        with opener().open(req,timeout=30) as r:return bounded(r,MAX_LOG)
    except urllib.error.HTTPError as e:
        need(e.code==302,"job log redirect")
        # The HTTPS signed URL is supplied by authenticated GitHub, never caller.
        # Do not forward the GitHub credential; refuse any redirect chain.
        loc=e.headers.get("Location","");u=urllib.parse.urlsplit(loc)
        need(u.scheme=="https" and u.hostname and u.username is None and u.password is None and u.port in (None,443) and not u.fragment,"signed HTTPS log URL")
    with opener().open(urllib.request.Request(loc,headers={"User-Agent":"FY162-trusted-receipt"}),timeout=30) as r:return bounded(r,MAX_LOG)
def content(ref,name):
    need(hex40(ref) and name in set(FIXED_PINS)|{RUNNER,"pnpm-lock.yaml",ISOLATED,APPROVER},"source path/ref")
    x=api("/contents/"+name+"?ref="+ref);need(x.get("type")=="file" and x.get("encoding")=="base64" and hex40(x.get("sha")),"source blob")
    b=base64.b64decode("".join(x["content"].split()),validate=True)
    need(hashlib.sha1(b"blob "+str(len(b)).encode()+b"\0"+b).hexdigest()==x["sha"],"Git blob bytes")
    return x["sha"],b
def candidate(head,base):
    mark("candidate-pr")
    need(hex40(head) and hex40(base),"revision syntax")
    p=api("/pulls/162"); need(p.get("state")=="open" and p["head"]["sha"]==head and p["head"]["ref"]==BRANCH and p["head"]["repo"]["full_name"]==REPO and p["base"]["sha"]==base and p["base"]["ref"]=="main" and p["base"]["repo"]["full_name"]==REPO,"current PR refs")
    mark("candidate-main")
    need(api("/commits/main")["sha"]==base,"current main drift")
    mark("candidate-tree")
    tree=api("/git/commits/"+head)["tree"]["sha"];need(hex40(tree),"candidate tree")
    mark("candidate-scope")
    source_scope(api("/compare/"+base+"..."+head),base)
    return tree
def final_binding(head,base,tree,merge=None):
    current_tree=candidate(head,base)
    mark("final-binding")
    need(current_tree==tree,"candidate drift immediately before output")
    if merge is not None:merge_binding(api("/git/commits/"+merge),base,head,tree)
def pin_sources(head,base):
    mark("pin-sources")
    pins={name:sha(content(head,name)[1]) for name in FIXED_PINS}
    need(pins==FIXED_PINS,"reviewed source drift")
    run=content(head,RUNNER)[1];p=("const REVIEWED_BASE=\""+base+"\";").encode()
    need(run.count(p)==1 and sha(run.replace(p,("const REVIEWED_BASE=\""+HISTORIC_BASE+"\";").encode(),1))==HISTORIC_RUNNER_SHA,"runner changes beyond reviewed base")
    pins[RUNNER]=sha(run)
    mark("pin-lock-workflow")
    need(sha(content(head,"pnpm-lock.yaml")[1])==LOCK and content(base,ISOLATED)[0]==ISOLATED_BLOB,"trusted lock/workflow drift")
    return pins
def get_single_job(rid):
    x=api("/actions/runs/"+rid+"/jobs?filter=all&per_page=10")
    need(x.get("total_count")==1 and len(x.get("jobs",[]))==1,"exact job count")
    return x["jobs"][0]
def verify_run(head,tree,base,rid,jid):
    mark("evidence-run")
    need(hex40(tree) and ident(rid) and ident(jid),"exact evidence IDs")
    r=api("/actions/runs/"+rid);run_metadata(r,rid,base,ISOLATED,"failure")
    mark("evidence-job")
    j=get_single_job(rid);job_metadata(j,rid,jid,base,"isolated-recovery-evidence","Build then collect isolated synthetic evidence")
    mark("evidence-logs")
    raw=records(logs(jid),("candidateEvidence","hostObserver"))
    pins=pin_sources(head,base)
    mark("evidence-validation")
    digest=evidence(raw["candidateEvidence"],raw["hostObserver"],head,tree,base,rid,jid,pins)
    return digest,timestamp(j["completed_at"])
def receipt_fields(head,tree,base,rid,jid,digest,approval):
    need(all(hex40(x) for x in (head,tree,base)) and all(ident(x) for x in (rid,jid,approval)) and hex64(digest),"receipt fields")
    return {"kind":"FY162_VERIFIED_EXACT_RECEIPT_V1","repository":REPO,"pr":PR,"head":head,"tree":tree,"base":base,"evidenceRunId":rid,"evidenceJobId":jid,"digest":digest,"approvalRunId":approval}
def approve():
    mark("approval-context")
    env=os.environ;base=env["GITHUB_SHA"]; appr=env["GITHUB_RUN_ID"]
    need(env.get("GITHUB_EVENT_NAME")=="workflow_dispatch" and env.get("GITHUB_ACTIONS")=="true" and env.get("RUNNER_ENVIRONMENT")=="github-hosted" and env.get("GITHUB_REPOSITORY")==REPO and env.get("GITHUB_ACTOR_ID")==str(OWNER) and env.get("GITHUB_ACTOR")==LOGIN and env.get("GITHUB_TRIGGERING_ACTOR")==LOGIN and env.get("GITHUB_REF")=="refs/heads/main" and env.get("GITHUB_REF_PROTECTED")=="true" and env.get("GITHUB_RUN_ATTEMPT")=="1" and env.get("GITHUB_WORKFLOW_SHA")==base and env.get("GITHUB_WORKFLOW_REF")==REPO+"/"+APPROVER+"@refs/heads/main","owner approval context")
    mark("approval-inputs")
    e=strict(pathlib.Path(env["GITHUB_EVENT_PATH"]).read_bytes());inputs=e.get("inputs",{})
    need(set(inputs)=={"candidate_head","candidate_tree","evidence_run_id","evidence_job_id","evidence_digest"},"owner explicit inputs")
    head,tree,rid,jid,digest=(inputs[k] for k in ("candidate_head","candidate_tree","evidence_run_id","evidence_job_id","evidence_digest"))
    rec=receipt_fields(head,tree,base,rid,jid,digest,appr)
    current_tree=candidate(head,base)
    mark("candidate-tree")
    need(current_tree==tree,"candidate tree")
    actual,ended=verify_run(head,tree,base,rid,jid)
    mark("approval-digest")
    need(actual==digest and ended<datetime.datetime.now(datetime.timezone.utc),"owner exact digest")
    final_binding(head,base,tree)
    print(canonical({"FY162VerifiedReceipt":rec}).decode("ascii"))
def preflight():
    mark("preflight-context")
    env=os.environ
    need(env.get("GITHUB_EVENT_NAME")=="pull_request" and env.get("GITHUB_REPOSITORY")==REPO and env.get("GITHUB_ACTIONS")=="true" and env.get("RUNNER_ENVIRONMENT")=="github-hosted","ordinary preflight context")
    e=strict(pathlib.Path(env["GITHUB_EVENT_PATH"]).read_bytes());target_context(e);p=e["pull_request"]
    head,base,merge=p["head"]["sha"],p["base"]["sha"],env["GITHUB_SHA"]
    need(hex40(merge) and env.get("GITHUB_REF")=="refs/pull/162/merge","ordinary merge context")
    tree=candidate(head,base)
    mark("preflight-merge")
    merge_binding(api("/git/commits/"+merge),base,head,tree)
    mark("preflight-approvals")
    runs=api("/actions/workflows/recovery-receipt-verifier.yml/runs?event=workflow_dispatch&head_sha="+base+"&status=success&per_page="+str(MAX_APPROVAL_RUNS))
    need(type(runs.get("total_count")) is int and runs["total_count"]<=MAX_APPROVAL_RUNS and len(runs.get("workflow_runs",[]))==runs["total_count"],"bounded approval runs")
    matches=[]
    for r in runs["workflow_runs"]:
        mark("preflight-approval-run")
        appr=str(r["id"]);run_metadata(r,appr,base,APPROVER,"success")
        mark("preflight-approval-job")
        j=get_single_job(appr);jid=str(j["id"]);job_metadata(j,appr,jid,base,"approve-receipt")
        mark("preflight-approval-log")
        rec=records(logs(jid),("FY162VerifiedReceipt",))["FY162VerifiedReceipt"]
        need(rec==receipt_fields(rec["head"],rec["tree"],rec["base"],rec["evidenceRunId"],rec["evidenceJobId"],rec["digest"],appr),"receipt strict fields")
        if (rec["head"],rec["tree"],rec["base"])==(head,tree,base):
            matches.append((rec,r,j))
    mark("preflight-approval-match")
    need(len(matches)==1,"one matching post-run owner approval")
    rec,r,j=matches[0];digest,ended=verify_run(head,tree,base,rec["evidenceRunId"],rec["evidenceJobId"])
    mark("preflight-approval-digest")
    need(digest==rec["digest"] and ended<timestamp(r["created_at"])<=timestamp(j["completed_at"]),"approval digest/time")
    final_binding(head,base,tree,merge)
    # Native needs output, not a GitHub API write. Candidate receives no token.
    mark("preflight-output")
    with open(env["GITHUB_OUTPUT"],"a",encoding="utf8") as f:f.write("receipt="+canonical({**rec,"merge":merge}).decode("ascii")+"\n")
def main():
    mark("entry")
    try:
        need(len(sys.argv)==2 and sys.argv[1] in ("approve","preflight"),"mode")
        (approve if sys.argv[1]=="approve" else preflight)()
    except Exception as error:
        # Never print URLs, credentials, raw evidence or untrusted exception text.
        sys.stderr.write("FY162 trusted receipt NOT_VERIFIED (refused or incomplete)\n")
        sys.stderr.write(diagnostic(error)+"\n")
        sys.exit(1)
if __name__=="__main__":main()
