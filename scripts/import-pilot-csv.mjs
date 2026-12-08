// scripts/import-pilot-csv.mjs
// Import pilot CSV data (products / customers / users) into farakhorasan_db.
//   node scripts/import-pilot-csv.mjs --type products|customers|users --file <path>
//   node scripts/import-pilot-csv.mjs --help
//
// Behaviour:
// - UTF-8 BOM, CRLF line endings and quoted fields (commas/newlines inside quotes)
//   are parsed correctly.
// - Persian/Arabic-Indic digits (۱۲۳ / ١٢٣) are normalized to Latin digits.
// - Every row is validated BEFORE any insert; one bad row rejects the whole file
//   with a non-zero exit and zero partial inserts.
// - Duplicate codes/usernames (inside the file or already in the DB) are skipped
//   idempotently (onConflictDoNothing) and reported; the import still exits 0.
// - Empty or header-only files exit non-zero.
// - User passwords are stored bcrypt-hashed (bcryptjs, cost 10).
// DATABASE_URL must be set (no silent fallback).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import {
  db,
  usersTable,
  customersTable,
  productsTable,
} from "@workspace/db";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CANONICAL_ROLES = [
  "مدیر عامل",
  "مدیر فروش",
  "سرپرست فروش",
  "حسابدار / مدیر مالی",
  "انباردار",
  "ویزیتور / نماینده فروش",
  "موزع / راننده",
];

const ROLE_ALIASES = {
  "مدیر سیستم": "مدیر عامل",
  admin: "مدیر عامل",
  "مدیر فروش / نماینده": "مدیر فروش",
  manager: "مدیر فروش",
  سرپرست: "سرپرست فروش",
  حسابدار: "حسابدار / مدیر مالی",
  "نماینده فروش": "ویزیتور / نماینده فروش",
  ویزیتور: "ویزیتور / نماینده فروش",
  موزع: "موزع / راننده",
  راننده: "موزع / راننده",
};

function printHelp() {
  console.log(`Forooshyar Plus — import-pilot-csv.mjs

Usage:
  node scripts/import-pilot-csv.mjs --type products|customers|users --file <path.csv>
  node scripts/import-pilot-csv.mjs --help

Columns:
  products:  code,name,category[,pack,unitsPerPack,price,costPrice,stock,minStock]
  customers: code,name,phone[,address,zone,latitude,longitude,creditLimit,balance]
  users:     username,password,name,role[,phone,assignedZone]

Numbers accept Persian/Arabic digits. Rows are validated before insert;
a single invalid row rejects the whole file (exit non-zero, zero inserts).
Duplicate codes/usernames are skipped idempotently. DATABASE_URL must be set.`);
}

function fail(message) {
  console.error(`[IMPORT] ${message}`);
  process.exit(1);
}

// Minimal RFC-4180 CSV parser: quotes, escaped double-quotes, CRLF, embedded commas.
function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
    } else if (ch === '"') {
      inQuotes = true;
      i += 1;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      i += 1;
    } else if (ch === "\r") {
      if (src[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      i += 1;
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      i += 1;
    } else {
      field += ch;
      i += 1;
    }
  }
  if (inQuotes) throw new Error("Unterminated quoted field in CSV");
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}

const FA_DIGITS = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };
const AR_DIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };

function normalizeDigits(value) {
  return String(value ?? "")
    .trim()
    .replace(/[۰-۹]/g, (d) => FA_DIGITS[d])
    .replace(/[٠-٩]/g, (d) => AR_DIGITS[d])
    .replace(/[٬,]/g, "")
    .trim();
}

function parseNumber(raw, field, rowNo, { min = 0, integer = true } = {}) {
  const text = normalizeDigits(raw);
  if (text === "") return null;
  const num = integer ? Number(text) : Number(text);
  if (!Number.isFinite(num) || (integer && !Number.isInteger(num))) {
    throw new Error(`Row ${rowNo}: ${field}='${raw}' is not a valid number`);
  }
  if (num < min) {
    throw new Error(`Row ${rowNo}: ${field}=${num} must be >= ${min}`);
  }
  return num;
}

function requireText(row, header, field, rowNo) {
  const value = (row[header[field]] ?? "").trim();
  if (!value) throw new Error(`Row ${rowNo}: missing required field '${field}'`);
  return value;
}

function normalizeRole(raw, rowNo) {
  const value = (raw ?? "").trim();
  if (CANONICAL_ROLES.includes(value)) return value;
  if (ROLE_ALIASES[value]) return ROLE_ALIASES[value];
  throw new Error(`Row ${rowNo}: unknown role '${value}'`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(0);
  }
  if (!process.env.DATABASE_URL) {
    fail("DATABASE_URL is not set — refusing to import into an unknown database.");
  }

  const typeIdx = args.indexOf("--type");
  const fileIdx = args.indexOf("--file");
  const type = typeIdx >= 0 ? args[typeIdx + 1] : null;
  const file = fileIdx >= 0 ? args[fileIdx + 1] : null;
  if (!["products", "customers", "users"].includes(type)) {
    fail("--type must be one of: products, customers, users");
  }
  if (!file) fail("--file <path.csv> is required");
  const filePath = path.isAbsolute(file) ? file : path.join(process.cwd(), file);
  if (!fs.existsSync(filePath)) fail(`CSV file not found: ${filePath}`);

  let rows;
  try {
    rows = parseCsv(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    fail(`Cannot parse CSV: ${err.message}`);
  }
  if (rows.length < 2) {
    fail("CSV is empty or header-only — nothing to import.");
  }
  const header = rows[0].map((h) => h.trim());
  const headerIndex = {};
  header.forEach((h, i) => {
    headerIndex[h] = i;
  });
  const dataRows = rows.slice(1);

  // Validate ALL rows first — a single bad row rejects the whole file.
  const values = [];
  const seenCodes = new Set();
  try {
    dataRows.forEach((row, idx) => {
      const rowNo = idx + 2;
      if (type === "products") {
        const code = requireText(row, headerIndex, "code", rowNo);
        const name = requireText(row, headerIndex, "name", rowNo);
        const category = requireText(row, headerIndex, "category", rowNo);
        const price = parseNumber(row[headerIndex.price], "price", rowNo, { min: 0 });
        const stock = parseNumber(row[headerIndex.stock], "stock", rowNo, { min: 0 });
        if (price === null) throw new Error(`Row ${rowNo}: missing required field 'price'`);
        if (stock === null) throw new Error(`Row ${rowNo}: missing required field 'stock'`);
        const costPrice = parseNumber(row[headerIndex.costPrice], "costPrice", rowNo, { min: 0 }) ?? 0;
        const unitsPerPack = parseNumber(row[headerIndex.unitsPerPack], "unitsPerPack", rowNo, { min: 1 }) ?? 1;
        const minStock = parseNumber(row[headerIndex.minStock], "minStock", rowNo, { min: 0 }) ?? 10;
        if (seenCodes.has(code)) return; // in-file duplicate: skip idempotently
        seenCodes.add(code);
        values.push({
          code,
          name,
          category,
          pack: (row[headerIndex.pack] ?? "").trim() || null,
          unitsPerPack,
          price,
          costPrice,
          stock,
          minStock,
        });
      } else if (type === "customers") {
        const code = requireText(row, headerIndex, "code", rowNo);
        const name = requireText(row, headerIndex, "name", rowNo);
        const phone = requireText(row, headerIndex, "phone", rowNo);
        const creditLimit = parseNumber(row[headerIndex.creditLimit], "creditLimit", rowNo, { min: 0 }) ?? 0;
        const balance = parseNumber(row[headerIndex.balance], "balance", rowNo, { min: 0 }) ?? 0;
        if (seenCodes.has(code)) return;
        seenCodes.add(code);
        values.push({
          code,
          name,
          phone,
          address: (row[headerIndex.address] ?? "").trim() || null,
          zone: (row[headerIndex.zone] ?? "").trim() || null,
          latitude: (row[headerIndex.latitude] ?? "").trim() || null,
          longitude: (row[headerIndex.longitude] ?? "").trim() || null,
          creditLimit,
          balance,
        });
      } else {
        const username = requireText(row, headerIndex, "username", rowNo);
        const password = requireText(row, headerIndex, "password", rowNo);
        const name = requireText(row, headerIndex, "name", rowNo);
        const role = normalizeRole(row[headerIndex.role], rowNo);
        if (seenCodes.has(username)) return;
        seenCodes.add(username);
        values.push({
          username,
          password,
          name,
          role,
          phone: (row[headerIndex.phone] ?? "").trim() || null,
          assignedZone: (row[headerIndex.assignedZone] ?? "").trim() || null,
        });
      }
    });
  } catch (err) {
    fail(err.message);
  }
  if (values.length === 0) {
    fail("No valid rows to import (all rows were duplicates or empty).");
  }

  const table = type === "products" ? productsTable : type === "customers" ? customersTable : usersTable;
  let inserted = 0;
  try {
    await db.transaction(async (tx) => {
      for (const value of values) {
        let row = value;
        if (type === "users") {
          row = { ...value, password: await bcrypt.hash(value.password, 10) };
        }
        const [done] = await tx.insert(table).values(row).onConflictDoNothing().returning({ id: table.id });
        if (done) inserted += 1;
      }
    });
  } catch (err) {
    fail(`Import failed, transaction rolled back: ${err.message}`);
  }
  const skipped = values.length - inserted;
  console.log(`[IMPORT] ${type}: ${inserted} inserted, ${skipped} skipped (duplicates) out of ${values.length} rows.`);
  process.exit(0);
}

main().catch((err) => fail(err.message));
