"""Pure trust-boundary controls; no GitHub requests or DB."""
import unittest, importlib.util, pathlib, json, os, urllib.error, copy
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("verify",pathlib.Path(__file__).with_name("fy162-receipt.py"))
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
H="a"*40;T="b"*40;B="c"*40;D="d"*64; RID="123";JID="456";APR="789";WHEN="2026-01-01T00:00:00Z"
ACTOR={"login":v.LOGIN,"id":v.OWNER,"type":"User"}
RUN={"id":int(RID),"run_attempt":1,"event":"workflow_dispatch","head_branch":"main","head_sha":B,"path":v.ISOLATED,"status":"completed","conclusion":"failure","actor":ACTOR,"triggering_actor":ACTOR,"repository":{"full_name":v.REPO},"head_repository":{"full_name":v.REPO},"created_at":WHEN,"updated_at":WHEN}
JOB={"id":int(JID),"run_id":int(RID),"head_sha":B,"name":"isolated-recovery-evidence","status":"completed","conclusion":"failure","steps":[{"name":n,"status":"completed","conclusion":"failure" if n=="Build then collect isolated synthetic evidence" else "success"} for n in v.EVIDENCE_STEPS],"started_at":WHEN,"completed_at":WHEN}
def line(k,x):return (WHEN+" "+json.dumps({k:x},separators=(",",":"))+"\n").encode()
class Trust(unittest.TestCase):
    def test_duplicate_nonfinite_malformed_large_json(self):
        for x in (b'{"a":1,"a":2}',b'{"a":NaN}',b'bad',b" "*100):
            with self.assertRaises(v.Refused):v.strict(x,50)
    def test_exact_log_records(self):
        s=line("candidateEvidence",{"x":1})+line("hostObserver",{"y":2})
        self.assertEqual(v.records(s,("candidateEvidence","hostObserver")),{"candidateEvidence":{"x":1},"hostObserver":{"y":2}})
        for x in (s+s,s.splitlines()[0],b"x"*(v.MAX_LOG+1),WHEN.encode()+b' {"candidateEvidence":{"x":1,"x":2}}\n'+line("hostObserver",{})):
            with self.assertRaises(v.Refused):v.records(x,("candidateEvidence","hostObserver"))
    def test_observed_evidence_steps_52413779606(self):
        names=["Set up job","Check owner-only context","Read fixed trusted base as inert input only","Read reviewed candidate branch as inert input","Build then collect isolated synthetic evidence","Post Read reviewed candidate branch as inert input","Post Read fixed trusted base as inert input only","Complete job"]
        steps=[{**step,"name":name} for step,name in zip(JOB["steps"],names,strict=True)]
        def check():
            v.job_metadata({**JOB,"steps":steps},RID,JID,B,"isolated-recovery-evidence","Build then collect isolated synthetic evidence")
        check()
        for wrong in ("Post Read fixed trusted base as inert input",names[6]+" extra"):
            steps[6]["name"]=wrong
            with self.assertRaises(v.Refused):check()
    def test_exact_metadata(self):
        v.run_metadata(RUN,RID,B,v.ISOLATED,"failure")
        for patch in ({"id":999},{"run_attempt":2},{"run_attempt":True},{"event":"pull_request"},{"head_sha":H},{"head_branch":"evil"},{"path":v.APPROVER},{"status":"in_progress"},{"conclusion":"success"},{"actor":{**ACTOR,"id":999}},{"triggering_actor":{**ACTOR,"type":"Bot"}},{"repository":{"full_name":"other/other"}}):
            with self.assertRaises(v.Refused):v.run_metadata({**RUN,**patch},RID,B,v.ISOLATED,"failure")
    def test_job_failure_only_exact_evidence_step(self):
        v.job_metadata(JOB,RID,JID,B,"isolated-recovery-evidence","Build then collect isolated synthetic evidence")
        for patch in ({"run_id":9},{"head_sha":H},{"conclusion":"cancelled"},{"steps":[]},{"steps":JOB["steps"]+JOB["steps"]},{"steps":[{"name":"Build then collect isolated synthetic evidence","status":"completed","conclusion":"success"}]}):
            with self.assertRaises(v.Refused):v.job_metadata({**JOB,**patch},RID,JID,B,"isolated-recovery-evidence","Build then collect isolated synthetic evidence")
    def test_reject_wrong_order_missing_extra_or_failed_cleanup_steps(self):
        for steps in (list(reversed(JOB["steps"])), JOB["steps"][:-1], JOB["steps"]+[{"name":"extra","status":"completed","conclusion":"success"}], [{**x,"conclusion":"failure"} if x["name"]=="Complete job" else x for x in JOB["steps"]]):
            with self.assertRaises(v.Refused):v.job_metadata({**JOB,"steps":steps},RID,JID,B,"isolated-recovery-evidence","Build then collect isolated synthetic evidence")
        approval={**JOB,"name":"approve-receipt","conclusion":"success","steps":[{"name":n,"status":"completed","conclusion":"success"} for n in v.APPROVAL_STEPS]}
        v.job_metadata(approval,RID,JID,B,"approve-receipt")
        with self.assertRaises(v.Refused):v.job_metadata({**approval,"steps":approval["steps"][:-1]},RID,JID,B,"approve-receipt")
    def test_exact_candidate_scope_status_and_no_rename(self):
        files=[{"filename":n,"status":"modified" if n in v.MODIFIED else "added"} for n in sorted(v.ALLOWED)]
        diff={"behind_by":0,"merge_base_commit":{"sha":B},"files":files}
        v.source_scope(diff,B)
        for x in (files[:-1],files+[files[0]],[{**files[0],"status":"renamed"}]+files[1:],[{**files[0],"previous_filename":"other"}]+files[1:],[{**files[0],"status":"added" if files[0]["status"]=="modified" else "modified"}]+files[1:]):
            with self.assertRaises(v.Refused):v.source_scope({**diff,"files":x},B)
    def test_merge_tree_exact_not_only_parents_and_final_recheck(self):
        merge={"parents":[{"sha":B},{"sha":H}],"tree":{"sha":T}}
        v.merge_binding(merge,B,H,T)
        with self.assertRaises(v.Refused):v.merge_binding({**merge,"tree":{"sha":"f"*40}},B,H,T)
        with self.assertRaises(v.Refused):v.merge_binding({**merge,"parents":list(reversed(merge["parents"]))},B,H,T)
        with patch.object(v,"candidate",return_value="f"*40):
            with self.assertRaises(v.Refused):v.final_binding(H,B,T)
        with patch.object(v,"candidate",return_value=T),patch.object(v,"api",return_value={**merge,"tree":{"sha":"f"*40}}):
            with self.assertRaises(v.Refused):v.final_binding(H,B,T,"e"*40)
    def test_exact_same_repo_main_pr_before_preflight(self):
        e={"number":162,"repository":{"full_name":v.REPO},"pull_request":{"head":{"ref":v.BRANCH,"repo":{"full_name":v.REPO}},"base":{"ref":"main","repo":{"full_name":v.REPO}}}}
        v.target_context(e)
        for path in (("number",),("repository","full_name"),("pull_request","head","ref"),("pull_request","head","repo","full_name"),("pull_request","base","ref"),("pull_request","base","repo","full_name")):
            x=copy.deepcopy(e);parent=x
            for k in path[:-1]:parent=parent[k]
            parent[path[-1]]="wrong"
            with self.assertRaises(v.Refused):v.target_context(x)
    def test_exact_receipt_field_shapes(self):
        self.assertEqual(v.receipt_fields(H,T,B,RID,JID,D,APR)["head"],H)
        for a in (("",T,B,RID,JID,D,APR),(H,"branch",B,RID,JID,D,APR),(H,T,B,"1e3",JID,D,APR),(H,T,B,RID,JID,"d"*63,APR),(H,T,B,RID,JID,D,"0")):
            with self.assertRaises(v.Refused):v.receipt_fields(*a)
    def test_canonical_digest_independent_of_key_order(self):
        self.assertEqual(v.sha(v.canonical({"b":2,"a":1})),v.sha(v.canonical({"a":1,"b":2})))
        self.assertNotEqual(v.sha(v.canonical({"a":1})),v.sha(v.canonical({"a":2})))
    def test_api_path_and_redirect_never_forward_credential(self):
        class FakeResponse:
            def __enter__(self):return self
            def __exit__(self,*_):return False
            def read(self,_):return b"test logs"
        requests=[]
        class FakeOpener:
            def open(self,req,timeout):
                requests.append(req)
                if len(requests)==1:raise urllib.error.HTTPError(req.full_url,302,"redirect",{"Location":"https://signed.example.org/download?signature=example"},None)
                return FakeResponse()
        with patch.dict(os.environ,{"GH_TOKEN":"SYNTHETIC_TEST_TOKEN"}),patch.object(v,"opener",return_value=FakeOpener()):
            for bad in ("//other","/../other","https://other","/foo#fragment"):
                with self.assertRaises(v.Refused):v.api_req(bad)
            self.assertEqual(v.logs(JID),b"test logs")
        self.assertEqual(requests[0].get_header("Authorization"),"Bearer SYNTHETIC_TEST_TOKEN")
        self.assertIsNone(requests[1].get_header("Authorization"))
    def test_missing_or_false_evidence_cannot_be_approved(self):
        for c,h in (({},{}),({"evidenceKind":"isolated-pg-real-candidate","realPgAcceptanceStatus":"REQUIRES_INDEPENDENT_REVIEW","failure":None},{})):
            with self.assertRaises(v.Refused):v.evidence(c,h,H,T,B,RID,JID,{})
    def test_diagnostic_only_static_fields_and_fail_closed(self):
        import contextlib, io
        secret="SYNTHETIC_SECRET https://signed.example.org/private?token=SECRET\nFAKE_RECORD"
        cases=(
            (v.Refused(secret),"guard-refused"),
            (urllib.error.HTTPError(secret,403,secret,{},None),"http-403"),
            (urllib.error.HTTPError(secret,418,secret,{},None),"http-other"),
            (urllib.error.URLError(secret),"transport"),
            (TimeoutError(secret),"timeout"),
            (KeyError(secret),"data-or-context"),
            (OSError(secret),"io"),
            (RuntimeError(secret),"unexpected"),
        )
        for error,category in cases:
            with self.subTest(category=category):
                def fail():
                    v.mark("evidence-logs")
                    raise error
                out,err=io.StringIO(),io.StringIO()
                with patch.object(v,"approve",side_effect=fail),patch.object(v.sys,"argv",["receipt","approve"]),contextlib.redirect_stdout(out),contextlib.redirect_stderr(err),self.assertRaises(SystemExit) as raised:
                    v.main()
                self.assertEqual(raised.exception.code,1)
                self.assertEqual(out.getvalue(),"")
                self.assertEqual(err.getvalue(),"FY162 trusted receipt NOT_VERIFIED (refused or incomplete)\nFY162 trusted receipt diagnostic stage=evidence-logs category="+category+"\n")
        v.mark(secret)
        self.assertEqual(v.diagnostic(RuntimeError(secret)),"FY162 trusted receipt diagnostic stage=entry category=unexpected")
    def test_main_approval_success_and_denial_unchanged(self):
        import contextlib, io, datetime
        env={"GITHUB_SHA":B,"GITHUB_RUN_ID":APR,"GITHUB_EVENT_NAME":"workflow_dispatch","GITHUB_ACTIONS":"true","RUNNER_ENVIRONMENT":"github-hosted","GITHUB_REPOSITORY":v.REPO,"GITHUB_ACTOR_ID":str(v.OWNER),"GITHUB_ACTOR":v.LOGIN,"GITHUB_TRIGGERING_ACTOR":v.LOGIN,"GITHUB_REF":"refs/heads/main","GITHUB_REF_PROTECTED":"true","GITHUB_RUN_ATTEMPT":"1","GITHUB_WORKFLOW_SHA":B,"GITHUB_WORKFLOW_REF":v.REPO+"/"+v.APPROVER+"@refs/heads/main","GITHUB_EVENT_PATH":"synthetic-event"}
        data={"inputs":{"candidate_head":H,"candidate_tree":T,"evidence_run_id":RID,"evidence_job_id":JID,"evidence_digest":D}}
        for digest,tree,stage in ((D,T,None),("f"*64,T,"approval-digest"),(D,"f"*40,"candidate-tree")):
            def nested(*_):
                v.mark("candidate-scope")
                return tree
            out,err=io.StringIO(),io.StringIO()
            with patch.dict(os.environ,env,clear=True),patch.object(v.pathlib.Path,"read_bytes",return_value=json.dumps(data).encode()),patch.object(v,"candidate",side_effect=nested),patch.object(v,"verify_run",return_value=(digest,datetime.datetime(2000,1,1,tzinfo=datetime.timezone.utc))) as verify,patch.object(v,"final_binding") as final,patch.object(v.sys,"argv",["receipt","approve"]),contextlib.redirect_stdout(out),contextlib.redirect_stderr(err):
                if stage is None:
                    v.main()
                    self.assertEqual(out.getvalue(),v.canonical({"FY162VerifiedReceipt":v.receipt_fields(H,T,B,RID,JID,D,APR)}).decode("ascii")+"\n")
                    self.assertEqual(err.getvalue(),"")
                    final.assert_called_once_with(H,B,T)
                else:
                    with self.assertRaises(SystemExit) as raised:v.main()
                    self.assertEqual(raised.exception.code,1)
                    self.assertEqual(out.getvalue(),"")
                    self.assertEqual(err.getvalue(),"FY162 trusted receipt NOT_VERIFIED (refused or incomplete)\nFY162 trusted receipt diagnostic stage="+stage+" category=guard-refused\n")
                    final.assert_not_called()
                    if stage=="candidate-tree":verify.assert_not_called()
    def test_final_binding_diagnostic_restores_stage_after_candidate(self):
        import contextlib, io
        for tree,merge in (("f"*40,None),(T,"e"*40)):
            def nested(*_):
                v.mark("candidate-scope")
                return tree
            def fail():
                v.final_binding(H,B,T,merge)
            out,err=io.StringIO(),io.StringIO()
            bad_merge={"parents":[{"sha":B},{"sha":H}],"tree":{"sha":"f"*40}}
            with patch.object(v,"candidate",side_effect=nested),patch.object(v,"api",return_value=bad_merge) as api,patch.object(v,"approve",side_effect=fail),patch.object(v.sys,"argv",["receipt","approve"]),contextlib.redirect_stdout(out),contextlib.redirect_stderr(err),self.assertRaises(SystemExit) as raised:
                v.main()
            self.assertEqual(raised.exception.code,1)
            self.assertEqual(out.getvalue(),"")
            self.assertEqual(err.getvalue(),"FY162 trusted receipt NOT_VERIFIED (refused or incomplete)\nFY162 trusted receipt diagnostic stage=final-binding category=guard-refused\n")
            if merge is None:api.assert_not_called()
            else:api.assert_called_once_with("/git/commits/"+merge)
if __name__=="__main__":unittest.main()
