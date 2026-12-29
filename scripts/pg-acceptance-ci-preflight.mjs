// PR158 evidence preflight only. This module never creates, connects to,
// mutates, restores or drops a database. A successful return is NOT acceptance.
const EXPECTED = Object.freeze({
  GITHUB_REPOSITORY: "amirreza4710/forooshyar",
  GITHUB_EVENT_NAME: "pull_request",
  GITHUB_WORKFLOW: "AI PR Safety & Test Check",
  GITHUB_JOB: "api-server-tests",
  GITHUB_HEAD_REF: "fix/recovery-acceptance-r3",
  GITHUB_BASE_REF: "main",
});
const SHA = /^[a-f0-9]{40}$/;
const RUN_NUMBER = /^[1-9][0-9]*$/;
export const APPROVED_HEAD_REF = EXPECTED.GITHUB_HEAD_REF;
const PG_CONNECT_HINTS = /^(PG|DATABASE_URL_|DB_URL|POSTGRES_)/;
export const PRECHECK_ONLY = "PRECHECK_ONLY";

/**
 * Classify a supplied launch environment and an independently read checkout SHA.
 * The caller must still attest the disposable PostgreSQL instance and provision
 * a fresh separate database/role. No returned field contains connection secrets.
 */
export function evaluateCiPreflight(env, checkoutSha) {
  const failures = [];
  const result = (status) => ({
    status,
    realPgAcceptanceStatus: "NOT_RUN",
    failures: [...failures],
  });
  if (!env || typeof env !== "object") {
    failures.push("launch environment absent");
    return result("FAIL");
  }
  if (env.GITHUB_ACTIONS !== "true") {
    return result("NOT_RUN");
  }

  // CI identity alone is not proof of isolation. It is a necessary prerequisite.
  for (const [key, expected] of Object.entries(EXPECTED)) {
    if (env[key] !== expected) failures.push(key + " does not match the approved CI context");
  }
  if (env.CI !== "true") failures.push("CI is not true");
  if (!/^refs\/pull\/[1-9][0-9]*\/merge$/.test(env.GITHUB_REF ?? "")) failures.push("not an exact PR merge ref");
  if (!SHA.test(env.GITHUB_SHA ?? "") || !SHA.test(checkoutSha ?? "") ||
      env.GITHUB_SHA !== checkoutSha) {
    failures.push("actual checkout SHA does not match the CI SHA");
  }
  for (const key of ["GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"]) {
    if (!RUN_NUMBER.test(env[key] ?? "")) failures.push(key + " is missing or invalid");
  }

  // Never inherit alternate PostgreSQL connection sources. No fallback URL.
  for (const key of Object.keys(env)) {
    if (PG_CONNECT_HINTS.test(key)) failures.push("unexpected connection hint: " + key);
  }

  // The existing workflow explicitly provides a disposable CI control database.
  // This proves only the expected string shape; it is not the recovery target.
  try {
    const url = new URL(env.DATABASE_URL);
    if (
      url.protocol !== "postgresql:" ||
      url.hostname !== "127.0.0.1" ||
      url.port !== "5432" ||
      url.pathname !== "/farakhorasan_db" ||
      url.username !== "farakhorasan" ||
      !url.password ||
      url.search !== "" ||
      url.hash !== ""
    ) failures.push("CI control database URL does not match the exact approved shape");
  } catch {
    failures.push("CI control database URL missing or malformed");
  }

  return result(failures.length ? "FAIL" : PRECHECK_ONLY);
}
