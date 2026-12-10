import express, { type Express, type ErrorRequestHandler } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "node:path";
import fs from "node:fs";
import router from "./routes";
import { requestId } from "./middleware/request-id";
import { logger } from "./lib/logger";
import { db, errorEventsTable } from "@workspace/db";

const app: Express = express();

// The API runs behind the web container's nginx, which forwards X-Real-IP and
// X-Forwarded-For. Without trusting that single hop, req.ip is nginx's container
// address: the login limiter would share one bucket for every user and audit logs
// would record the proxy instead of the caller.
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Security headers
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(requestId);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

let allowedOrigins: (string | RegExp)[] = process.env["CORS_ORIGIN"]
  ? process.env["CORS_ORIGIN"].split(',').map((o) => o.trim())
  : [];

if (process.env["NODE_ENV"] !== "production" && allowedOrigins.length === 0) {
  allowedOrigins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost",
    "http://127.0.0.1",
    /\.runkiri\.cloud$/,
  ];
}

app.use(cors({
  origin: process.env["NODE_ENV"] === "production" && allowedOrigins.length === 0 ? false : allowedOrigins,
  credentials: true
}));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use("/api", router);

// 404 for unmatched routes under /api
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Serve frontend static assets for unified fullstack preview / cloud share
const staticDir =
  process.env["SERVE_STATIC_PATH"] ||
  path.resolve(import.meta.dirname, "../../nadraan/dist/public");

if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir));
  app.use((req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    res.sendFile(path.join(staticDir, "index.html"));
  });
}

// Global error handler — must be last, must have 4 args for Express to recognize it
const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const status =
    typeof (err as { status?: unknown })?.status === "number"
      ? (err as { status: number }).status
      : 500;

  if (status < 500) {
    req.log?.warn({ err: { message: (err as Error)?.message || "Client error", status } }, "Client error");
  } else {
    req.log?.error({ err }, "Unhandled error");
    // ثبت خطای 5xx در error_events برای پنل DEVELOPER. درج هرگز نباید
    // پاسخ را بشکند یا به تعویق بیندازد: fire-and-forget + try/catch.
    try {
      void (async () => {
        try {
          await db.insert(errorEventsTable).values({
            method: req.method ?? null,
            path: req.path ?? req.url?.split("?")[0] ?? null,
            status,
            message: (err as Error)?.message?.slice(0, 1000) ?? null,
            requestId: (req as { id?: string }).id ?? null,
            userId: (req as { user?: { id?: number } }).user?.id ?? null,
            ipAddress: req.ip ?? null,
          });
        } catch {
          // ثبت خطا نباید درخواست را بشکند.
        }
      })();
    } catch {
      // ثبت خطا نباید درخواست را بشکند.
    }
  }

  res.status(status).json({
    error: status === 500 ? "Internal server error" : (err as Error)?.message || "Error",
  });
};
app.use(errorHandler);

export default app;
