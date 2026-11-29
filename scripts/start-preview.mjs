// scripts/start-preview.mjs
// Unified fullstack preview server launcher (Frontend SPA + Backend API)

process.env.PORT = process.env.PORT || "3300";
process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://farakhorasan:farakhorasan_password@172.18.118.241:5432/farakhorasan_db";
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ||
  "preview-session-rotated-2026-b8c73e91";
process.env.NODE_ENV = "development";

console.log("[PREVIEW] Launching unified fullstack server on port:", process.env.PORT);
console.log("[PREVIEW] Database target:", process.env.DATABASE_URL.replace(/:[^:@]+@/, ":****@"));

import("../artifacts/api-server/dist/index.mjs");
