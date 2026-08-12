// RosCal Returns & Inbound Console — prototype.
// Reads live Helm data from the same-origin runtime endpoint and renders a
// fulfilment-centre view of parcels across all clients, filterable by client,
// date and tracking event. Built defensively: field names are resolved from a
// list of likely candidates so it binds to Helm's real /orders schema at runtime.
// Swap the data path to /returns (or /inbound) once that endpoint is live.

(function () {
  "use strict";

  var DATA_PATH = "orders";          // change to "returns" when the RMA endpoint ships
  var PER_PAGE = 100;
  var APP_SLUG = (location.pathname.match(/\/apps\/([^\/]+)/) || [])[1] || "";
  var SLUG_Q = APP_SLUG ? "&app_slug=" + encodeURIComponent(APP_SLUG) : "";

  var all = [];        // normalised working set
  var page = 0;        // last page loaded
  var lastPage = 1;
  var total = null;
  var loading = false;
  var debugShown = false;

  // ---- field resolution: first candidate present on the row wins ----
  var MAP = {
    ref:      ["order_number", "reference", "channel_order_id", "external_id", "order_reference", "order_id", "id"],
    client:   ["fulfilment_client_name", "fulfilment_client", "client_name", "client", "customer_reference", "brand", "company_name"],
    status:   ["tracking_status", "shipment_status", "order_status", "status", "state", "latest_tracking_event", "delivery_status"],
    tracking: ["tracking_number", "tracking_no", "trackingnumber", "consignment", "consignment_number", "tracking"],
    courier:  ["courier_name", "courier", "carrier", "shipping_service", "service_name", "service"],
    date:     ["created_at", "order_date", "date_created", "booked_at", "date", "updated_at"],
    channel:  ["sales_channel_name", "sales_channel", "channel_name", "channel", "marketplace"]
  };

  function pick(row, keys) {
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") return row[k];
    }
    return "";
  }

  // ---- RAG classification from free-text status ----
  function rag(statusText) {
    var s = String(statusText || "").toLowerCase();
    if (!s) return "grey";
    var red = ["exception", "failed", "fail", "lost", "damaged", "delayed", "return to sender", "rts", "problem", "held", "on hold", "cancel", "undeliver", "refused"];
    var green = ["delivered", "complete", "completed", "received", "returned", "refunded", "restock", "closed", "fulfilled", "collected", "to stock"];
    var amber = ["transit", "in transit", "out for delivery", "booked", "pending", "processing", "awaiting", "inbound", "on the way", "label", "created", "in progress", "picked", "packed", "dispatch", "shipped", "manifest"];
    var i;
    for (i = 0; i < red.length; i++) if (s.indexOf(red[i]) !== -1) return "red";
    for (i = 0; i < green.length; i++) if (s.indexOf(green[i]) !== -1) return "green";
    for (i = 0; i < amber.length; i++) if (s.indexOf(amber[i]) !== -1) return "amber";
    return "grey";
  }

  function fmtDate(v) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v).slice(0, 10);
    var dd = String(d.getDate()).padStart(2, "0");
    var mm = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getMonth()];
    return dd + " " + mm + " " + d.getFullYear();
  }
  function dayKey(v) { var d = new Date(v); return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10); }

  function normalise(row) {
    var statusText = pick(row, MAP.status);
    return {
      ref: pick(row, MAP.ref) || "—",
      client: pick(row, MAP.client) || "—",
      status: statusText || "—",
      ragClass: rag(statusText),
      tracking: pick(row, MAP.tracking) || "—",
      courier: pick(row, MAP.courier) || "—",
      channel: pick(row, MAP.channel) || "—",
      dateRaw: pick(row, MAP.date),
      _day: dayKey(pick(row, MAP.date))
    };
  }

  // ---- data loading ----
  function el(id) { return document.getElementById(id); }
  function setStatus(msg, isErr) {
    var s = el("rc-status");
    s.hidden = false; s.textContent = msg;
    s.classList.toggle("rc-statusmsg--error", !!isErr);
  }

  function loadNext() {
    if (loading || (page >= lastPage && page > 0)) return;
    loading = true;
    var next = page + 1;
    if (page === 0) setStatus("Loading live data…", false);

    fetch("/api/micro-apps/data/" + DATA_PATH + "?page=" + next + "&per_page=" + PER_PAGE + SLUG_Q, { credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) throw new Error("Request failed (" + r.status + ")");
        return r.json();
      })
      .then(function (resp) {
        var rows = (resp && resp.data) || [];
        page = resp.current_page || next;
        lastPage = resp.last_page || 1;
        total = (resp.total != null) ? resp.total : total;

        if (page === 1 && rows.length && !debugShown) showDebug(rows[0]);
        for (var i = 0; i < rows.length; i++) all.push(normalise(rows[i]));

        loading = false;
        if (!all.length) { setStatus("No records returned for /" + DATA_PATH + ".", false); return; }
        el("rc-status").hidden = true;
        buildFilterOptions();
        render();
      })
      .catch(function (err) {
        loading = false;
        setStatus("Could not load /" + DATA_PATH + ": " + (err && err.message ? err.message : "unknown error") +
                  ". (The app reads live data inside your Helm session — open it from the Helm dashboard.)", true);
      });
  }

  function showDebug(row) {
    debugShown = true;
    var d = el("rc-debug");
    d.hidden = false;
    el("rc-debug-fields").textContent = Object.keys(row).sort().join("\n");
  }

  // ---- filters ----
  function distinct(field) {
    var seen = {}, out = [];
    all.forEach(function (r) { var v = r[field]; if (v && v !== "—" && !seen[v]) { seen[v] = 1; out.push(v); } });
    return out.sort(function (a, b) { return String(a).localeCompare(String(b)); });
  }
  function fillSelect(sel, values, keepFirst) {
    var cur = sel.value;
    while (sel.options.length > (keepFirst ? 1 : 0)) sel.remove(sel.options.length - 1);
    values.forEach(function (v) { var o = document.createElement("option"); o.value = v; o.textContent = v; sel.appendChild(o); });
    if (cur) sel.value = cur;
  }
  function buildFilterOptions() {
    fillSelect(el("f-client"), distinct("client"), true);
    fillSelect(el("f-status"), distinct("status"), true);
    el("rc-filters").hidden = false;
    el("rc-kpis").hidden = false;
  }

  function currentFilters() {
    return {
      client: el("f-client").value,
      status: el("f-status").value,
      from: el("f-from").value,
      to: el("f-to").value,
      q: (el("f-search").value || "").toLowerCase().trim()
    };
  }
  function applyFilters() {
    var f = currentFilters();
    return all.filter(function (r) {
      if (f.client && r.client !== f.client) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.from && (!r._day || r._day < f.from)) return false;
      if (f.to && (!r._day || r._day > f.to)) return false;
      if (f.q) {
        var hay = (r.ref + " " + r.tracking + " " + r.courier + " " + r.client + " " + r.status + " " + r.channel).toLowerCase();
        if (hay.indexOf(f.q) === -1) return false;
      }
      return true;
    });
  }

  // ---- render ----
  function render() {
    var rows = applyFilters().slice().sort(function (a, b) {
      return (b.dateRaw ? new Date(b.dateRaw) : 0) - (a.dateRaw ? new Date(a.dateRaw) : 0);
    });

    // KPIs
    var clients = {}, transit = 0, done = 0, exc = 0;
    rows.forEach(function (r) {
      if (r.client && r.client !== "—") clients[r.client] = 1;
      if (r.ragClass === "amber") transit++;
      else if (r.ragClass === "green") done++;
      else if (r.ragClass === "red") exc++;
    });
    el("k-total").textContent = rows.length.toLocaleString();
    el("k-clients").textContent = Object.keys(clients).length.toLocaleString();
    el("k-transit").textContent = transit.toLocaleString();
    el("k-done").textContent = done.toLocaleString();
    el("k-exc").textContent = exc.toLocaleString();

    var tbody = el("rc-rows");
    tbody.innerHTML = "";
    if (!rows.length) {
      setStatus("No parcels match these filters.", false);
      el("rc-tablewrap").hidden = true; el("rc-more").hidden = true;
      return;
    }
    el("rc-status").hidden = true;
    el("rc-tablewrap").hidden = false;

    var frag = document.createDocumentFragment();
    rows.forEach(function (r) {
      var tr = document.createElement("tr");
      tr.appendChild(cell(fmtDate(r.dateRaw), "rc-mono"));
      tr.appendChild(cell(r.client, "rc-client"));
      tr.appendChild(cell(r.ref, "rc-ref"));
      tr.appendChild(pillCell(r.status, r.ragClass));
      tr.appendChild(cell(r.tracking, "rc-mono"));
      tr.appendChild(cell(r.courier));
      tr.appendChild(cell(r.channel));
      frag.appendChild(tr);
    });
    tbody.appendChild(frag);

    // load-more + count
    el("rc-more").hidden = false;
    var loaded = all.length;
    var totTxt = (total != null) ? (" of " + total.toLocaleString() + " total") : "";
    el("rc-showing").textContent = "Showing " + rows.length.toLocaleString() + " filtered · " + loaded.toLocaleString() + " loaded" + totTxt;
    el("rc-loadmore").style.display = (page < lastPage) ? "" : "none";

    el("rc-updated").textContent = "Loaded " + fmtDate(new Date().toISOString());
  }

  function cell(text, cls) { var td = document.createElement("td"); if (cls) td.className = cls; td.textContent = text; return td; }
  function pillCell(text, ragClass) {
    var td = document.createElement("td");
    var span = document.createElement("span");
    span.className = "rc-pill rc-pill--" + ragClass;
    span.textContent = text;
    td.appendChild(span);
    return td;
  }

  // ---- wire up ----
  document.addEventListener("DOMContentLoaded", function () {
    ["f-client", "f-status", "f-from", "f-to"].forEach(function (id) {
      el(id).addEventListener("change", render);
    });
    el("f-search").addEventListener("input", render);
    el("f-reset").addEventListener("click", function () {
      el("f-client").value = ""; el("f-status").value = "";
      el("f-from").value = ""; el("f-to").value = ""; el("f-search").value = "";
      render();
    });
    el("rc-loadmore").addEventListener("click", loadNext);
    loadNext();
  });
})();
