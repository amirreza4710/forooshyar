# Forooshyar Plus API reference

**Contract:** OpenAPI 3.1.0
**Title:** Api
**Version:** 0.1.0
**Source:** `lib/api-spec/openapi.yaml` in the Forooshyar repository
**Base URL:** `/api` (the public pilot is environment-dependent; do not hard-code a host)

This reference is generated from the canonical OpenAPI contract. Use the contract and generated clients as the final source when this document and runtime behavior differ.

## Request conventions

- Send JSON for JSON request bodies and preserve integer rial values for money fields.
- Authenticate with the application session/JWT flow. The OpenAPI file does not declare a global `securitySchemes` block, but protected routes enforce authentication and often active organization membership server-side.
- Never select a tenant by trusting `organizationId` from a body or query string. The server derives organization scope from the authenticated session.
- Expect structured `ErrorResponse` payloads for validation, authentication, authorization, not-found, conflict, and infrastructure failures.
- Treat `401` as unauthenticated/expired session, `403` as authenticated but unauthorized, `404` as missing/inaccessible resource, and `409` as a state or concurrency conflict.
- Use generated React Query hooks under `lib/api-client-react` for the frontend. Do not handwrite fetch wrappers or edit generated files.

## Endpoint index

| Method | Path | Operation | Tag |
|---|---|---|---|
| `GET` | `/healthz` | `healthCheck` | health |
| `GET` | `/readyz` | `readinessCheck` | health |
| `POST` | `/auth/login` | `login` | auth |
| `POST` | `/auth/refresh` | `refresh` | auth |
| `POST` | `/auth/logout` | `logout` | auth |
| `GET` | `/auth/me` | `getMe` | auth |
| `POST` | `/auth/change-password` | `changePassword` | auth |
| `GET` | `/auth/my-orgs` | `listMyOrganizations` | auth |
| `POST` | `/auth/switch-org` | `switchOrganization` | auth |
| `POST` | `/organizations` | `createOrganization` | organizations |
| `GET` | `/organizations/active` | `getActiveOrganization` | organizations |
| `PATCH` | `/organizations/{id}/branding` | `updateOrganizationBranding` | organizations |
| `GET` | `/organizations/{id}/members` | `listOrganizationMembers` | organizations |
| `POST` | `/organizations/{id}/members` | `addOrganizationMember` | organizations |
| `GET` | `/users` | `listUsers` | users |
| `POST` | `/users` | `createUser` | users |
| `PATCH` | `/users/{id}` | `updateUser` | users |
| `DELETE` | `/users/{id}` | `deleteUser` | users |
| `GET` | `/customers` | `listCustomers` | customers |
| `POST` | `/customers` | `createCustomer` | customers |
| `PATCH` | `/customers/{id}` | `updateCustomer` | customers |
| `DELETE` | `/customers/{id}` | `deleteCustomer` | customers |
| `GET` | `/products` | `listProducts` | products |
| `POST` | `/products` | `createProduct` | products |
| `PATCH` | `/products/{id}` | `updateProduct` | products |
| `DELETE` | `/products/{id}` | `deleteProduct` | products |
| `GET` | `/orders` | `listOrders` | orders |
| `POST` | `/orders` | `createOrder` | orders |
| `GET` | `/orders/{id}` | `getOrder` | orders |
| `PATCH` | `/orders/{id}` | `updateOrder` | orders |
| `GET` | `/orders/{id}/invoice` | `getOrderInvoice` | orders |
| `GET` | `/visits` | `listVisits` | visits |
| `POST` | `/visits` | `createVisit` | visits |
| `GET` | `/visits/stats/summary` | `getVisitsSummary` | visits |
| `GET` | `/visits/{id}` | `getVisit` | visits |
| `PATCH` | `/visits/{id}` | `updateVisit` | visits |
| `GET` | `/targets` | `listTargets` | targets |
| `POST` | `/targets` | `createTarget` | targets |
| `GET` | `/targets/stats/summary` | `getTargetsSummary` | targets |
| `GET` | `/targets/{id}` | `getTarget` | targets |
| `PATCH` | `/targets/{id}` | `updateTarget` | targets |
| `GET` | `/collections` | `listCollections` | collections |
| `POST` | `/collections` | `createCollection` | collections |
| `GET` | `/collections/stats/summary` | `getCollectionsSummary` | collections |
| `PATCH` | `/collections/{id}` | `updateCollection` | collections |
| `DELETE` | `/collections/{id}` | `deleteCollection` | collections |
| `GET` | `/deliveries` | `listDeliveries` | deliveries |
| `POST` | `/deliveries` | `assignDelivery` | deliveries |
| `GET` | `/deliveries/loading-sheet` | `getLoadingSheet` | deliveries |
| `PATCH` | `/deliveries/{id}` | `completeDelivery` | deliveries |
| `GET` | `/commissions/summary` | `getCommissionsSummary` | commissions |
| `GET` | `/alerts/summary` | `getAlertsSummary` | alerts |
| `GET` | `/dashboard/summary` | `getDashboardSummary` | dashboard |
| `GET` | `/dashboard/sales-chart` | `getSalesChart` | dashboard |
| `GET` | `/dashboard/morning-briefing` | `getMorningBriefing` | dashboard |
| `GET` | `/settings` | `getSettings` | settings |
| `PUT` | `/settings` | `updateSettings` | settings |
| `GET` | `/audit-logs` | `listAuditLogs` | audit |
| `GET` | `/dev-admin/version` | `getDevAdminVersion` | dev-admin |
| `GET` | `/dev-admin/overview` | `getDevAdminOverview` | dev-admin |
| `GET` | `/dev-admin/organizations` | `listDevAdminOrganizations` | dev-admin |
| `GET` | `/dev-admin/users` | `listDevAdminUsers` | dev-admin |
| `GET` | `/dev-admin/audit-logs` | `listDevAdminAuditLogs` | dev-admin |
| `GET` | `/dev-admin/errors` | `listDevAdminErrors` | dev-admin |
| `GET` | `/hydra/health` | `getHydraHealth` | hydra |
| `POST` | `/hydra/intents` | `postHydraIntent` | hydra |
| `GET` | `/hydra/receipts` | `getHydraReceipts` | hydra |
| `GET` | `/hydra/intents/{intentId}/receipt` | `getHydraIntentReceipt` | hydra |
| `POST` | `/hydra/intents/{intentId}/escalate` | `escalateHydraIntent` | hydra |
| `GET` | `/reports/sales` | `getSalesReport` | reports |
| `GET` | `/reports/visits` | `getVisitsReport` | reports |
| `GET` | `/reports/performance` | `getPerformanceReport` | reports |
| `POST` | `/sync/batch` | `syncBatch` | sync |
| `POST` | `/automation/run` | `runAutomation` | automation |
| `GET` | `/automation/logs` | `listAutomationLogs` | automation |

## alerts endpoints

### `GET /alerts/summary`

**Summary:** Get executive morning operational alerts from recorded database facts

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Operational morning alerts | `AlertsSummary` |


## audit endpoints

### `GET /audit-logs`

**Summary:** List audit logs of sensitive operations

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `limit` | `query` | no | `integer` | — |
| `offset` | `query` | no | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of audit logs | array of `AuditLog` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (Admin role required) | `ErrorResponse` |


## auth endpoints

### `POST /auth/login`

**Summary:** Login

**Request body**

Content type: `application/json`

- `application/json`: `LoginInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Login successful | `AuthResponse` |
| `401` | Invalid credentials | `ErrorResponse` |

### `POST /auth/refresh`

**Summary:** Refresh access token

**Request body**

Content type: `application/json`

- `application/json`: `RefreshInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Token refreshed | `RefreshResponse` |
| `401` | Invalid or expired refresh token | `ErrorResponse` |

### `POST /auth/logout`

**Summary:** Logout

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Logged out | — |
| `401` | Unauthorized | — |

### `GET /auth/me`

**Summary:** Get current user

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Current user | `User` |
| `401` | Unauthorized | — |

### `POST /auth/change-password`

**Summary:** Change password for current user

**Request body**

Content type: `application/json`

- `application/json`: `ChangePasswordInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Password changed successfully | `SuccessResponse` |
| `400` | Invalid request or weak password | `ErrorResponse` |
| `401` | Current password incorrect or unauthorized | `ErrorResponse` |

### `GET /auth/my-orgs`

**Summary:** List the current user's approved organizations

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Approved organizations with the active one flagged | array of `UserOrganization` |
| `401` | Unauthorized | — |

### `POST /auth/switch-org`

**Summary:** Switch the active organization (re-issues the JWT with the new orgId)

**Request body**

Content type: `application/json`

- `application/json`: `SwitchOrgInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Switched — new token carries the new organization | `SwitchOrgResponse` |
| `400` | Invalid input | `ErrorResponse` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | No approved membership in that organization | `ErrorResponse` |


## automation endpoints

### `POST /automation/run`

**Summary:** Execute logged non-mutating automation workflows (AUT-F01..F03)

**Request body**

Content type: `application/json`

- `application/json`: `RunAutomationInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Automation workflow execution result | `AutomationRunResult` |
| `400` | Invalid parameters | `ErrorResponse` |
| `403` | Forbidden | `ErrorResponse` |

### `GET /automation/logs`

**Summary:** List automation execution audit logs

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `limit` | `query` | no | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of automation audit logs | array of `AuditLog` |
| `403` | Forbidden | `ErrorResponse` |


## collections endpoints

### `GET /collections`

**Summary:** List customer payments and Sayyad cheques

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `customerId` | `query` | no | `integer` | — |
| `status` | `query` | no | `string` | — |
| `method` | `query` | no | `string` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of collections | array of `Collection` |

### `POST /collections`

**Summary:** Record cash, card, or Sayyad cheque collection

**Request body**

Content type: `application/json`

- `application/json`: `CollectionInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Recorded collection | `Collection` |

### `GET /collections/stats/summary`

**Summary:** Get cash and cheques collection summary

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Collections summary | `CollectionsSummary` |

### `PATCH /collections/{id}`

**Summary:** Update collection or cheque status

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `CollectionUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated collection | `Collection` |

### `DELETE /collections/{id}`

**Summary:** Soft-delete a collection record

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `204` | Deleted | — |


## commissions endpoints

### `GET /commissions/summary`

**Summary:** Get traceable rep sales and collection-based commission metrics

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Commission breakdown per rep | array of `RepCommissionSummary` |


## customers endpoints

### `GET /customers`

**Summary:** List all customers

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of customers | array of `Customer` |

### `POST /customers`

**Summary:** Create new customer

**Request body**

Content type: `application/json`

- `application/json`: `CustomerInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Created | `Customer` |

### `PATCH /customers/{id}`

**Summary:** Update customer

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `CustomerUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated customer | `Customer` |

### `DELETE /customers/{id}`

**Summary:** Delete customer

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `204` | Deleted | — |


## dashboard endpoints

### `GET /dashboard/summary`

**Summary:** Get dashboard KPIs and summary data

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Dashboard summary | `DashboardSummary` |

### `GET /dashboard/sales-chart`

**Summary:** Get weekly sales chart data

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Chart data | array of `SalesChartPoint` |

### `GET /dashboard/morning-briefing`

**Summary:** Get morning briefing analytics (overdue collections, targets pacing, visit compliance)

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Morning briefing analytics | `MorningBriefing` |


## deliveries endpoints

### `GET /deliveries`

**Summary:** List delivery dispatches

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `driverId` | `query` | no | `integer` | — |
| `status` | `query` | no | `string` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of deliveries | array of `Delivery` |

### `POST /deliveries`

**Summary:** Assign an approved order to a delivery driver

**Request body**

Content type: `application/json`

- `application/json`: `DeliveryAssignInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Assigned delivery | `Delivery` |

### `GET /deliveries/loading-sheet`

**Summary:** Get aggregated product quantities to load onto delivery trucks

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `driverId` | `query` | no | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Loading sheet items | array of `LoadingSheetItem` |

### `PATCH /deliveries/{id}`

**Summary:** Update delivery status or record partial returns

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `DeliveryUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated delivery | `Delivery` |


## dev-admin endpoints

### `GET /dev-admin/version`

**Summary:** Developer panel version info (GIT_SHA / BUILD_TIME, or "نامشخص")

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Version info | `DevAdminVersion` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (developer allowlist only) | `ErrorResponse` |

### `GET /dev-admin/overview`

**Summary:** Developer panel overview (DB health, uptime, counts)

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Overview | `DevAdminOverview` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (developer allowlist only) | `ErrorResponse` |

### `GET /dev-admin/organizations`

**Summary:** Global organization list with per-org counts (developer only)

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of organizations | array of `DevAdminOrganization` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (developer allowlist only) | `ErrorResponse` |

### `GET /dev-admin/users`

**Summary:** Global user list (developer only, read-only; password never returned)

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of users | array of `DevAdminUser` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (developer allowlist only) | `ErrorResponse` |

### `GET /dev-admin/audit-logs`

**Summary:** Global audit log (developer only, newest first)

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `limit` | `query` | no | `integer` | — |
| `offset` | `query` | no | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of audit logs | array of `AuditLog` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (developer allowlist only) | `ErrorResponse` |

### `GET /dev-admin/errors`

**Summary:** Error events (5xx captures, developer only, newest first)

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `limit` | `query` | no | `integer` | — |
| `offset` | `query` | no | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of error events | array of `DevAdminErrorEvent` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (developer allowlist only) | `ErrorResponse` |


## health endpoints

### `GET /healthz`

**Summary:** Health check

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Healthy | `HealthStatus` |

### `GET /readyz`

**Summary:** Readiness check (checks database connectivity)

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Ready | `HealthStatus` |
| `503` | Service Unavailable | `HealthStatus` |


## hydra endpoints

### `GET /hydra/health`

**Summary:** Check Hydra ACP protocol status and active senate configuration

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Hydra health and capabilities | `HydraHealthResponse` |

### `POST /hydra/intents`

**Summary:** Dispatch an intent to the 2-round bounded Hydra Senate engine

**Request body**

Content type: `application/json`

- `application/json`: `HydraIntentInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Senate debate result and execution receipt | `HydraSenateResultResponse` |
| `400` | Invalid intent payload | `ErrorResponse` |

### `GET /hydra/receipts`

**Summary:** Get recent execution receipts from the Hydra Senate engine

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of recent senate results | array of `HydraSenateResultResponse` |

### `GET /hydra/intents/{intentId}/receipt`

**Summary:** Get execution receipt for a specific intent

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `intentId` | `path` | yes | `string` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Senate result for the intent | `HydraSenateResultResponse` |
| `404` | Receipt not found | `ErrorResponse` |

### `POST /hydra/intents/{intentId}/escalate`

**Summary:** Record presidential human decision on an escalated intent

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `intentId` | `path` | yes | `string` | — |

**Request body**

Content type: `application/json`

- `application/json`: `HydraEscalationInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated execution receipt | `HydraExecutionReceiptItem` |


## orders endpoints

### `GET /orders`

**Summary:** List all orders

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of orders | array of `Order` |

### `POST /orders`

**Summary:** Submit a new order/invoice

**Request body**

Content type: `application/json`

- `application/json`: `OrderInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Created order | `Order` |

### `GET /orders/{id}`

**Summary:** Get order detail

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Order detail | `Order` |

### `PATCH /orders/{id}`

**Summary:** Update order status

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `OrderUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated order | `Order` |

### `GET /orders/{id}/invoice`

**Summary:** Get the printable invoice for an order (order + active org branding)

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Invoice print data | `InvoicePrint` |
| `401` | Unauthorized | — |
| `403` | A sales rep may only view their own orders | — |
| `404` | Order not found | — |


## organizations endpoints

### `POST /organizations`

**Summary:** Create an organization (creator becomes its approved manager)

**Request body**

Content type: `application/json`

- `application/json`: `CreateOrganizationInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Organization created | `Organization` |
| `400` | Invalid input | `ErrorResponse` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Base-plan limit reached (max 2 organizations per user) | `ErrorResponse` |

### `GET /organizations/active`

**Summary:** Get the active organization's branding plus the caller's membership role

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Active organization with branding and caller role | `ActiveOrganization` |
| `401` | Unauthorized | — |
| `403` | No active organization or no approved membership | — |
| `404` | Organization not found | — |

### `PATCH /organizations/{id}/branding`

**Summary:** Update the active organization's letterhead/branding (org managers only)

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `UpdateBrandingInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated organization | `Organization` |
| `400` | Invalid input (e.g. invoice prefix or logo URL) | `ErrorResponse` |
| `401` | Unauthorized | — |
| `403` | Only managers of the active organization may edit branding | — |
| `404` | Organization not found | — |

### `GET /organizations/{id}/members`

**Summary:** List approved members of an organization (org managers only)

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Members | array of `OrganizationMember` |
| `401` | Unauthorized | — |
| `403` | Only managers of this organization may list members | — |

### `POST /organizations/{id}/members`

**Summary:** Add (and approve) a member to an organization (org managers only)

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `AddMemberInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Member added and approved | `OrganizationMember` |
| `400` | Invalid input | `ErrorResponse` |
| `401` | Unauthorized | — |
| `403` | Only managers of this organization, or base-plan limit reached | `ErrorResponse` |
| `404` | User or organization not found | `ErrorResponse` |
| `409` | User is already a member | `ErrorResponse` |


## products endpoints

### `GET /products`

**Summary:** List all products

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of products | array of `Product` |

### `POST /products`

**Summary:** Create new product

**Request body**

Content type: `application/json`

- `application/json`: `ProductInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Created | `Product` |

### `PATCH /products/{id}`

**Summary:** Update product price/stock

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `ProductUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated product | `Product` |

### `DELETE /products/{id}`

**Summary:** Delete product

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `204` | Deleted | — |


## reports endpoints

### `GET /reports/sales`

**Summary:** Get comprehensive sales analytics report

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `from` | `query` | no | `string` | — |
| `to` | `query` | no | `string` | — |
| `zone` | `query` | no | `string` | — |
| `customerId` | `query` | no | `integer` | — |
| `repId` | `query` | no | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Sales report data | `SalesReportResponse` |

### `GET /reports/visits`

**Summary:** Get field visit metrics and conversion rates report

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `from` | `query` | no | `string` | — |
| `to` | `query` | no | `string` | — |
| `repId` | `query` | no | `integer` | — |
| `status` | `query` | no | `string` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Visits report data | `VisitsReportResponse` |

### `GET /reports/performance`

**Summary:** Get sales reps leaderboard and targets performance report

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `from` | `query` | no | `string` | — |
| `to` | `query` | no | `string` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Performance report data | `PerformanceReportResponse` |


## settings endpoints

### `GET /settings`

**Summary:** Get system and business settings

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | System settings | `Settings` |
| `401` | Unauthorized | `ErrorResponse` |

### `PUT /settings`

**Summary:** Update system and business settings

**Request body**

Content type: `application/json`

- `application/json`: `SettingsUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Settings updated | `Settings` |
| `400` | Invalid input | `ErrorResponse` |
| `401` | Unauthorized | `ErrorResponse` |
| `403` | Forbidden (Admin role required) | `ErrorResponse` |


## sync endpoints

### `POST /sync/batch`

**Summary:** Offline batch synchronization for visits and orders

**Request body**

Content type: `application/json`

- `application/json`: `SyncBatchInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Batch sync results. Per-order failures (stock shortage, credit-limit exceedance, bounced cheque) are reported in conflicts[] with actionTaken FLAGGED_FOR_MANAGER_REVIEW or IGNORED and do not fail the batch; only malformed batch data returns 400. | `SyncBatchResult` |
| `400` | Invalid batch data | `ErrorResponse` |
| `401` | Unauthorized | `ErrorResponse` |


## targets endpoints

### `GET /targets`

**Summary:** List visitor sales targets

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `userId` | `query` | no | `integer` | — |
| `status` | `query` | no | `string` | — |
| `targetType` | `query` | no | `string` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of targets | array of `Target` |

### `POST /targets`

**Summary:** Create a sales target for a sales representative

**Request body**

Content type: `application/json`

- `application/json`: `TargetInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Created target | `Target` |

### `GET /targets/stats/summary`

**Summary:** Get overall targets performance and achievement summary

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Targets summary | `TargetsSummary` |

### `GET /targets/{id}`

**Summary:** Get target detail with computed achievement metrics

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Target detail | `Target` |

### `PATCH /targets/{id}`

**Summary:** Update a sales target

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `TargetUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated target | `Target` |


## users endpoints

### `GET /users`

**Summary:** List all sales reps

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of users | array of `User` |

### `POST /users`

**Summary:** Create a new user/sales rep

**Request body**

Content type: `application/json`

- `application/json`: `UserInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Created | `User` |

### `PATCH /users/{id}`

**Summary:** Update user

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `UserUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated user | `User` |

### `DELETE /users/{id}`

**Summary:** Delete user

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `204` | Deleted | — |


## visits endpoints

### `GET /visits`

**Summary:** List field visits

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `customerId` | `query` | no | `integer` | — |
| `userId` | `query` | no | `integer` | — |
| `status` | `query` | no | `string` | — |
| `date` | `query` | no | `string` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | List of visits | array of `Visit` |

### `POST /visits`

**Summary:** Start a customer visit (Check-in)

**Request body**

Content type: `application/json`

- `application/json`: `VisitInput`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `201` | Created visit | `Visit` |

### `GET /visits/stats/summary`

**Summary:** Get visits summary and conversion rate

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Visits summary | `VisitsSummary` |

### `GET /visits/{id}`

**Summary:** Get visit detail

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Visit detail | `Visit` |

### `PATCH /visits/{id}`

**Summary:** Complete or update a visit (Check-out and outcome)

**Parameters**

| Name | Location | Required | Type | Description |
|---|---|---:|---|---|
| `id` | `path` | yes | `integer` | — |

**Request body**

Content type: `application/json`

- `application/json`: `VisitUpdate`

**Responses**

| Status | Description | Schema |
|---:|---|---|
| `200` | Updated visit | `Visit` |


## Schema reference

The following component schemas are defined by the contract. Properties marked with `*` are required.

### `HealthStatus`

| Property | Required | Type | Description |
|---|---:|---|---|
| `status` | yes | `string`; enum: `ok`, `error` | — |
| `timestamp` | yes | `string` | — |
| `uptime` | yes | `number` | — |

### `ErrorResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `error` | yes | `string` | — |

### `RefreshInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `refreshToken` | yes | `string` | — |

### `RefreshResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `token` | yes | `string` | — |
| `refreshToken` | yes | `string` | — |
| `user` | yes | `User` | — |
| `organization` | no | `OrganizationSummary` | Active organization after refresh (same org as the refresh record, unless membership was revoked) |

### `LoginInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `username` | yes | `string` | — |
| `password` | yes | `string` | — |

### `AuthResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `token` | yes | `string` | — |
| `refreshToken` | yes | `string` | — |
| `user` | yes | `User` | — |
| `organization` | no | `OrganizationSummary` | — |

### `OrganizationSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `name` | yes | `string` | — |
| `logoUrl` | yes | `['string', 'null']` | Company logo URL (branding); null when not set |

### `Organization`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `name` | yes | `string` | — |
| `logoUrl` | no | `['string', 'null']` | — |
| `address` | no | `['string', 'null']` | — |
| `phone` | no | `['string', 'null']` | — |
| `economicId` | no | `['string', 'null']` | — |
| `footerText` | no | `['string', 'null']` | — |
| `signatureText` | no | `['string', 'null']` | — |
| `invoicePrefix` | no | `['string', 'null']` | — |
| `invoiceNote` | no | `['string', 'null']` | null = default disclaimer note; empty string = hide the note; other text = custom note |
| `vatRate` | no | `number` | VAT rate of this organization in percent (0-100); applied to new orders/invoices of this org |
| `createdAt` | no | `string` | — |

### `ActiveOrganization`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `name` | yes | `string` | — |
| `logoUrl` | no | `['string', 'null']` | — |
| `address` | no | `['string', 'null']` | — |
| `phone` | no | `['string', 'null']` | — |
| `economicId` | no | `['string', 'null']` | — |
| `footerText` | no | `['string', 'null']` | — |
| `signatureText` | no | `['string', 'null']` | — |
| `invoicePrefix` | no | `['string', 'null']` | — |
| `invoiceNote` | no | `['string', 'null']` | — |
| `vatRate` | no | `number` | VAT rate of this organization in percent (0-100); applied to new orders/invoices of this org |
| `createdAt` | no | `string` | — |
| `myRole` | yes | `string`; enum: `manager`, `rep` | — |
| `isManager` | yes | `boolean` | — |

### `UpdateBrandingInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `name` | no | `string` | — |
| `logoUrl` | no | `['string', 'null']` | — |
| `address` | no | `['string', 'null']` | — |
| `phone` | no | `['string', 'null']` | — |
| `economicId` | no | `['string', 'null']` | — |
| `footerText` | no | `['string', 'null']` | — |
| `signatureText` | no | `['string', 'null']` | — |
| `invoicePrefix` | no | `['string', 'null']` | — |
| `invoiceNote` | no | `['string', 'null']` | null = default disclaimer note; empty string = hide the note; other text = custom note |
| `vatRate` | no | `['number', 'null']` | VAT rate in percent (0-100); null resets to 0 (no VAT) |

### `InvoicePrint`

| Property | Required | Type | Description |
|---|---:|---|---|
| `order` | yes | `Order` | — |
| `organization` | yes | `Organization` | — |

### `UserOrganization`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `name` | yes | `string` | — |
| `role` | yes | `string`; enum: `manager`, `rep` | — |
| `isActive` | yes | `boolean` | — |
| `logoUrl` | yes | `['string', 'null']` | Company logo URL (branding); null when not set |
| `invoicePrefix` | yes | `['string', 'null']` | Per-organization invoice prefix; null when not set |
| `isApproved` | yes | `boolean` | Approved membership (true) or pending CEO approval (false) |

### `SwitchOrgInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `organizationId` | yes | `integer` | — |
| `refreshToken` | no | `string` | — |

### `SwitchOrgResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `token` | yes | `string` | — |
| `refreshToken` | no | `string` | — |
| `user` | yes | `User` | — |
| `organization` | yes | `OrganizationSummary` | — |

### `CreateOrganizationInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `name` | yes | `string` | — |
| `logoUrl` | no | `['string', 'null']` | — |
| `address` | no | `['string', 'null']` | — |
| `phone` | no | `['string', 'null']` | — |
| `economicId` | no | `['string', 'null']` | — |
| `footerText` | no | `['string', 'null']` | — |
| `signatureText` | no | `['string', 'null']` | — |
| `invoicePrefix` | no | `['string', 'null']` | — |
| `invoiceNote` | no | `['string', 'null']` | — |
| `vatRate` | no | `['number', 'null']` | VAT rate in percent (0-100); null/omitted means 0 (no VAT) |

### `AddMemberInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `userId` | yes | `integer` | — |
| `role` | no | `string`; enum: `manager`, `rep` | — |

### `OrganizationMember`

| Property | Required | Type | Description |
|---|---:|---|---|
| `userId` | yes | `integer` | — |
| `username` | yes | `string` | — |
| `name` | yes | `string` | — |
| `role` | yes | `string`; enum: `manager`, `rep` | — |
| `approvedAt` | no | `['string', 'null']` | — |
| `approvedBy` | no | `['integer', 'null']` | — |

### `User`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `username` | yes | `string` | — |
| `name` | yes | `string` | — |
| `phone` | no | `string` | — |
| `role` | yes | `string` | — |
| `assignedZone` | no | `['string', 'null']` | — |
| `createdAt` | no | `string` | — |

### `UserInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `username` | yes | `string` | — |
| `password` | yes | `string` | — |
| `name` | yes | `string` | — |
| `phone` | no | `string` | — |
| `role` | yes | `string` | — |
| `assignedZone` | no | `['string', 'null']` | — |

### `UserUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `name` | no | `string` | — |
| `phone` | no | `string` | — |
| `role` | no | `string` | — |
| `assignedZone` | no | `['string', 'null']` | — |
| `password` | no | `['string', 'null']` | — |

### `Customer`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `name` | yes | `string` | — |
| `phone` | yes | `string` | — |
| `address` | no | `['string', 'null']` | — |
| `zone` | no | `['string', 'null']` | — |
| `latitude` | no | `['string', 'null']` | — |
| `longitude` | no | `['string', 'null']` | — |
| `creditLimit` | no | `integer` | سقف اعتبار مشتری به ریال |
| `balance` | no | `integer` | مانده بدهی جاری مشتری به ریال |
| `createdAt` | no | `string` | — |

### `CustomerInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `name` | yes | `string` | — |
| `phone` | yes | `string` | — |
| `address` | no | `string` | — |
| `zone` | no | `['string', 'null']` | — |
| `latitude` | no | `['string', 'null']` | — |
| `longitude` | no | `['string', 'null']` | — |
| `creditLimit` | no | `integer` | سقف اعتبار مشتری به ریال |

### `CustomerUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `name` | no | `string` | — |
| `phone` | no | `string` | — |
| `address` | no | `['string', 'null']` | — |
| `zone` | no | `['string', 'null']` | — |
| `latitude` | no | `['string', 'null']` | — |
| `longitude` | no | `['string', 'null']` | — |
| `creditLimit` | no | `integer` | — |
| `balance` | no | `integer` | — |

### `Product`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `name` | yes | `string` | — |
| `category` | yes | `string` | — |
| `pack` | no | `['string', 'null']` | — |
| `unitsPerPack` | no | `integer` | — |
| `price` | yes | `integer` | — |
| `costPrice` | no | `integer` | — |
| `stock` | yes | `integer` | — |
| `minStock` | no | `integer` | — |
| `image` | no | `['string', 'null']` | — |
| `createdAt` | no | `string` | — |

### `ProductInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `name` | yes | `string` | — |
| `category` | yes | `string` | — |
| `pack` | no | `string` | — |
| `unitsPerPack` | no | `integer` | — |
| `price` | yes | `integer` | — |
| `costPrice` | no | `integer` | — |
| `stock` | yes | `integer` | — |
| `minStock` | no | `integer` | — |
| `image` | no | `string` | — |

### `ProductUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `name` | no | `string` | — |
| `category` | no | `string` | — |
| `pack` | no | `['string', 'null']` | — |
| `unitsPerPack` | no | `integer` | — |
| `price` | no | `integer` | — |
| `costPrice` | no | `integer` | — |
| `stock` | no | `integer` | — |
| `minStock` | no | `integer` | — |
| `image` | no | `['string', 'null']` | — |

### `OrderItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `productId` | yes | `integer` | — |
| `productName` | yes | `string` | — |
| `qty` | yes | `integer` | — |
| `price` | yes | `integer` | — |
| `isBonus` | no | `boolean` | — |
| `pack` | no | `['string', 'null']` | واحد بسته بندی کالا (مانند کارتن، جعبه، بسته یا عدد) |
| `unitsPerPack` | no | `['integer', 'null']` | تعداد در کارتن یا ضریب بسته بندی |

### `Order`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | no | `string` | — |
| `customerId` | yes | `integer` | — |
| `customerName` | yes | `string` | — |
| `customerPhone` | no | `['string', 'null']` | شماره تماس مشتری جهت چاپ فاکتور تحویل |
| `customerAddress` | no | `['string', 'null']` | نشانی مشتری جهت چاپ فاکتور تحویل |
| `userId` | no | `['integer', 'null']` | — |
| `repName` | yes | `string` | — |
| `visitId` | no | `['integer', 'null']` | شناسه ویزیت متصل |
| `subtotal` | no | `integer` | — |
| `discount` | no | `integer` | — |
| `vatRate` | no | `number` | VAT rate snapshot in percent (0-100) applied when the order was created |
| `vatAmount` | no | `integer` | VAT amount in Rial included in total (0 when the org rate is 0/unset) |
| `total` | yes | `integer` | — |
| `paymentMethod` | no | `string`; enum: `CASH`, `CARD`, `CREDIT`, `CHEQUE` | — |
| `status` | yes | `string`; enum: `در انتظار`, `تایید شده`, `تکمیل شده`, `لغو شده` | — |
| `notes` | no | `['string', 'null']` | — |
| `items` | no | array of `OrderItem` | — |
| `returnedAmount` | no | `integer` | مبلغ کل اقلام مرجوعی کسر شده از فاکتور اولیه |
| `returnedItems` | no | array of `ReturnedItem` | اقلام مرجوعی ثبت‌شده در فرآیند توزیع |
| `createdAt` | yes | `string` | — |

### `OrderInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `customerId` | yes | `integer` | — |
| `visitId` | no | `integer` | شناسه ویزیت اختیاری جهت اتصال سفارش به ویزیت جاری |
| `discount` | no | `integer` | — |
| `paymentMethod` | no | `string`; enum: `CASH`, `CARD`, `CREDIT`, `CHEQUE` | — |
| `notes` | no | `['string', 'null']` | — |
| `items` | yes | array of `OrderItem` | — |

### `OrderUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `status` | no | `string`; enum: `در انتظار`, `تایید شده`, `تکمیل شده`, `لغو شده` | — |

### `DashboardSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalSales` | yes | `integer` | — |
| `grossProfit` | no | `integer` | — |
| `orderCount` | yes | `integer` | — |
| `pendingOrdersCount` | no | `integer` | — |
| `customerCount` | yes | `integer` | — |
| `productCount` | yes | `integer` | — |
| `lowStockCount` | no | `integer` | — |
| `bouncedChequesCount` | no | `integer` | — |
| `recentOrders` | yes | array of `Order` | — |

### `SalesChartPoint`

| Property | Required | Type | Description |
|---|---:|---|---|
| `label` | yes | `string` | — |
| `value` | yes | `integer` | — |

### `ChangePasswordInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `currentPassword` | yes | `string` | — |
| `newPassword` | yes | `string` | — |

### `SuccessResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `success` | yes | `boolean` | — |
| `message` | yes | `string` | — |

### `Settings`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `businessName` | yes | `string` | — |
| `phone` | yes | `string` | — |
| `address` | yes | `string` | — |
| `currency` | yes | `string` | — |
| `productCodePrefix` | yes | `string` | — |
| `customerCodePrefix` | yes | `string` | — |
| `orderCodePrefix` | yes | `string` | — |
| `updatedAt` | yes | `string` | — |

### `SettingsUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `businessName` | no | `string` | — |
| `phone` | no | `string` | — |
| `address` | no | `string` | — |
| `currency` | no | `string` | — |
| `productCodePrefix` | no | `string` | — |
| `customerCodePrefix` | no | `string` | — |
| `orderCodePrefix` | no | `string` | — |

### `AuditLog`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `userId` | no | `['integer', 'null']` | — |
| `actorName` | no | `['string', 'null']` | — |
| `action` | yes | `string` | — |
| `entity` | yes | `string` | — |
| `entityId` | no | `['string', 'null']` | — |
| `details` | no | `['string', 'null']` | — |
| `ipAddress` | no | `['string', 'null']` | — |
| `createdAt` | yes | `string` | — |

### `DevAdminVersion`

| Property | Required | Type | Description |
|---|---:|---|---|
| `gitSha` | yes | `string` | GIT_SHA env or "نامشخص" when unset |
| `buildTime` | yes | `string` | BUILD_TIME env or "نامشخص" when unset |

### `DevAdminOverviewCounts`

| Property | Required | Type | Description |
|---|---:|---|---|
| `organizations` | yes | `integer` | — |
| `users` | yes | `integer` | — |
| `activeSessions24h` | yes | `integer` | Unrevoked, unexpired refresh tokens created in the last 24 hours |
| `ordersToday` | yes | `integer` | Non-cancelled orders created today (DB clock) |
| `gmvToday` | yes | `number` | Sum of totals of today's non-cancelled orders, in Rials |
| `collectionsToday` | yes | `integer` | — |
| `collectionsAmountToday` | yes | `number` | Sum of today's collection amounts, in Rials |
| `failedLogins24h` | yes | `integer` | — |
| `errorEvents24h` | yes | `integer` | Count of captured error events only (no error rate — total request count is not stored) |

### `DevAdminOverview`

| Property | Required | Type | Description |
|---|---:|---|---|
| `dbOk` | yes | `boolean` | — |
| `uptimeSeconds` | yes | `integer` | — |
| `version` | yes | `DevAdminVersion` | — |
| `counts` | yes | `DevAdminOverviewCounts` | — |

### `DevAdminOrganization`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `name` | yes | `string` | — |
| `isDemo` | yes | `['boolean', 'null']` | Demo organization flag; null = unknown |
| `createdAt` | yes | `string` | — |
| `userCount` | yes | `integer` | — |
| `customerCount` | yes | `integer` | — |
| `orderCount` | yes | `integer` | — |

### `DevAdminUser`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `username` | yes | `string` | — |
| `name` | yes | `string` | — |
| `role` | yes | `string` | — |
| `organizationId` | yes | `['integer', 'null']` | — |
| `organizationName` | yes | `['string', 'null']` | — |
| `createdAt` | yes | `string` | — |

### `DevAdminErrorEvent`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `method` | yes | `string` | — |
| `path` | yes | `string` | — |
| `status` | yes | `integer` | — |
| `message` | no | `['string', 'null']` | — |
| `requestId` | no | `['string', 'null']` | — |
| `userId` | no | `['integer', 'null']` | — |
| `ipAddress` | no | `['string', 'null']` | — |
| `createdAt` | yes | `string` | — |

### `VisitInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `customerId` | yes | `integer` | — |
| `latitude` | no | `['string', 'null']` | — |
| `longitude` | no | `['string', 'null']` | — |
| `notes` | no | `['string', 'null']` | — |

### `VisitUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `status` | no | `string`; enum: `IN_PROGRESS`, `COMPLETED`, `CANCELLED` | — |
| `result` | no | `['string', 'null']`; enum: `ORDERED`, `NO_ORDER`, `FOLLOW_UP`, `CLOSED`, `None` | — |
| `notes` | no | `['string', 'null']` | — |
| `orderId` | no | `['integer', 'null']` | — |

### `Visit`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `customerId` | yes | `integer` | — |
| `customerName` | yes | `string` | — |
| `userId` | yes | `integer` | — |
| `repName` | yes | `string` | — |
| `checkIn` | yes | `string` | — |
| `checkOut` | no | `['string', 'null']` | — |
| `latitude` | no | `['string', 'null']` | — |
| `longitude` | no | `['string', 'null']` | — |
| `status` | yes | `string` | — |
| `result` | no | `['string', 'null']` | — |
| `notes` | no | `['string', 'null']` | — |
| `orderId` | no | `['integer', 'null']` | — |
| `createdAt` | yes | `string` | — |

### `VisitsSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalVisits` | yes | `integer` | — |
| `completedVisits` | yes | `integer` | — |
| `orderedVisits` | yes | `integer` | — |
| `conversionRate` | yes | `number` | — |

### `Target`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `userId` | yes | `integer` | — |
| `repName` | yes | `string` | — |
| `title` | yes | `string` | — |
| `targetType` | yes | `string`; enum: `AMOUNT`, `QUANTITY`, `HYBRID` | — |
| `targetAmount` | yes | `integer` | — |
| `targetQuantity` | yes | `integer` | — |
| `achievedAmount` | yes | `integer` | — |
| `achievedQuantity` | yes | `integer` | — |
| `startDate` | yes | `string` | — |
| `endDate` | yes | `string` | — |
| `status` | yes | `string`; enum: `IN_PROGRESS`, `ACHIEVED`, `MISSED`, `CANCELLED` | — |
| `achievementRate` | yes | `number` | — |
| `quantityAchievementRate` | yes | `number` | — |
| `notes` | no | `['string', 'null']` | — |
| `createdAt` | yes | `string` | — |

### `TargetInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `userId` | yes | `integer` | — |
| `title` | yes | `string` | — |
| `targetType` | no | `string`; enum: `AMOUNT`, `QUANTITY`, `HYBRID` | — |
| `targetAmount` | no | `integer` | — |
| `targetQuantity` | no | `integer` | — |
| `startDate` | yes | `string` | — |
| `endDate` | yes | `string` | — |
| `notes` | no | `['string', 'null']` | — |

### `TargetUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `title` | no | `string` | — |
| `targetType` | no | `string`; enum: `AMOUNT`, `QUANTITY`, `HYBRID` | — |
| `targetAmount` | no | `integer` | — |
| `targetQuantity` | no | `integer` | — |
| `startDate` | no | `string` | — |
| `endDate` | no | `string` | — |
| `status` | no | `string`; enum: `IN_PROGRESS`, `ACHIEVED`, `MISSED`, `CANCELLED` | — |
| `notes` | no | `['string', 'null']` | — |

### `TargetsSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalTargets` | yes | `integer` | — |
| `inProgressTargets` | yes | `integer` | — |
| `achievedTargets` | yes | `integer` | — |
| `totalTargetAmount` | yes | `integer` | — |
| `totalAchievedAmount` | yes | `integer` | — |
| `overallAchievementRate` | yes | `number` | — |

### `Collection`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `customerId` | yes | `integer` | — |
| `customerName` | yes | `string` | — |
| `orderId` | no | `['integer', 'null']` | — |
| `userId` | yes | `integer` | — |
| `collectorName` | yes | `string` | — |
| `method` | yes | `string`; enum: `CASH`, `CARD`, `CHEQUE` | — |
| `amount` | yes | `integer` | — |
| `chequeNumber` | no | `['string', 'null']` | — |
| `sayyadCode` | no | `['string', 'null']` | — |
| `dueDate` | no | `['string', 'null']` | — |
| `status` | yes | `string`; enum: `PENDING`, `CLEARED`, `BOUNCED` | — |
| `notes` | no | `['string', 'null']` | — |
| `createdAt` | yes | `string` | — |

### `CollectionInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `customerId` | yes | `integer` | — |
| `orderId` | no | `['integer', 'null']` | — |
| `method` | yes | `string`; enum: `CASH`, `CARD`, `CHEQUE` | — |
| `amount` | yes | `integer` | — |
| `chequeNumber` | no | `['string', 'null']` | — |
| `sayyadCode` | no | `['string', 'null']` | — |
| `dueDate` | no | `['string', 'null']` | — |
| `notes` | no | `['string', 'null']` | — |

### `CollectionUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `status` | no | `string`; enum: `PENDING`, `CLEARED`, `BOUNCED` | — |
| `notes` | no | `['string', 'null']` | — |

### `CollectionsSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalCollected` | yes | `integer` | — |
| `pendingChequesAmount` | yes | `integer` | — |
| `pendingChequesCount` | yes | `integer` | — |
| `bouncedChequesAmount` | yes | `integer` | — |
| `bouncedChequesCount` | yes | `integer` | — |

### `ReturnedItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `productId` | yes | `integer` | — |
| `productName` | yes | `string` | — |
| `qty` | yes | `integer` | — |
| `price` | yes | `integer` | — |
| `restock` | no | `boolean` | — |
| `pack` | no | `['string', 'null']` | واحد بسته بندی کالا (مانند کارتن، جعبه، بسته یا عدد) |
| `unitsPerPack` | no | `['integer', 'null']` | تعداد در کارتن یا ضریب بسته بندی |

### `Delivery`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `orderId` | yes | `integer` | — |
| `orderCode` | yes | `string` | — |
| `customerId` | yes | `integer` | — |
| `customerName` | yes | `string` | — |
| `driverId` | yes | `integer` | — |
| `driverName` | yes | `string` | — |
| `status` | yes | `string`; enum: `ASSIGNED`, `OUT_FOR_DELIVERY`, `DELIVERED`, `PARTIAL_RETURN`, `FAILED` | — |
| `returnedItems` | yes | array of `ReturnedItem` | — |
| `returnedAmount` | yes | `integer` | — |
| `signatureNote` | no | `['string', 'null']` | — |
| `deliveredAt` | no | `['string', 'null']` | — |
| `createdAt` | yes | `string` | — |

### `DeliveryAssignInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `orderId` | yes | `integer` | — |
| `driverId` | yes | `integer` | — |

### `DeliveryUpdate`

| Property | Required | Type | Description |
|---|---:|---|---|
| `status` | yes | `string`; enum: `OUT_FOR_DELIVERY`, `DELIVERED`, `PARTIAL_RETURN`, `FAILED` | — |
| `returnedItems` | no | array of `ReturnedItem` | — |
| `signatureNote` | no | `['string', 'null']` | — |

### `LoadingSheetItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `productId` | yes | `integer` | — |
| `productName` | yes | `string` | — |
| `totalQty` | yes | `integer` | — |
| `packsCount` | yes | `integer` | — |
| `remainderUnits` | yes | `integer` | — |

### `RepCommissionSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `userId` | yes | `integer` | — |
| `repName` | yes | `string` | — |
| `validSalesTotal` | yes | `integer` | — |
| `clearedCollectionsTotal` | yes | `integer` | — |
| `commissionRate` | yes | `number` | — |
| `earnedCommission` | yes | `integer` | — |
| `targetAchievementRate` | yes | `number` | — |

### `AlertItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `string` | — |
| `category` | yes | `string`; enum: `LOW_STOCK`, `DORMANT_CUSTOMER`, `REP_INACTIVITY`, `CREDIT_OR_CHEQUE` | — |
| `severity` | yes | `string`; enum: `HIGH`, `MEDIUM`, `LOW` | — |
| `title` | yes | `string` | — |
| `description` | yes | `string` | — |
| `entityId` | yes | `integer` | — |

### `AlertsSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalAlerts` | yes | `integer` | — |
| `lowStockCount` | yes | `integer` | — |
| `dormantCustomersCount` | yes | `integer` | — |
| `inactiveRepsCount` | yes | `integer` | — |
| `creditRiskCount` | yes | `integer` | — |
| `alerts` | yes | array of `AlertItem` | — |

### `HydraHealthResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `status` | yes | `string` | — |
| `protocolVersion` | yes | `string` | — |
| `maxDebateRounds` | yes | `integer` | — |
| `senateRoles` | yes | array of `string` | — |

### `HydraIntentInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `intentId` | no | `string` | — |
| `action` | yes | `string` | — |
| `domain` | yes | `string` | — |
| `riskLevel` | no | `string`; enum: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` | — |
| `requiresHumanApproval` | no | `boolean` | — |
| `rationale` | no | `string` | — |
| `parameters` | no | object | — |

### `HydraEvidencePointerItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `evidenceId` | yes | `string` | — |
| `kind` | yes | `string`; enum: `LOG`, `METRIC`, `DIFF`, `AUDIT`, `DOCUMENT`, `SIMULATION` | — |
| `uri` | yes | `string` | — |
| `summary` | yes | `string` | — |
| `sha256` | no | `string` | — |

### `HydraDebateContributionItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `actorId` | yes | `string` | — |
| `role` | yes | `string` | — |
| `stance` | yes | `string`; enum: `SUPPORT`, `OPPOSE`, `AMEND`, `ABSTAIN` | — |
| `argument` | yes | `string` | — |
| `evidence` | no | array of `HydraEvidencePointerItem` | — |

### `HydraDebateRoundItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `intentId` | yes | `string` | — |
| `roundNumber` | yes | `integer` | — |
| `topic` | yes | `string` | — |
| `contributions` | yes | array of `HydraDebateContributionItem` | — |
| `consensusReached` | yes | `boolean` | — |
| `startedAt` | yes | `string` | — |
| `concludedAt` | no | `string` | — |

### `HydraExecutionReceiptItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `receiptId` | yes | `string` | — |
| `correlationId` | yes | `string` | — |
| `intentId` | yes | `string` | — |
| `tenantId` | yes | `string` | — |
| `outcome` | yes | `string`; enum: `APPROVED`, `REJECTED`, `ESCALATED` | — |
| `decidedBy` | yes | `string` | — |
| `decidedByRole` | yes | `string` | — |
| `roundsCompleted` | yes | `integer` | — |
| `evidence` | yes | array of `HydraEvidencePointerItem` | — |
| `reason` | no | `string` | — |
| `recordedAt` | yes | `string` | — |

### `HydraSenateResultResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `rounds` | yes | array of `HydraDebateRoundItem` | — |
| `receipt` | yes | `HydraExecutionReceiptItem` | — |
| `cached` | no | `boolean` | — |

### `HydraEscalationInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `decision` | yes | `string`; enum: `APPROVED`, `REJECTED` | — |
| `notes` | yes | `string` | — |

### `SalesReportPeriodItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `period` | yes | `string` | — |
| `ordersCount` | yes | `integer` | — |
| `salesAmount` | yes | `integer` | — |
| `netAmount` | yes | `integer` | — |

### `SalesReportZoneItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `zone` | yes | `string` | — |
| `salesAmount` | yes | `integer` | — |
| `ordersCount` | yes | `integer` | — |

### `SalesReportCustomerItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `customerId` | yes | `integer` | — |
| `customerName` | yes | `string` | — |
| `salesAmount` | yes | `integer` | — |
| `ordersCount` | yes | `integer` | — |

### `SalesReportResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalSales` | yes | `integer` | — |
| `totalOrders` | yes | `integer` | — |
| `totalDiscounts` | yes | `integer` | — |
| `totalReturns` | yes | `integer` | — |
| `totalVat` | yes | `integer` | Total VAT embedded in the reported sales (net of the VAT share of returns); 0 when no org rate is set |
| `netSales` | yes | `integer` | — |
| `byPeriod` | yes | array of `SalesReportPeriodItem` | — |
| `byZone` | yes | array of `SalesReportZoneItem` | — |
| `topCustomers` | yes | array of `SalesReportCustomerItem` | — |

### `VisitsReportRepItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `repId` | yes | `integer` | — |
| `repName` | yes | `string` | — |
| `totalVisits` | yes | `integer` | — |
| `orderedVisits` | yes | `integer` | — |
| `conversionRate` | yes | `number` | — |

### `VisitsReportResultItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `result` | yes | `string` | — |
| `count` | yes | `integer` | — |

### `VisitsReportResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalVisits` | yes | `integer` | — |
| `completedVisits` | yes | `integer` | — |
| `orderedVisits` | yes | `integer` | — |
| `conversionRate` | yes | `number` | — |
| `byRep` | yes | array of `VisitsReportRepItem` | — |
| `byResult` | yes | array of `VisitsReportResultItem` | — |

### `PerformanceRepItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `userId` | yes | `integer` | — |
| `repName` | yes | `string` | — |
| `targetAmount` | yes | `integer` | — |
| `achievedAmount` | yes | `integer` | — |
| `achievementRate` | yes | `number` | — |
| `totalOrders` | yes | `integer` | — |
| `totalCollected` | yes | `integer` | — |
| `commissionEarned` | yes | `integer` | — |

### `PerformanceReportResponse`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalReps` | yes | `integer` | — |
| `averageAchievementRate` | yes | `number` | — |
| `reps` | yes | array of `PerformanceRepItem` | — |

### `SyncBatchVisitItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `clientVisitId` | yes | `string` | — |
| `customerId` | yes | `integer` | — |
| `checkIn` | no | `string` | — |
| `checkOut` | no | `string` | — |
| `latitude` | no | `string` | — |
| `longitude` | no | `string` | — |
| `status` | no | `string`; enum: `IN_PROGRESS`, `COMPLETED`, `CANCELLED` | — |
| `result` | no | `string`; enum: `ORDERED`, `NO_ORDER`, `FOLLOW_UP`, `CLOSED` | — |
| `notes` | no | `string` | — |

### `SyncBatchOrderItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `clientOrderId` | yes | `string` | — |
| `clientVisitId` | no | `string` | — |
| `customerId` | yes | `integer` | — |
| `items` | yes | array of `OrderItem` | — |
| `discount` | no | `integer` | — |
| `paymentMethod` | no | `string` | — |
| `notes` | no | `string` | — |

### `SyncBatchInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `clientBatchId` | yes | `string` | — |
| `clientTimestamp` | no | `string` | — |
| `visits` | no | array of `SyncBatchVisitItem` | — |
| `orders` | no | array of `SyncBatchOrderItem` | — |

### `SyncedVisitResult`

| Property | Required | Type | Description |
|---|---:|---|---|
| `clientVisitId` | yes | `string` | — |
| `serverId` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `status` | yes | `string` | — |
| `isNew` | yes | `boolean` | — |

### `SyncedOrderResult`

| Property | Required | Type | Description |
|---|---:|---|---|
| `clientOrderId` | yes | `string` | — |
| `serverId` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `total` | yes | `integer` | — |
| `status` | yes | `string` | — |
| `creditStatus` | yes | `string` | — |
| `isNew` | yes | `boolean` | — |

### `SyncConflictItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `type` | yes | `string` | — |
| `clientId` | yes | `string` | — |
| `reason` | yes | `string` | — |
| `actionTaken` | yes | `string` | — |

### `SyncBatchSummary`

| Property | Required | Type | Description |
|---|---:|---|---|
| `totalVisits` | yes | `integer` | — |
| `totalOrders` | yes | `integer` | — |
| `totalAmount` | yes | `integer` | — |

### `SyncBatchResult`

| Property | Required | Type | Description |
|---|---:|---|---|
| `success` | yes | `boolean` | — |
| `clientBatchId` | yes | `string` | — |
| `serverTimestamp` | yes | `string` | — |
| `syncedVisits` | yes | array of `SyncedVisitResult` | — |
| `syncedOrders` | yes | array of `SyncedOrderResult` | — |
| `conflicts` | yes | array of `SyncConflictItem` | — |
| `summary` | yes | `SyncBatchSummary` | — |

### `MorningBriefingOverdueItem`

| Property | Required | Type | Description |
|---|---:|---|---|
| `id` | yes | `integer` | — |
| `code` | yes | `string` | — |
| `customerId` | yes | `integer` | — |
| `customerName` | yes | `string` | — |
| `amount` | yes | `number` | — |
| `dueDate` | yes | `string` | — |
| `method` | yes | `string` | — |

### `MorningBriefing`

| Property | Required | Type | Description |
|---|---:|---|---|
| `generatedAt` | yes | `string` | — |
| `overdueCollections` | yes | object | — |
| `targetsPacing` | yes | object | — |
| `visitCompliance` | yes | object | — |

### `AutomationWorkflowId`

**Enum values:** `AUT-F01`, `AUT-F02`, `AUT-F03`

**Type:** `string`; enum: `AUT-F01`, `AUT-F02`, `AUT-F03`

### `RunAutomationInput`

| Property | Required | Type | Description |
|---|---:|---|---|
| `workflows` | no | array of `AutomationWorkflowId` | — |
| `inactivityHours` | no | `integer` | — |
| `reminderLookaheadHours` | no | `integer` | — |

### `AutomationWorkflowResult`

| Property | Required | Type | Description |
|---|---:|---|---|
| `workflow` | yes | `AutomationWorkflowId` | — |
| `action` | yes | `string` | — |
| `auditLogged` | yes | `boolean` | — |
| `notified` | yes | `boolean` | — |
| `summary` | yes | `string` | — |
| `metrics` | yes | object | — |

### `AutomationRunResult`

| Property | Required | Type | Description |
|---|---:|---|---|
| `executedAt` | yes | `string` | — |
| `executedBy` | yes | `string` | — |
| `results` | yes | array of `AutomationWorkflowResult` | — |

## Operational interpretation

The API contract describes transport shapes, not permission to bypass business rules. Before a mutation, confirm authenticated tenant scope, role authorization, active entity state, inventory/credit constraints, and audit requirements. Use transactions for order and collection ledger changes. Preserve historical order snapshots and use soft-delete semantics for core records where supported.

For exact generated TypeScript types and React Query hook names, inspect `lib/api-client-react/generated/` and `lib/api-zod/generated/` after running the repository code-generation command.

_Generated from `lib/api-spec/openapi.yaml` with 75 operations and 94 schemas._
