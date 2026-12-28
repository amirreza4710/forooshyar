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
if __name__=="__main__":unittest.main()
