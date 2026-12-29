/* SCHEDULER LOOKUP for /data/. Read only: GET /analyze.
   Hours start from the same log net hours as Analyze.engine.buildParts. On a mixed-job log whose coil rows all
   have a usable round finish size, this view splits those hours by footage share instead of weight share.
   Footage for round steel wire: lb/ft = 2.67 × d², feet = lbs / (2.67 × d²), d = finish diameter in inches.
   The rest of the data site keeps the weight-share split. lb/hr and ft/hr are totals over totals.
   THIN = under Analyze.engine.THIN (16) run hours. Dedicated view so phone JOB LOOKUP stays unchanged. */
(function (root) {
  "use strict";

  var CONDS = ["Grease", "Shape change", "Stainless", "Dead-cast no-helix", "First pass", "Second pass", "Other"];
  var SIZE_TOL = 0.005, RED_TOL = 5, SIZE_STEP = 0.001, RED_STEP = 1, DAY_FALLBACK = 11.5, SIZE_EPS = 0.0005, RED_EPS = 0.15;
  var LB_PER_FT = 2.67;
  var C, host, data = null, parts = [], last = null;

  function E() { return root.Analyze && root.Analyze.engine; }
  function THIN() { var e = E(); return e && e.THIN ? e.THIN : 16; }
  function esc(s) { return C.esc(s); }
  function n0(v) { return C.n0(v); }
  function n1(v) { return C.n1(v); }
  function gradeOf(g) { return root.Fields && Fields.grade ? Fields.grade(g) : String(g || "").toUpperCase().trim(); }
  function gk(g) { return String(g || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function num(v) { return v === null || v === undefined || v === "" || isNaN(+v) ? null : +v; }

  function sizeBare(v) { return String(v == null ? "" : v).trim().toLowerCase().replace(/\s*(?:"|''|in\.?|inch(?:es)?)$/, ""); }
  function sizeIn(v) {
    if (root.JobLookup && JobLookup.sizeIn) return JobLookup.sizeIn(v);
    var t = sizeBare(v);
    if (!t) return null;
    var m = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
    if (m) { var f = +m[1] / +m[2]; return +m[2] > 0 && f > 0 && f < 30 ? Math.round(f * 10000) / 10000 : null; }
    if (/^\d+$/.test(t)) return +t >= 1 && +t <= 9 ? +t : null;
    if (/^\d*\.\d+$|^\d+\.$/.test(t)) { var n = +t; return n > 0 && n < 30 ? Math.round(n * 10000) / 10000 : null; }
    return null;
  }
  function partSize(p, which) {
    var n = which === "start" ? p.startIn : p.finishIn;
    if (n !== null && n !== undefined && n > 0) return n;
    return sizeIn(which === "start" ? p.start : p.finish);
  }
  function lbPerFt(d) { return d > 0 ? LB_PER_FT * d * d : null; }
  function feetOf(lbs, d) { var w = lbPerFt(d); return w && lbs > 0 ? lbs / w : null; }
  function roundFinish(c) {
    if (!c || String(c.shape || "").toLowerCase() === "shape") return null;
    var d = num(c.finish_in); if (d !== null && d > 0) return d;
    return sizeIn(c.finish);
  }
  function reductionOf(p) {
    if (p.reduction !== null && p.reduction !== undefined && isFinite(p.reduction)) return Math.round(p.reduction * 10) / 10;
    if (p.shape === "shape") return null;
    var a = partSize(p, "finish"), b = partSize(p, "start");
    if (!(a > 0) || !(b > 0) || a >= b) return null;
    return Math.round((1 - Math.pow(a / b, 2)) * 1000) / 10;
  }
  function queryReduction(q) {
    if (q.startN != null && q.finishN != null) {
      if (!(q.finishN > 0) || !(q.startN > 0) || q.finishN >= q.startN) return null;
      return Math.round((1 - Math.pow(q.finishN / q.startN, 2)) * 1000) / 10;
    }
    return q.red;
  }
  function fmtSize(n) { if (n == null) return ""; var t = n.toFixed(3); return (t.charAt(0) === "0" ? t.slice(1) : t) + '"'; }
  function machineName(d) { return d && /^[1-9]$/.test(String(d)) ? "Draw " + d : "No Draw"; }
  function jobKey(r) { return [gk(r.grade), sizeIn(r.start) || r.start || "", sizeIn(r.finish) || r.finish || "", r.shape || ""].join("|"); }

  /* Scheduler-only parts: same lbs/coil/draw split as Analyze, hours by footage on mixed-job logs when every row is round. */
  function buildSchedParts(j) {
    var eng = E(), by = function (rows) { var o = {}; (rows || []).forEach(function (r) { (o[r.log_id] = o[r.log_id] || []).push(r); }); return o; };
    var coils = by(j.coils), partsOut = [];
    (j.logs || []).forEach(function (l) {
      var D = eng.drawList ? eng.drawList(l.draws) : String(l.draws || "").split(",").filter(Boolean);
      var cs = coils[l.id] || [];
      var raw = cs.length ? cs.map(function (c) {
        return { draw: c.draw !== null && c.draw !== undefined && c.draw !== "" ? String(c.draw) : "", grade: String(c.grade || "").trim(),
          finish: String(c.finish || "").trim(), start: String(c.start_size || "").trim(), startIn: num(c.start_in), finishIn: num(c.finish_in),
          reduction: num(c.reduction), shape: String(c.shape || "").trim(), w: Math.max(num(c.weight) || 0, 0),
          coils: eng.coilCount(c), tags: eng.tagList(c.tags), d: roundFinish(c) };
      }) : [{ draw: "", grade: "", finish: "", start: "", startIn: null, finishIn: null, reduction: null, shape: "", w: 0, coils: 0, tags: [], d: null }];
      var wsum = raw.reduce(function (a, r) { return a + r.w; }, 0);
      var total = num(l.total_lbs); if (total === null && wsum > 0) total = wsum;
      var hours = num(l.net_hours); if (hours !== null && hours <= 0) hours = null;
      raw.forEach(function (r) {
        r.lbs = total === null ? 0 : (wsum > 0 ? total * r.w / wsum : total / raw.length);
        r.feet = r.d ? feetOf(r.lbs, r.d) : null;
      });
      var keys = {}; raw.forEach(function (r) { keys[jobKey(r)] = 1; });
      var mixed = Object.keys(keys).length > 1;
      var allRound = raw.every(function (r) { return r.d && r.feet > 0; });
      var fsum = raw.reduce(function (a, r) { return a + (r.feet || 0); }, 0);
      var useFeet = mixed && allRound && fsum > 0;
      raw.forEach(function (r) {
        r.share = useFeet ? r.feet / fsum : (wsum > 0 ? r.w / wsum : 1 / raw.length);
      });
      raw.forEach(function (r) {
        var targets = r.draw ? [r.draw] : (D.length ? D : [""]), k = targets.length;
        targets.forEach(function (d) {
          partsOut.push({
            log_id: l.id, date: l.shift_date, op: String(l.operator || "").trim().replace(/\s+/g, " "),
            draw: d, grade: gradeOf(r.grade), finish: r.finish, start: r.start, startIn: r.startIn, finishIn: r.finishIn,
            reduction: r.reduction, shape: r.shape, tags: r.tags, mixed: mixed, footageSplit: useFeet,
            lbs: total === null ? null : r.lbs / k, coils: r.coils / k, hours: hours === null ? null : hours * r.share / k,
            feet: r.feet === null ? null : r.feet / k, rated: total !== null && hours !== null, logHours: hours
          });
        });
      });
    });
    return partsOut;
  }

  function parseQuery(raw) {
    var q = {
      grade: gradeOf(raw.grade || ""),
      conds: (raw.conds || []).filter(function (t) { return CONDS.indexOf(t) >= 0; }),
      start: String(raw.start || "").trim(), finish: String(raw.finish || "").trim(),
      red: raw.red === "" || raw.red == null ? null : +raw.red,
      sizeTol: raw.sizeTol == null || raw.sizeTol === "" ? SIZE_TOL : +raw.sizeTol,
      redTol: raw.redTol == null || raw.redTol === "" ? RED_TOL : +raw.redTol,
      similar: !!raw.similar
    };
    q.startN = q.start ? sizeIn(q.start) : null;
    q.finishN = q.finish ? sizeIn(q.finish) : null;
    if (q.red !== null && !(q.red >= 0 && q.red <= 100)) q.red = NaN;
    q.targetRed = queryReduction(q);
    return q;
  }
  function queryError(q) {
    if (q.start && q.startN == null) return "Start size must look like .750, 3/4 or 1.250 (inches).";
    if (q.finish && q.finishN == null) return "Finish size must look like .600, 0.6 or 1.250 (inches).";
    if (q.start && q.finish && q.startN != null && q.finishN != null && q.finishN >= q.startN) return "Start size has to be bigger than the finish size to work out a reduction.";
    if (q.red !== null && isNaN(q.red)) return "Area reduction must be a % from 0 to 100.";
    if (!(q.sizeTol >= 0) || isNaN(q.sizeTol)) return "Size tolerance must be 0 or more.";
    if (!(q.redTol >= 0) || isNaN(q.redTol)) return "Area reduction tolerance must be 0 or more.";
    return "";
  }
  function sizeHit(have, want, similar, tol) {
    if (want == null) return true;
    if (have == null) return false;
    return Math.abs(have - want) <= (similar ? tol : SIZE_EPS) + 1e-12;
  }
  function redHit(have, want, similar, tol) {
    if (want == null) return true;
    if (have == null) return false;
    return Math.abs(have - want) <= (similar ? tol : RED_EPS) + 1e-12;
  }
  function condHit(tags, conds) {
    if (!conds.length) return true;
    tags = tags || [];
    return conds.every(function (c) { return tags.indexOf(c) >= 0; });
  }
  function partMatch(p, q) {
    if (q.grade && gk(p.grade) !== gk(q.grade)) return false;
    if (!condHit(p.tags, q.conds)) return false;
    if (!sizeHit(partSize(p, "start"), q.startN, q.similar, q.sizeTol)) return false;
    if (!sizeHit(partSize(p, "finish"), q.finishN, q.similar, q.sizeTol)) return false;
    if (!redHit(reductionOf(p), q.targetRed, q.similar, q.redTol)) return false;
    return true;
  }
  function runKey(p) {
    return [p.log_id, p.draw || "", gk(p.grade), partSize(p, "start"), partSize(p, "finish"), (p.tags || []).slice().sort().join("+")].join("|");
  }
  function groupRuns(matched) {
    var m = {}, order = [];
    matched.forEach(function (p) {
      var k = runKey(p);
      if (!m[k]) { m[k] = []; order.push(k); }
      m[k].push(p);
    });
    return order.map(function (k) {
      var ps = m[k], lbs = 0, coils = 0, hours = 0, feet = 0, ratedLbs = 0, ratedHrs = 0, ratedFeet = 0, ids = {}, mixed = false, hasFeet = true;
      ps.forEach(function (p) {
        lbs += p.lbs || 0; coils += p.coils || 0; hours += p.hours || 0; ids[p.log_id] = 1;
        if (p.mixed) mixed = true;
        if (p.feet === null || p.feet === undefined) hasFeet = false; else feet += p.feet;
        if (p.rated) { ratedLbs += p.lbs || 0; ratedHrs += p.hours || 0; if (p.feet) ratedFeet += p.feet; }
      });
      var p0 = ps[0];
      return {
        key: k, log_id: p0.log_id, date: p0.date, op: p0.op, draw: p0.draw, machine: machineName(p0.draw),
        grade: p0.grade, start: partSize(p0, "start"), finish: partSize(p0, "finish"), reduction: reductionOf(p0),
        tags: p0.tags || [], lbs: lbs, coils: coils, hours: hours, feet: hasFeet ? feet : null, mixed: mixed,
        lbhr: ratedHrs > 0 ? ratedLbs / ratedHrs : null, fthr: ratedHrs > 0 && ratedFeet > 0 ? ratedFeet / ratedHrs : null,
        logHours: p0.logHours, ids: Object.keys(ids)
      };
    }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.machine < b.machine ? -1 : 1; });
  }
  function summarize(runs) {
    var lbs = 0, coils = 0, hours = 0, feet = 0, ratedLbs = 0, ratedHrs = 0, ratedFeet = 0, slow = null, fast = null, slowF = null, fastF = null, allFeet = true;
    runs.forEach(function (r) {
      lbs += r.lbs || 0; coils += r.coils || 0; hours += r.hours || 0;
      if (r.feet === null) allFeet = false; else feet += r.feet;
      if (r.lbhr !== null) {
        ratedLbs += r.lbs || 0; ratedHrs += r.hours || 0;
        if (!slow || r.lbhr < slow.lbhr) slow = r;
        if (!fast || r.lbhr > fast.lbhr) fast = r;
      }
      if (r.fthr !== null) {
        ratedFeet += r.feet || 0;
        if (!slowF || r.fthr < slowF.fthr) slowF = r;
        if (!fastF || r.fthr > fastF.fthr) fastF = r;
      }
    });
    return {
      n: runs.length, lbs: lbs, coils: coils, hours: hours, feet: allFeet ? feet : null,
      lbhr: ratedHrs > 0 ? ratedLbs / ratedHrs : null,
      fthr: ratedHrs > 0 && ratedFeet > 0 && allFeet ? ratedFeet / ratedHrs : null,
      avgCoil: coils > 0 ? lbs / coils : null,
      thin: hours > 0 && hours < THIN(),
      slow: slow, fast: fast, slowF: slowF, fastF: fastF, runs: runs
    };
  }
  function typicalDayHours(runs) {
    var seen = {}, sum = 0, n = 0;
    runs.forEach(function (r) {
      if (seen[r.log_id]) return;
      seen[r.log_id] = 1;
      if (r.logHours > 0) { sum += r.logHours; n++; }
    });
    return n ? Math.round(sum / n * 10) / 10 : DAY_FALLBACK;
  }
  function search(allParts, raw) {
    var q = parseQuery(raw), err = queryError(q);
    if (err) return { ok: false, error: err, q: q };
    var matched = allParts.filter(function (p) { return partMatch(p, q); });
    var runs = groupRuns(matched), sum = summarize(runs);
    sum.ok = true; sum.q = q; sum.dayHours = typicalDayHours(runs);
    return sum;
  }
  function planTime(sum, pounds, coils, dayHours, changeMin) {
    var lbs = pounds, fromCoils = false, coilN = coils === "" || coils == null ? null : +coils;
    if ((lbs === "" || lbs == null || !(+lbs > 0)) && coilN > 0) {
      if (!(sum.avgCoil > 0)) return { ok: false, error: "These runs have no coil weights to estimate pounds from." };
      lbs = coilN * sum.avgCoil; fromCoils = true;
    } else lbs = lbs === "" || lbs == null ? null : +lbs;
    if (!(lbs > 0)) return { ok: false, error: "Enter the job's total pounds, or the number of coils." };
    var day = dayHours === "" || dayHours == null ? sum.dayHours : +dayHours;
    if (!(day > 0)) return { ok: false, error: "Run hours per day must be more than 0." };
    var finishN = sum.q && sum.q.finishN, jobFeet = finishN ? feetOf(lbs, finishN) : null;
    var useFeet = !!(jobFeet > 0 && sum.fthr > 0);
    if (!useFeet && !(sum.lbhr > 0)) return { ok: false, error: "These runs have no run hours, so lb/hr cannot be worked out." };
    var drawHours = useFeet ? jobFeet / sum.fthr : lbs / sum.lbhr;
    var change = changeMin === "" || changeMin == null ? null : +changeMin;
    if (change !== null && !(change >= 0)) return { ok: false, error: "Minutes per coil changeover must be 0 or more." };
    var changeHours = 0, changeCoils = coilN;
    if (change !== null) {
      if (!(changeCoils > 0)) {
        if (!(sum.avgCoil > 0)) return { ok: false, error: "Enter the number of coils to add changeover time." };
        changeCoils = lbs / sum.avgCoil;
      }
      changeHours = changeCoils * change / 60;
    }
    var hours = drawHours + changeHours, days = hours / day;
    var slowH = null, fastH = null;
    if (useFeet && sum.slowF && sum.fastF && sum.slowF.fthr > 0 && sum.fastF.fthr > 0) {
      slowH = jobFeet / sum.slowF.fthr + changeHours;
      fastH = jobFeet / sum.fastF.fthr + changeHours;
    } else if (sum.slow && sum.fast && sum.slow.lbhr > 0 && sum.fast.lbhr > 0) {
      slowH = lbs / sum.slow.lbhr + changeHours;
      fastH = lbs / sum.fast.lbhr + changeHours;
    }
    return {
      ok: true, lbs: lbs, fromCoils: fromCoils, coils: coilN, useFeet: useFeet, jobFeet: jobFeet,
      drawHours: drawHours, changeHours: changeHours, changeMin: change, changeCoils: changeCoils,
      hours: hours, days: days, dayHours: day, impliedLbhr: drawHours > 0 ? lbs / drawHours : null,
      slowHours: slowH, fastHours: fastH,
      slowDays: slowH !== null ? slowH / day : null, fastDays: fastH !== null ? fastH / day : null,
      slowRate: useFeet && sum.slowF ? sum.slowF.fthr : (sum.slow ? sum.slow.lbhr : null),
      fastRate: useFeet && sum.fastF ? sum.fastF.fthr : (sum.fast ? sum.fast.lbhr : null)
    };
  }

  var engine = { CONDS: CONDS, SIZE_TOL: SIZE_TOL, RED_TOL: RED_TOL, DAY_FALLBACK: DAY_FALLBACK, LB_PER_FT: LB_PER_FT, sizeIn: sizeIn,
    feetOf: feetOf, buildSchedParts: buildSchedParts, parseQuery: parseQuery, queryError: queryError, search: search, planTime: planTime,
    typicalDayHours: typicalDayHours, reductionOf: reductionOf };
  if (typeof module !== "undefined" && module.exports) { module.exports = engine; }

  var CSS = ".sch-sub{color:var(--fg-dim);font-size:.9rem;line-height:1.4;margin:8px 0 12px}" +
    ".sch-step{display:grid;grid-template-columns:48px minmax(0,1fr) 48px;gap:6px;align-items:stretch}" +
    ".sch-step button{min-width:48px;padding:0;font-size:22px;font-weight:bold}" +
    ".sch-tol{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.75rem}" +
    ".sch-calc{margin-top:16px}.sch-range{margin-top:8px}" +
    ".sch-mixed{display:inline-block;margin-left:6px;padding:1px 5px;border:1px solid var(--amber);color:var(--amber);font-size:11px;letter-spacing:.04em}" +
    "@media (max-width:599px){.sch-tol{grid-template-columns:minmax(0,1fr)}}";
  function addCss() { if (document.getElementById("sch-css")) return; var s = document.createElement("style"); s.id = "sch-css"; s.textContent = CSS; (document.head || document.documentElement).appendChild(s); }

  function $(id) { return host.querySelector("#" + id); }
  function fld(label, id, val, attrs) {
    return '<div class="field"><label class="lbl" for="' + id + '">' + esc(label) + '</label><input class="in" id="' + id + '" value="' + esc(val || "") + '" autocomplete="off" ' + (attrs || "") + "></div>";
  }
  function stepBox(label, id, val) {
    return '<div class="field"><label class="lbl" for="' + id + '">' + esc(label) + '</label><div class="sch-step">' +
      '<button type="button" data-step="' + id + '" data-dir="-1" aria-label="Decrease ' + esc(label) + '">\u2212</button>' +
      '<input class="in" id="' + id + '" value="' + esc(val) + '" inputmode="decimal" autocomplete="off">' +
      '<button type="button" data-step="' + id + '" data-dir="1" aria-label="Increase ' + esc(label) + '">+</button></div></div>';
  }
  function readForm(similar) {
    var conds = [];
    Array.prototype.forEach.call(host.querySelectorAll("[data-cond].on"), function (b) { conds.push(b.getAttribute("data-cond")); });
    return {
      grade: $("sch-grade").value, conds: conds, start: $("sch-start").value, finish: $("sch-finish").value, red: $("sch-red").value,
      sizeTol: $("sch-stol").value, redTol: $("sch-rtol").value, similar: !!similar
    };
  }
  function paintRa() {
    var start = $("sch-start").value.trim(), finish = $("sch-finish").value.trim(), box = $("sch-ra");
    var a = sizeIn(finish), b = sizeIn(start);
    if (a > 0 && b > 0 && a < b) box.textContent = "Area reduction from " + fmtSize(b) + " to " + fmtSize(a) + ": " + (Math.round((1 - Math.pow(a / b, 2)) * 1000) / 10) + "%.";
    else if (start && finish && a != null && b != null) box.textContent = "Start size has to be bigger than the finish size to work out a reduction.";
    else box.textContent = "";
  }
  function bump(id, dir) {
    var inp = $(id), step = id === "sch-stol" ? SIZE_STEP : RED_STEP, v = +inp.value;
    if (!isFinite(v)) v = id === "sch-stol" ? SIZE_TOL : RED_TOL;
    v = Math.round((v + dir * step) * 1000) / 1000;
    if (v < 0) v = 0;
    inp.value = id === "sch-stol" ? v.toFixed(3) : String(Math.round(v));
  }
  function status(kind, msg) { var s = $("sch-st"); s.className = "msg" + (kind === "bad" ? " bad" : ""); s.hidden = !msg; s.textContent = msg || ""; }
  function thinTag(h) { return h > 0 && h < THIN() ? ' <span class="thin">THIN</span>' : ""; }

  function renderShell() {
    addCss();
    host.innerHTML = '<h3 class="vw-title" style="margin-top:16px">SCHEDULER LOOKUP</h3>' +
      '<p class="sch-sub">Look up how matching jobs actually ran. Every search box is optional. Area reduction is worked out from start and finish when both are filled. Mixed-job logs split run hours by footage when every coil row has a round finish size. Results are recorded history; the calculator below uses those same runs.</p>' +
      '<div class="row2">' + fld("Grade", "sch-grade", "", 'placeholder="10B21" autocapitalize="characters" style="text-transform:uppercase"') +
      fld("Area reduction %", "sch-red", "", 'inputmode="decimal" placeholder="36"') + "</div>" +
      '<div class="row2">' + fld("Start size (in)", "sch-start", "", 'inputmode="decimal" placeholder=".750"') +
      fld("Finish size (in)", "sch-finish", "", 'inputmode="decimal" placeholder=".600"') + "</div>" +
      '<p class="snote" id="sch-ra"></p>' +
      '<div class="field"><span class="lbl">Run condition</span><div class="fchips" id="sch-conds">' +
      CONDS.map(function (t) { return '<button type="button" data-cond="' + esc(t) + '">' + esc(t) + "</button>"; }).join("") + "</div></div>" +
      '<div class="sch-tol">' + stepBox("Size tolerance (in)", "sch-stol", SIZE_TOL.toFixed(3)) +
      stepBox("Area reduction tolerance (points)", "sch-rtol", String(RED_TOL)) + "</div>" +
      '<button type="button" class="big solid" id="sch-go">SEARCH</button>' +
      '<button type="button" class="big" id="sch-sim" style="margin-top:8px">SHOW SIMILAR</button>' +
      '<div class="msg" id="sch-st" hidden role="status"></div><div id="sch-res"></div>';
    $("sch-start").addEventListener("input", paintRa);
    $("sch-finish").addEventListener("input", paintRa);
    Array.prototype.forEach.call(host.querySelectorAll("[data-cond]"), function (b) {
      b.onclick = function () { b.classList.toggle("on"); };
    });
    Array.prototype.forEach.call(host.querySelectorAll("[data-step]"), function (b) {
      b.onclick = function () { bump(b.getAttribute("data-step"), +b.getAttribute("data-dir")); };
    });
    $("sch-go").onclick = function () { runSearch(false); };
    $("sch-sim").onclick = function () { runSearch(true); };
    host.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.tagName === "INPUT" && /^(sch-grade|sch-red|sch-start|sch-finish|sch-stol|sch-rtol)$/.test(e.target.id)) {
        e.preventDefault(); runSearch(false);
      }
    });
  }
  function runCard(r) {
    var spec = [r.finish != null ? fmtSize(r.finish) : "", r.grade || "", r.start != null ? "from " + fmtSize(r.start) : "", r.reduction != null ? r.reduction + "% RA" : "", (r.tags || []).join(" + ")].filter(Boolean).join(" \u00b7 ");
    return '<div class="logcard" data-logs="' + esc(r.log_id) + '"><div class="lc1"><b>' + esc(C.day(r.date, true)) +
      '</b><span>' + esc(r.machine) + "</span></div><div class=\"lc2\"><span class=\"tag\">" + esc(r.op) + "</span>" +
      (r.mixed ? '<span class="sch-mixed">MIXED</span>' : "") + "</div>" +
      '<div class="lc3 four"><div><i>LBS</i><b>' + n0(r.lbs) + "</b></div><div><i>RUN HOURS</i><b>" + (r.hours > 0 ? n1(r.hours) : "\u2013") +
      "</b></div><div><i>LB/HR</i><b>" + (r.lbhr !== null ? n0(r.lbhr) : "\u2013") + "</b></div><div><i>FT/HR</i><b>" + (r.fthr !== null ? n0(r.fthr) : "\u2013") +
      "</b></div></div>" + (spec ? '<p class="snote">' + esc(spec) + "</p>" : "") + "</div>";
  }
  function renderResults(sum) {
    var box = $("sch-res");
    if (!sum.n) { box.innerHTML = '<p class="snote">No past runs match.</p>'; return; }
    var h = '<div class="stats">' +
      '<div class="stat"><i>Past runs</i><b>' + sum.n + "</b><small>matching runs</small></div>" +
      '<div class="stat"><i>Average lb/hr</i><b>' + (sum.lbhr !== null ? n0(sum.lbhr) : "\u2013") + "</b><small>total lbs / total run hours" + thinTag(sum.hours) + "</small></div>" +
      '<div class="stat"><i>Average ft/hr</i><b>' + (sum.fthr !== null ? n0(sum.fthr) : "\u2013") + "</b><small>total feet / total run hours</small></div>" +
      '<div class="stat"><i>Slowest run</i><b>' + (sum.slow ? n0(sum.slow.lbhr) : "\u2013") + "</b><small>" + (sum.slow ? esc(C.day(sum.slow.date, true) + " \u00b7 " + sum.slow.machine) : "no run hours") + "</small></div>" +
      '<div class="stat"><i>Fastest run</i><b>' + (sum.fast ? n0(sum.fast.lbhr) : "\u2013") + "</b><small>" + (sum.fast ? esc(C.day(sum.fast.date, true) + " \u00b7 " + sum.fast.machine) : "no run hours") + "</small></div></div>";
    if (sum.thin) h += '<p class="snote">THIN DATA: under ' + THIN() + " run hours in these matching runs. Treat the rate as a hint.</p>";
    h += '<p class="snote">' + n0(sum.lbs) + " lbs \u00b7 " + n1(sum.hours) + " run hours" + (sum.feet !== null ? " \u00b7 " + n0(sum.feet) + " ft" : "") +
      (sum.q.similar ? " \u00b7 similar sizes \u00b1" + sum.q.sizeTol.toFixed(3) + " in, reduction \u00b1" + sum.q.redTol + " points" : "") + ".</p>";
    h += sum.runs.map(runCard).join("");
    h += '<div class="sch-calc panel"><h3 style="margin-top:0">RUN TIME</h3>' +
      '<p class="snote">Based on the ' + sum.n + " past run" + (sum.n === 1 ? "" : "s") + " shown. With a finish size and footage on these runs, hours = job feet \u00f7 average ft/hr. Otherwise hours = pounds \u00f7 average lb/hr. Days = run hours \u00f7 run hours per day.</p>" +
      '<div class="row2">' + fld("Total pounds", "sch-lbs", "", 'inputmode="decimal" placeholder="20000"') +
      fld("Coils (optional)", "sch-coils", "", 'inputmode="decimal" placeholder="4"') + "</div>" +
      '<div class="row2">' + fld("Run hours per day", "sch-day", String(sum.dayHours), 'inputmode="decimal"') +
      fld("Minutes per coil changeover", "sch-chg", "", 'inputmode="decimal" placeholder="5"') + "</div>" +
      '<div id="sch-plan"></div></div>';
    box.innerHTML = h;
    ["sch-lbs", "sch-coils", "sch-day", "sch-chg"].forEach(function (id) { $(id).addEventListener("input", paintPlan); });
    paintPlan();
  }
  function paintPlan() {
    var box = $("sch-plan"); if (!box || !last) return;
    var plan = planTime(last, $("sch-lbs").value.trim(), $("sch-coils").value.trim(), $("sch-day").value.trim(), $("sch-chg").value.trim());
    if (!plan.ok) { box.innerHTML = plan.error && ($("sch-lbs").value.trim() || $("sch-coils").value.trim()) ? '<p class="snote">' + esc(plan.error) + "</p>" : ""; return; }
    var h = '<div class="stats">' +
      '<div class="stat"><i>Run hours needed</i><b>' + n1(plan.hours) + "</b><small>" + n0(plan.lbs) + " lbs" + (plan.fromCoils ? " from " + plan.coils + " coils \u00d7 avg coil weight" : "") +
      (plan.useFeet ? " \u00b7 " + n0(plan.jobFeet) + " ft" : "") + (plan.changeHours ? " \u00b7 +" + n1(plan.changeHours) + " hr changeover" : "") + "</small></div>" +
      '<div class="stat"><i>Days</i><b>' + n1(plan.days) + "</b><small>" + n1(plan.hours) + " run hours \u00f7 " + n1(plan.dayHours) + " per day</small></div>" +
      (plan.useFeet ? '<div class="stat"><i>Implied lb/hr</i><b>' + n0(plan.impliedLbhr) + "</b><small>pounds \u00f7 footage hours</small></div>" : "") +
      "</div>";
    if (plan.slowHours !== null && plan.fastHours !== null) {
      h += '<div class="sch-range stats"><div class="stat"><i>Slowest pace</i><b>' + n1(plan.slowHours) + " hr</b><small>" + n1(plan.slowDays) + " days at " +
        n0(plan.slowRate) + (plan.useFeet ? " ft/hr" : " lb/hr") + "</small></div>" +
        '<div class="stat"><i>Fastest pace</i><b>' + n1(plan.fastHours) + " hr</b><small>" + n1(plan.fastDays) + " days at " +
        n0(plan.fastRate) + (plan.useFeet ? " ft/hr" : " lb/hr") + "</small></div></div>";
    }
    h += '<p class="snote">Based on the ' + last.n + " past run" + (last.n === 1 ? "" : "s") + " shown.</p>";
    box.innerHTML = h;
  }
  function runSearch(similar) {
    if (!parts.length && data) parts = buildSchedParts(data);
    var raw = readForm(similar), sum = search(parts, raw);
    if (!sum.ok) { status("bad", sum.error); $("sch-res").innerHTML = ""; last = null; return; }
    last = sum;
    status("", "");
    $("sch-st").hidden = true;
    renderResults(sum);
  }
  function load() {
    host.innerHTML = '<p class="muted" style="margin-top:24px">Loading\u2026</p>';
    C.api("/analyze").then(function (j) {
      data = j; parts = buildSchedParts(j); renderShell();
    }).catch(function (e) {
      if (e.message === "401") return;
      host.innerHTML = '<div class="msg bad" role="alert">Could not load data: ' + esc(e.message === "Failed to fetch" ? "no connection to the database." : e.message) + '</div><button class="big" id="sch-retry" type="button">TRY AGAIN</button>';
      var b = document.getElementById("sch-retry"); if (b) b.onclick = load;
    });
  }
  function show(el, ctx) {
    C = ctx; host = el;
    if (!E()) { host.innerHTML = '<div class="msg bad">The page did not load fully. Reload it.</div>'; return; }
    if (data) { parts = buildSchedParts(data); renderShell(); return; }
    load();
  }
  root.Scheduler = { show: show, reset: function () { data = null; parts = []; last = null; }, engine: engine };
})(typeof window !== "undefined" ? window : globalThis);
