/* MASTER LOG MAIN TABS (Dec 14, 2026): DAILY SUMMARY, EXECUTIVE REPORT, BY OPERATOR, BY MACHINE, BY CUSTOMER, BY DATE.
   Read only. Every number comes from GET /analyze (admin passcode) for the dates picked; nothing is ever written.
   The math is the same as the rest of /data: Report.compute (report.js) for Draws and downtime, Analyze.engine.buildParts
   (analyze.js) for customer codes, and the per-log totals below use the same rules as the HOME tiles:
     lb/hr  = lbs of logs that have run hours / those run hours (total over total, not an average of rates)
     % goal = lbs of logs that have a goal / their goal lbs
     coils  = Report.coilsOf (a half counts 1/2, a third 1/3)
   Points taken out of the view (hover.js, Excl) are already gone from the /analyze answers (index.html api()).
   Anything built from logs carries data-logs="id,id" so the hover bubble can offer REMOVE. A shift is not a unit: logs and run hours are.
   FUTURE: a DOWNTIME tab goes in TABS below (reasons over time, by Draw, by operator, repeat causes). Not built yet. */
(function (root) {
  "use strict";
  var R, E, C, host, cache = {}, seq = 0;
  var THIN = 16;      // fewer run hours than this = thin data (same cutoff as ANALYZE)
  var PAL = ["#39ff6a", "#ffc23d", "#4dd0ff", "#ff6bd6", "#ff5f56", "#eaffea", "#b48cff", "#ff9a3d", "#9ad0a4"];

  /* ---------- small helpers ---------- */
  function num(v) { v = +v; return isFinite(v) ? v : 0; }
  function esc(s) { return C.esc(s); }
  function f0(v) { return C.n0(v); }
  function f1(v) { return C.n1(v); }
  function fc(v) { return R.fc(v); }
  function fp(v) { return v === null || v === undefined || !isFinite(v) ? "\u2013" : (Math.round(v * 10) / 10).toFixed(1) + "%"; }
  function pl(n, w) { return w + (Math.abs(n - 1) < 1e-9 ? "" : "s"); }
  function coilTxt(c) { return fc(c) + "\u00a0" + pl(c, "coil"); }
  function lbc(lbs, coils) { return f0(lbs) + " lb \u00b7 " + coilTxt(coils); }      // weight always with its coils
  function hrTxt(h) { return f1(h) + " run hr"; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function addDays(s, n) { var d = pd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function nDays(a, b) { return Math.round((pd(b) - pd(a)) / 864e5) + 1; }
  function today() { return ymd(new Date()); }
  function weekOf(s) { var d = pd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); }
  function monthOf(s) { return s.slice(0, 7); }
  var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function monthName(k) { var p = k.split("-"); return MON[+p[1] - 1] + " " + p[0]; }
  function dshort(s) { return C.day(s, true); }
  function rangeText(a, b) { return a === b ? C.day(a) : dshort(a) + " \u2013 " + C.day(b); }
  function lg(ids) { return R.lg({ ids: ids }); }
  function tipAttr(tip, why) { return ' data-tip="' + esc(tip) + '"' + (why ? ' data-why="' + esc(why) + '"' : ""); }
  function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function ss(k, v) { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(k) || "null"); sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function drawsOf(l) { return String(l.draws || "").split(",").filter(function (x) { return /^[1-9]$/.test(x); }); }
  function drawList(ds) { return ds.length ? ds.sort(function (a, b) { return a - b; }).map(function (d) { return "Draw " + d; }).join(", ") : "No Draw written"; }
  function thinTag(h) { return h < THIN ? ' <span class="thin">THIN</span>' : ""; }
  function arrow(v, goodUp) { if (v === null || !isFinite(v) || Math.abs(v) < 0.05) return '<span class="vw-flat">\u25b8 '; var up = v > 0, good = goodUp === null ? null : up === goodUp; return '<span class="' + (good === null ? "vw-flat" : good ? "vw-up" : "vw-dn") + '">' + (up ? "\u25b2" : "\u25bc") + " "; }

  /* ---------- data ---------- */
  function get(from, to) {
    var p = "/analyze?from=" + from + "&to=" + to;
    if (cache[p]) return Promise.resolve(cache[p]);
    return C.api(p).then(function (j) { cache[p] = j; return j; });
  }
  function getDates() {      // every date that has a log (for the day arrows): the light list, newest first, up to 1000 logs
    if (cache.dates) return Promise.resolve(cache.dates);
    return C.api("/logs?limit=1000").then(function (j) {
      var o = {}; (j.logs || []).forEach(function (l) { if (!(root.Excl && Excl.has(l.id))) o[l.shift_date] = 1; });
      cache.dates = Object.keys(o).sort(); return cache.dates;
    });
  }
  // one record per log: what every table below adds up
  function recs(A) {
    var cn = {}; (A.coils || []).forEach(function (c) { cn[c.log_id] = (cn[c.log_id] || 0) + R.coilsOf(c); });
    return (A.logs || []).map(function (l) {
      var h = num(l.net_hours);
      return { id: l.id, l: l, date: l.shift_date, op: R.crewName(l.operator) || "Unknown", label: String(l.shift_label || "").trim(), draws: drawsOf(l),
        lbs: num(l.total_lbs), coils: cn[l.id] || 0, hrs: h > 0 ? h : 0, goal: num(l.goal_lbs), grate: num(l.goal_lbhr), met: l.goal_met, down: num(l.downtime_minutes) };
    });
  }
  function tot(rs) {
    var t = { n: rs.length, lbs: 0, coils: 0, hrs: 0, hlbs: 0, rlbs: 0, goal: 0, down: 0, met: 0, under: 0, rated: 0, ghrs: 0, gr: 0, ids: [], ops: {}, draws: {}, days: {}, labels: {} };
    rs.forEach(function (r) {
      t.lbs += r.lbs; t.coils += r.coils; t.down += r.down; t.ids.push(r.id); t.ops[r.op] = 1; t.days[r.date] = 1; if (r.label) t.labels[r.label] = 1;
      r.draws.forEach(function (d) { t.draws[d] = 1; });
      if (r.hrs > 0) { t.hrs += r.hrs; t.hlbs += r.lbs; if (r.grate > 0) { t.ghrs += r.hrs; t.gr += r.grate * r.hrs; } }
      if (r.goal > 0) { t.goal += r.goal; t.rlbs += r.lbs; }
      if (r.met === 1) { t.met++; t.rated++; } else if (r.met === 0) { t.under++; t.rated++; }
    });
    t.lbhr = t.hrs > 0 ? t.hlbs / t.hrs : null; t.pct = t.goal > 0 ? t.rlbs / t.goal * 100 : null; t.goalRate = t.ghrs > 0 ? t.gr / t.ghrs : null;
    t.util = t.hrs + t.down / 60 > 0 ? t.hrs / (t.hrs + t.down / 60) * 100 : null;
    return t;
  }
  function groupRecs(rs, keyFn) {
    var m = {}, order = [];
    rs.forEach(function (r) { var ks = keyFn(r); (Array.isArray(ks) ? ks : [ks]).forEach(function (k) { if (!m[k]) { m[k] = []; order.push(k); } m[k].push(r); }); });
    return order.map(function (k) { var t = tot(m[k]); t.key = k; t.recs = m[k]; return t; });
  }
  function subset(A, keep) {      // the /analyze answer cut to some logs
    var ids = {}; (A.logs || []).forEach(function (l) { if (keep(l)) ids[l.id] = 1; });
    return { logs: (A.logs || []).filter(function (l) { return ids[l.id]; }), coils: (A.coils || []).filter(function (c) { return ids[c.log_id]; }),
      machines: (A.machines || []).filter(function (m) { return ids[m.log_id]; }), downtime: (A.downtime || []).filter(function (d) { return ids[d.log_id]; }) };
  }
  function people(op) { return String(op || "Unknown").split(", ").filter(Boolean); }

  /* ---------- the date picker shared by the period tabs ---------- */
  var RQ = [["last7", "7 DAYS"], ["thisweek", "THIS WEEK"], ["lastweek", "LAST WEEK"], ["thismonth", "THIS MONTH"], ["lastmonth", "LAST MONTH"], ["last30", "30 DAYS"], ["last90", "90 DAYS"], ["custom", "PICK DATES"]];
  var RG = ls("dataRangeV2"); if (!RG || !RQ.some(function (q) { return q[0] === RG.q; })) RG = { q: "last7", from: "", to: "" };
  function rangeNow() {
    if (RG.q === "custom" && RG.from && RG.to) return { from: RG.from, to: RG.to };
    if (RG.q === "last90" || RG.q === "custom") { var t = today(); return { from: addDays(t, RG.q === "custom" ? -29 : -89), to: t }; }
    return R.rangeOf(RG.q);
  }
  // the period before, for "vs before": the same weekdays last week, the same dates last month, else the same number of days right before
  function prevOf(r) {
    if (RG.q === "thisweek" || RG.q === "lastweek") return { from: addDays(r.from, -7), to: addDays(r.to, -7) };
    if (RG.q === "thismonth" || RG.q === "lastmonth") {
      var a = pd(r.from), b = pd(r.to), f = new Date(a.getFullYear(), a.getMonth() - 1, 1), end = new Date(a.getFullYear(), a.getMonth(), 0);
      var t = new Date(f.getFullYear(), f.getMonth(), Math.min(b.getDate(), end.getDate()));
      if (RG.q === "lastmonth") t = end;
      return { from: ymd(f), to: ymd(t) };
    }
    var n = nDays(r.from, r.to); return { from: addDays(r.from, -n), to: addDays(r.from, -1) };
  }
  function rangeHtml(extra) {
    var r = rangeNow();
    return '<div class="quick vw-q noprint">' + RQ.map(function (q) { return '<button type="button" data-rq="' + q[0] + '" class="' + (RG.q === q[0] ? "on" : "") + '">' + q[1] + '</button>'; }).join("") +
      '<button type="button" class="ghost" data-act="refresh">REFRESH</button></div>' +
      (RG.q === "custom" ? '<div class="row2 noprint"><div class="field"><label class="lbl" for="vw-from">From</label><input class="in" type="date" id="vw-from" value="' + esc(RG.from) + '"></div><div class="field"><label class="lbl" for="vw-to">To</label><input class="in" type="date" id="vw-to" value="' + esc(RG.to) + '"></div></div>' : "") +
      (extra || "") + '<p class="snote vw-range">' + esc(rangeText(r.from, r.to)) + '</p>';
  }
  function wireRange(redo) {
    each("[data-rq]", function (b) { b.onclick = function () {
      RG.q = b.dataset.rq;
      if (RG.q === "custom" && !(RG.from && RG.to)) { var t = today(); RG.from = addDays(t, -29); RG.to = t; }
      ls("dataRangeV2", RG); redo();
    }; });
    ["vw-from", "vw-to"].forEach(function (id) { var el = $(id); if (el) el.onchange = function () {
      var f = $("vw-from").value, t = $("vw-to").value; if (!pd(f) || !pd(t)) return; if (f > t) { var x = f; f = t; t = x; }
      RG.from = f; RG.to = t; ls("dataRangeV2", RG); redo();
    }; });
    each("[data-act=refresh]", function (b) { b.onclick = function () { cache = {}; redo(); }; });
  }

  /* ---------- building blocks ---------- */
  function $(id) { return document.getElementById(id); }
  function each(sel, f) { Array.prototype.forEach.call(host.querySelectorAll(sel), f); }
  function tile(label, value, sub, good, ids) {
    return '<div class="stat' + (good === true ? " good" : good === false ? " bad" : "") + '"' + (ids ? lg(ids) : "") + '><i>' + esc(label) + '</i><b>' + value + '</b><small>' + sub + '</small></div>';
  }
  // cols: [header, function(row) -> html, extra class]; rows carry .ids (data-logs) and optional .open (log id) / .go
  function table(cols, rows, o) {
    o = o || {};
    var h = '<div class="tblwrap"><table class="tbl' + (o.cls ? " " + o.cls : "") + '"><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c[0]) + '</th>'; }).join("") + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr' + lg(r.ids || []) + (r.open ? ' data-open="' + esc(r.open) + '" class="vw-click"' : r.go ? ' data-go="' + esc(r.go) + '" class="vw-click"' : r.thinRow ? ' class="thinrow"' : "") + '>' +
        cols.map(function (c) { return '<td' + (c[2] ? ' class="' + c[2] + '"' : "") + '>' + c[1](r) + '</td>'; }).join("") + '</tr>';
    });
    if (o.total) h += '<tr class="tot">' + cols.map(function (c) { return '<td>' + c[1](o.total) + '</td>'; }).join("") + '</tr>';
    return h + '</tbody></table></div>';
  }
  function pg(v) { return v === null || v === undefined ? '<span class="ng">no goal</span>' : fp(v); }
  function bar(label, right, pct, tip, why, ids, cls) {
    return '<div class="ovbar' + (cls ? " " + cls : "") + '"' + lg(ids || []) + tipAttr(tip, why) + '><div class="ovbl wrap"><span>' + label + '</span><b>' + right + '</b></div><div class="meter"><span style="width:' + Math.max(0, Math.min(100, pct)).toFixed(1) + '%"></span></div></div>';
  }
  function badge(r) {
    if (r.met === 1) return '<span class="badge met">GOAL MET</span>';
    if (r.met === 0) return '<span class="badge notmet">' + (r.goal > 0 ? Math.round(r.lbs / r.goal * 100) + "% OF GOAL" : "NOT MET") + '</span>';
    return '<span class="badge inc">' + (r.grate > 0 || r.goal > 0 ? "NOT FINISHED" : "NO GOAL SET") + '</span>';
  }
  function logCard(r) {
    var why = r.met === 0 ? underWhy(r.l) : "";
    return '<button type="button" class="logcard" data-open="' + esc(r.id) + '" data-logs="' + esc(r.id) + '"><div class="lc1"><b>' + esc(r.op) + '</b><span>' + esc(dshort(r.date)) + (r.label ? " \u00b7 " + esc(r.label) : "") + '</span></div>' +
      '<div class="lc2">' + badge(r) + r.draws.map(function (d) { return '<span class="tag">D' + d + '</span>'; }).join("") + (String(r.l.day_notes || "").trim() ? '<span class="tag">NOTES</span>' : "") + '</div>' +
      (why ? '<div class="why">' + esc(why) + '</div>' : "") +
      '<div class="lc3 four"><div><i>COILS</i><b>' + fc(r.coils) + '</b></div><div><i>LBS</i><b>' + f0(r.lbs) + '</b></div><div><i>LB/HR</i><b>' + (r.hrs > 0 ? f0(r.lbs / r.hrs) : "\u2013") + '</b></div><div><i>RUN HRS</i><b>' + (r.hrs > 0 ? f1(r.hrs) : "\u2013") + '</b></div></div></button>';
  }
  function underWhy(l) {
    var picks = E.underReasons(l), notes = String(l.day_notes || "").replace(/^Under goal:.*$/m, "").trim();
    if (picks.length) return picks.join(", ");
    if (notes) return notes.split("\n")[0];
    if (num(l.downtime_minutes) > 0) return "Downtime: " + Math.round(num(l.downtime_minutes)) + " min";
    return "NO REASON GIVEN";
  }
  // vertical bars (one per day/week/month) with an optional line (lb/hr) on its own scale
  function niceMax(v) { if (!(v > 0)) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p, st = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]; for (var i = 0; i < st.length; i++) if (n <= st[i] + 1e-9) return st[i] * p; return 10 * p; }
  function kfmt(v) { return v >= 1000 ? (Math.round(v / 100) / 10) + "k" : f0(v); }
  function barChart(pts, o) {
    o = o || {};
    var W = 640, H = 210, L = 44, Rr = 8, T = 14, B = 34, n = pts.length; if (!n) return "";
    var mx = niceMax(Math.max.apply(null, pts.map(function (p) { return p.v; }).concat([1]))), iw = W - L - Rr, ih = H - T - B, bw = iw / n;
    var y = function (v) { return T + ih - v / mx * ih; }, every = Math.ceil(n / 10), s = '<svg class="chart vchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.title || "chart") + '">';
    for (var g = 0; g <= 4; g++) { var gv = mx * g / 4; s += '<line class="grid" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + y(gv).toFixed(1) + '" y2="' + y(gv).toFixed(1) + '"/><text class="ax" x="' + (L - 4) + '" y="' + (y(gv) + 4).toFixed(1) + '" text-anchor="end">' + kfmt(gv) + '</text>'; }
    pts.forEach(function (p, i) {
      var x = L + i * bw, h = Math.max(p.v > 0 ? 1.5 : 0, p.v / mx * ih), col = p.color || "#39ff6a";
      s += '<g' + lg(p.ids || []) + tipAttr(p.tip, p.why) + '><rect x="' + (x + bw * 0.15).toFixed(1) + '" y="' + (T + ih - h).toFixed(1) + '" width="' + Math.max(1, bw * 0.7).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + col + '"/>' +
        '<rect x="' + x.toFixed(1) + '" y="' + T + '" width="' + bw.toFixed(1) + '" height="' + ih + '" fill="transparent"/></g>';
      if (i % every === 0) s += '<text class="ax" x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - B + 16) + '" text-anchor="middle">' + esc(p.x) + '</text>';
    });
    if (o.goalLine) { var gy = y(o.goalLine); if (o.goalLine <= mx) s += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '" stroke="#ffc23d" stroke-dasharray="6 4" stroke-width="1.5"/>'; }
    return s + '</svg>';
  }
  // lines: series [{name, color, pts:{key: {y, tip, why, ids}}}] over keys (x order), optional dashed goal value
  function lineChart(keys, labels, series, o) {
    o = o || {};
    var W = 640, H = 230, L = 48, Rr = 10, T = 14, B = 34, n = keys.length; if (!n) return "";
    var all = []; series.forEach(function (s) { keys.forEach(function (k) { if (s.pts[k] && s.pts[k].y !== null) all.push(s.pts[k].y); }); });
    if (o.goal) all.push(o.goal);
    if (!all.length) return '<div class="snote">No run hours in these dates.</div>';
    var mx = niceMax(Math.max.apply(null, all) * 1.05), iw = W - L - Rr, ih = H - T - B, X = function (i) { return L + (n === 1 ? iw / 2 : i * iw / (n - 1)); }, Y = function (v) { return T + ih - v / mx * ih; };
    var s = '<svg class="chart vchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.title || "chart") + '">', every = Math.ceil(n / 8);
    for (var g = 0; g <= 4; g++) { var gv = mx * g / 4; s += '<line class="grid" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(gv).toFixed(1) + '" y2="' + Y(gv).toFixed(1) + '"/><text class="ax" x="' + (L - 4) + '" y="' + (Y(gv) + 4).toFixed(1) + '" text-anchor="end">' + kfmt(gv) + '</text>'; }
    keys.forEach(function (k, i) { if (i % every === 0 || i === n - 1) s += '<text class="ax" x="' + X(i).toFixed(1) + '" y="' + (H - B + 16) + '" text-anchor="middle">' + esc(labels[i]) + '</text>'; });
    if (o.goal) s += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(o.goal).toFixed(1) + '" y2="' + Y(o.goal).toFixed(1) + '" stroke="#ffc23d" stroke-dasharray="6 4" stroke-width="1.5"/>';
    (o.seriesLast ? series.slice().sort(function (a, b) { return (a.name === o.seriesLast) - (b.name === o.seriesLast); }) : series).forEach(function (sr) {
      var d = "", pen = false;
      keys.forEach(function (k, i) { var p = sr.pts[k]; if (!p || p.y === null) { pen = false; return; } d += (pen ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.y).toFixed(1); pen = true; });
      if (d) s += '<path d="' + d + '" fill="none" stroke="' + sr.color + '" stroke-width="2.5"/>';
      keys.forEach(function (k, i) { var p = sr.pts[k]; if (!p || p.y === null) return;
        s += '<g' + lg(p.ids || []) + tipAttr(p.tip, p.why) + '><circle cx="' + X(i).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="5" fill="' + sr.color + '"/><circle cx="' + X(i).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="14" fill="transparent"/></g>'; });
    });
    s += '</svg><div class="legend">' + series.map(function (sr) { return '<span><i style="background:' + sr.color + '"></i>' + esc(sr.name) + '</span>'; }).join("") + (o.goal ? '<span><i class="dash" style="border-color:#ffc23d"></i>' + esc(o.goalName || "goal") + '</span>' : "") + '</div>';
    return s;
  }
  // day, week or month buckets for trend charts: by day up to 3 weeks, by week up to about 6 months, else by month
  function bucketsFor(r) {
    var n = nDays(r.from, r.to), unit = n <= 21 ? "day" : n <= 190 ? "week" : "month", keys = [], seen = {};
    for (var d = r.from; d <= r.to; d = addDays(d, 1)) { var k = unit === "day" ? d : unit === "week" ? weekOf(d) : monthOf(d); if (!seen[k]) { seen[k] = 1; keys.push(k); } }
    var key = function (date) { return unit === "day" ? date : unit === "week" ? weekOf(date) : monthOf(date); };
    var label = function (k) { if (unit === "month") return MON[+k.slice(5, 7) - 1].slice(0, 3); var d = pd(k); return (d.getMonth() + 1) + "/" + d.getDate(); };
    var name = function (k) { return unit === "day" ? C.day(k) : unit === "week" ? "Week of " + C.day(k) : monthName(k); };
    return { unit: unit, keys: keys, key: key, label: label, name: name };
  }
  function loading() { host.querySelector("#vwbody").innerHTML = '<p class="muted">Loading\u2026</p>'; }
  function failed(e) {
    if (e && e.message === "401") return;
    var b = host && host.querySelector("#vwbody"); if (b) b.innerHTML = '<div class="msg bad">Could not load: ' + esc(e && e.message === "Failed to fetch" ? "no connection to the database." : (e && e.message) || e) + '</div>';
  }
  function wireBody() {      // tap a log row or card to open it (same detail as LOGS: Revisit, delete, full coils)
    each("[data-open]", function (x) { x.addEventListener("click", function (ev) { if (ev.target.closest && ev.target.closest("a")) return; var r = idx[x.getAttribute("data-open")]; if (r && C.open) C.open(r.l); }); });
    each("[data-go]", function (x) { x.addEventListener("click", function () { openDay(x.getAttribute("data-go")); }); });
  }
  var idx = {};
  function index(rs) { idx = {}; rs.forEach(function (r) { idx[r.id] = r; }); }
  function openDay(d) { var s = ss("dataDailyV1") || {}; s.mode = "day"; s.day = d; ss("dataDailyV1", s); if (C.go) C.go("daily"); }

  /* ======================= DAILY SUMMARY ======================= */
  function daily() {
    var st = ss("dataDailyV1") || {}; st.mode = st.mode === "range" ? "range" : "day";
    var save = function () { ss("dataDailyV1", st); };
    var my = ++seq;
    host.innerHTML = '<h3 class="vw-title">DAILY SUMMARY</h3><div class="seg two noprint vw-mode"><button type="button" data-m="day" class="' + (st.mode === "day" ? "on" : "") + '">ONE DAY</button><button type="button" data-m="range" class="' + (st.mode === "range" ? "on" : "") + '">DATE RANGE</button></div><div id="vwnav"></div><div id="vwbody"><p class="muted">Loading\u2026</p></div>';
    each("[data-m]", function (b) { b.onclick = function () { st.mode = b.dataset.m; if (st.mode === "range" && !(st.from && st.to)) { st.to = st.day || today(); st.from = addDays(st.to, -6); } save(); daily(); }; });
    getDates().then(function (dates) {
      if (my !== seq) return;
      var last = dates.filter(function (d) { return d <= today(); }).pop() || today();
      if (!pd(st.day)) st.day = last;
      var nav = $("vwnav");
      if (st.mode === "day") {
        var prev = dates.filter(function (d) { return d < st.day; }).pop() || addDays(st.day, -1), next = dates.filter(function (d) { return d > st.day; })[0] || null;
        if (!next && st.day < today()) next = addDays(st.day, 1);
        nav.innerHTML = '<div class="vw-nav"><button type="button" id="vw-prev" aria-label="Previous day with logs" title="' + esc(C.day(prev)) + '">\u25c0</button>' +
          '<div class="vw-day"><b>' + esc(C.day(st.day)) + '</b><input class="in noprint" type="date" id="vw-date" value="' + esc(st.day) + '" aria-label="Pick a day"></div>' +
          '<button type="button" id="vw-next" aria-label="Next day with logs"' + (next ? ' title="' + esc(C.day(next)) + '"' : " disabled") + '>\u25b6</button></div>' +
          '<div class="seg two noprint"><button type="button" id="vw-latest"' + (st.day === last ? ' class="on"' : "") + '>LATEST DAY (' + esc(dshort(last).toUpperCase()) + ')</button><button type="button" class="ghost" data-act="refresh">REFRESH</button></div>' +
          '<p class="snote">The arrows skip days with no logs.</p>';
        $("vw-prev").onclick = function () { st.day = prev; save(); daily(); };
        if (next) $("vw-next").onclick = function () { st.day = next; save(); daily(); };
        $("vw-latest").onclick = function () { st.day = last; save(); daily(); };
        $("vw-date").onchange = function () { if (pd(this.value)) { st.day = this.value; save(); daily(); } };
        each("[data-act=refresh]", function (b) { b.onclick = function () { cache = {}; daily(); }; });
        return get(st.day, st.day).then(function (A) { if (my === seq) dailyBody(A, st.day, st.day); });
      }
      if (!pd(st.from) || !pd(st.to)) { st.to = last; st.from = addDays(last, -6); }
      nav.innerHTML = '<div class="row2 noprint" style="margin-top:10px"><div class="field"><label class="lbl" for="vw-df">From</label><input class="in" type="date" id="vw-df" value="' + esc(st.from) + '"></div><div class="field"><label class="lbl" for="vw-dt">To</label><input class="in" type="date" id="vw-dt" value="' + esc(st.to) + '"></div></div>' +
        '<div class="quick noprint">' + [["7", "7 DAYS"], ["14", "14 DAYS"], ["30", "30 DAYS"]].map(function (q) { return '<button type="button" data-dq="' + q[0] + '">' + q[1] + '</button>'; }).join("") + '<button type="button" class="ghost" data-act="refresh">REFRESH</button></div>' +
        '<p class="snote">' + esc(rangeText(st.from, st.to)) + '</p>';
      ["vw-df", "vw-dt"].forEach(function (id) { $(id).onchange = function () { var f = $("vw-df").value, t = $("vw-dt").value; if (!pd(f) || !pd(t)) return; if (f > t) { var x = f; f = t; t = x; } st.from = f; st.to = t; save(); daily(); }; });
      each("[data-dq]", function (b) { b.onclick = function () { st.to = last; st.from = addDays(last, 1 - +b.dataset.dq); save(); daily(); }; });
      each("[data-act=refresh]", function (b) { b.onclick = function () { cache = {}; daily(); }; });
      return get(st.from, st.to).then(function (A) { if (my === seq) dailyBody(A, st.from, st.to); });
    }).catch(failed);
  }
  function dailyBody(A, from, to) {
    var rs = recs(A), T = tot(rs), M = R.compute(A, { from: from, to: to }), one = from === to, h = "";
    index(rs);
    if (!rs.length) { host.querySelector("#vwbody").innerHTML = '<div class="msg">No production logs ' + (one ? "on " + esc(C.day(from)) : "from " + esc(rangeText(from, to))) + '.</div>'; return; }
    var ds = Object.keys(T.draws).sort(), ops = Object.keys(T.ops).sort();
    // the summary, in words
    var s = rs.length + " production " + pl(rs.length, "log") + " from " + ops.length + " " + pl(ops.length, "operator") + (ops.length ? " (" + ops.join("; ") + ")" : "") + " on " + drawList(ds.slice()) + ". ";
    s += "Made " + lbc(T.lbs, T.coils) + (T.hrs > 0 ? " in " + hrTxt(T.hrs) + ": " + f0(T.lbhr) + " lb/hr" : " (no run hours logged)") + (T.pct !== null ? ", " + fp(T.pct) + " of goal" : "") + ". ";
    if (T.rated) s += T.met + " of " + T.rated + " rated " + pl(T.rated, "log") + " made goal. ";
    s += T.down > 0 ? "Downtime " + f1(T.down / 60) + " hr" + (M.downReasons.length ? " (most: " + M.downReasons[0].label + ", " + f0(M.downReasons[0].v) + " min)" : "") + "." : "No downtime logged.";
    h += '<p class="vw-sum">' + esc(s) + '</p>';
    h += '<div class="stats ovstats vw-tiles">' +
      tile("Output", f0(T.lbs) + " lb", esc(coilTxt(T.coils)), null, T.ids) +
      tile("Run hours", f1(T.hrs), esc(rs.length + " " + pl(rs.length, "log")), null, T.ids) +
      tile("Avg lb/hr", f0(T.lbhr), T.goalRate ? "goal " + f0(T.goalRate) + " lb/hr" : "all lbs / all run hours", T.goalRate && T.lbhr !== null ? T.lbhr >= T.goalRate : null, T.ids) +
      tile("% of goal", T.pct !== null ? fp(T.pct) : "no goal", esc(T.met + " of " + T.rated + " rated logs met goal"), T.pct !== null ? T.pct >= 100 : null, T.ids) +
      tile("Downtime", f1(T.down / 60) + " hr", T.util !== null ? fp(T.util) + " running" : "no run hours", T.down > 0 ? false : null, T.ids) +
      tile("Coils drawn", fc(T.coils), T.coils > 0 ? "avg " + f0(T.lbs / T.coils) + " lb per coil" : "halves count as 1/2", null, T.ids) + '</div>';
    // who ran: one row per log on a day, one per operator over a range
    var opCols = [["Operator", function (r) { return esc(r.op || r.key) + (r.hrs !== undefined && !one ? thinTag(r.hrs) : ""); }],
      ["Shift", function (r) { return esc(r.label !== undefined ? r.label || "\u2013" : Object.keys(r.labels || {}).join(", ") || "\u2013"); }],
      ["Draws", function (r) { return esc((r.draws.length !== undefined ? r.draws : Object.keys(r.draws)).map(function (d) { return "D" + d; }).join(" ") || "\u2013"); }],
      ["Lbs", function (r) { return f0(r.lbs); }], ["Coils", function (r) { return fc(r.coils); }], ["Run hrs", function (r) { return r.hrs > 0 ? f1(r.hrs) : "\u2013"; }],
      ["Lb/hr", function (r) { return r.hrs > 0 ? f0(r.lbhr !== undefined ? r.lbhr : r.lbs / r.hrs) : "\u2013"; }],
      ["% goal", function (r) { return pg(r.pct !== undefined ? r.pct : r.goal > 0 ? r.lbs / r.goal * 100 : null); }]];
    h += '<h3 class="ovh">WHO RAN</h3>';
    if (one) h += table(opCols, rs.slice().sort(function (a, b) { return b.lbs - a.lbs; }).map(function (r) { return Object.assign({}, r, { ids: [r.id], open: r.id }); }), { total: Object.assign({}, T, { op: "All", label: "", draws: ds }) });
    else {
      var og = groupRecs(rs, function (r) { return r.op; }).sort(function (a, b) { return b.lbs - a.lbs; });
      h += table(opCols, og.map(function (g) { return Object.assign(g, { op: g.key }); }), { total: Object.assign({}, T, { op: "All", labels: {}, draws: T.draws }) });
    }
    h += '<p class="snote">' + (one ? "Tap a row to open that log (full coils, notes, Revisit). " : "") + 'Shift is the time-of-day label written on each log. Lb/hr = lbs \u00f7 run hours.</p>';
    // by Draw
    var ms = M.machines.filter(function (m) { return /^[1-9]$/.test(m.key); });
    if (ms.length) {
      h += '<h3 class="ovh">BY DRAW</h3>' + table([["Draw", function (m) { return esc(m.label); }], ["Lbs", function (m) { return f0(m.lbs); }], ["Coils", function (m) { return fc(m.coils); }],
        ["Run hrs", function (m) { return f1(m.hrs); }], ["Lb/hr", function (m) { return f0(m.lbhr); }], ["% goal", function (m) { return pg(m.pct); }], ["Down hrs", function (m) { return f1(m.downMin / 60); }],
        ["Operators", function (m) { return esc(m.opList.map(function (o) { return o.label; }).join("; ") || "\u2013"); }, "vw-wrap"]], ms.map(function (m) { return Object.assign(m, { ids: Object.keys(m.ids) }); }));
    }
    // day by day over a range
    if (!one) {
      var dg = groupRecs(rs, function (r) { return r.date; }).sort(function (a, b) { return a.key < b.key ? -1 : 1; });
      h += '<h3 class="ovh">DAY BY DAY</h3>' + table([["Date", function (d) { return esc(d.key === "All" ? "All" : dshort(d.key)); }], ["Logs", function (d) { return d.n; }], ["Lbs", function (d) { return f0(d.lbs); }], ["Coils", function (d) { return fc(d.coils); }],
        ["Run hrs", function (d) { return f1(d.hrs); }], ["Lb/hr", function (d) { return f0(d.lbhr); }], ["% goal", function (d) { return pg(d.pct); }], ["Down hrs", function (d) { return f1(d.down / 60); }]],
        dg.map(function (d) { d.go = d.key; return d; }), { total: Object.assign({}, T, { key: "All" }) }) + '<p class="snote">Tap a day to open its summary.</p>';
    }
    // downtime
    if (M.downReasons.length) {
      var dmx = M.downReasons[0].v, dsum = M.downReasons.reduce(function (a, x) { return a + x.v; }, 0);
      h += '<h3 class="ovh">DOWNTIME <span class="ovn">' + f1(T.down / 60) + ' hr</span></h3><div class="panel">' + M.downReasons.map(function (x) {
        var lbl = x.label;
        return bar(esc(lbl), f0(x.v) + " min \u00b7 " + Math.round(x.v / dsum * 100) + "%", x.v / dmx * 100, lbl + "\n" + f0(x.v) + " min \u00b7 " + Math.round(x.v / dsum * 100) + "% of downtime", "Minutes of downtime logged with this reason. The bar is sized against the biggest reason.", Object.keys(x.ids || {}));
      }).join("") + '</div>';
    }
    // notes: under-goal reasons, day notes, maintenance
    var notes = [];
    rs.forEach(function (r) {
      var who = r.op + " \u00b7 " + (r.draws.length ? r.draws.map(function (d) { return "D" + d; }).join(" ") : "no Draw") + (r.label ? " \u00b7 " + r.label : "") + (one ? "" : " \u00b7 " + dshort(r.date));
      if (r.met === 0) notes.push({ r: r, k: "UNDER GOAL", t: underWhy(r.l), who: who, cls: "bad" });
      var dn = String(r.l.day_notes || "").replace(/^Under goal:.*$/m, "").trim(); if (dn) notes.push({ r: r, k: "DAY NOTES", t: dn, who: who });
      var mt = String(r.l.maintenance || "").trim(); if (mt && !/^\s*(no|none|n\/?a|-+|ok|okay|good|nothing|all good)\.?\s*$/i.test(mt)) notes.push({ r: r, k: "MAINTENANCE", t: mt, who: who, cls: "warn" });
    });
    h += '<h3 class="ovh">NOTES <span class="ovn">' + notes.length + '</span></h3>';
    h += notes.length ? notes.map(function (n) { return '<div class="ovflag vw-note ' + (n.cls || "") + '" data-open="' + esc(n.r.id) + '" data-logs="' + esc(n.r.id) + '"><b>' + esc(n.k) + ' \u00b7 ' + esc(n.who) + '</b><span>' + esc(n.t) + '</span></div>'; }).join("") : '<div class="snote">No notes, no misses, no maintenance flagged.</div>';
    // the reports
    h += '<h3 class="ovh">PRODUCTION LOGS <span class="ovn">' + rs.length + '</span></h3>' + rs.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.lbs - a.lbs; }).slice(0, 60).map(logCard).join("") +
      (rs.length > 60 ? '<div class="snote">Showing 60 of ' + rs.length + '. The rest are in MORE \u203a LOGS.</div>' : "");
    host.querySelector("#vwbody").innerHTML = h; wireBody();
  }

  /* ======================= EXECUTIVE REPORT =======================
     Dec 16, 2026 (Daniel): rebuilt in five parts:
       1 SUMMARY (tons, lb/hr, % of goal, downtime vs uptime, vs the period before)
       2 PRODUCTION BREAKDOWN by TIME OF DAY / DAY / WEEK / MONTH (buttons)
       3 MACHINE UTILIZATION, production and downtime, per Draw
       -- page break --
       4 ALL DOWNTIME REASONS ranked by friction (hours lost), highest first
       -- page break --
       5 LAST QUARTER vs THIS QUARTER (calendar quarters, this one to date), weighted by run hours
       6 LB/HR AND FT/HR per Draw, from round coils with a finish size, vs the period before */
  var EX = ss("dataExecV1") || {};
  var SPLITS = [["tod", "TIME OF DAY"], ["day", "DAY"], ["week", "WEEK"], ["month", "MONTH"]];
  function tons(lbs) { var t = lbs / 2000; return (Math.round(t * 10) / 10).toFixed(1); }
  function f2(v) { return v === null || v === undefined || !isFinite(v) ? "\u2013" : (Math.round(v * 100) / 100).toFixed(2); }
  function quarterOf(s) { var d = pd(s), q = Math.floor(d.getMonth() / 3); return { y: d.getFullYear(), q: q + 1, from: ymd(new Date(d.getFullYear(), q * 3, 1)), end: ymd(new Date(d.getFullYear(), q * 3 + 3, 0)) }; }
  function prevQuarter(Q) { var d = pd(Q.from); d.setMonth(d.getMonth() - 3); return quarterOf(ymd(d)); }
  function qName(Q) { return "Q" + Q.q + " " + Q.y; }
  // time of day: the start time when the log has one, else the time-of-day label written on the log
  function todOf(l) {
    var s = String(l.shift_start || "").trim(), m = /^(\d{1,2}):(\d{2})/.exec(s);
    if (m) { var h = +m[1]; return h >= 4 && h < 14 ? "1st" : "3rd"; }
    var t = String(l.shift_label || "").trim().toLowerCase();
    if (!t) return "No time written";
    if (t === "1" || t === "1st" || t === "day" || t === "days" || /^\d{1,2}(:\d\d)?\s*a/.test(t)) return "1st";
    if (t === "3" || t === "3rd" || t === "night" || t === "nights" || /^\d{1,2}(:\d\d)?\s*p/.test(t)) return "3rd";
    if (t === "2" || t === "2nd") return "2nd";
    return "Other label";
  }
  var TOD_ORDER = ["1st", "2nd", "3rd", "Other label", "No time written"];
  function todName(k) { return k === "1st" ? "1st (starts morning)" : k === "3rd" ? "3rd (starts evening)" : k === "2nd" ? "2nd" : k; }
  function defaultSplit(r) { var n = nDays(r.from, r.to); return n <= 1 ? "tod" : n <= 31 ? "day" : n <= 120 ? "week" : "month"; }
  // downtime reasons straight from the /analyze downtime rows (with their reasons), same "No reason given" merge as report.js
  function downCauses(A) {
    var logs = {}, by = {}, rows = {};
    (A.logs || []).forEach(function (l) { logs[l.id] = l; });
    (A.downtime || []).forEach(function (d) { if (logs[d.log_id]) (rows[d.log_id] = rows[d.log_id] || []).push(d); });
    function add(reason, mn, id, draws) {
      var k = String(reason || "").trim(); k = !k || /^(no reason (given|written)|not broken out)$/i.test(k) ? "No reason given" : k;
      var x = by[k] || (by[k] = { label: k, min: 0, ids: {}, draws: {} });
      x.min += mn; x.ids[id] = 1; draws.forEach(function (dr) { x.draws[dr] = 1; });
    }
    Object.keys(logs).forEach(function (id) {
      var l = logs[id], dm = num(l.downtime_minutes), sum = 0;
      (rows[id] || []).forEach(function (d) {
        var mn = num(d.minutes); if (!(mn > 0)) return; sum += mn;
        var dr = d.draw !== null && d.draw !== undefined && d.draw !== "" && /^[1-9]$/.test(String(d.draw)) ? [String(d.draw)] : drawsOf(l);
        add(d.reason, mn, id, dr);
      });
      if (dm - sum > 0.5) add("", dm - sum, id, drawsOf(l));
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.min - a.min || (a.label < b.label ? -1 : 1); });
  }
  // PDF / print: the saved file is named after document.title, so use "Draw Room Production" while the Executive Report prints
  var DOC_TITLE = document.title;
  function printDoc() {
    document.title = "Draw Room Production";
    var back = function () { document.title = DOC_TITLE; window.removeEventListener("afterprint", back); };
    window.addEventListener("afterprint", back);
    try { window.print(); } catch (e) {}
    setTimeout(back, 1500);
  }
  window.addEventListener("beforeprint", function () { if (host.querySelector("#vw-print")) document.title = "Draw Room Production"; });
  window.addEventListener("afterprint", function () { document.title = DOC_TITLE; });
  function exec() {
    var my = ++seq, r = rangeNow(), p = prevOf(r), tq = quarterOf(today()), lq = prevQuarter(tq), tqTo = today() < tq.end ? today() : tq.end;
    host.innerHTML = '<h3 class="vw-title">EXECUTIVE REPORT</h3>' + rangeHtml('<div class="noprint vw-print"><button type="button" id="vw-print" class="big">PRINT / SAVE AS PDF</button></div>') + '<div id="vwbody"><p class="muted">Loading\u2026</p></div>';
    wireRange(exec);
    $("vw-print").onclick = function () { printDoc(); };
    Promise.all([get(r.from, r.to), get(p.from, p.to).catch(function () { return null; }), get(lq.from, lq.end).catch(function () { return null; }), get(tq.from, tqTo).catch(function () { return null; }), getDates().catch(function () { return []; })])
      .then(function (x) { if (my === seq) execBody(x[0], x[1], r, p, { lq: lq, tq: tq, tqTo: tqTo, LQ: x[2], TQ: x[3], first: (x[4] || [])[0] }); }).catch(failed);
  }
  function execBody(A, P, r, p, QQ) {
    var rs = recs(A), ps = P ? recs(P) : [], T = tot(rs), Q = tot(ps), M = R.compute(A, { from: r.from, to: r.to }), h = "";
    index(rs);
    var excl = root.Excl && Excl.count() ? " \u00b7 " + Excl.count() + " removed from this view" : "";
    h += '<div class="ex-head"><b>Executive report \u00b7 ' + esc(rangeText(r.from, r.to)) + '</b><span>vs ' + esc(rangeText(p.from, p.to)) + ' \u00b7 built ' + esc(C.day(today())) + excl + '</span></div>';
    h += '<div class="ex-phead"><div class="ex-ptitle">Draw Room Production</div><div class="ex-pdates">' + esc(rangeText(r.from, r.to)) + '</div><div class="ex-pmeta">Compared with ' + esc(rangeText(p.from, p.to)) + ' \u00b7 prepared ' + esc(C.day(today())) + excl + '</div></div>';
    /* ---- 1 SUMMARY ---- */
    h += '<h3 class="ovh ex-sec">1 \u00b7 SUMMARY</h3>';
    if (!rs.length) h += '<div class="msg">No production logs in these dates.</div>';
    else {
      var ch = function (a, b) { return b ? (a - b) / Math.abs(b) * 100 : null; };
      function dl(v, unit, goodUp, fmt) { if (!ps.length || v === null || !isFinite(v)) return ps.length ? "" : "nothing logged before"; return arrow(v, goodUp) + (fmt || f1)(Math.abs(v)) + unit + "</span> vs before"; }
      var downH = T.down / 60, pDownH = Q.down / 60;
      h += '<div class="stats ovstats vw-tiles ex-tiles ex-sum">' +
        tile("Output, tons", tons(T.lbs) + " t", esc(f0(T.lbs) + " lb \u00b7 " + coilTxt(T.coils)) + " <br>" + dl(ch(T.lbs, Q.lbs), "%", true), ps.length ? T.lbs >= Q.lbs : null, T.ids) +
        tile("Avg lb/hr", f0(T.lbhr), (T.goalRate ? "goal " + f0(T.goalRate) + " lb/hr" : "all lbs / all run hours") + " <br>" + dl(T.lbhr !== null && Q.lbhr !== null ? T.lbhr - Q.lbhr : null, " lb/hr", true, f0), T.lbhr !== null && Q.lbhr !== null ? T.lbhr >= Q.lbhr : null, T.ids) +
        tile("% of goal", T.pct !== null ? fp(T.pct) : "no goal", (T.rated ? esc(T.met + " of " + T.rated + " rated logs met goal") : "logs with a goal") + " <br>" + dl(T.pct !== null && Q.pct !== null ? T.pct - Q.pct : null, " pts", true), T.pct !== null ? T.pct >= 100 : null, T.ids) +
        tile("Downtime vs uptime", f1(downH) + " hr down", esc(f1(T.hrs) + " hr uptime (run hours)") + " <br>" + (T.util !== null ? fp(T.util) + " running" : "") + " <br>" + dl(ps.length && (Q.down || T.down) ? downH - pDownH : null, " hr", false), ps.length ? T.down <= Q.down : null, T.ids) +
        '</div>';
      h += '<p class="snote ex-ponly ex-pcount">' + esc(rs.length + " " + pl(rs.length, "log") + " \u00b7 " + Object.keys(T.days).length + " " + pl(Object.keys(T.days).length, "day") + " with production") + '</p>';
      h += '<p class="snote noprint">Tons are short tons (2,000 lb). Uptime = run hours (after breaks and downtime). Running % = run hours \u00f7 (run hours + down hours). ' +
        esc(rs.length + " " + pl(rs.length, "log") + " on " + Object.keys(T.days).length + " " + pl(Object.keys(T.days).length, "day")) + '.</p>';
      var hrsGap = Q.hrs > 0 ? Math.abs(T.hrs - Q.hrs) / Q.hrs * 100 : null;
      if (hrsGap !== null && hrsGap > 25) h += '<p class="snote noprint">Run hours differ ' + Math.round(hrsGap) + '% from the period before, so compare lb/hr and % of goal more than totals.</p>';

      /* ---- 2 PRODUCTION BREAKDOWN ---- */
      var split = SPLITS.some(function (s) { return s[0] === EX.split; }) ? EX.split : defaultSplit(r);
      h += '<h3 class="ovh ex-sec">2 \u00b7 PRODUCTION BREAKDOWN<span class="ex-ponly ex-bysplit"> \u00b7 BY ' + esc((SPLITS.filter(function (s) { return s[0] === split; })[0] || SPLITS[1])[1]) + '</span></h3><div class="seg noprint ex-split">' + SPLITS.map(function (s) { return '<button type="button" data-sp="' + s[0] + '" class="' + (split === s[0] ? "on" : "") + '">' + s[1] + '</button>'; }).join("") + '</div><div id="ex-bd"></div>';

      /* ---- 3 MACHINE UTILIZATION ---- */
      var ms = M.machines.filter(function (m) { return /^[1-9]$/.test(m.key) && (m.hrs > 0 || m.downMin > 0 || m.lbs > 0); }).sort(function (a, b) { return +a.key - +b.key; });
      h += '<div class="ex-keep"><h3 class="ovh ex-sec">3 \u00b7 MACHINE UTILIZATION</h3>';
      if (!ms.length) h += '<div class="snote">No Draw ran in these dates.</div>';
      else {
        var mrows = ms.map(function (m) { return Object.assign({}, m, { ids: Object.keys(m.ids) }); });
        // All = the shop totals from the summary (Draw run hours can add up to more when one log ran two Draws together)
        var tot2 = { label: "All", ids: T.ids, hrs: T.hrs, downMin: T.down, lbs: T.lbs, coils: T.coils, lbhr: T.lbhr, pct: T.pct, util: T.util };
        var sumHrs = mrows.reduce(function (a, m) { return a + m.hrs; }, 0);
        var untied = (M.machines.filter(function (m) { return m.key === "none"; })[0] || {}).downMin || 0;
        h += table([["Draw", function (m) { return esc(m.label) + (m.label !== "All" ? thinTag(m.hrs) : ""); }], ["Run hrs", function (m) { return f1(m.hrs); }], ["Down hrs", function (m) { return f1(m.downMin / 60); }],
          ["Running %", function (m) { return fp(m.util); }], ["Tons", function (m) { return tons(m.lbs); }], ["Lbs", function (m) { return f0(m.lbs); }], ["Coils", function (m) { return fc(m.coils); }],
          ["Lb/hr", function (m) { return f0(m.lbhr); }], ["% goal", function (m) { return pg(m.pct); }]], mrows, { total: tot2 });
        var mxL = Math.max.apply(null, mrows.map(function (m) { return m.lbs; }).concat([1])), mxD = Math.max.apply(null, mrows.map(function (m) { return m.downMin; }).concat([1]));
        h += '<div class="ex-two"><div><div class="lbl ovl">Production by Draw (tons)</div><div class="panel">' + mrows.map(function (m) {
          return bar(esc(m.label), tons(m.lbs) + " t \u00b7 " + esc(coilTxt(m.coils)), m.lbs / mxL * 100, m.label + "\n" + tons(m.lbs) + " tons \u00b7 " + lbc(m.lbs, m.coils) + "\n" + f1(m.hrs) + " run hr \u00b7 " + (m.lbhr !== null ? f0(m.lbhr) + " lb/hr" : "no hours"), "Pounds made on this Draw, shown in tons. The bar is sized against the Draw with the most.", m.ids); }).join("") + '</div></div>' +
          '<div><div class="lbl ovl">Downtime by Draw (hours)</div><div class="panel">' + mrows.map(function (m) {
            return bar(esc(m.label), f1(m.downMin / 60) + " hr down \u00b7 " + (m.util !== null ? fp(m.util) + " running" : "no hours"), m.downMin / mxD * 100, m.label + "\n" + f1(m.downMin / 60) + " hr down \u00b7 " + f1(m.hrs) + " hr running", "Downtime tied to this Draw. The bar is sized against the Draw with the most downtime.", m.ids, "ex-down"); }).join("") + '</div></div></div>';
        var noDraw = T.lbs - mrows.reduce(function (a, m) { return a + m.lbs; }, 0);
        h += '<p class="snote noprint">Running % = run hours \u00f7 (run hours + down hours) on that Draw. Lb/hr is per Draw: when one log runs two Draws, each Draw shows its own share of the pounds and hours.' +
          (untied > 0.5 ? " " + f1(untied / 60) + " hr of downtime is not tied to one Draw, so it counts in the summary but not on a Draw." : "") +
          (noDraw > 1 ? " " + f0(noDraw) + " lb has no Draw written." : "") + (sumHrs - T.hrs > 0.05 ? " All = the shop totals from the summary; the Draw run hours add up to " + f1(sumHrs) + " because some logs ran two Draws together." : "") + '</p>';
      }
    }

    if (rs.length) h += '</div>';   // ex-keep: machine table, charts and notes stay on one printed page

    /* ---- 4 ALL DOWNTIME REASONS (new printed page) ---- */
    var causes = downCauses(A), allMin = causes.reduce(function (a, x) { return a + x.min; }, 0);
    h += '<div class="ex-break"></div><h3 class="ovh ex-sec">4 \u00b7 DOWNTIME REASONS BY FRICTION</h3><p class="snote ex-sub noprint">' + esc(rangeText(r.from, r.to)) + ' \u00b7 ranked by friction (hours lost), highest first</p><p class="snote ex-sub ex-ponly">Ranked by hours lost, highest first</p>';
    if (!causes.length) h += '<div class="snote">No downtime logged in these dates.</div>';
    else {
      var crows = causes.map(function (x, i) { return { rank: i + 1, label: x.label, hrs: x.min / 60, share: allMin > 0 ? x.min / allMin * 100 : null, logs: Object.keys(x.ids).length,
        draws: Object.keys(x.draws).sort(function (a, b) { return a - b; }), ids: Object.keys(x.ids) }; });
      var ct = { rank: "", label: "All downtime", hrs: allMin / 60, share: 100, logs: (function () { var s = {}; causes.forEach(function (x) { Object.keys(x.ids).forEach(function (i) { s[i] = 1; }); }); return Object.keys(s).length; })(), draws: [], ids: [] };
      h += table([["#", function (x) { return x.rank; }], ["Reason", function (x) { return esc(x.label); }, "vw-wrap"], ["Hours lost", function (x) { return f1(x.hrs); }], ["% of downtime", function (x) { return x.share !== null ? Math.round(x.share) + "%" : "\u2013"; }],
        ["Logs", function (x) { return x.n !== undefined ? x.n : x.logs; }], ["Draws affected", function (x) { return x.label === "All downtime" ? "" : x.draws.length ? esc(drawList(x.draws.slice())) : "Not tied to one Draw"; }, "vw-wrap"]], crows, { total: ct });
      var mx = causes[0].min;
      h += '<div class="panel ex-cbars noprint">' + causes.map(function (x, i) { return bar((i + 1) + ". " + esc(x.label), f1(x.min / 60) + " hr \u00b7 " + Math.round(x.min / allMin * 100) + "%", x.min / mx * 100,
        x.label + "\n" + f1(x.min / 60) + " hr lost \u00b7 " + Math.round(x.min / allMin * 100) + "% of downtime\n" + Object.keys(x.ids).length + " " + pl(Object.keys(x.ids).length, "log"), "Friction = hours lost to this reason. The bar is sized against the biggest reason.", Object.keys(x.ids), "ex-down"); }).join("") + '</div>';
      h += '<p class="snote noprint">"No reason given" covers downtime where no reason was typed and downtime logged only as a total for the day with no reason. A downtime entry with no Draw written counts for every Draw on its log.</p>';
    }

    /* ---- 5 QUARTERS (new printed page) ---- */
    h += '<div class="ex-break"></div>' + quarterHtml(QQ);
    h += rateHtml(A, P);
    h += '<p class="snote ex-foot noprint">Lb/hr = lbs \u00f7 run hours (hours after breaks and downtime). % of goal counts logs that have a goal. THIN = under ' + THIN + ' run hours.</p>';
    host.querySelector("#vwbody").innerHTML = h; wireBody();
    if (rs.length) { execBreakdown(A, r); each("[data-sp]", function (b) { b.onclick = function () { EX.split = b.dataset.sp; ss("dataExecV1", EX); execBreakdown(A, r); each("[data-sp]", function (x) { x.className = x.dataset.sp === EX.split ? "on" : ""; }); }; }); }
  }
  function execBreakdown(A, r) {
    var box = host.querySelector("#ex-bd"); if (!box) return;
    var rs = recs(A), T = tot(rs), split = SPLITS.some(function (s) { return s[0] === EX.split; }) ? EX.split : defaultSplit(r), groups, note = "", nameOf, labOf;
    if (split === "tod") {
      var gs = groupRecs(rs, function (x) { return todOf(x.l); });
      gs.sort(function (a, b) { return TOD_ORDER.indexOf(a.key) - TOD_ORDER.indexOf(b.key); });
      groups = gs; nameOf = todName; labOf = function (k) { return k === "No time written" ? "No time" : k === "Other label" ? "Other" : k; };
      var byStart = rs.filter(function (x) { return /^\d{1,2}:\d\d/.test(String(x.l.shift_start || "").trim()); }).length, none = rs.filter(function (x) { return todOf(x.l) === "No time written"; }).length;
      note = "Time of day = when the log started: its start time when one was written (" + byStart + " of " + rs.length + " logs), otherwise the time-of-day label on the log (1st, day, 6a-6p = 1st; 3rd, night, 10pm-6am = 3rd)." +
        (none ? " " + none + " " + pl(none, "log") + " " + (none === 1 ? "has" : "have") + " neither, shown as No time written." : "");
    } else {
      var unit = split, keys = [], seen = {};
      for (var d = r.from; d <= r.to; d = addDays(d, 1)) { var k = unit === "day" ? d : unit === "week" ? weekOf(d) : monthOf(d); if (!seen[k]) { seen[k] = 1; keys.push(k); } }
      var key = function (date) { return unit === "day" ? date : unit === "week" ? weekOf(date) : monthOf(date); };
      var g = {}; groupRecs(rs, function (x) { return key(x.date); }).forEach(function (x) { g[x.key] = x; });
      groups = keys.map(function (k) { var x = g[k] || tot([]); x.key = k; return x; });
      while (groups.length > 1 && !groups[0].n) groups.shift();            // drop empty days/weeks/months at either end of the range
      while (groups.length > 1 && !groups[groups.length - 1].n) groups.pop();
      nameOf = function (k) { return unit === "day" ? C.day(k) : unit === "week" ? "Week of " + C.day(k) : monthName(k); };
      labOf = function (k) { if (unit === "month") return MON[+k.slice(5, 7) - 1].slice(0, 3); var dd = pd(k); return (dd.getMonth() + 1) + "/" + dd.getDate(); };
      note = unit === "week" ? "Weeks run Monday to Sunday; a week at either end may be cut by the dates picked." : unit === "month" ? "Calendar months; a month at either end may be cut by the dates picked." : "One row per day in the dates picked.";
    }
    var rows = groups.map(function (x) { x.name = nameOf(x.key); x.ids = x.ids || []; x.thinRow = x.hrs > 0 && x.hrs < THIN; return x; });
    var h = table([[split === "tod" ? "Time of day" : split === "day" ? "Day" : split === "week" ? "Week" : "Month", function (x) { return esc(x.name) + (x.n ? thinTag(x.hrs) : ""); }, "vw-wrap"],
      ["Logs", function (x) { return x.n; }], ["Tons", function (x) { return tons(x.lbs); }], ["Lbs", function (x) { return f0(x.lbs); }], ["Coils", function (x) { return fc(x.coils); }], ["Run hrs", function (x) { return f1(x.hrs); }],
      ["Lb/hr", function (x) { return x.lbhr !== null ? f0(x.lbhr) : "\u2013"; }], ["% goal", function (x) { return x.n ? pg(x.pct) : "\u2013"; }], ["Down hrs", function (x) { return f1(x.down / 60); }]], rows,
      { total: Object.assign({}, T, { name: "All", key: "All" }) });
    var withData = rows;
    h += '<div class="ex-two ex-bdcharts"><div><div class="lbl ovl">Output (tons)</div><div class="chartbox">' + barChart(withData.map(function (x) {
      return { x: labOf(x.key), v: x.lbs / 2000, ids: x.ids, color: x.pct !== null && x.pct < 100 ? "#ff9a3d" : "#39ff6a", tip: x.name + "\n" + tons(x.lbs) + " tons \u00b7 " + lbc(x.lbs, x.coils) + "\n" + f1(x.hrs) + " run hr \u00b7 " + x.n + " " + pl(x.n, "log"), why: "Tons = lbs \u00f7 2,000. Orange = under goal, green = at or over goal or no goal." }; }), { title: "Output in tons" }) + '</div></div>' +
      '<div><div class="lbl ovl">Lb/hr vs goal</div><div class="chartbox">' + lineChart(withData.map(function (x) { return x.key; }), withData.map(function (x) { return labOf(x.key); }),
        [{ name: "lb/hr", color: "#39ff6a", pts: (function () { var o = {}; withData.forEach(function (x) { if (x.lbhr !== null && x.hrs >= THIN) o[x.key] = { y: x.lbhr, ids: x.ids, tip: x.name + "\n" + f0(x.lbhr) + " lb/hr" + (x.goalRate ? " \u00b7 goal " + f0(x.goalRate) : "") + "\n" + f1(x.hrs) + " run hr", why: "Lbs \u00f7 run hours in this group. Groups under " + THIN + " run hours (THIN) are left off this line so one short run does not flatten it; the table still shows them." }; }); return o; })() },
         { name: "goal rate", color: "#ffc23d", pts: (function () { var o = {}; withData.forEach(function (x) { if (x.goalRate) o[x.key] = { y: x.goalRate, ids: x.ids, tip: x.name + "\ngoal " + f0(x.goalRate) + " lb/hr", why: "The goal rate on the logs, weighted by run hours." }; }); return o; })() }], { title: "Lb/hr", seriesLast: "lb/hr" }) + '</div></div></div>';
    h += '<p class="snote noprint">' + esc(note) + ' THIN = under ' + THIN + ' run hours.</p>';
    box.innerHTML = h; wireBody();
  }
  // weighted quarter numbers: everything is per run hour, so quarters with different amounts of running compare fairly
  function qStats(A) {
    var rs = A ? recs(A) : [], T = tot(rs), rh = 0, wp = 0, rhrs = 0;
    rs.forEach(function (x) { if (x.goal > 0 && x.hrs > 0) { rh += x.hrs; wp += x.lbs / x.goal * 100 * x.hrs; } });
    T.wpct = rh > 0 ? wp / rh : null; T.ratedHrs = rh;
    T.downPer100 = T.hrs > 0 ? (T.down / 60) / T.hrs * 100 : null;
    T.tonsPerHr = T.hrs > 0 ? (T.hlbs / 2000) / T.hrs : null;
    T.days = Object.keys(T.days).length;
    return T;
  }
  // feet = lbs / (2.67 × d²), d = finish diameter in inches. This section only: round coils with a usable finish size.
  var FT_K = 2.67;
  function finDia(s) {
    if (E && E.sizeNum) return E.sizeNum(s);
    var t = String(s || "").trim().replace(/\s*(?:"|''|in\.?|inch(?:es)?)$/i, "");
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(t)) return null;
    var v = parseFloat(t); return isFinite(v) && v > 0 && v < 10 ? v : null;
  }
  function coilFt(lbs, d) {
    if (!(lbs > 0) || !(d > 0)) return null;
    var ft = lbs / (FT_K * d * d);
    return isFinite(ft) && ft > 0 ? ft : null;
  }
  function emptyRate() { return { lbs: 0, ft: 0, hrs: 0, ids: {} }; }
  function rateDone(x) {
    x.lbhr = x.hrs > 0 ? x.lbs / x.hrs : null;
    x.fthr = x.hrs > 0 ? x.ft / x.hrs : null;
    x.ids = Object.keys(x.ids);
    return x;
  }
  // coil share of the log's run hours = coil weight / coil weights on that log (same split as Analyze parts)
  function ratePack(A) {
    var logs = {}, by = {}, all = 0, cov = 0, i;
    var draws = []; for (i = 1; i <= 9; i++) { draws.push(emptyRate()); draws[i - 1].draw = String(i); draws[i - 1].label = "Draw " + i; }
    var totR = emptyRate(); totR.label = "All"; totR.draw = "";
    (A && A.logs || []).forEach(function (l) { logs[l.id] = l; });
    (A && A.coils || []).forEach(function (c) { (by[c.log_id] = by[c.log_id] || []).push(c); });
    Object.keys(logs).forEach(function (id) {
      var l = logs[id], cs = by[id] || [], hrs = num(l.net_hours), wsum = 0;
      cs.forEach(function (c) { wsum += Math.max(num(c.weight) || 0, 0); });
      if (!cs.length) { all += Math.max(num(l.total_lbs) || 0, 0); return; }
      cs.forEach(function (c) {
        var w = Math.max(num(c.weight) || 0, 0); all += w;
        var d = String(c.shape || "").toLowerCase() === "shape" ? null : finDia(c.finish);
        var ft = coilFt(w, d); if (ft == null) return;
        cov += w;
        var share = wsum > 0 ? w / wsum : 1 / cs.length;
        var h = hrs > 0 ? hrs * share : 0;
        var dr = c.draw !== null && c.draw !== undefined && c.draw !== "" ? String(c.draw) : "";
        var targets = /^[1-9]$/.test(dr) ? [dr] : drawsOf(l);
        var k = targets.length || 1;
        totR.lbs += w; totR.ft += ft; totR.hrs += h; totR.ids[id] = 1;
        targets.forEach(function (t) {
          var row = draws[+t - 1]; if (!row) return;
          row.lbs += w / k; row.ft += ft / k; row.hrs += h / k; row.ids[id] = 1;
        });
      });
    });
    draws.forEach(rateDone); rateDone(totR);
    totR.cover = all > 0 ? cov / all * 100 : null;
    totR.covLbs = cov; totR.allLbs = all;
    return { draws: draws, tot: totR };
  }
  function rateChg(a, b, unit) {
    if (a === null || b === null || !isFinite(a) || !isFinite(b)) return "\u2013";
    var d = a - b;
    return arrow(d, true) + f0(Math.abs(d)) + unit + "</span>";
  }
  function rateHtml(A, P) {
    var cur = ratePack(A), prev = P ? ratePack(P) : null;
    var rows = cur.draws.map(function (r, i) {
      var p = prev ? prev.draws[i] : null;
      return { label: r.label, lbhr: r.lbhr, fthr: r.fthr, dlb: p ? r.lbhr : null, dft: p ? r.fthr : null,
        plb: p ? p.lbhr : null, pft: p ? p.fthr : null, ids: r.ids, thinRow: r.hrs > 0 && r.hrs < THIN };
    });
    var t = cur.tot, pt = prev ? prev.tot : null;
    var total = { label: "All", lbhr: t.lbhr, fthr: t.fthr, plb: pt ? pt.lbhr : null, pft: pt ? pt.fthr : null, ids: t.ids };
    var h = '<div class="ex-break"></div><div class="ex-keep"><h3 class="ovh ex-sec">6 \u00b7 LB/HR AND FT/HR</h3>';
    h += table([
      ["Draw", function (x) { return esc(x.label); }],
      ["Lb/hr", function (x) { return x.lbhr !== null ? f0(x.lbhr) : "\u2013"; }],
      ["Lb/hr vs before", function (x) { return rateChg(x.lbhr, x.plb, ""); }],
      ["Ft/hr", function (x) { return x.fthr !== null ? f0(x.fthr) : "\u2013"; }],
      ["Ft/hr vs before", function (x) { return rateChg(x.fthr, x.pft, ""); }]
    ], rows, { total: total, cls: "ex-rate" });
    function totCell(v) { return v > 0 ? f0(v) : "\u2013"; }
    h += '<div class="tblwrap"><table class="tbl ex-rate ex-rate-tot"><thead><tr><th></th><th>This period</th><th>Prior period</th></tr></thead><tbody>' +
      '<tr><td>Pounds</td><td>' + totCell(t.lbs) + '</td><td>' + totCell(pt ? pt.lbs : 0) + '</td></tr>' +
      '<tr><td>Feet</td><td>' + totCell(t.ft) + '</td><td>' + totCell(pt ? pt.ft : 0) + '</td></tr>' +
      '</tbody></table></div>';
    var cov = t.cover !== null ? Math.round(t.cover) + "% of pounds covered" : "no pounds to cover";
    h += '<p class="snote">' + esc(cov) + " (round coils with a finish size).</p></div>";
    return h;
  }
  function quarterHtml(QQ) {
    var L = qStats(QQ.LQ), Tt = qStats(QQ.TQ), lq = QQ.lq, tq = QQ.tq;
    var h = '<h3 class="ovh ex-sec">5 \u00b7 LAST QUARTER VS THIS QUARTER</h3><p class="snote ex-sub noprint">Calendar quarters, whatever dates are picked above: ' + esc(qName(lq)) + ' (' + esc(rangeText(lq.from, lq.end)) + ') vs ' +
      esc(qName(tq)) + ' to date (' + esc(rangeText(tq.from, QQ.tqTo)) + ')</p>' +
      '<p class="snote ex-sub ex-ponly">' + esc(qName(lq)) + ' (' + esc(rangeText(lq.from, lq.end)) + ') vs ' + esc(qName(tq)) + ' to date (' + esc(rangeText(tq.from, QQ.tqTo)) + '), weighted by run hours</p>';
    var rows = [
      ["Lb/hr (lbs \u00f7 run hrs)", function (x) { return x.lbhr !== null ? f0(x.lbhr) : "\u2013"; }, function (a, b) { return a !== null && b !== null ? b - a : null; }, " lb/hr", true, f0],
      ["% of goal (weighted by rated hrs)", function (x) { return x.wpct !== null ? fp(x.wpct) : "\u2013"; }, function (a, b) { return a !== null && b !== null ? b - a : null; }, " pts", true],
      ["Downtime per 100 run hrs", function (x) { return x.downPer100 !== null ? f1(x.downPer100) + " hr" : "\u2013"; }, function (a, b) { return a !== null && b !== null ? b - a : null; }, " hr", false],
      ["Running %", function (x) { return x.util !== null ? fp(x.util) : "\u2013"; }, function (a, b) { return a !== null && b !== null ? b - a : null; }, " pts", true],
      ["Tons per run hr", function (x) { return x.tonsPerHr !== null ? f2(x.tonsPerHr) : "\u2013"; }, function (a, b) { return a !== null && b !== null ? b - a : null; }, "", true, f2]
    ];
    var raw = [
      ["Output (tons)", function (x) { return x.n ? tons(x.lbs) + " t" : "\u2013"; }], ["Output (lbs \u00b7 coils)", function (x) { return x.n ? lbc(x.lbs, x.coils) : "\u2013"; }],
      ["Run hrs", function (x) { return x.n ? f1(x.hrs) : "\u2013"; }], ["Down hrs", function (x) { return x.n ? f1(x.down / 60) : "\u2013"; }],
      ["Logs \u00b7 days with logs", function (x) { return x.n ? x.n + " \u00b7 " + x.days : "\u2013"; }]
    ];
    function chg(d, unit, goodUp, fmt) { if (d === null || !isFinite(d)) return "\u2013"; return arrow(d, goodUp) + (fmt || f1)(Math.abs(d)) + unit + "</span>"; }
    var body = rows.map(function (rw) {
      var a, b;
      if (rw[0].indexOf("Lb/hr") === 0) { a = L.lbhr; b = Tt.lbhr; } else if (rw[0].indexOf("% of goal") === 0) { a = L.wpct; b = Tt.wpct; }
      else if (rw[0].indexOf("Downtime") === 0) { a = L.downPer100; b = Tt.downPer100; } else if (rw[0].indexOf("Running") === 0) { a = L.util; b = Tt.util; } else { a = L.tonsPerHr; b = Tt.tonsPerHr; }
      return '<tr><td class="vw-wrap">' + esc(rw[0]) + '</td><td>' + rw[1](L) + '</td><td>' + rw[1](Tt) + '</td><td>' + chg(a !== null && b !== null ? b - a : null, rw[3], rw[4], rw[5]) + '</td></tr>';
    }).join("") + '<tr class="tot"><td class="vw-wrap">Raw totals</td><td></td><td></td><td></td></tr>' + raw.map(function (rw) { return '<tr><td class="vw-wrap">' + esc(rw[0]) + '</td><td>' + rw[1](L) + '</td><td>' + rw[1](Tt) + '</td><td></td></tr>'; }).join("");
    h += '<div class="tblwrap"><table class="tbl ex-q"><thead><tr><th>Weighted by run hours</th><th>' + esc(qName(lq)) + '</th><th>' + esc(qName(tq)) + ' to date</th><th>Change</th></tr></thead><tbody>' + body + '</tbody></table></div>';
    var notes = [];
    if (!QQ.LQ || !QQ.TQ) notes.push("One of the quarters could not be loaded. Try REFRESH.");
    else if (!L.n) notes.push(qName(lq) + " has no production logs" + (QQ.first ? " (the earliest log is dated " + esc(C.day(QQ.first)) + ")" : "") + ", so there is nothing to compare with. Its numbers are left blank rather than filled in.");
    else if (L.hrs < THIN) notes.push(qName(lq) + " has only " + f1(L.hrs) + " run hours (THIN, under " + THIN + "), so treat the comparison with care.");
    if (Tt.n && Tt.hrs < THIN) notes.push(qName(tq) + " to date has only " + f1(Tt.hrs) + " run hours (THIN).");
    if (L.n && Tt.n) notes.push("Raw totals depend on how much was run; the weighted rows compare each run hour, so a shorter quarter to date is still a fair comparison.");
    notes.push(qName(tq) + " is to date: " + esc(rangeText(tq.from, QQ.tqTo)) + ". % of goal weighted by rated hrs = each log with a goal counts by its run hours.");
    h += notes.map(function (n) { return '<p class="snote noprint">' + n + '</p>'; }).join("");
    // print: one short line instead of the explanations
    var pn = [];
    if (!QQ.LQ || !QQ.TQ) pn.push("One of the quarters could not be loaded.");
    else if (!L.n) pn.push(qName(lq) + ": no production logs" + (QQ.first ? " (logs start " + esc(C.day(QQ.first)) + ")" : "") + ".");
    else if (L.hrs < THIN) pn.push(qName(lq) + ": only " + f1(L.hrs) + " run hours (THIN, under " + THIN + ").");
    if (Tt.n && Tt.hrs < THIN) pn.push(qName(tq) + " to date: only " + f1(Tt.hrs) + " run hours (THIN).");
    if (pn.length) h += '<p class="snote ex-ponly">' + pn.join(" ") + '</p>';
    return h;
  }

  /* ======================= BY OPERATOR ======================= */
  var OP = ls("dataOpV1") || {}; OP.mode = OP.mode === "person" ? "person" : "crew"; OP.sort = OP.sort || "pct"; OP.pick = Array.isArray(OP.pick) ? OP.pick : [];
  function operator() {
    var my = ++seq, r = rangeNow();
    host.innerHTML = '<h3 class="vw-title">BY OPERATOR</h3>' + rangeHtml('<div class="seg two noprint"><button type="button" data-om="crew" class="' + (OP.mode === "crew" ? "on" : "") + '">CREWS AS LOGGED</button><button type="button" data-om="person" class="' + (OP.mode === "person" ? "on" : "") + '">EACH PERSON</button></div>') + '<div id="vwbody"><p class="muted">Loading\u2026</p></div>';
    wireRange(operator);
    each("[data-om]", function (b) { b.onclick = function () { OP.mode = b.dataset.om; OP.pick = []; ls("dataOpV1", OP); operator(); }; });
    get(r.from, r.to).then(function (A) { if (my === seq) opBody(A, r); }).catch(failed);
  }
  function opBody(A, r) {
    var rs = recs(A), h = ""; index(rs);
    if (!rs.length) { host.querySelector("#vwbody").innerHTML = '<div class="msg">No production logs in these dates.</div>'; return; }
    var keyFn = OP.mode === "person" ? function (x) { return people(x.op); } : function (x) { return x.op; };
    var G = groupRecs(rs, keyFn), x0 = E.dayNum(r.from);
    G.forEach(function (g) {
      var best = null; g.recs.forEach(function (x) { if (x.hrs > 0 && (!best || x.lbs / x.hrs > best.lbs / best.hrs)) best = x; }); g.best = best;
      var st = E.progressStats(g.recs.map(function (x) { return { date: x.date, lbs: x.lbs, hours: x.hrs, lbhr: x.hrs > 0 ? x.lbs / x.hrs : null, goal: x.grate || null }; }), x0);
      g.trend = st.pct; g.trendN = st.shifts; g.lbhrList = g.recs.filter(function (x) { return x.hrs > 0; }).map(function (x) { return x.lbs / x.hrs; });
      g.avgLog = g.lbhrList.length ? g.lbhrList.reduce(function (a, b) { return a + b; }, 0) / g.lbhrList.length : null;
    });
    var sorts = { pct: function (a, b) { return (b.pct !== null ? b.pct : -1) - (a.pct !== null ? a.pct : -1); }, lbhr: function (a, b) { return (b.lbhr || 0) - (a.lbhr || 0); }, lbs: function (a, b) { return b.lbs - a.lbs; }, hrs: function (a, b) { return b.hrs - a.hrs; }, name: function (a, b) { return a.key.toLowerCase() < b.key.toLowerCase() ? -1 : 1; } };
    G.sort(function (a, b) { return (a.hrs < THIN) - (b.hrs < THIN) || (sorts[OP.sort] || sorts.pct)(a, b); });
    h += '<div class="vw-sortrow noprint"><label class="lbl" for="vw-sort">Sort by</label><select class="in" id="vw-sort">' + [["pct", "% of goal"], ["lbhr", "Lb/hr"], ["lbs", "Lbs"], ["hrs", "Run hours"], ["name", "Name"]].map(function (o) { return '<option value="' + o[0] + '"' + (OP.sort === o[0] ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select></div>';
    h += table([["Operator", function (g) { return esc(g.key) + thinTag(g.hrs); }], ["Logs", function (g) { return g.n; }], ["Run hrs", function (g) { return f1(g.hrs); }], ["Lbs", function (g) { return f0(g.lbs); }], ["Coils", function (g) { return fc(g.coils); }],
      ["Lb/hr", function (g) { return f0(g.lbhr); }], ["Goal lb/hr", function (g) { return g.goalRate ? f0(g.goalRate) : "\u2013"; }], ["% goal", function (g) { return pg(g.pct); }],
      ["Best lb/hr", function (g) { return g.best ? f0(g.best.lbs / g.best.hrs) + " <small class=\"ng\">" + esc(dshort(g.best.date)) + "</small>" : "\u2013"; }], ["Avg log lb/hr", function (g) { return f0(g.avgLog); }],
      ["Trend", function (g) { return g.trend === null || g.trend === undefined ? "\u2013" : (g.trend >= 0 ? '<span class="vw-up">\u25b2 ' : '<span class="vw-dn">\u25bc ') + f1(Math.abs(g.trend)) + "%</span>"; }]],
      G.map(function (g) { g.thinRow = g.hrs < THIN; return g; }));
    h += '<p class="snote">' + (OP.mode === "person" ? "EACH PERSON: a crew log counts in full for everyone on it, so these totals add up to more than the shop made. Rates are fair to compare. " : "Crews count as one, whatever order the names were typed. ") +
      'Lb/hr = all lbs \u00f7 all run hours. Avg log lb/hr = the plain average of each log\u2019s rate. Trend = best-fit line through each log\u2019s lb/hr, first to last. THIN = under ' + THIN + ' run hours.</p>';
    // hours worked
    var hm = Math.max.apply(null, G.map(function (g) { return g.hrs; }).concat([1]));
    h += '<h3 class="ovh">HOURS WORKED</h3><div class="panel">' + G.slice().sort(function (a, b) { return b.hrs - a.hrs; }).map(function (g) {
      return bar(esc(g.key), f1(g.hrs) + " run hr \u00b7 " + g.n + " " + pl(g.n, "log"), g.hrs / hm * 100, g.key + "\n" + f1(g.hrs) + " run hr \u00b7 " + lbc(g.lbs, g.coils), "Run hours on this operator\u2019s logs (hours after breaks and downtime).", g.ids); }).join("") + '</div>';
    // compare side by side
    var names = G.map(function (g) { return g.key; }), pick = OP.pick.filter(function (n) { return names.indexOf(n) >= 0; });
    if (!pick.length) pick = G.slice().sort(function (a, b) { return b.hrs - a.hrs; }).slice(0, Math.min(2, G.length)).map(function (g) { return g.key; });
    h += '<h3 class="ovh">COMPARE <span class="ovn">pick up to 4</span></h3><div class="chips noprint">' + names.map(function (n) { return '<button type="button" data-pk="' + esc(n) + '" class="' + (pick.indexOf(n) >= 0 ? "on" : "") + '">' + esc(n) + '</button>'; }).join("") + '</div>';
    var PG = pick.map(function (n) { return G.filter(function (g) { return g.key === n; })[0]; }).filter(Boolean);
    if (PG.length) {
      var rows = [["Logs", function (g) { return g.n; }], ["Run hrs", function (g) { return f1(g.hrs) + thinTag(g.hrs); }], ["Output", function (g) { return esc(lbc(g.lbs, g.coils)); }], ["Lb/hr", function (g) { return f0(g.lbhr); }],
        ["Goal lb/hr", function (g) { return g.goalRate ? f0(g.goalRate) : "\u2013"; }], ["% goal", function (g) { return pg(g.pct); }], ["Goal met", function (g) { return g.rated ? g.met + " of " + g.rated : "\u2013"; }],
        ["Best lb/hr", function (g) { return g.best ? f0(g.best.lbs / g.best.hrs) : "\u2013"; }], ["Avg log lb/hr", function (g) { return f0(g.avgLog); }], ["Downtime", function (g) { return f1(g.down / 60) + " hr"; }],
        ["Draws", function (g) { return esc(Object.keys(g.draws).sort().map(function (d) { return "D" + d; }).join(" ") || "\u2013"); }]];
      h += '<div class="tblwrap"><table class="tbl vw-cmp"><thead><tr><th></th>' + PG.map(function (g, i) { return '<th' + lg(g.ids) + '><i class="sw" style="background:' + PAL[i] + '"></i>' + esc(g.key) + '</th>'; }).join("") + '</tr></thead><tbody>' +
        rows.map(function (rw) { return '<tr><td>' + esc(rw[0]) + '</td>' + PG.map(function (g) { return '<td' + lg(g.ids) + '>' + rw[1](g) + '</td>'; }).join("") + '</tr>'; }).join("") + '</tbody></table></div>';
      var B = bucketsFor(r), goalW = 0, goalH = 0;
      var series = PG.map(function (g, i) { var pts = {};
        groupRecs(g.recs, function (x) { return B.key(x.date); }).forEach(function (b) { if (b.hrs > 0) pts[b.key] = { y: b.lbhr, ids: b.ids, tip: g.key + " \u00b7 " + B.name(b.key) + "\n" + f0(b.lbhr) + " lb/hr \u00b7 " + f1(b.hrs) + " run hr\n" + lbc(b.lbs, b.coils) + " \u00b7 " + b.n + " " + pl(b.n, "log") + (b.pct !== null ? "\n" + fp(b.pct) + " of goal" : ""), why: "Lbs \u00f7 run hours for this operator\u2019s logs in that " + B.unit + "." }; });
        if (g.goalRate) { goalW += g.goalRate * g.ghrs; goalH += g.ghrs; }
        return { name: g.key, color: PAL[i], pts: pts }; });
      h += '<div class="lbl ovl">Lb/hr by ' + B.unit + '</div><div class="chartbox">' + lineChart(B.keys, B.keys.map(B.label), series, { goal: goalH > 0 ? goalW / goalH : null, goalName: "goal rate (avg)", title: "Lb/hr by operator" }) + '</div>';
    }
    host.querySelector("#vwbody").innerHTML = h; wireBody();
    $("vw-sort").onchange = function () { OP.sort = this.value; ls("dataOpV1", OP); opBody(A, r); };
    each("[data-pk]", function (b) { b.onclick = function () {
      var n = b.getAttribute("data-pk"), i = pick.indexOf(n);
      if (i >= 0) pick.splice(i, 1); else { pick.push(n); if (pick.length > 4) pick.shift(); }
      OP.pick = pick.slice(); ls("dataOpV1", OP); opBody(A, r);
    }; });
  }

  /* ======================= BY MACHINE ======================= */
  var MC = ls("dataMachV1") || {}; MC.pick = Array.isArray(MC.pick) ? MC.pick : [];
  function machine() {
    var my = ++seq, r = rangeNow();
    host.innerHTML = '<h3 class="vw-title">BY MACHINE</h3>' + rangeHtml() + '<div id="vwbody"><p class="muted">Loading\u2026</p></div>';
    wireRange(machine);
    get(r.from, r.to).then(function (A) { if (my === seq) machBody(A, r); }).catch(failed);
  }
  function machBody(A, r) {
    var rs = recs(A), M = R.compute(A, { from: r.from, to: r.to }), h = ""; index(rs);
    var ms = M.machines.filter(function (m) { return /^[1-9]$/.test(m.key); });
    if (!ms.length) { host.querySelector("#vwbody").innerHTML = '<div class="msg">No Draw ran in these dates.</div>'; return; }
    ms.forEach(function (m) { m.ids = Object.keys(m.ids); m.thinRow = m.hrs < THIN; });
    h += table([["Draw", function (m) { return esc(m.label) + thinTag(m.hrs); }], ["Logs", function (m) { return m.shifts; }], ["Run hrs", function (m) { return f1(m.hrs); }], ["Lbs", function (m) { return f0(m.lbs); }], ["Coils", function (m) { return fc(m.coils); }],
      ["Lb/hr", function (m) { return f0(m.lbhr); }], ["Goal lb/hr", function (m) { return m.goalRate ? f0(m.goalRate) : "\u2013"; }], ["% goal", function (m) { return pg(m.pct); }], ["Down hrs", function (m) { return f1(m.downMin / 60); }],
      ["Running %", function (m) { return fp(m.util); }], ["Share", function (m) { return fp(m.share); }]], ms);
    var none = M.machines.filter(function (m) { return m.key === "none"; })[0];
    h += '<p class="snote">Lb/hr is per machine: when one person runs two Draws, each shows its own share (split by coil weight). % goal only counts logs with a goal rate on that Draw. Share = share of all lbs.' + (none && none.lbs > 0 ? " " + lbc(none.lbs, none.coils) + " had no Draw written and is left out here." : "") + '</p>';
    // lb/hr against goal
    var lm = Math.max.apply(null, ms.map(function (m) { return Math.max(m.lbhr || 0, m.goalRate || 0); }).concat([1]));
    h += '<h3 class="ovh">LB/HR VS GOAL</h3><div class="panel">' + ms.map(function (m) {
      return bar(esc(m.label) + thinTag(m.hrs), f0(m.lbhr) + " lb/hr" + (m.goalRate ? " \u00b7 goal " + f0(m.goalRate) : ""), (m.lbhr || 0) / lm * 100, m.label + "\n" + f0(m.lbhr) + " lb/hr" + (m.goalRate ? " vs goal " + f0(m.goalRate) : "") + "\n" + lbc(m.lbs, m.coils) + " \u00b7 " + f1(m.hrs) + " run hr", "Lbs \u00f7 run hours on this Draw. The bar is sized against the fastest Draw (or the highest goal rate).", m.ids, m.pct !== null && m.pct < 100 ? "vw-under" : ""); }).join("") + '</div>';
    // running vs down
    h += '<h3 class="ovh">RUNNING VS DOWN</h3><div class="panel">' + ms.map(function (m) { var tt = m.hrs + m.downMin / 60;
      return bar(esc(m.label), (m.util !== null ? Math.round(m.util) + "% running" : "no hours") + " \u00b7 " + f1(m.downMin / 60) + " hr down", tt > 0 ? m.hrs / tt * 100 : 0, m.label + "\n" + f1(m.hrs) + " hr running \u00b7 " + f1(m.downMin / 60) + " hr down", "Running % = run hours \u00f7 (run hours + down hours).", m.ids); }).join("") + '</div>';
    // trend: lb/hr by week (or day) for the Draws picked
    var keys = ms.map(function (m) { return m.key; }), pick = MC.pick.filter(function (k) { return keys.indexOf(k) >= 0; });
    if (!pick.length) pick = ms.slice().sort(function (a, b) { return b.hrs - a.hrs; }).slice(0, Math.min(3, ms.length)).map(function (m) { return m.key; });
    var B = bucketsFor(r), per = {};
    B.keys.forEach(function (k) { var sub = subset(A, function (l) { return B.key(l.shift_date) === k; }); if (!sub.logs.length) return;
      R.compute(sub, {}).machines.forEach(function (m) { (per[m.key] = per[m.key] || {})[k] = m; }); });
    h += '<h3 class="ovh">LB/HR BY ' + B.unit.toUpperCase() + ' <span class="ovn">pick Draws</span></h3><div class="chips noprint">' + ms.map(function (m) { return '<button type="button" data-mk="' + m.key + '" class="' + (pick.indexOf(m.key) >= 0 ? "on" : "") + '">' + esc(m.label) + '</button>'; }).join("") + '</div>';
    h += '<div class="chartbox">' + lineChart(B.keys, B.keys.map(B.label), pick.map(function (k, i) { var pts = {}, lab = "Draw " + k;
      Object.keys(per[k] || {}).forEach(function (bk) { var m = per[k][bk]; if (m.hrs > 0) pts[bk] = { y: m.lbhr, ids: Object.keys(m.ids), tip: lab + " \u00b7 " + B.name(bk) + "\n" + f0(m.lbhr) + " lb/hr \u00b7 " + f1(m.hrs) + " run hr\n" + lbc(m.lbs, m.coils) + (m.pct !== null ? " \u00b7 " + fp(m.pct) + " of goal" : ""), why: "Lbs \u00f7 run hours on this Draw in that " + B.unit + "." }; });
      return { name: lab, color: PAL[(+k - 1) % PAL.length], pts: pts }; }), { title: "Lb/hr by Draw" }) + '</div>';
    // each Draw: who ran it, what stopped it
    h += '<h3 class="ovh">EACH DRAW</h3>' + ms.map(function (m) {
      return '<details class="panel vw-det"' + lg(m.ids) + '><summary><b>' + esc(m.label) + '</b><span>' + esc(lbc(m.lbs, m.coils)) + ' \u00b7 ' + f1(m.hrs) + ' run hr</span></summary>' +
        '<div class="lbl ovl">Operators (share of run hours)</div>' + (m.opList.length ? '<ul class="list vw-ul">' + m.opList.map(function (o) { return '<li>' + esc(o.label) + ': ' + f1(o.v) + ' hr (' + Math.round(o.share) + '%)</li>'; }).join("") + '</ul>' : '<div class="snote">No run hours logged.</div>') +
        '<div class="lbl ovl">Downtime reasons</div>' + (m.reasonList.length ? '<ul class="list vw-ul">' + m.reasonList.map(function (x) { return '<li>' + esc(x.label) + ': ' + f0(x.v) + ' min</li>'; }).join("") + '</ul>' : '<div class="snote">None tied to this Draw.</div>') + '</details>';
    }).join("");
    host.querySelector("#vwbody").innerHTML = h; wireBody();
    each("[data-mk]", function (b) { b.onclick = function () { var k = b.dataset.mk, i = pick.indexOf(k); if (i >= 0) pick.splice(i, 1); else pick.push(k); MC.pick = pick.slice(); ls("dataMachV1", MC); machBody(A, r); }; });
  }

  /* ======================= BY CUSTOMER ======================= */
  function customer() {
    var my = ++seq, r = rangeNow();
    host.innerHTML = '<h3 class="vw-title">BY CUSTOMER</h3>' + rangeHtml() + '<div id="vwbody"><p class="muted">Loading\u2026</p></div>';
    wireRange(customer);
    get(r.from, r.to).then(function (A) { if (my === seq) custBody(A, r); }).catch(failed);
  }
  function custBody(A, r) {
    var rs = recs(A), h = ""; index(rs);
    if (!rs.length) { host.querySelector("#vwbody").innerHTML = '<div class="msg">No production logs in these dates.</div>'; return; }
    var parts = E.buildParts(A), g = {}, order = [];
    parts.forEach(function (p) {
      var k = p.cust || "Unknown", x = g[k];
      if (!x) { x = g[k] = { key: k, lbs: 0, coils: 0, hrs: 0, rl: 0, rh: 0, ids: {}, draws: {}, ops: {} }; order.push(k); }
      x.lbs += p.lbs || 0; x.coils += p.coils || 0; x.hrs += p.hours || 0; x.ids[p.log_id] = 1; if (p.draw) x.draws[p.draw] = (x.draws[p.draw] || 0) + (p.lbs || 0); x.ops[p.op ? R.crewName(p.op) : "Unknown"] = (x.ops[p.op ? R.crewName(p.op) : "Unknown"] || 0) + (p.lbs || 0);
      if (p.rated) { x.rl += p.lbs; x.rh += p.hours; }
    });
    var L = order.map(function (k) { var x = g[k]; x.lbhr = x.rh > 0 ? x.rl / x.rh : null; x.idl = Object.keys(x.ids); x.n = x.idl.length; return x; });
    var all = L.reduce(function (a, x) { return a + x.lbs; }, 0); L.forEach(function (x) { x.share = all > 0 ? x.lbs / all * 100 : 0; x.thinRow = x.hrs < THIN; });
    L.sort(function (a, b) { return (a.key === "Unknown") - (b.key === "Unknown") || b.lbs - a.lbs; });
    var known = L.filter(function (x) { return x.key !== "Unknown"; });
    h += table([["Customer", function (x) { return esc(x.key) + (x.key !== "Unknown" ? thinTag(x.hrs) : ""); }], ["Logs", function (x) { return x.n; }], ["Lbs", function (x) { return f0(x.lbs); }], ["Coils", function (x) { return fc(x.coils); }],
      ["Run hrs", function (x) { return f1(x.hrs); }], ["Lb/hr", function (x) { return f0(x.lbhr); }], ["Share", function (x) { return fp(x.share); }],
      ["Draws", function (x) { return esc(Object.keys(x.draws).sort().map(function (d) { return "D" + d; }).join(" ") || "\u2013"); }]], L.map(function (x) { x.ids = x.idl; return x; }));
    h += '<p class="snote">Customer is the code typed on the job card. Coil rows without one show as Unknown' + (known.length ? "" : " (no codes in these dates yet)") + '. Run hours are each log\u2019s hours split across its coil rows by weight, so a log that ran two customers splits its hours. Logs counts every log with a coil for that customer.</p>';
    var mx = Math.max.apply(null, L.map(function (x) { return x.lbs; }).concat([1]));
    h += '<h3 class="ovh">SHARE OF OUTPUT</h3><div class="panel">' + L.map(function (x) {
      return bar(esc(x.key), f0(x.lbs) + " lb \u00b7 " + coilTxt(x.coils) + " \u00b7 " + Math.round(x.share) + "%", x.lbs / mx * 100, x.key + "\n" + lbc(x.lbs, x.coils) + " \u00b7 " + Math.round(x.share) + "% of output\n" + f1(x.hrs) + " run hr" + (x.lbhr ? " \u00b7 " + f0(x.lbhr) + " lb/hr" : ""), "Pounds from coil rows with this customer code. Bars are sized against the biggest customer.", x.idl); }).join("") + '</div>';
    if (known.length) h += '<h3 class="ovh">EACH CUSTOMER</h3>' + known.map(function (x) {
      var top = function (o) { return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }).map(function (k) { return esc(/^\d$/.test(k) ? "Draw " + k : k) + " " + f0(o[k]) + " lb"; }).join(", "); };
      return '<details class="panel vw-det"' + lg(x.idl) + '><summary><b>' + esc(x.key) + '</b><span>' + esc(lbc(x.lbs, x.coils)) + '</span></summary><div class="lbl ovl">Draws</div><p class="vw-p">' + (top(x.draws) || "\u2013") + '</p><div class="lbl ovl">Operators</div><p class="vw-p">' + (top(x.ops) || "\u2013") + '</p></details>';
    }).join("");
    host.querySelector("#vwbody").innerHTML = h; wireBody();
  }

  /* ======================= BY DATE ======================= */
  var DT = ls("dataDateV1") || {}; DT.unit = ["day", "week", "month"].indexOf(DT.unit) >= 0 ? DT.unit : "day";
  function bydate() {
    var my = ++seq, r = rangeNow();
    host.innerHTML = '<h3 class="vw-title">BY DATE</h3>' + rangeHtml('<div class="seg noprint">' + [["day", "DAY"], ["week", "WEEK"], ["month", "MONTH"]].map(function (u) { return '<button type="button" data-du="' + u[0] + '" class="' + (DT.unit === u[0] ? "on" : "") + '">' + u[1] + '</button>'; }).join("") + '</div>') + '<div id="vwbody"><p class="muted">Loading\u2026</p></div>';
    wireRange(bydate);
    each("[data-du]", function (b) { b.onclick = function () { DT.unit = b.dataset.du; ls("dataDateV1", DT); bydate(); }; });
    get(r.from, r.to).then(function (A) { if (my === seq) dateBody(A, r); }).catch(failed);
  }
  function dateBody(A, r) {
    var rs = recs(A), T = tot(rs), h = "", u = DT.unit; index(rs);
    if (!rs.length) { host.querySelector("#vwbody").innerHTML = '<div class="msg">No production logs in these dates.</div>'; return; }
    var kf = u === "day" ? function (x) { return x.date; } : u === "week" ? function (x) { return weekOf(x.date); } : function (x) { return monthOf(x.date); };
    var G = groupRecs(rs, kf), gm = {}; G.forEach(function (g) { gm[g.key] = g; });
    // calendar: one month grid per month, each day shows lbs and % of goal; tap a day for its summary
    if (u === "day") {
      var months = [], seen = {}; for (var d = r.from; d <= r.to; d = addDays(d, 1)) if (!seen[monthOf(d)]) { seen[monthOf(d)] = 1; months.push(monthOf(d)); }
      if (months.length <= 4) h += months.map(function (mk) {
        var first = pd(mk + "-01"), lead = (first.getDay() + 6) % 7, dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), c = "";
        for (var i = 0; i < lead; i++) c += '<div class="cd empty"></div>';
        for (var dd = 1; dd <= dim; dd++) {
          var k = mk + "-" + pad(dd), g = gm[k], inR = k >= r.from && k <= r.to;
          var cls = !g ? "" : g.pct === null ? " nogoal" : g.pct >= 100 ? " met" : " under";
          c += g ? '<button type="button" class="cd' + cls + '" data-go="' + k + '"' + lg(g.ids) + ' aria-label="' + esc(C.day(k) + ": " + lbc(g.lbs, g.coils)) + '"><span class="cdn">' + dd + '</span><b>' + kfmt(g.lbs) + '</b><small>' + fc(g.coils) + 'c' + (g.pct !== null ? " \u00b7 " + Math.round(g.pct) + "%" : "") + '</small></button>'
            : '<div class="cd' + (inR ? "" : " out") + '"><span class="cdn">' + dd + '</span></div>';
        }
        return '<div class="lbl ovl">' + esc(monthName(mk)) + '</div><div class="cal">' + ["M", "T", "W", "T", "F", "S", "S"].map(function (w) { return '<div class="cdh">' + w + '</div>'; }).join("") + c + '</div>';
      }).join("") + '<p class="snote">Each day: lbs, coils (c) and % of goal. Green = at or over goal, red = under, gray = no goal. Tap a day for its summary.</p>';
    }
    var name = function (k) { return k === "All" ? "All" : u === "day" ? dshort(k) : u === "week" ? "Wk of " + dshort(k) : monthName(k); };
    G.sort(function (a, b) { return a.key < b.key ? 1 : -1; });
    h += '<h3 class="ovh">' + (u === "day" ? "EACH DAY" : u === "week" ? "EACH WEEK (MON\u2013SUN)" : "EACH MONTH") + '</h3>' +
      table([[u === "day" ? "Date" : u === "week" ? "Week" : "Month", function (g) { return esc(name(g.key)); }], ["Logs", function (g) { return g.n; }], ["Operators", function (g) { return Object.keys(g.ops).length; }],
        ["Run hrs", function (g) { return f1(g.hrs); }], ["Lbs", function (g) { return f0(g.lbs); }], ["Coils", function (g) { return fc(g.coils); }], ["Lb/hr", function (g) { return f0(g.lbhr); }],
        ["% goal", function (g) { return pg(g.pct); }], ["Down hrs", function (g) { return f1(g.down / 60); }], ["Goal met", function (g) { return g.rated ? g.met + "/" + g.rated : "\u2013"; }]],
        G.map(function (g) { if (u === "day") g.go = g.key; return g; }), { total: Object.assign({}, T, { key: "All" }) });
    var B = { keys: G.slice().reverse().map(function (g) { return g.key; }) };
    h += '<h3 class="ovh">OUTPUT BY ' + u.toUpperCase() + '</h3><div class="chartbox">' + barChart(B.keys.map(function (k) { var g = gm[k];
      return { x: u === "month" ? MON[+k.slice(5, 7) - 1].slice(0, 3) : (pd(k).getMonth() + 1) + "/" + pd(k).getDate(), v: g.lbs, ids: g.ids, color: g.pct === null ? "#5f7a63" : g.pct >= 100 ? "#39ff6a" : "#ff5f56",
        tip: name(k) + "\n" + lbc(g.lbs, g.coils) + "\n" + f1(g.hrs) + " run hr \u00b7 " + f0(g.lbhr) + " lb/hr" + (g.pct !== null ? " \u00b7 " + fp(g.pct) + " of goal" : ""), why: "Pounds from every log dated in this " + u + ". Green = at or over goal, red = under, gray = no goal." }; }), { title: "Output by " + u }) + '</div>';
    host.querySelector("#vwbody").innerHTML = h; wireBody();
  }

  /* ---------- the tabs ---------- */
  var TABS = { daily: daily, exec: exec, operator: operator, machine: machine, customer: customer, date: bydate
    // , downtime: downtime     <- FUTURE: the DOWNTIME tab (index.html has the button commented out next to BY DATE)
  };
  function show(name, el, ctx) {
    host = el; C = ctx; R = root.Report; E = root.Analyze && root.Analyze.engine;
    if (!R || !E) { host.innerHTML = '<div class="msg bad">The page did not load fully. Reload it.</div>'; return; }
    (TABS[name] || daily)();
  }
  root.Views = { show: show, has: function (n) { return !!TABS[n]; }, reset: function () { cache = {}; },
    _t: { recs: recs, tot: tot, prevOf: prevOf, bucketsFor: bucketsFor, ratePack: ratePack } };
})(window);
