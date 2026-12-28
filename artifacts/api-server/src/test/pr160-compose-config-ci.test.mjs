// PR160 configuration-only acceptance. No Docker daemon commands, PowerShell
// target execution, database access, builds, pulls, or service startup.
import { test, expect } from "vitest";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const REPO = "amirreza4710/forooshyar";
const BASE = "4e1458b05c03131560ac481444e37a1ab499a646";
const HEAD_REF = "stitch/harden-docker-compose-defaults-jm0-55f35bf5-f6f8-46e0-b179-a8478a9c0d2b";
const PR_REF = "refs/pull/160/merge";
const PINS = {
  "docker-compose.yml": "374466bf974a72025415bb4c0c80e412b89f41ae",
  "scripts/Verify-Sprint0.ps1": "df490a8b7502bdfcf7fba897be2f9c6ebb9e52a9",
  ".github/workflows/ai-pr-check.yml": "1dfada2580959b1d8ff6dc66667d8d6948e7cb8c",
  "artifacts/api-server/vitest.config.ts": "e0404124275a5dbf5cd6ea4446b7df64ea293e73",
};
const requireCheck = (condition, label) => { if (!condition) throw Error("PR160 config check: " + label); };
const isIntended = env => env.GITHUB_REF === PR_REF ||
  env.GITHUB_REF_NAME === "160/merge" || env.GITHUB_HEAD_REF === HEAD_REF;
const isSha = x => typeof x === "string" && /^[a-f0-9]{40}$/.test(x);

function requireContext(env, event, actualSha, parents, root) {
  requireCheck(env.GITHUB_ACTIONS === "true" && env.CI === "true" &&
    env.RUNNER_ENVIRONMENT === "github-hosted", "not the intended hosted CI context");
  requireCheck(env.GITHUB_EVENT_NAME === "pull_request" && env.GITHUB_REPOSITORY === REPO &&
    env.GITHUB_REF === PR_REF && env.GITHUB_HEAD_REF === HEAD_REF &&
    env.GITHUB_BASE_REF === "main", "wrong repository, PR ref or event");
  requireCheck(env.GITHUB_WORKFLOW === "AI PR Safety & Test Check" &&
    env.GITHUB_JOB === "api-server-tests" && env.GITHUB_WORKSPACE === root, "wrong workflow/job/workspace");
  const pr = event?.pull_request;
  requireCheck(event?.number === 160 && pr?.number === 160 &&
    event?.repository?.full_name === REPO && pr?.head?.repo?.full_name === REPO &&
    pr?.base?.repo?.full_name === REPO && pr?.head?.ref === HEAD_REF &&
    pr?.base?.ref === "main" && pr?.base?.sha === BASE, "unreviewed PR identity or base");
  requireCheck(isSha(pr?.head?.sha) && isSha(actualSha) && actualSha === env.GITHUB_SHA &&
    parents.length === 2 && parents[0] === BASE && parents[1] === pr.head.sha,
    "checkout differs from event merge parents");
}

function gitBlob(bytes) {
  return createHash("sha1").update(Buffer.from("blob " + bytes.length + "\0")).update(bytes).digest("hex");
}

// All child processes use fixed arguments, no shell and a bounded capture.
// Do not print child output (including rendered environments or parser errors).
function run(bin, args, cwd, env, timeout = 12_000) {
  const r = spawnSync(bin, args, { cwd, env, shell: false, timeout, encoding: "utf8", maxBuffer: 1024 * 1024 });
  requireCheck(!r.error && !r.signal && Number.isInteger(r.status), "child incomplete or timed out");
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}
function executable(name, searchPath) {
  for (const directory of searchPath.split(path.delimiter)) {
    if (!path.isAbsolute(directory)) continue;
    const candidate = path.join(directory, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch { /* keep looking */ }
  }
  throw Error("PR160 config check: required CLI unavailable: " + name);
}
function versionReceipt(name, result, pattern) {
  const version = result.stdout.trim();
  requireCheck(result.status === 0 && version.length <= 80 && pattern.test(version),
    "required CLI version unavailable: " + name);
  return version;
}

// Only parser API on a pinned copy; no dot-source, import, evaluation, or
// invocation of Verify-Sprint0.ps1. AST proof is not Windows script runtime.
const AST_CHECK = String.raw`
$ErrorActionPreference = 'Stop'
$tokens = $null
$errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($env:PR160_SCRIPT_COPY, [ref]$tokens, [ref]$errors)
if ($errors.Count -ne 0 -or $null -eq $ast.EndBlock) { throw 'Parser failure' }
$top = @($ast.EndBlock.Statements)
$first = -1
for ($i = 0; $i -lt $top.Count; $i++) {
  $statement = $top[$i]
  if ($statement -is [System.Management.Automation.Language.PipelineAst] -and
      $statement.PipelineElements.Count -eq 1 -and
      $statement.PipelineElements[0] -is [System.Management.Automation.Language.CommandAst] -and
      $statement.PipelineElements[0].GetCommandName() -eq 'Assert-Command') {
    $elements = $statement.PipelineElements[0].CommandElements
    if ($elements.Count -lt 3 -or
        $elements[1] -isnot [System.Management.Automation.Language.CommandParameterAst] -or
        $elements[1].ParameterName -ne 'Gate' -or
        $elements[2] -isnot [System.Management.Automation.Language.StringConstantExpressionAst] -or
        $elements[2].Value -ne 'GATE-1.7-01') { throw 'Unexpected first operational gate' }
    $first = $i
    break
  }
}
if ($first -lt 0) { throw 'First operational gate not found' }
$loader = @()
for ($i = 0; $i -lt $first; $i++) {
  $statement = $top[$i]
  if ($statement -is [System.Management.Automation.Language.IfStatementAst] -and
      $statement.Clauses.Count -eq 1 -and $null -eq $statement.ElseClause -and
      $statement.Clauses[0].Item1.Extent.Text.Trim() -ceq 'Test-Path ".env"') {
    $commands = @($statement.Clauses[0].Item2.FindAll({ param($node)
      $node -is [System.Management.Automation.Language.CommandAst]
    }, $true) | ForEach-Object { $_.GetCommandName() })
    if ('Get-Content' -notin $commands -or 'Set-Item' -notin $commands) { throw 'Initial dotenv loader not confirmed' }
    $loader += $i
  }
}
if ($loader.Count -ne 1) { throw 'Unique initial dotenv loader not confirmed' }
$allAssignments = @($ast.FindAll({ param($node)
  $node -is [System.Management.Automation.Language.AssignmentStatementAst]
}, $true))
$allIfs = @($ast.FindAll({ param($node)
  $node -is [System.Management.Automation.Language.IfStatementAst]
}, $true))
foreach ($pair in @(@{ Name = 'InitialAdminPassword'; Env = 'SEED_ADMIN_PASSWORD' }, @{ Name = 'SeedToken'; Env = 'SEED_TOKEN' })) {
  $assign = @()
  $guard = @()
  for ($i = $loader[0] + 1; $i -lt $first; $i++) {
    $statement = $top[$i]
    if ($statement -is [System.Management.Automation.Language.AssignmentStatementAst] -and
        $statement.Left -is [System.Management.Automation.Language.VariableExpressionAst] -and
        $statement.Left.VariablePath.UserPath -ceq $pair.Name -and
        $statement.Right.Extent.Text.Trim() -ceq ('$env:' + $pair.Env)) { $assign += $i }
    if ($statement -is [System.Management.Automation.Language.IfStatementAst] -and
        $statement.Clauses.Count -eq 1 -and $null -eq $statement.ElseClause -and
        $statement.Clauses[0].Item1.Extent.Text.Trim() -ceq ('-not $' + $pair.Name)) {
      $body = @($statement.Clauses[0].Item2.Statements)
      if ($body.Count -eq 1 -and $body[0] -is [System.Management.Automation.Language.ThrowStatementAst] -and
          $body[0].Extent.Text.Contains($pair.Env)) { $guard += $i }
    }
  }
  if ($assign.Count -ne 1 -or $guard.Count -ne 1 -or $assign[0] -ge $guard[0]) { throw 'Prerequisite AST guard not confirmed' }
  $assignmentCount = @($allAssignments | Where-Object {
    $_.Left -is [System.Management.Automation.Language.VariableExpressionAst] -and
    $_.Left.VariablePath.UserPath -ieq $pair.Name
  }).Count
  $guardCount = 0
  foreach ($ifNode in $allIfs) {
    foreach ($clause in $ifNode.Clauses) {
      $normalized = $clause.Item1.Extent.Text -replace '\s+', ''
      if ($normalized -ieq ('-not$' + $pair.Name)) { $guardCount++ }
    }
  }
  if ($assignmentCount -ne 1 -or $guardCount -ne 1) { throw 'Duplicate prerequisite assignment or guard' }
}
[Console]::WriteLine('PR160_AST_OK')
`;

const synthetic = suffix => "synthetic-config-check-" + suffix;
const required = { SESSION_SECRET: synthetic("session"), SEED_ADMIN_PASSWORD: synthetic("admin") };
const postgresPassword = synthetic("postgres");
const dotenvMarker = "PR160_DOTENV_UNUSED_MARKER";
const processMarker = "PR160_PROCESS_UNUSED_MARKER";
const argsFor = directory => ["compose", "--project-directory", directory, "-f", path.join(directory, "docker-compose.yml"), "config", "--format", "json"];
function writeDotenv(file, object) {
  const lines = Object.entries(object).map(([key, value]) => {
    requireCheck(/^[A-Z][A-Z0-9_]*$/.test(key) && !/[\r\n]/.test(value), "invalid fixed fixture");
    return key + "=" + value;
  });
  fs.writeFileSync(file, lines.join("\n") + "\n", { mode: 0o600 });
}
function requireRendered(result, expected) {
  requireCheck(result.status === 0, "config render failed");
  let service;
  try { service = JSON.parse(result.stdout).services; } catch { throw Error("PR160 config check: invalid render JSON"); }
  requireCheck(service?.api?.environment && service?.web?.build?.args && service?.db?.environment, "expected rendered service fields missing");
  requireCheck(service.db.environment.POSTGRES_PASSWORD === postgresPassword, "explicit synthetic postgres setting was not rendered");
  const env = service.api.environment;
  for (const [key, value] of Object.entries(expected)) {
    requireCheck(Object.hasOwn(env, key) && String(env[key]) === value, "unexpected rendered API setting: " + key);
  }
  requireCheck(String(service.web.build.args.VITE_DEMO_MODE) === "false", "unexpected web demo default");
  for (const entry of Object.values(service)) {
    requireCheck(!Object.hasOwn(entry.environment ?? {}, dotenvMarker) &&
      !Object.hasOwn(entry.environment ?? {}, processMarker), "unrelated variable forwarded");
  }
}
function requireMissing(result, variable) {
  requireCheck(result.status !== 0 && result.stderr.includes(variable) &&
    /required/i.test(result.stderr), "missing required-setting diagnostic: " + variable);
}

function runConfigAcceptance() {
  const env = process.env;
  // No Docker/PowerShell before proving the exact event, merge and source pins.
  const pathOnly = { PATH: env.PATH ?? "", HOME: os.tmpdir(), LANG: "C.UTF-8" };
  requireCheck(isIntended(env) && env.GITHUB_ACTIONS === "true" &&
    env.GITHUB_REPOSITORY === REPO && env.GITHUB_EVENT_NAME === "pull_request", "invalid intended CI hints");
  // Event file is provided by Actions. No arbitrary path outside runner temp.
  requireCheck(typeof env.RUNNER_TEMP === "string" && path.isAbsolute(env.RUNNER_TEMP) &&
    typeof env.GITHUB_EVENT_PATH === "string" && path.isAbsolute(env.GITHUB_EVENT_PATH), "CI event path absent");
  const eventPath = fs.realpathSync(env.GITHUB_EVENT_PATH);
  const relative = path.relative(fs.realpathSync(env.RUNNER_TEMP), eventPath);
  requireCheck(relative.length > 0 && !relative.startsWith(".." + path.sep) && relative !== ".." &&
    !path.isAbsolute(relative), "event outside runner temp");
  const event = JSON.parse(fs.readFileSync(eventPath, "utf8"));
  const git = executable("git", pathOnly.PATH);
  const sha = run(git, ["rev-parse", "HEAD"], ROOT, pathOnly);
  requireCheck(sha.status === 0, "cannot read checkout SHA");
  const commit = run(git, ["cat-file", "-p", "HEAD"], ROOT, pathOnly);
  requireCheck(commit.status === 0, "cannot read merge metadata");
  const parents = [...commit.stdout.split("\n\n", 1)[0].matchAll(/^parent ([a-f0-9]{40})$/gm)].map(m => m[1]);
  requireContext(env, event, sha.stdout.trim(), parents, ROOT);
  for (const [filename, pinned] of Object.entries(PINS)) {
    requireCheck(gitBlob(fs.readFileSync(path.join(ROOT, filename))) === pinned, "reviewed source pin differs: " + filename);
  }
  const docker = executable("docker", pathOnly.PATH);
  const pwsh = executable("pwsh", pathOnly.PATH);
  const temp = fs.mkdtempSync(path.join(env.RUNNER_TEMP, "fy160-config-"));
  let composeVersion, pwshVersion;
  try {
    const home = path.join(temp, "home"), config = path.join(temp, "docker-config");
    fs.mkdirSync(home, { mode: 0o700 });
    fs.mkdirSync(config, { mode: 0o700 });
    const childEnv = { PATH: pathOnly.PATH, HOME: home, DOCKER_CONFIG: config, LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8", CI: "true", COMPOSE_ANSI: "never", POWERSHELL_TELEMETRY_OPTOUT: "1",
      DOTNET_CLI_HOME: home, XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home };
    // Metadata-only version commands; report only strictly validated version strings.
    composeVersion = versionReceipt("docker compose", run(docker, ["compose", "version", "--short"], temp, childEnv),
      /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/);
    pwshVersion = versionReceipt("pwsh", run(pwsh, ["-Version"], temp, childEnv),
      /^PowerShell \d+\.\d+(?:\.\d+)?(?:[-+][0-9A-Za-z.-]+)?$/);
    console.info("[PR160-CONFIG] tools: compose=" + composeVersion + "; " + pwshVersion);
    const compose = path.join(temp, "docker-compose.yml");
    fs.copyFileSync(path.join(ROOT, "docker-compose.yml"), compose);
    const script = path.join(temp, "Verify-Sprint0.ps1");
    fs.copyFileSync(path.join(ROOT, "scripts/Verify-Sprint0.ps1"), script);
    requireCheck(gitBlob(fs.readFileSync(compose)) === PINS["docker-compose.yml"] &&
      gitBlob(fs.readFileSync(script)) === PINS["scripts/Verify-Sprint0.ps1"], "copy source pin differs");

    const render = (fileEnv, processOverride = {}) => {
      writeDotenv(path.join(temp, ".env"), { POSTGRES_PASSWORD: postgresPassword, ...fileEnv,
        [dotenvMarker]: synthetic("unused-dotenv") });
      return run(docker, argsFor(temp), temp, { ...childEnv, ...processOverride, [processMarker]: synthetic("unused-process") });
    };
    requireRendered(render(required), { ...required, PORT: "3000", NODE_ENV: "production", LOG_LEVEL: "info",
      CORS_ORIGIN: "", SEED_TOKEN: "" });
    const dot = { NODE_ENV: "development", LOG_LEVEL: "warn", CORS_ORIGIN: "https://dotenv.example.invalid",
      SEED_TOKEN: synthetic("dotenv-seed") };
    requireRendered(render({ ...required, ...dot }), { ...required, ...dot });
    const overrides = { NODE_ENV: "production", LOG_LEVEL: "error", CORS_ORIGIN: "https://process.example.invalid",
      SEED_TOKEN: synthetic("process-seed"), SESSION_SECRET: synthetic("process-session"),
      SEED_ADMIN_PASSWORD: synthetic("process-admin") };
    requireRendered(render({ ...required, ...dot }, overrides), overrides);
    const emptyOverrides = { CORS_ORIGIN: "", SEED_TOKEN: "" };
    requireRendered(render({ ...required, ...dot }, emptyOverrides), { ...required, ...dot, ...emptyOverrides });
    requireMissing(render({ SEED_ADMIN_PASSWORD: required.SEED_ADMIN_PASSWORD }), "SESSION_SECRET");
    requireMissing(render({ SESSION_SECRET: required.SESSION_SECRET }), "SEED_ADMIN_PASSWORD");
    requireMissing(render({ ...required, SESSION_SECRET: "" }), "SESSION_SECRET");
    requireMissing(render({ ...required, SEED_ADMIN_PASSWORD: "" }), "SEED_ADMIN_PASSWORD");

    const parsed = run(pwsh, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", AST_CHECK], temp,
      { ...childEnv, PR160_SCRIPT_COPY: script }, 18_000);
    requireCheck(parsed.status === 0 && parsed.stdout.trim() === "PR160_AST_OK", "PowerShell parser/guard proof absent");
  } finally {
    fs.rmSync(temp, { recursive: true, force: false });
  }
  console.info("[PR160-CONFIG] PASS: 8 config renders and AST parser guards; no build/service/DB/Windows runtime proof; merge " + env.GITHUB_SHA);
}

// These are pure validation tests, run everywhere, including outside Actions.
test("PR160 intended context requires an exact first-party PR merge", () => {
  const root = "/synthetic/workspace", head = "a".repeat(40), merge = "b".repeat(40);
  const e = { GITHUB_ACTIONS: "true", CI: "true", RUNNER_ENVIRONMENT: "github-hosted",
    GITHUB_EVENT_NAME: "pull_request", GITHUB_REPOSITORY: REPO, GITHUB_REF: PR_REF,
    GITHUB_HEAD_REF: HEAD_REF, GITHUB_BASE_REF: "main", GITHUB_WORKFLOW: "AI PR Safety & Test Check",
    GITHUB_JOB: "api-server-tests", GITHUB_WORKSPACE: root, GITHUB_SHA: merge };
  const pr = { number: 160, repository: { full_name: REPO }, pull_request: { number: 160,
    head: { sha: head, ref: HEAD_REF, repo: { full_name: REPO } },
    base: { sha: BASE, ref: "main", repo: { full_name: REPO } } } };
  expect(isIntended({})).toBe(false);
  expect(isIntended(e)).toBe(true);
  expect(() => requireContext(e, pr, merge, [BASE, head], root)).not.toThrow();
  expect(() => requireContext({ ...e, GITHUB_JOB: "other" }, pr, merge, [BASE, head], root)).toThrow();
  expect(() => requireContext({ ...e, RUNNER_ENVIRONMENT: "self-hosted" }, pr, merge, [BASE, head], root)).toThrow();
  expect(() => requireContext(e, pr, merge, [head, BASE], root)).toThrow();
  expect(() => requireContext(e, { ...pr, number: 161 }, merge, [BASE, head], root)).toThrow();
});
test("PR160 renderer validation remains bounded to config fields and no unrelated forwarding", () => {
  const expected = { ...required, NODE_ENV: "production" };
  const rendered = { status: 0, stdout: JSON.stringify({ services: {
    api: { environment: expected }, db: { environment: { POSTGRES_PASSWORD: postgresPassword } },
    web: { build: { args: { VITE_DEMO_MODE: false } } },
  } }) };
  expect(argsFor("/synthetic")).toEqual(["compose", "--project-directory", "/synthetic", "-f", "/synthetic/docker-compose.yml", "config", "--format", "json"]);
  expect(() => requireRendered(rendered, expected)).not.toThrow();
  expect(() => requireRendered({ ...rendered, status: 1 }, expected)).toThrow();
  expect(() => requireRendered(rendered, { ...expected, NODE_ENV: "other" })).toThrow();
  const explicitEmpty = { ...expected, CORS_ORIGIN: "", SEED_TOKEN: "" };
  const fixtureRender = apiEnv => ({ status: 0, stdout: JSON.stringify({ services: {
    api: { environment: apiEnv }, db: { environment: { POSTGRES_PASSWORD: postgresPassword } },
    web: { build: { args: { VITE_DEMO_MODE: false } } },
  } }) });
  expect(() => requireRendered(fixtureRender(explicitEmpty), explicitEmpty)).not.toThrow();
  expect(() => requireRendered(fixtureRender({ ...explicitEmpty, SEED_TOKEN: "synthetic-dotenv" }), explicitEmpty)).toThrow();
  expect(() => requireRendered({ status: 0, stdout: JSON.stringify({ services: {
    api: { environment: { ...expected, [dotenvMarker]: "synthetic" } },
    db: { environment: { POSTGRES_PASSWORD: postgresPassword } }, web: { build: { args: { VITE_DEMO_MODE: false } } },
  } }) }, expected)).toThrow();
  expect(() => requireMissing({ status: 1, stderr: "SESSION_SECRET is required" }, "SESSION_SECRET")).not.toThrow();
  expect(() => requireMissing({ status: 0, stderr: "SESSION_SECRET is required" }, "SESSION_SECRET")).toThrow();
});

test("PR160 version receipts are bounded; AST guard contract remains parser-only", () => {
  const composePattern = /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
  expect(versionReceipt("compose", { status: 0, stdout: "v2.30.0\n" }, composePattern)).toBe("v2.30.0");
  expect(() => versionReceipt("compose", { status: 0, stdout: "v2.30.0\nother content" }, composePattern)).toThrow();
  expect(() => versionReceipt("compose", { status: 1, stdout: "v2.30.0" }, composePattern)).toThrow();
  expect(AST_CHECK).toContain("Parser]::ParseFile");
  expect(AST_CHECK).toContain("$loader[0] + 1");
  expect(AST_CHECK).toContain("$assignmentCount -ne 1 -or $guardCount -ne 1");
});

if (isIntended(process.env)) {
  // 8 bounded config render attempts + version metadata and parser process; fail closed.
  // Child timeouts total at most 162 seconds, plus fixed local checks/cleanup.
  test("PR160 exact synthetic Compose config and PowerShell parser acceptance", runConfigAcceptance, 180_000);
} else {
  console.info("[PR160-CONFIG] NOT_RUN: outside intended PR160 GitHub Actions context");
  test.skip("PR160 exact synthetic Compose config and PowerShell parser acceptance", () => {});
}
