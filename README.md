# RMA — RosCal Returns & Inbound Console

A fulfilment-centre view of returns and inbound parcels across **all clients**, in one
screen — filterable by client, date range and tracking event. Built as a **Helm36
MicroApp** that reads live data same-origin from the operator's Helm session.

![Preview](preview.png)

> **Prototype.** Currently reads Helm's `/orders` feed as a stand-in. Once a returns/RMA
> (and inbound/ASN) endpoint is available, switch `DATA_PATH` in `app.js` from `"orders"`
> to `"returns"` — the rest of the app is unchanged.

## What's here

| File | Purpose |
|------|---------|
| `index.html` | Markup: header, prototype banner, KPI tiles, filter bar, table. |
| `app.css` | Styling. RAG convention: **red** = exception/error, **amber** = in progress / in transit, **green** = complete / delivered / to stock. |
| `app.js` | Data loading, defensive field mapping, RAG classification, filtering, rendering. |
| `preview.js` | Local preview harness — serves the app on `localhost:8123` with mock data and screenshots it (`node preview.js`). Not part of the deployed app. |

## How it reads data (Helm MicroApp runtime)

The deployed app fetches from the same-origin runtime endpoint inside the operator's Helm
session:

```
GET /api/micro-apps/data/{path}?page=1&per_page=100&app_slug={slug}
credentials: same-origin
```

The response is a paginator with **top-level** keys: `data[]`, `current_page`, `last_page`,
`total`, `per_page`, `from`, `to`. `app_slug` is derived from the app's own URL
(`/apps/{slug}/`) and appended to every request so slug resolution never depends on the
`Referer` header.

### Field mapping

Because the exact `/orders` schema is resolved at runtime, each column tries a list of
candidate field names (first non-empty wins) — see `MAP` in `app.js`:

| Column | Candidate fields (in order) |
|--------|------------------------------|
| Order ref | `order_number`, `reference`, `channel_order_id`, `external_id`, `order_reference`, `order_id`, `id` |
| Client | `fulfilment_client_name`, `fulfilment_client`, `client_name`, `client`, `customer_reference`, `brand`, `company_name` |
| Tracking event | `tracking_status`, `shipment_status`, `order_status`, `status`, `state`, `latest_tracking_event`, `delivery_status` |
| Tracking no. | `tracking_number`, `tracking_no`, `trackingnumber`, `consignment`, `consignment_number`, `tracking` |
| Courier | `courier_name`, `courier`, `carrier`, `shipping_service`, `service_name`, `service` |
| Booked date | `created_at`, `order_date`, `date_created`, `booked_at`, `date`, `updated_at` |
| Channel | `sales_channel_name`, `sales_channel`, `channel_name`, `channel`, `marketplace` |

The app's **"Detected data fields"** panel prints the real field names of the first record
so the mapping can be locked to the exact schema.

## Deploying to Helm

Deployed via the Helm36 MCP tools (`deploy_file` for each of `index.html`, `app.css`,
`app.js`, then `finalize_deploy`). The runtime enforces a CSP that allows same-origin
fetch + Google Fonts only (no other CDN); inline `<script>`/`<style>` need a per-request
nonce, so all JS/CSS lives in the external files.

## Roadmap

1. Lock the field mapping to the real `/orders` schema (from the Detected-fields panel).
2. Add returns/RMA + inbound/ASN endpoints; switch `DATA_PATH` to `"returns"` and add an inbound view.
3. Mirror the same data model on the Mintsoft integration so both share one schema.

## Local preview

```bash
npm install playwright
node preview.js   # writes preview.png
```
