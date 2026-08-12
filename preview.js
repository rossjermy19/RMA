const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const mk = (ref, client, status, tracking, courier, channel, date) =>
  ({ order_number: ref, fulfilment_client_name: client, tracking_status: status,
     tracking_number: tracking, courier_name: courier, sales_channel_name: channel, created_at: date });

const DATA = [
  mk("RC-100482","Wildwood Apparel","In transit","JD0002812291GB","Evri","Shopify","2026-08-10T09:12:00Z"),
  mk("RC-100481","Wildwood Apparel","Delivered","JD0002812277GB","Evri","Shopify","2026-08-09T14:02:00Z"),
  mk("RC-100480","Nordic Home","Exception - address issue","DX99120022","DPD","Amazon","2026-08-09T11:20:00Z"),
  mk("RC-100479","Nordic Home","Booked","DX99120019","DPD","Website","2026-08-08T16:44:00Z"),
  mk("RC-100478","Peak Performance","Returned to stock","RM447120012GB","Royal Mail","eBay","2026-08-08T10:05:00Z"),
  mk("RC-100477","Peak Performance","Out for delivery","RM447120001GB","Royal Mail","eBay","2026-08-11T07:30:00Z"),
  mk("RC-100476","Bloom and Co","In transit","GLS8890021","GLS","Shopify","2026-08-07T13:15:00Z"),
  mk("RC-100475","Bloom and Co","Delivered","GLS8890004","GLS","Shopify","2026-08-06T09:48:00Z"),
  mk("RC-100474","Wildwood Apparel","Processing","","","Shopify","2026-08-11T08:01:00Z"),
  mk("RC-100473","Coastline Beauty","Lost in transit","DHL5567120","DHL","Website","2026-08-05T15:33:00Z"),
  mk("RC-100472","Coastline Beauty","Delivered","DHL5567101","DHL","Website","2026-08-05T12:10:00Z"),
  mk("RC-100471","Nordic Home","In transit","DX99120004","DPD","Amazon","2026-08-10T18:22:00Z"),
  mk("RC-100470","Peak Performance","Awaiting collection","RM447119980GB","Royal Mail","eBay","2026-08-11T06:15:00Z"),
  mk("RC-100469","Bloom and Co","Refunded","GLS8889990","GLS","Shopify","2026-08-04T11:00:00Z"),
];

const types = { ".html":"text/html", ".css":"text/css", ".js":"application/javascript" };
const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url.startsWith("/api/micro-apps/data/")) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ data: DATA, current_page: 1, last_page: 1, total: DATA.length, per_page: 100, from: 1, to: DATA.length }));
  }
  const f = url === "/" ? "/index.html" : url;
  const p = path.join(__dirname, f);
  if (fs.existsSync(p)) { res.writeHead(200, { "content-type": types[path.extname(p)] || "text/plain" }); return res.end(fs.readFileSync(p)); }
  res.writeHead(404); res.end("nf");
});

(async () => {
  await new Promise((r) => server.listen(8123, r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("http://localhost:8123/index.html");
  await page.waitForSelector(".rc-table tbody tr", { timeout: 5000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, "preview.png"), fullPage: true });
  await browser.close();
  server.close();
  console.log("preview rendered");
})();
