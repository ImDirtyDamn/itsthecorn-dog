/* HOME tab for the Master Log: the week at a glance for the supervisor.
   Reads only (admin passcode): GET /analyze for this period (and, only when COMPARE is switched on, the period to compare with),
   and GET /logs/:id for the shifts that had downtime (for the reasons). The numbers come from the same engine as the REPORT tab
   (Report.compute), so HOME, REPORT and the PDF always agree. Tapping a shift opens it, same as the LOGS tab. */
(function (root) {
  "use strict";
  var LS = "overviewRangeV1", RANGES = [["thisweek", "THIS WEEK"], ["lastweek", "LAST WEEK"], ["last7", "7 DAYS"]];
  var TRIVIAL = /^\s*(no|none|n\/?a|-+|ok|okay|good|nothing|all good)\.?\s*$/i;

  /* ---- pure helpers (tested in node) ---- */
  function num(v) { v = +v; return isFinite(v) ? v : 0; }
  // same day, same crew, at least one Draw in common = probably the same shift sent twice (tracker + scanned sheet)
  function duplicates(logs) {
    var R = root.Report || (typeof require === "function" ? require("./report.js") : null), out = [];
    logs.forEach(function (a, i) {
      logs.slice(i + 1).forEach(function (b) {
        if (a.shift_date !== b.shift_date || R.crewName(a.operator).toLowerCase() !== R.crewName(b.operator).toLowerCase()) return;
        var da = String(a.draws || "").split(",").filter(Boolean), db = String(b.draws || "").split(",").filter(Boolean);
        var both = da.filter(function (x) { return db.indexOf(x) >= 0; });
        if (both.length) out.push({ a: a, b: b, draws: both });
      });
    });
    return out;
  }
  function maintenance(logs) {
    return logs.filter(function (l) { var m = String(l.maintenance || "").trim(); return m && !TRIVIAL.test(m); })
      .sort(function (a, b) { return a.shift_date < b.shift_date ? 1 : -1; });
  }
  var api = { duplicates: duplicates, maintenance: maintenance };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  /* ---- UI ---- */
  var C, host, range = "thisweek", busy = false, lastLogs = {}, coilN = {};
  /* COMPARE is opt-in: off unless the supervisor turns it on. "prev" = the period of the same length right before; "custom" = dates he picks. */
  var CL = "overviewCmpV1", cmp = { mode: "off", from: "", to: "" };
  try { var cv = JSON.parse(localStorage.getItem(CL) || "null"); if (cv && (cv.mode === "prev" || (cv.mode === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(cv.from) && /^\d{4}-\d{2}-\d{2}$/.test(cv.to)))) cmp = { mode: cv.mode, from: cv.from || "", to: cv.to || "" }; } catch (e) {}
  function saveCmp() { try { localStorage.setItem(CL, JSON.stringify(cmp)); } catch (e) {} }
  try { var sv = localStorage.getItem(LS); if (RANGES.some(function (r) { return r[0] === sv; })) range = sv; } catch (e) {}
  function esc(s) { return C.esc(s); }
  function pct(v) { return v === null || v === undefined || !isFinite(v) ? "\u2013" : (Math.round(v * 10) / 10).toFixed(1) + "%"; }
  function signed(v, f) { return (v >= 0 ? "+" : "\u2212") + f(Math.abs(v)); }
  function src(l) { return /^(scan|sheet)/i.test(l.id) ? "SCANNED SHEET" : "TRACKER"; }
  function card(l, extra, cls) {
    lastLogs[l.id] = l;
    var d = String(l.draws || "").split(",").filter(Boolean).map(function (x) { return '<span class="tag">D' + esc(x) + '</span>'; }).join("");
    return '<button type="button" class="logcard ovc' + (cls ? " " + cls : "") + '" data-id="' + esc(l.id) + '" data-logs="' + esc(l.id) + '"><div class="lc1"><b>' + esc(l.operator) + '</b><span>' + esc(C.day(l.shift_date, true)) +
      (l.shift_label ? " \u00b7 " + esc(l.shift_label) : "") + '</span></div><div class="lc2">' + (extra.badge || "") + d + '</div>' +
      (extra.why ? '<div class="why">' + esc(extra.why) + '</div>' : "") +
      '<div class="lc3 four"><div><i>COILS</i><b>' + (coilN[l.id] ? root.Report.fc(coilN[l.id]) : "\u2013") + '</b></div><div><i>LBS</i><b>' + C.n0(l.total_lbs) + '</b></div><div><i>LB/HR</i><b>' + C.n0(l.avg_lbhr) + '</b></div><div><i>GOAL/HR</i><b>' + (num(l.goal_lbhr) > 0 ? C.n0(l.goal_lbhr) : "\u2013") + '</b></div></div></button>';
  }
  function show(el, ctx) {
    host = el; C = ctx;
    host.innerHTML = '<div class="quick ovq">' + RANGES.map(function (r) { return '<button type="button" data-r="' + r[0] + '" class="' + (r[0] === range ? "on" : "") + '">' + r[1] + '</button>'; }).join("") +
      '<button type="button" id="ovref" class="ghost">REFRESH</button></div>' +
      '<div class="quick ovq ovcm"><span class="lbl" style="grid-column:1/-1;margin:6px 0 0">Compare with an earlier period</span>' + [["off", "OFF"], ["prev", "PREVIOUS PERIOD"], ["custom", "PICK DATES"]].map(function (c) { return '<button type="button" data-cm="' + c[0] + '" class="' + (cmp.mode === c[0] ? "on" : "") + '">' + c[1] + '</button>'; }).join("") + '</div>' +
      (cmp.mode === "custom" ? '<div class="row2" style="margin-top:8px"><div class="field"><label class="lbl" for="ovcf">Compare from</label><input class="in" type="date" id="ovcf" value="' + esc(cmp.from) + '"></div><div class="field"><label class="lbl" for="ovct">Compare to</label><input class="in" type="date" id="ovct" value="' + esc(cmp.to) + '"></div></div>' : "") +
      '<div id="ovbody"><p class="muted">Loading\u2026</p></div>';
    Array.prototype.forEach.call(host.querySelectorAll("[data-cm]"), function (b) { b.onclick = function () {
      cmp.mode = b.dataset.cm;
      if (cmp.mode === "custom" && !(cmp.from && cmp.to)) { var r0 = root.Report.rangeOf(range), l0 = Math.round((new Date(r0.to) - new Date(r0.from)) / 864e5) + 1; cmp.from = addDays(r0.from, -l0); cmp.to = addDays(r0.from, -1); }
      saveCmp(); show(host, C); }; });
    ["ovcf", "ovct"].forEach(function (id) { var el = host.querySelector("#" + id); if (el) el.onchange = function () { var f = host.querySelector("#ovcf").value, t = host.querySelector("#ovct").value; if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return; if (f > t) { var x = f; f = t; t = x; } cmp.from = f; cmp.to = t; saveCmp(); show(host, C); }; });
    Array.prototype.forEach.call(host.querySelectorAll("[data-r]"), function (b) { b.onclick = function () { range = b.dataset.r; try { localStorage.setItem(LS, range); } catch (e) {} show(host, C); }; });
    host.querySelector("#ovref").onclick = function () { show(host, C); };
    load();
  }
  function load() {
    if (busy) return; busy = true;
    var R = root.Report, r = R.rangeOf(range), len = Math.round((new Date(r.to) - new Date(r.from)) / 864e5) + 1;
    var pf = addDays(r.from, -len), pt = addDays(r.from, -1), A, P, cmpOn = cmp.mode !== "off";
    if (range === "thisweek") { pt = addDays(pf, len - 1); }   // compare Mon..today with last Mon..same weekday
    if (cmp.mode === "custom" && cmp.from && cmp.to) { pf = cmp.from; pt = cmp.to; }
    var body = function () { return host.querySelector("#ovbody"); };
    Promise.all([C.api("/analyze?from=" + r.from + "&to=" + r.to), cmpOn ? C.api("/analyze?from=" + pf + "&to=" + pt).catch(function () { return null; }) : null]).then(function (x) {
      A = x[0]; P = x[1];
      var ids = (A.logs || []).filter(function (l) { return num(l.downtime_minutes) > 0; }).map(function (l) { return l.id; }).slice(-40), D = {};
      return Promise.all(ids.map(function (id) { return C.api("/logs/" + encodeURIComponent(id)).then(function (j) { D[id] = j; }, function () {}); })).then(function () { return D; });
    }).then(function (D) {
      if (!body()) return;
      render(R.compute(A, { from: r.from, to: r.to, details: D, prev: P, prevFrom: pf, prevTo: pt, compare: cmpOn }), A, r, { from: pf, to: pt });
    }).catch(function (e) {
      if (e && e.message === "401") return;
      if (body()) body().innerHTML = '<div class="msg bad">Could not load: ' + esc(e && e.message === "Failed to fetch" ? "no connection to the database." : (e && e.message) || e) + '</div>';
    }).then(function () { busy = false; });
  }
  function addDays(s, n) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s), d = new Date(+m[1], +m[2] - 1, +m[3] + n); return d.getFullYear() + "-" + (d.getMonth() < 9 ? "0" : "") + (d.getMonth() + 1) + "-" + (d.getDate() < 10 ? "0" : "") + d.getDate(); }
  /* Same order and wording as the first pages of the PDF: tiles (output with coils, lb/hr), by Draw, by operator, uptime vs downtime
     (by Draw, by operator, by reason), then needs a look, daily output and the latest day. Report.summarize builds the words for both. */
  var TILES = ["lbs", "lbhr", "pct", "down", "coils", "shifts"];
  function render(M, A, r, pr) {
    var S = M.shop, R = root.Report, Z = R.summarize(M), logs = A.logs || [], h = "";
    lastLogs = {}; coilN = {};
    (A.coils || []).forEach(function (c) { coilN[c.log_id] = (coilN[c.log_id] || 0) + R.coilsOf(c); });
    h += '<p class="snote">' + esc(C.day(r.from, true)) + " \u2013 " + esc(C.day(r.to, true)) + (M.cmpOn && M.prev ? " \u00b7 compared with " + esc(C.day(pr.from, true)) + " \u2013 " + esc(C.day(pr.to, true)) : "") + '</p>';
    if (!logs.length) { host.querySelector("#ovbody").innerHTML = h + '<div class="msg">No shifts logged in this period yet.</div>'; return; }
    h += '<div class="stats ovstats">' + TILES.map(function (k) { var t = Z.tiles[k];
      return '<div class="stat' + (t.good === true ? " good" : t.good === false ? " bad" : "") + '"><i>' + esc(t.label) + '</i><b>' + esc(t.value) + '</b><small>' + esc(t.sub) + '</small></div>'; }).join("") + '</div>';
    if (Z.cmp) h += '<div class="msg ovcmp' + (Z.cmp.kind === "uneven" ? "" : " calm") + '"><b>' + esc(Z.cmp.head.toUpperCase()) + '</b> ' + esc(Z.cmp.text) + '</div>';

    // by Draw (Draw 1 to 9 only) and by operator: output with coils and lb/hr first, same columns as the PDF
    function pg(v) { return v === null || v === undefined ? '<span class="ng">no goal</span>' : pct(v); }
    var ms = M.machines.filter(function (m) { return /^[1-9]$/.test(m.key); });
    if (ms.length) {
      h += '<h3 class="ovh">BY DRAW</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Draw</th><th>Lbs</th><th>Coils</th><th>Run hrs</th><th>Lb/hr</th><th>Shifts</th><th>% goal</th></tr></thead><tbody>' +
        ms.map(function (m) { return '<tr' + R.lg(m) + '><td>' + esc(m.label) + '</td><td>' + C.n0(m.lbs) + '</td><td>' + R.fc(m.coils) + '</td><td>' + C.n1(m.hrs) + '</td><td>' + C.n0(m.lbhr) + '</td><td>' + m.shifts + '</td><td>' + pg(m.pct) + '</td></tr>'; }).join("") +
        '</tbody></table></div><div class="snote">Lb/hr is per machine: when one person runs two Draws together, each shows its own share. Run hours are the hours left after breaks and downtime. % goal only counts shifts that have a goal rate.</div>';
    }
    if (M.ops.length) {
      h += '<h3 class="ovh">BY OPERATOR</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Operator</th><th>Lbs</th><th>Coils</th><th>Run hrs</th><th>Lb/hr</th><th>Shifts</th><th>% goal</th></tr></thead><tbody>' +
        M.ops.map(function (o) { return '<tr' + R.lg(o) + '><td>' + esc(o.name) + '</td><td>' + C.n0(o.lbs) + '</td><td>' + R.fc(o.coils) + '</td><td>' + C.n1(o.hrs) + '</td><td>' + C.n0(o.lbhr) + '</td><td>' + o.shifts + '</td><td>' + pg(o.pct) + '</td></tr>'; }).join("") +
        '</tbody></table></div>';
    }

    // uptime vs downtime: by Draw, by operator, then downtime by reason
    function udRow(label, run, down, grp) {
      var tot = run + down, rp = tot > 0 ? run / tot * 100 : null;
      var tip = label + "\n" + C.n1(run) + " hr running \u00b7 " + C.n1(down) + " hr down" + (rp !== null ? " \u00b7 " + Math.round(rp) + "% running" : ""),
        why = "Running % = run hours \u00f7 (run hours + down hours). Run hours are the shift hours left after breaks and downtime. The green bar is running time, the dark rest is down.";
      return '<div class="ovbar"' + (grp ? R.lg(grp) : "") + ' data-tip="' + esc(tip) + '" data-why="' + esc(why) + '"><div class="ovbl wrap"><span>' + esc(label) + '</span><b>' + (rp !== null ? Math.round(rp) + "% running" : "no hours") + ' \u00b7 ' + C.n1(down) + ' hr down</b></div><div class="meter"><span style="width:' + (rp !== null ? Math.max(0, rp).toFixed(1) : 0) + '%"></span></div></div>';
    }
    var udD = ms.filter(function (m) { return m.hrs > 0 || m.downMin > 0; }), udO = M.ops.filter(function (o) { return o.hrs > 0 || o.downMin > 0; });
    h += '<h3 class="ovh">UPTIME VS DOWNTIME <span class="ovn">' + (S.util !== null ? Math.round(S.util) + "% running" : "no run hours") + ' \u00b7 ' + C.n1(S.downMin / 60) + ' hr down</span></h3><div class="panel">' +
      udRow("Whole shop", S.hrs, S.downMin / 60);
    if (udD.length) h += '<div class="lbl ovl">Running vs down \u00b7 by Draw</div>' + udD.map(function (m) { return udRow(m.label, m.hrs, m.downMin / 60, m); }).join("");
    if (udO.length) h += '<div class="lbl ovl">Running vs down \u00b7 by operator</div>' + udO.map(function (o) { return udRow(o.name, o.hrs, o.downMin / 60, o); }).join("");
    if (M.downReasons.length) {
      var mx = M.downReasons[0].v, shown = M.downReasons.slice(0, 8);
      h += '<div class="lbl ovl">Downtime by reason</div>' + shown.map(function (x, i) {
        var lbl = x.label === "Not broken out" ? "No reason written (logged as a shift total)" : x.label;
        var dtip = lbl + "\n" + C.n1(x.v / 60) + " hr \u00b7 " + Math.round(x.v / S.downMin * 100) + "% of all downtime",
          dwhy = "Downtime hours logged with this reason in the period, ranked largest first (#" + (i + 1) + "). The percent is this reason \u00f7 all downtime hours." + (x.label === "Not broken out" ? " The operator gave only a shift total, no reason." : "") + " The bar is sized against the biggest reason.";
        return '<div class="ovbar"' + R.lg(x) + ' data-tip="' + esc(dtip) + '" data-why="' + esc(dwhy) + '"><div class="ovbl wrap"><span>' + (i + 1) + '. ' + esc(lbl) + '</span><b>' + C.n1(x.v / 60) + ' hr \u00b7 ' + Math.round(x.v / S.downMin * 100) + '%</b></div><div class="meter"><span style="width:' + Math.max(2, x.v / mx * 100).toFixed(1) + '%"></span></div></div>';
      }).join("") + (M.downReasons.length > shown.length ? '<div class="snote">+' + (M.downReasons.length - shown.length) + ' more reasons in ANALYZE or the REPORT appendix.</div>' : "");
    }
    h += '</div>';

    // needs a look: the same flags as the PDF, then the shifts behind them, one tap to open
    var dups = duplicates(logs), under = logs.filter(function (l) { return l.goal_met === 0; }).sort(function (a, b) { return a.shift_date < b.shift_date ? 1 : -1; }), mt = maintenance(logs);
    var nr = function (l) { return l.goal_met === 0 && !String(l.day_notes || "").trim() && !(num(l.downtime_minutes) > 0); };
    h += '<h3 class="ovh">NEEDS A LOOK' + (Z.allFlags.length ? ' <span class="ovn">' + Z.allFlags.length + ' flag' + (Z.allFlags.length === 1 ? "" : "s") + '</span>' : "") + '</h3>';
    if (!Z.allFlags.length && !mt.length) h += '<div class="snote">Nothing flagged: no repeats, every miss has a reason, every shift has a goal.</div>';
    h += Z.allFlags.map(function (f) { return '<div class="ovflag ' + f.kind + '">' + (f.title ? '<b>' + esc(f.title) + '</b>' : "") + '<span>' + esc(f.text) + '</span></div>'; }).join("");
    dups.forEach(function (d) {
      h += '<div class="lbl ovl">Possible duplicate \u00b7 ' + esc(C.day(d.a.shift_date, true)) + ', Draw ' + esc(d.draws.join(", Draw ")) + '</div>' +
        card(d.a, { badge: '<span class="badge nr">COPY 1 \u00b7 ' + src(d.a) + '</span>' }) + card(d.b, { badge: '<span class="badge nr">COPY 2 \u00b7 ' + src(d.b) + '</span>' });
    });
    if (under.length) {
      h += '<div class="lbl ovl">Under goal (' + under.length + ')</div>';
      under.forEach(function (l) {
        var u = M.underList.filter(function (x) { return x.id === l.id; })[0];
        h += card(l, { badge: '<span class="badge notmet">' + (u && u.pct !== null ? Math.round(u.pct) + "% OF GOAL" : "NOT MET") + '</span>' + (nr(l) ? '<span class="badge nr">NO REASON</span>' : ""), why: nr(l) ? "" : (u ? (u.why === "See day notes" && u.notes ? u.notes.split("\n")[0] : u.why) : "") });
      });
    }
    if (mt.length) {
      h += '<div class="lbl ovl">Maintenance notes (' + mt.length + ')</div>';
      mt.forEach(function (l) { h += card(l, { why: String(l.maintenance).trim() }); });
    }

    // daily output: lbs with coils and run hours for each day (shift count stays in the tooltip as a log count, not a unit)
    if (M.daily.length) {
      var dm = Math.max.apply(null, M.daily.map(function (d) { return d.lbs; }));
      h += '<h3 class="ovh">DAILY OUTPUT</h3><div class="panel">' + M.daily.map(function (d) {
        var hr = d.hrs > 0 ? C.n1(d.hrs) + " run hr" : "no hours",
          otip = C.day(d.key, true) + "\n" + C.n0(d.lbs) + " lb \u00b7 " + R.fc(d.coils) + " coil" + (d.coils === 1 ? "" : "s") + " \u00b7 " + hr + " \u00b7 " + d.shifts + " log" + (d.shifts === 1 ? "" : "s") + (d.pct !== null && d.pct !== undefined ? " \u00b7 " + pct(d.pct) + " of goal" : ""),
          owhy = "Total pounds from every log dated that day. " + (d.lbhr ? "Lb/hr that day was " + C.n0(d.lbhr) + " (lbs \u00f7 run hours). " : "Logs with no hours are left out of lb/hr. ") + "The bar is sized against the biggest day in the period.";
        return '<div class="ovbar"' + R.lg(d) + ' data-tip="' + esc(otip) + '" data-why="' + esc(owhy) + '"><div class="ovbl wrap"><span>' + esc(C.day(d.key, true)) + ' \u00b7 ' + hr + '</span><b>' + C.n0(d.lbs) + ' lb \u00b7 ' + R.fc(d.coils) + '\u00a0coil' + (d.coils === 1 ? "" : "s") + '</b></div><div class="meter"><span style="width:' + Math.max(2, d.lbs / dm * 100).toFixed(1) + '%"></span></div></div>';
      }).join("") + '</div>';
    }

    // latest day
    var lastDay = logs.reduce(function (m, l) { return l.shift_date > m ? l.shift_date : m; }, ""), today = logs.filter(function (l) { return l.shift_date === lastDay; });
    h += '<h3 class="ovh">LATEST DAY \u00b7 ' + esc(C.day(lastDay, true)).toUpperCase() + '</h3>';
    today.sort(function (a, b) { return num(b.total_lbs) - num(a.total_lbs); }).forEach(function (l) {
      var b = l.goal_met === 1 ? '<span class="badge met">GOAL MET</span>' : l.goal_met === 0 ? '<span class="badge notmet">NOT MET</span>' : '<span class="badge inc">' + (num(l.goal_lbhr) > 0 || num(l.goal_lbs) > 0 ? "NOT FINISHED" : "NO GOAL") + '</span>';
      h += card(l, { badge: b });
    });

    var b = host.querySelector("#ovbody"); b.innerHTML = h;
    Array.prototype.forEach.call(b.querySelectorAll(".ovc"), function (x) { x.onclick = function () { var l = lastLogs[x.dataset.id]; if (l && C.open) C.open(l); }; });
  }
  root.Overview = { show: show, duplicates: duplicates, maintenance: maintenance };
})(typeof window !== "undefined" ? window : globalThis);
