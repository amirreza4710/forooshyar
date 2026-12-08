// scripts/e2e/lib/client.mjs
// Zero-dependency HTTP, JWT, and SSE client for opaque-box E2E tests (Node v24+)

import crypto from "node:crypto";

export class PreconditionError extends Error {
  constructor(message) {
    super(message);
    this.name = "PreconditionError";
  }
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function signHs256Jwt(payload, secret, expiresInSeconds = 3600) {
  if (!secret || secret.length < 16) {
    throw new PreconditionError("SESSION_SECRET must be at least 16 characters to sign an ephemeral JWT.");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: nowSec,
      exp: nowSec + expiresInSeconds,
    }),
  );
  const signingInput = `${header}.${body}`;
  const sig = crypto.createHmac("sha256", secret).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export class ApiClient {
  constructor({ baseUrl, token = null, refreshToken = null, user = null, timeoutMs = 15000 }) {
    this.baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.token = token;
    this.refreshToken = refreshToken;
    this.user = user;
    this.timeoutMs = timeoutMs;
  }

  withToken(token, refreshToken = null, user = null) {
    return new ApiClient({
      baseUrl: this.baseUrl,
      token,
      refreshToken,
      user,
      timeoutMs: this.timeoutMs,
    });
  }

  async request(method, path, { body, headers = {}, timeoutMs, rawText = false, noAuth = false } = {}) {
    const url = path.startsWith("http://") || path.startsWith("https://")
      ? path
      : `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;

    const reqHeaders = {
      Accept: "application/json, text/html, text/event-stream;q=0.9, */*;q=0.8",
      ...headers,
    };

    if (!noAuth && this.token && !reqHeaders.Authorization && !reqHeaders.authorization) {
      reqHeaders.Authorization = `Bearer ${this.token}`;
    }

    let payload;
    if (body !== undefined) {
      if (typeof body === "string" || Buffer.isBuffer(body)) {
        payload = body;
      } else {
        payload = JSON.stringify(body);
        if (!reqHeaders["Content-Type"] && !reqHeaders["content-type"]) {
          reqHeaders["Content-Type"] = "application/json";
        }
      }
    }

    const controller = new AbortController();
    const effectiveTimeout = timeoutMs ?? this.timeoutMs;
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);
    const start = performance.now();

    try {
      const res = await fetch(url, {
        method,
        headers: reqHeaders,
        body: payload,
        signal: controller.signal,
        redirect: "manual",
      });

      const elapsedMs = performance.now() - start;
      const text = await res.text();
      let data = text;
      const contentType = res.headers.get("content-type") || "";
      if (!rawText && (contentType.includes("application/json") || text.trim().startsWith("{") || text.trim().startsWith("["))) {
        try {
          data = text.length > 0 ? JSON.parse(text) : null;
        } catch {
          data = text;
        }
      }

      return {
        status: res.status,
        ok: res.ok,
        headers: res.headers,
        data,
        text,
        elapsedMs,
      };
    } catch (err) {
      const elapsedMs = performance.now() - start;
      const msg = err?.name === "AbortError"
        ? `Request timed out after ${effectiveTimeout}ms: ${method} ${url}`
        : `Network error on ${method} ${url}: ${err?.message || String(err)}`;
      const wrapped = new Error(msg);
      wrapped.cause = err;
      wrapped.elapsedMs = elapsedMs;
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }
  }

  get(path, opts) {
    return this.request("GET", path, opts);
  }

  post(path, body, opts = {}) {
    return this.request("POST", path, { ...opts, body });
  }

  patch(path, body, opts = {}) {
    return this.request("PATCH", path, { ...opts, body });
  }

  put(path, body, opts = {}) {
    return this.request("PUT", path, { ...opts, body });
  }

  delete(path, opts) {
    return this.request("DELETE", path, opts);
  }

  async refresh(overrideRefreshToken) {
    const tokenToUse = overrideRefreshToken ?? this.refreshToken;
    const res = await this.post("/api/auth/refresh", { refreshToken: tokenToUse }, { noAuth: true });
    if (res.ok && res.data?.token) {
      this.token = res.data.token;
      this.refreshToken = res.data.refreshToken ?? this.refreshToken;
      this.user = res.data.user ?? this.user;
    }
    return res;
  }

  async logout(refreshToken) {
    return this.post("/api/auth/logout", refreshToken ? { refreshToken } : {});
  }

  async changePassword(currentPassword, newPassword) {
    return this.post("/api/auth/change-password", { currentPassword, newPassword });
  }

  async openSseStream(path = "/api/notifications/stream", { maxEvents = 3, timeoutMs = 4000, noAuth = false } = {}) {
    const url = `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = { Accept: "text/event-stream" };
    if (!noAuth && this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const events = [];
    let status = 0;
    let resHeaders = null;
    try {
      const res = await fetch(url, { method: "GET", headers, signal: controller.signal });
      status = res.status;
      resHeaders = res.headers;
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        return { status, ok: res.ok, headers: resHeaders, events, rawText: text };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (events.length < maxEvents) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          if (!frame.trim() || frame.startsWith(":")) continue;
          const evt = { event: "message", data: "" };
          for (const line of frame.split(/\r?\n/)) {
            if (line.startsWith("event:")) evt.event = line.slice(6).trim();
            else if (line.startsWith("data:")) evt.data += line.slice(5).trim();
          }
          try {
            evt.parsed = JSON.parse(evt.data);
          } catch {
            evt.parsed = evt.data;
          }
          events.push(evt);
          if (events.length >= maxEvents) break;
        }
      }
      controller.abort();
      return { status, ok: true, headers: resHeaders, events };
    } catch (err) {
      if (err?.name === "AbortError" && status >= 200 && status < 300) {
        return { status, ok: true, headers: resHeaders, events };
      }
      return { status, ok: false, headers: resHeaders, events, error: err?.message || String(err) };
    } finally {
      clearTimeout(timer);
    }
  }

  static async login(baseUrl, username, password, opts = {}) {
    const anon = new ApiClient({ baseUrl, ...opts });
    const res = await anon.post("/api/auth/login", { username, password }, { noAuth: true });
    if (res.ok && res.data?.token) {
      return {
        res,
        client: new ApiClient({
          baseUrl,
          token: res.data.token,
          refreshToken: res.data.refreshToken ?? null,
          user: res.data.user ?? null,
          ...opts,
        }),
      };
    }
    return { res, client: null };
  }
}

export async function bootstrapCeoClient(baseUrl) {
  const attempts = [];
  const envUser = process.env.E2E_ADMIN_USERNAME || process.env.SEED_ADMIN_USERNAME;
  const envPass = process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD;

  if (envUser && envPass) {
    const { res, client } = await ApiClient.login(baseUrl, envUser, envPass);
    if (client) {
      return { client, method: "env-credentials" };
    }
    attempts.push(`env login (${envUser}) -> HTTP ${res.status}`);
  }

  // Try /api/dev/seed-admin if exposed in dev/preview mode. The route requires
  // the x-seed-token header matching the server's SEED_TOKEN env value.
  const anon = new ApiClient({ baseUrl });
  const seedToken = process.env.E2E_SEED_TOKEN || process.env.SEED_TOKEN;
  const seedRes = await anon
    .post(
      "/api/dev/seed-admin",
      {},
      { noAuth: true, headers: seedToken ? { "x-seed-token": seedToken } : {} },
    )
    .catch((e) => ({ ok: false, status: 0, data: e.message }));
  if (seedRes.ok && seedRes.data) {
    if (seedRes.data.token) {
      const client = anon.withToken(seedRes.data.token, seedRes.data.refreshToken ?? null, seedRes.data.user ?? null);
      const me = await client.get("/api/auth/me");
      if (me.ok) return { client, method: "dev-seed-admin-token" };
    }
    const seedUser = seedRes.data.username || envUser || "admin";
    const seedPass = seedRes.data.password || envPass;
    if (seedUser && seedPass) {
      const { res, client } = await ApiClient.login(baseUrl, seedUser, seedPass);
      if (client) return { client, method: "dev-seed-admin-login" };
      attempts.push(`dev/seed-admin login (${seedUser}) -> HTTP ${res.status}`);
    }
  } else {
    attempts.push(`POST /api/dev/seed-admin -> HTTP ${seedRes.status}`);
  }

  // Fallback: sign ephemeral CEO JWT if SESSION_SECRET / E2E_SESSION_SECRET is available
  const secret = process.env.E2E_SESSION_SECRET || process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) {
    const token = signHs256Jwt(
      {
        id: 1,
        username: envUser || "e2e_ceo",
        name: "مدیر عامل E2E",
        role: "مدیر عامل",
      },
      secret,
      7200,
    );
    const client = anon.withToken(token, null, { id: 1, username: envUser || "e2e_ceo", role: "مدیر عامل" });
    const me = await client.get("/api/auth/me");
    if (me.ok) {
      return { client: client.withToken(token, null, me.data), method: "ephemeral-jwt" };
    }
    attempts.push(`ephemeral JWT GET /api/auth/me -> HTTP ${me.status}`);
  } else {
    attempts.push("no E2E_SESSION_SECRET/SESSION_SECRET (>=16 chars) provided for ephemeral CEO JWT");
  }

  throw new PreconditionError(
    `Cannot obtain Level-1 CEO authentication against ${baseUrl}. Attempts: ${attempts.join("; ")}. ` +
      "Set E2E_ADMIN_USERNAME & E2E_ADMIN_PASSWORD (or SEED_ADMIN_USERNAME & SEED_ADMIN_PASSWORD, or E2E_SESSION_SECRET / SESSION_SECRET).",
  );
}
