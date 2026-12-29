// Deterministic synthetic row oracle for the future PR158 CI acceptance runner.
// Data only. No database, subprocess, environment access, network, or seed logic.
export const MANAGED_TABLES = Object.freeze([
  "organizations", "users", "user_organizations", "invoice_sequences",
  "settings", "customers", "products", "refresh_tokens", "visits", "orders",
  "targets", "collections", "deliveries", "audit_logs", "error_events",
]);
export const SERIAL_TABLES = Object.freeze(MANAGED_TABLES.filter(x => x !== "invoice_sequences"));
const TS = "2026-01-15T10:00:00.000Z";
const TS_END = "2026-02-15T10:00:00.000Z";
const TEST_TAGS = new Set(["baseline", "snapshot"]);
function emptyRows() { return Object.fromEntries(MANAGED_TABLES.map(t => [t, []])); }
function addOrg(rows, i, tag) {
  const org = i, user = i + 10, customer = i + 20, product = i + 30,
    visit = i + 40, order = i + 50, membership = i + 60, token = i + 70,
    target = i + 80, collection = i + 90, delivery = i + 100,
    audit = i + 110, error = i + 120;
  const label = "synthetic-" + tag + "-" + i;
  const snapshot = tag === "snapshot";
  const total = snapshot ? 120000 : 100000;
  const payment = snapshot ? 30000 : 20000;
  const customerName = label + "-customer";
  const repName = label + "-rep";
  const productName = label + "-product";
  const orderCode = label + "-order";
  rows.organizations.push({
    id: org, name: label + "-org", logoUrl: null, address: null, phone: null,
    economicId: null, footerText: null, signatureText: null, invoicePrefix: "SYN",
    invoiceNote: label, vatRate: 0, isDemo: false, createdAt: TS,
  });
  rows.users.push({
    id: user, username: label + "-user", password: "synthetic-unused-noncredential",
    name: repName, phone: null, role: "نماینده فروش", assignedZone: null,
    organizationId: org, createdAt: TS, deletedAt: null,
  });
  rows.user_organizations.push({
    id: membership, userId: user, organizationId: org, role: "rep",
    approvedBy: null, approvedAt: snapshot ? TS : null, createdAt: TS,
  });
  rows.invoice_sequences.push({ organizationId: org, lastNumber: snapshot ? 31 + i : 11 + i, updatedAt: TS });
  rows.customers.push({
    id: customer, organizationId: org, code: label + "-customer-code", name: customerName,
    phone: "00000000000", address: null, zone: null, latitude: null, longitude: null,
    creditLimit: 1000000, balance: total - payment, createdAt: TS, deletedAt: null,
  });
  rows.products.push({
    id: product, organizationId: org, code: label + "-product-code", name: productName,
    category: "synthetic", pack: null, unitsPerPack: 1, price: total,
    costPrice: 1000, stock: snapshot ? 77 : 91, minStock: 10,
    image: null, createdAt: TS, deletedAt: null,
  });
  rows.refresh_tokens.push({
    id: token, userId: user, tokenHash: label + "-noncredential", organizationId: org,
    expiresAt: TS_END, revokedAt: TS, createdAt: TS,
  });
  rows.visits.push({
    id: visit, organizationId: org, code: label + "-visit", customerId: customer,
    customerName, userId: user, repName, checkIn: TS, checkOut: null,
    latitude: null, longitude: null, status: "IN_PROGRESS", result: null, notes: label,
    orderId: null, createdAt: TS, deletedAt: null,
  });
  rows.orders.push({
    id: order, organizationId: org, code: orderCode, customerId: customer,
    customerName, userId: user, repName, visitId: visit,
    subtotal: total, discount: 0, vatRate: 0, vatAmount: 0, total,
    paymentMethod: "CREDIT", status: "در انتظار", notes: label,
    items: [{ productId: product, productName, quantity: 1, unitPrice: total, total }],
    createdAt: TS, deletedAt: null,
  });
  rows.targets.push({
    id: target, organizationId: org, code: label + "-target", userId: user, repName,
    title: label + "-target", targetType: "AMOUNT", targetAmount: snapshot ? 400000 : 300000,
    targetQuantity: 0, achievedAmount: 0, achievedQuantity: 0,
    startDate: TS, endDate: TS_END, status: "IN_PROGRESS", notes: label,
    createdAt: TS, deletedAt: null,
  });
  rows.collections.push({
    id: collection, organizationId: org, code: label + "-collection", customerId: customer,
    customerName, orderId: order, userId: user, collectorName: repName,
    method: "CASH", amount: payment, chequeNumber: null, sayyadCode: null, dueDate: null,
    status: "CLEARED", notes: label, createdAt: TS, deletedAt: null,
  });
  rows.deliveries.push({
    id: delivery, organizationId: org, code: label + "-delivery", orderId: order,
    orderCode, customerId: customer, customerName, driverId: user, driverName: repName,
    status: "ASSIGNED", returnedItems: [], returnedAmount: 0, signatureNote: label,
    deliveredAt: null, createdAt: TS, deletedAt: null,
  });
  rows.audit_logs.push({
    id: audit, userId: user, actorName: repName, action: "SYNTHETIC",
    entity: "customer", entityId: String(customer), details: label,
    ipAddress: null, organizationId: org, createdAt: TS,
  });
  rows.error_events.push({
    id: error, method: "GET", path: "/synthetic", status: 500, message: label,
    requestId: label, userId: user, ipAddress: null, createdAt: TS,
  });
}
export function makeSyntheticRows(tag) {
  if (!TEST_TAGS.has(tag)) throw new Error("Only fixed synthetic baseline/snapshot tags are supported");
  const rows = emptyRows();
  addOrg(rows, 1, tag);
  addOrg(rows, 2, tag);
  rows.settings.push({
    id: 1, businessName: "synthetic-" + tag + "-settings", phone: "00000000000",
    address: "synthetic", currency: "تومان", productCodePrefix: "SYN-P-",
    customerCodePrefix: "SYN-C-", orderCodePrefix: "SYN-O-", updatedAt: TS,
  });
  return rows;
}
