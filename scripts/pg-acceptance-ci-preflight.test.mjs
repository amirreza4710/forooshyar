import test from "node:test";
import assert from "node:assert/strict";
import { evaluateCiPreflight, PRECHECK_ONLY } from "./pg-acceptance-ci-preflight.mjs";

const sha = "1".repeat(40);
const fakePassword = "synthetic-test-only-not-a-secret";
const valid = () => ({
  GITHUB_ACTIONS: "true", CI: "true",
  GITHUB_REPOSITORY: "amirreza4710/forooshyar",
  GITHUB_EVENT_NAME: "pull_request",
  GITHUB_WORKFLOW: "AI PR Safety & Test Check",
  GITHUB_JOB: "api-server-tests",
  GITHUB_REF: "refs/pull/999/merge",
  GITHUB_HEAD_REF: "fix/recovery-acceptance-r3", GITHUB_BASE_REF: "main",
  GITHUB_RUN_ID: "123",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_SHA: sha,
  DATABASE_URL: "postgresql://farakhorasan:" + fakePassword + "@127.0.0.1:5432/farakhorasan_db",
});
const evaluate = (env = valid(), actualSha = sha) => evaluateCiPreflight(env, actualSha);
const neverAccepted = (r) => assert.equal(r.realPgAcceptanceStatus, "NOT_RUN");
test("valid synthetic CI metadata passes precheck only", () => {
  const r = evaluate(); assert.equal(r.status, PRECHECK_ONLY);
  neverAccepted(r); assert.deepEqual(r.failures, []);
  assert.ok(!JSON.stringify(r).includes(fakePassword));
});
test("local execution is NOT_RUN, not a silent acceptance", () => {
  const r = evaluate({}); assert.equal(r.status, "NOT_RUN"); neverAccepted(r);
});
test("absent launch context is refused", () => {
  const r = evaluate(null); assert.equal(r.status, "FAIL"); neverAccepted(r);
});
test("reject repository or workflow mismatch", () => {
  for (const [key, value] of [
    ["GITHUB_REPOSITORY", "example/other"], ["GITHUB_WORKFLOW", "Other"],
    ["GITHUB_JOB", "frontend-tests"], ["GITHUB_EVENT_NAME", "push"],
    ["GITHUB_REF", "refs/heads/main"], ["GITHUB_HEAD_REF", "unrelated"], ["GITHUB_BASE_REF", "develop"], ["CI", "false"],
  ]) {
    const r = evaluate({...valid(), [key]: value});
    assert.equal(r.status, "FAIL", key); neverAccepted(r);
  }
});
test("checkout identity must be present and exact", () => {
  for (const x of ["", "2".repeat(40), "not-a-sha"]) {
    const r = evaluate(valid(), x); assert.equal(r.status, "FAIL"); neverAccepted(r);
  }
});
test("run and attempt identities must be positive integers", () => {
  for (const key of ["GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"]) {
    const r = evaluate({...valid(), [key]: "0"}); assert.equal(r.status, "FAIL"); neverAccepted(r);
  }
});
test("no alternate target or fallback, including URL options", () => {
  for (const url of [
    undefined, "", "bad-url",
    "postgresql://farakhorasan:x@example.invalid:5432/farakhorasan_db",
    "postgresql://farakhorasan:x@localhost:5432/farakhorasan_db",
    "postgresql://farakhorasan:x@127.0.0.1:5433/farakhorasan_db",
    "postgresql://farakhorasan:x@127.0.0.1:5432/other",
    "postgresql://other:x@127.0.0.1:5432/farakhorasan_db",
    "postgresql://farakhorasan@127.0.0.1:5432/farakhorasan_db",
    valid().DATABASE_URL + "?application_name=alternate",
  ]) {
    const r = evaluate({...valid(), DATABASE_URL: url});
    assert.equal(r.status, "FAIL"); neverAccepted(r);
    assert.ok(!JSON.stringify(r).includes(fakePassword));
  }
});
test("reject inherited connection hints; redact values", () => {
  for (const key of ["PGHOST", "PGSERVICE", "PGOPTIONS", "DATABASE_URL_SECONDARY", "DB_URL", "POSTGRES_HOST"]) {
    const r = evaluate({...valid(), [key]: fakePassword});
    assert.equal(r.status, "FAIL"); neverAccepted(r);
    assert.ok(!JSON.stringify(r).includes(fakePassword));
  }
});
