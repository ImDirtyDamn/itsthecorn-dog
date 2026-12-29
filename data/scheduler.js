/* SCHEDULER LOOKUP for /data/. Read only: GET /analyze.
   Hours start from the same log net hours as Analyze.engine.buildParts. On a mixed-job log whose coil rows all
   have a usable round finish size, this view splits those hours by footage share instead of weight share.
   Footage for round steel wire: lb/ft = 2.67 × d², feet = lbs / (2.67 × d²), d = finish diameter in inches.
   The rest of the data site keeps the weight-share split. lb/hr and ft/hr are totals over totals.
   Net hours already exclude downtime. The calculator adds an editable downtime % on top of those net hours.
   THIN = under Analyze.engine.THIN (16) run hours. Dedicated view so phone JOB LOOKUP stays unchanged.
   Saved estimates stay in this browser's localStorage. Nothing is written to the Master Log. */
(function (root) {
  "use strict";

  var CONDS = ["Grease", "Shape change", "Stainless", "Dead-cast no-helix", "First pass", "Second pass", "Other"];
  var SIZE_TOL = 0.005, RED_TOL = 5, SIZE_STEP = 0.001, RED_STEP = 1, DAY_FALLBACK = 11.5, SIZE_EPS = 0.0005, RED_EPS = 0.15;
  var LB_PER_FT = 2.67, EST_KEY = "schedulerEstimatesV1";
  var C, host, data = null, parts = [], last = null, lastPlan = null, lastCard = null;

  function E() { return root.Analyze && root.Analyze.engine; }
  function THIN() { var e = E(); return e && e.THIN ? e.THIN : 16; }
  function esc(s) { return C.esc(s); }
  function n0(v) { return C.n0(v); }
  function n1(v) { return C.n1(v); }
  function gradeOf(g) { return root.Fields && Fields.grade ? Fields.grade(g) : String(g || "").toUpperCase().trim(); }
  function gk(g) { return String(g || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function num(v) { return v === null || v === undefined || v === "" || isNaN(+v) ? null : +v; }
  function crewName(s) { var e = E(); return e && e.crewName ? e.crewName(s) : String(s || "").trim().replace(/\s+/g, " "); }
  function opKey(s) { var e = E(); return e && e.opKey ? e.opKey(s) : crewName(s).toLowerCase(); }
  function cardKey(s) {
    var t = String(s || "").trim().toLowerCase().replace(/\s+/g, "");
    var d = t.replace(/\D/g, "");
    return d || t;
  }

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
  function packOf(c) {
    if (root.Fields && Fields.packAbbrevStored) return Fields.packAbbrevStored(c.packaging, c.packaging_other) || "";
    var p = String(c.packaging || "").trim().replace(/\s+/g, " "), o = String(c.packaging_other || "").trim().replace(/\s+/g, " ");
    return p === "Other" && o ? o : p;
  }
  function custOf(c) { return String(c.customer_code || "").trim().replace(/\s+/g, "").toUpperCase(); }
  function uniq(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (x) {
      var t = String(x == null ? "" : x).trim();
      if (!t || seen[t]) return;
      seen[t] = 1; out.push(t);
    });
    return out;
  }
  function downRows(rows) {
    return (rows || []).map(function (d) {
      return { log_id: d.log_id, draw: d.draw !== null && d.draw !== undefined && d.draw !== "" ? String(d.draw) : "",
        minutes: num(d.minutes) || 0, reason: String(d.reason || "").trim(), machine: String(d.machine || "").trim() };
    }).filter(function (d) { return d.minutes > 0 || d.reason; });
  }
  function jobKey(r) { return [gk(r.grade), sizeIn(r.start) || r.start || "", sizeIn(r.finish) || r.finish || "", r.shape || ""].join("|"); }
  function logDownMin(l, downs) {
    var rows = downs[l.id] || [], sum = rows.reduce(function (a, d) { return a + (num(d.minutes) || 0); }, 0);
    if (sum > 0) return sum;
    return num(l.downtime_minutes) || 0;
  }

  /* Scheduler-only parts: same lbs/coil/draw split as Analyze, hours by footage on mixed-job logs when every row is round. */
  function buildSchedParts(j) {
    var eng = E(), by = function (rows) { var o = {}; (rows || []).forEach(function (r) { (o[r.log_id] = o[r.log_id] || []).push(r); }); return o; };
    var coils = by(j.coils), downs = by(j.downtime), partsOut = [];
    (j.logs || []).forEach(function (l) {
      var D = eng.drawList ? eng.drawList(l.draws) : String(l.draws || "").split(",").filter(Boolean);
      var cs = coils[l.id] || [];
      var raw = cs.length ? cs.map(function (c) {
        return { draw: c.draw !== null && c.draw !== undefined && c.draw !== "" ? String(c.draw) : "", grade: String(c.grade || "").trim(),
          finish: String(c.finish || "").trim(), start: String(c.start_size || "").trim(), startIn: num(c.start_in), finishIn: num(c.finish_in),
          reduction: num(c.reduction), shape: String(c.shape || "").trim(), w: Math.max(num(c.weight) || 0, 0),
          coils: eng.coilCount(c), tags: eng.tagList(c.tags), d: roundFinish(c),
          card: String(c.work_order || "").trim(), pack: packOf(c), cust: custOf(c), note: String(c.note || "").trim() };
      }) : [{ draw: "", grade: "", finish: "", start: "", startIn: null, finishIn: null, reduction: null, shape: "", w: 0, coils: 0, tags: [], d: null, card: "", pack: "", cust: "", note: "" }];
      var wsum = raw.reduce(function (a, r) { return a + r.w; }, 0);
      var total = num(l.total_lbs); if (total === null && wsum > 0) total = wsum;
      var hours = num(l.net_hours); if (hours !== null && hours <= 0) hours = null;
      var downMin = logDownMin(l, downs);
      var downsOnLog = downRows((downs[l.id] || []).map(function (d) { return Object.assign({ log_id: l.id }, d); }));
      var dayNotes = String(l.day_notes || "").trim();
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
            log_id: l.id, date: l.shift_date, op: crewName(l.operator), opKey: opKey(l.operator),
            draw: d, grade: gradeOf(r.grade), finish: r.finish, start: r.start, startIn: r.startIn, finishIn: r.finishIn,
            reduction: r.reduction, shape: r.shape, tags: r.tags, mixed: mixed, footageSplit: useFeet,
            card: r.card, pack: r.pack, cust: r.cust, note: r.note, dayNotes: dayNotes, downs: downsOnLog,
            lbs: total === null ? null : r.lbs / k, coils: r.coils / k, hours: hours === null ? null : hours * r.share / k,
            feet: r.feet === null ? null : r.feet / k, dtMin: downMin * r.share / k,
            rated: total !== null && hours !== null, logHours: hours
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
      similar: !!raw.similar,
      draw: /^[1-9]$/.test(String(raw.draw || "")) ? String(raw.draw) : "",
      op: String(raw.op || "").trim(),
      card: String(raw.card || "").trim(),
      finish2: String(raw.finish2 || "").trim(),
      twoPass: !!raw.twoPass || !!String(raw.finish2 || "").trim()
    };
    q.startN = q.start ? sizeIn(q.start) : null;
    q.finishN = q.finish ? sizeIn(q.finish) : null;
    q.finish2N = q.finish2 ? sizeIn(q.finish2) : null;
    if (q.red !== null && !(q.red >= 0 && q.red <= 100)) q.red = NaN;
    q.targetRed = queryReduction(q);
    q.opKey = q.op ? opKey(q.op) : "";
    q.cardKey = q.card ? cardKey(q.card) : "";
    return q;
  }
  function queryError(q) {
    if (q.start && q.startN == null) return "Start size must look like .750, 3/4 or 1.250 (inches).";
    if (q.finish && q.finishN == null) return "Finish size must look like .600, 0.6 or 1.250 (inches).";
    if (q.start && q.finish && q.startN != null && q.finishN != null && q.finishN >= q.startN) return "Start size has to be bigger than the finish size to work out a reduction.";
    if (q.red !== null && isNaN(q.red)) return "Area reduction must be a % from 0 to 100.";
    if (!(q.sizeTol >= 0) || isNaN(q.sizeTol)) return "Size tolerance must be 0 or more.";
    if (!(q.redTol >= 0) || isNaN(q.redTol)) return "Area reduction tolerance must be 0 or more.";
    if (q.twoPass) {
      if (!q.finish) return "Enter the first-pass finish size before adding a second pass.";
      if (!q.finish2) return "Enter the second-pass finish size.";
      if (q.finish2N == null) return "Second-pass finish size must look like .500, 0.5 or 1.250 (inches).";
      if (q.finishN != null && q.finish2N >= q.finishN) return "Second-pass finish size has to be smaller than the first-pass finish size.";
    }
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
    if (q.draw && String(p.draw) !== q.draw) return false;
    if (q.opKey && p.opKey !== q.opKey) return false;
    if (q.cardKey && cardKey(p.card) !== q.cardKey) return false;
    return true;
  }
  function runKey(p) {
    return [p.log_id, p.draw || "", gk(p.grade), partSize(p, "start"), partSize(p, "finish"), (p.tags || []).slice().sort().join("+"), cardKey(p.card)].join("|");
  }
  function groupRuns(matched) {
    var m = {}, order = [];
    matched.forEach(function (p) {
      var k = runKey(p);
      if (!m[k]) { m[k] = []; order.push(k); }
      m[k].push(p);
    });
    return order.map(function (k) {
      var ps = m[k], lbs = 0, coils = 0, hours = 0, feet = 0, dtMin = 0, ratedLbs = 0, ratedHrs = 0, ratedFeet = 0, ids = {}, mixed = false, hasFeet = true;
      ps.forEach(function (p) {
        lbs += p.lbs || 0; coils += p.coils || 0; hours += p.hours || 0; dtMin += p.dtMin || 0; ids[p.log_id] = 1;
        if (p.mixed) mixed = true;
        if (p.feet === null || p.feet === undefined) hasFeet = false; else feet += p.feet;
        if (p.rated) { ratedLbs += p.lbs || 0; ratedHrs += p.hours || 0; if (p.feet) ratedFeet += p.feet; }
      });
      var p0 = ps[0], notes = [];
      ps.forEach(function (p) {
        if (p.note && notes.indexOf(p.note) < 0) notes.push(p.note);
        if (p.dayNotes && notes.indexOf(p.dayNotes) < 0) notes.push(p.dayNotes);
      });
      return {
        key: k, log_id: p0.log_id, date: p0.date, op: p0.op, draw: p0.draw, machine: machineName(p0.draw),
        grade: p0.grade, start: partSize(p0, "start"), finish: partSize(p0, "finish"), reduction: reductionOf(p0),
        tags: p0.tags || [], card: p0.card, pack: p0.pack || "", cust: p0.cust || "", notes: notes, downs: p0.downs || [],
        lbs: lbs, coils: coils, hours: hours, feet: hasFeet ? feet : null, mixed: mixed,
        dtMin: dtMin, lbhr: ratedHrs > 0 ? ratedLbs / ratedHrs : null, fthr: ratedHrs > 0 && ratedFeet > 0 ? ratedFeet / ratedHrs : null,
        logHours: p0.logHours, ids: Object.keys(ids)
      };
    }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.machine < b.machine ? -1 : 1; });
  }
  function summarize(runs) {
    var lbs = 0, coils = 0, hours = 0, feet = 0, dtMin = 0, ratedLbs = 0, ratedHrs = 0, ratedFeet = 0, slow = null, fast = null, slowF = null, fastF = null, allFeet = true;
    runs.forEach(function (r) {
      lbs += r.lbs || 0; coils += r.coils || 0; hours += r.hours || 0; dtMin += r.dtMin || 0;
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
      n: runs.length, lbs: lbs, coils: coils, hours: hours, feet: allFeet ? feet : null, dtMin: dtMin,
      downPct: hours > 0 ? Math.round((dtMin / 60) / hours * 1000) / 10 : 0,
      lbhr: ratedHrs > 0 ? ratedLbs / ratedHrs : null,
      fthr: ratedHrs > 0 && ratedFeet > 0 && allFeet ? ratedFeet / ratedHrs : null,
      avgCoil: coils > 0 ? lbs / coils : null,
      thin: hours > 0 && hours < THIN(),
      slow: slow, fast: fast, slowF: slowF, fastF: fastF, runs: runs
    };
  }
  function groupCards(runs) {
    var m = {}, order = [];
    (runs || []).forEach(function (r, i) {
      var k = cardKey(r.card);
      if (!k) k = "nocard:" + (r.key || i);
      if (!m[k]) { m[k] = []; order.push(k); }
      m[k].push(r);
    });
    return order.map(function (k) {
      var rs = m[k], sum = summarize(rs), dates = uniq(rs.map(function (r) { return r.date; })).sort();
      var notes = [], downs = [], seenDown = {};
      rs.forEach(function (r) {
        (r.notes || []).forEach(function (n) { if (n && notes.indexOf(n) < 0) notes.push(n); });
        (r.downs || []).forEach(function (d) {
          var id = [d.log_id || r.log_id, d.draw, d.minutes, d.reason, d.machine].join("|");
          if (seenDown[id]) return;
          seenDown[id] = 1; downs.push(d);
        });
      });
      var card = String(rs[0].card || "").trim();
      return {
        key: k, card: card, label: card || "No card #",
        lbs: sum.lbs, coils: sum.coils, hours: sum.hours, feet: sum.feet, dtMin: sum.dtMin,
        lbhr: sum.lbhr, fthr: sum.fthr, mixed: rs.some(function (r) { return r.mixed; }),
        dateFrom: dates[0] || "", dateTo: dates[dates.length - 1] || "",
        ops: uniq(rs.map(function (r) { return r.op; })),
        machines: uniq(rs.map(function (r) { return r.machine; })),
        starts: uniq(rs.map(function (r) { return r.start != null ? fmtSize(r.start) : ""; })),
        finishes: uniq(rs.map(function (r) { return r.finish != null ? fmtSize(r.finish) : ""; })),
        reductions: uniq(rs.map(function (r) { return r.reduction != null ? String(r.reduction) : ""; })),
        grades: uniq(rs.map(function (r) { return r.grade; })),
        tags: uniq([].concat.apply([], rs.map(function (r) { return r.tags || []; }))),
        packs: uniq(rs.map(function (r) { return r.pack; })),
        custs: uniq(rs.map(function (r) { return r.cust; })),
        notes: notes, downs: downs,
        logs: rs.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.machine < b.machine ? -1 : 1; })
      };
    }).sort(function (a, b) {
      if (a.dateTo !== b.dateTo) return a.dateTo < b.dateTo ? 1 : -1;
      if (!a.card && b.card) return 1;
      if (a.card && !b.card) return -1;
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    });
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
    sum.ok = true; sum.q = q; sum.dayHours = typicalDayHours(runs); sum.cards = groupCards(runs);
    if (q.twoPass) {
      var q2 = parseQuery({
        grade: q.grade, conds: q.conds, start: q.finish, finish: q.finish2, red: "",
        sizeTol: q.sizeTol, redTol: q.redTol, similar: q.similar, draw: q.draw, op: q.op, card: q.card
      });
      var matched2 = allParts.filter(function (p) { return partMatch(p, q2); });
      var runs2 = groupRuns(matched2), sum2 = summarize(runs2);
      sum2.ok = true; sum2.q = q2; sum2.dayHours = typicalDayHours(runs2); sum2.cards = groupCards(runs2);
      sum.pass2 = sum2;
      var hoursAll = (sum.hours || 0) + (sum2.hours || 0), dtAll = (sum.dtMin || 0) + (sum2.dtMin || 0);
      sum.downPct = hoursAll > 0 ? Math.round((dtAll / 60) / hoursAll * 1000) / 10 : 0;
    }
    return sum;
  }
  function applyDown(plan, downPct) {
    var pct = downPct === "" || downPct == null ? 0 : +downPct;
    if (!(pct >= 0) || isNaN(pct)) return { ok: false, error: "Downtime % must be 0 or more." };
    var downHours = plan.hours * pct / 100;
    plan.downPct = pct;
    plan.downHours = downHours;
    plan.netHours = plan.hours;
    plan.hours = plan.hours + downHours;
    plan.days = plan.hours / plan.dayHours;
    if (plan.slowHours !== null) { plan.slowHours = plan.slowHours * (1 + pct / 100); plan.slowDays = plan.slowHours / plan.dayHours; }
    if (plan.fastHours !== null) { plan.fastHours = plan.fastHours * (1 + pct / 100); plan.fastDays = plan.fastHours / plan.dayHours; }
    return plan;
  }
  function planTime(sum, pounds, coils, dayHours, changeMin, downPct) {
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
    var plan = {
      ok: true, lbs: lbs, fromCoils: fromCoils, coils: coilN, useFeet: useFeet, jobFeet: jobFeet,
      drawHours: drawHours, changeHours: changeHours, changeMin: change, changeCoils: changeCoils,
      hours: hours, days: days, dayHours: day, impliedLbhr: drawHours > 0 ? lbs / drawHours : null,
      slowHours: slowH, fastHours: fastH,
      slowDays: slowH !== null ? slowH / day : null, fastDays: fastH !== null ? fastH / day : null,
      slowRate: useFeet && sum.slowF ? sum.slowF.fthr : (sum.slow ? sum.slow.lbhr : null),
      fastRate: useFeet && sum.fastF ? sum.fastF.fthr : (sum.fast ? sum.fast.lbhr : null)
    };
    return applyDown(plan, downPct);
  }
  function planJob(sum, pounds, coils, dayHours, changeMin, downPct) {
    var p1 = planTime(sum, pounds, coils, dayHours, changeMin, downPct);
    if (!p1.ok) return p1;
    if (!sum.pass2) return p1;
    if (!sum.pass2.n) return { ok: false, error: "No past runs match the second pass." };
    var p2 = planTime(sum.pass2, p1.lbs, coils, dayHours, changeMin, downPct);
    if (!p2.ok) return { ok: false, error: "Second pass: " + p2.error };
    return {
      ok: true, twoPass: true, lbs: p1.lbs, fromCoils: p1.fromCoils, coils: p1.coils,
      pass1: p1, pass2: p2, dayHours: p1.dayHours, downPct: p1.downPct,
      netHours: p1.netHours + p2.netHours, downHours: p1.downHours + p2.downHours,
      hours: p1.hours + p2.hours, days: (p1.hours + p2.hours) / p1.dayHours,
      changeHours: p1.changeHours + p2.changeHours, useFeet: p1.useFeet || p2.useFeet,
      jobFeet: p1.jobFeet, impliedLbhr: (p1.hours + p2.hours) > 0 ? p1.lbs / (p1.drawHours + p2.drawHours) : null,
      slowHours: p1.slowHours !== null && p2.slowHours !== null ? p1.slowHours + p2.slowHours : null,
      fastHours: p1.fastHours !== null && p2.fastHours !== null ? p1.fastHours + p2.fastHours : null,
      slowDays: p1.slowHours !== null && p2.slowHours !== null ? (p1.slowHours + p2.slowHours) / p1.dayHours : null,
      fastDays: p1.fastHours !== null && p2.fastHours !== null ? (p1.fastHours + p2.fastHours) / p1.dayHours : null,
      slowRate: p1.slowRate, fastRate: p1.fastRate
    };
  }

  function cardProgress(j, card) {
    var key = cardKey(card); if (!key) return null;
    var lbs = 0, coils = 0, hours = 0, totLbs = null, totCoils = null, ids = {}, eng = E();
    var logHours = {};
    (j.logs || []).forEach(function (l) { logHours[l.id] = num(l.net_hours); });
    var byLog = {};
    (j.coils || []).forEach(function (c) {
      if (cardKey(c.work_order) !== key) return;
      var w = Math.max(num(c.weight) || 0, 0);
      lbs += w;
      coils += eng && eng.coilCount ? eng.coilCount(c) : (num(c.coils_in) || 0);
      ids[c.log_id] = 1;
      byLog[c.log_id] = (byLog[c.log_id] || 0) + w;
      var tw = num(c.tot_avg_wgt); if (tw !== null && tw > 0) totLbs = totLbs === null ? tw : Math.max(totLbs, tw);
      var tc = num(c.wo_coils); if (tc !== null && tc > 0) totCoils = totCoils === null ? tc : Math.max(totCoils, tc);
    });
    Object.keys(ids).forEach(function (id) {
      var h = logHours[id]; if (!(h > 0)) return;
      var logLbs = 0;
      (j.coils || []).forEach(function (c) { if (c.log_id === id) logLbs += Math.max(num(c.weight) || 0, 0); });
      hours += logLbs > 0 ? h * (byLog[id] / logLbs) : h;
    });
    return { card: String(card).trim(), lbs: lbs, coils: coils, hours: hours, totLbs: totLbs, totCoils: totCoils, logs: Object.keys(ids).length };
  }
  function remainingOf(prog, enteredLbs, enteredCoils) {
    if (!prog) return null;
    var totLbs = prog.totLbs, totCoils = prog.totCoils, fromStore = totLbs !== null || totCoils !== null;
    if (totLbs === null && enteredLbs !== "" && enteredLbs != null && +enteredLbs > 0) totLbs = +enteredLbs;
    if (totCoils === null && enteredCoils !== "" && enteredCoils != null && +enteredCoils > 0) totCoils = +enteredCoils;
    return {
      card: prog.card, lbs: prog.lbs, coils: prog.coils, hours: prog.hours, logs: prog.logs,
      totLbs: totLbs, totCoils: totCoils, fromStore: fromStore,
      leftLbs: totLbs !== null ? Math.max(0, totLbs - prog.lbs) : null,
      leftCoils: totCoils !== null ? Math.max(0, totCoils - prog.coils) : null
    };
  }
  function actualHoursOnCard(allParts, card) {
    var key = cardKey(card); if (!key) return 0;
    var hours = 0;
    allParts.forEach(function (p) { if (cardKey(p.card) === key) hours += p.hours || 0; });
    return hours;
  }
  function loadEstimates() {
    try { var v = JSON.parse(localStorage.getItem(EST_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function saveEstimates(list) {
    try { localStorage.setItem(EST_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  function operatorsOf(j) {
    var seen = {}, out = [];
    (j.logs || []).forEach(function (l) {
      var n = crewName(l.operator); if (!n) return;
      var k = opKey(n); if (seen[k]) return; seen[k] = 1; out.push(n);
    });
    return out.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  }
  function queryText(q) {
    if (!q) return "All past runs";
    return [
      q.card && "card " + q.card, q.grade && "grade " + q.grade,
      q.start && "from " + q.start, q.finish && "to " + q.finish, q.twoPass && q.finish2 && "then " + q.finish2,
      q.red != null && q.red !== "" && !isNaN(q.red) && q.red + "% RA",
      q.draw && "Draw " + q.draw, q.op && q.op, (q.conds || []).join(" + ")
    ].filter(Boolean).join(" · ") || "All past runs";
  }

  var engine = { CONDS: CONDS, SIZE_TOL: SIZE_TOL, RED_TOL: RED_TOL, DAY_FALLBACK: DAY_FALLBACK, LB_PER_FT: LB_PER_FT, EST_KEY: EST_KEY,
    sizeIn: sizeIn, feetOf: feetOf, cardKey: cardKey, buildSchedParts: buildSchedParts, parseQuery: parseQuery, queryError: queryError,
    search: search, planTime: planTime, planJob: planJob, typicalDayHours: typicalDayHours, reductionOf: reductionOf,
    cardProgress: cardProgress, remainingOf: remainingOf, actualHoursOnCard: actualHoursOnCard, queryText: queryText,
    groupCards: groupCards };
  if (typeof module !== "undefined" && module.exports) { module.exports = engine; }

  var CSS = ".sch-sub{color:var(--fg-dim);font-size:.9rem;line-height:1.4;margin:8px 0 12px}" +
    ".sch-step{display:grid;grid-template-columns:48px minmax(0,1fr) 48px;gap:6px;align-items:stretch}" +
    ".sch-step button{min-width:48px;padding:0;font-size:22px;font-weight:bold}" +
    ".sch-tol{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.75rem}" +
    ".sch-calc{margin-top:16px}.sch-range{margin-top:8px}" +
    ".sch-mixed{display:inline-block;margin-left:6px;padding:1px 5px;border:1px solid var(--amber);color:var(--amber);font-size:11px;letter-spacing:.04em}" +
    ".sch-pass2{display:flex;align-items:center;gap:8px;min-height:48px;margin:0 0 .9rem;color:var(--white)}" +
    "#sch-pass2{display:block;min-height:0}#sch-pass2[hidden],.sch-cardtot[hidden]{display:none}" +
    ".sch-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin-top:8px}" +
    ".sch-more{margin:8px 0 12px}" +
    ".sch-job{border:1px solid var(--fg-faint);background:var(--panel);margin:8px 0;padding:0}" +
    ".sch-job>summary{list-style:none;cursor:pointer;padding:12px;min-height:72px}" +
    ".sch-job>summary::-webkit-details-marker{display:none}" +
    ".sch-job[open]>summary{border-bottom:1px solid var(--fg-faint)}" +
    ".sch-job .sch-morebit{padding:0 12px 12px}" +
    ".sch-meta{color:var(--fg-dim);font-size:13px;line-height:1.4;margin:6px 0 0;overflow-wrap:anywhere}" +
    ".sch-log{border-top:1px solid var(--fg-faint);padding:8px 0;margin-top:8px}" +
    ".sch-print{display:none}" +
    "@media (max-width:599px){.sch-tol,.sch-actions{grid-template-columns:minmax(0,1fr)}.lc3.four{grid-template-columns:repeat(2,minmax(0,1fr))}}" +
    "@media print{" +
    "body:has(#sch-print) header,body:has(#sch-print) #tabs,body:has(#sch-print) #moremenu,body:has(#sch-print) .sch-screen{display:none!important}" +
    "body:has(#sch-print){background:#fff;color:#111;font-family:Arial,Helvetica,sans-serif;max-width:none;padding:0}" +
    "body:has(#sch-print) .sch-print{display:block}" +
    ".sch-print h1{font-size:20px;margin:0 0 6px;color:#0a5a22}" +
    ".sch-print p,.sch-print li{margin:3px 0;font-size:12px;color:#222;line-height:1.35}" +
    ".sch-print h2{font-size:13px;margin:12px 0 4px;color:#0a5a22;letter-spacing:.06em;border-bottom:1px solid #b9c9b9;padding-bottom:2px}" +
    ".sch-print table{width:100%;border-collapse:collapse;margin-top:4px}" +
    ".sch-print th,.sch-print td{border-bottom:1px solid #ddd;padding:3px 6px;font-size:11px;text-align:left}" +
    ".sch-print th{color:#0a5a22;font-size:10px}" +
    "@page{size:letter;margin:.55in .6in}" +
    "}";
  function addCss() { if (document.getElementById("sch-css")) return; var s = document.createElement("style"); s.id = "sch-css"; s.textContent = CSS; (document.head || document.documentElement).appendChild(s); }

  function $(id) { return host.querySelector("#" + id); }
  function fld(label, id, val, attrs) {
    return '<div class="field"><label class="lbl" for="' + id + '">' + esc(label) + '</label><input class="in" id="' + id + '" value="' + esc(val || "") + '" autocomplete="off" ' + (attrs || "") + "></div>";
  }
  function sel(label, id, opts, val) {
    return '<div class="field"><label class="lbl" for="' + id + '">' + esc(label) + '</label><select class="in" id="' + id + '">' +
      opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(val || "") === String(o[0]) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") +
      "</select></div>";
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
    var two = $("sch-twopass") && $("sch-twopass").checked;
    return {
      grade: $("sch-grade").value, conds: conds, start: $("sch-start").value, finish: $("sch-finish").value, red: $("sch-red").value,
      sizeTol: $("sch-stol").value, redTol: $("sch-rtol").value, similar: !!similar,
      draw: $("sch-draw") ? $("sch-draw").value : "", op: $("sch-op") ? $("sch-op").value : "", card: $("sch-card") ? $("sch-card").value : "",
      twoPass: two, finish2: two ? $("sch-finish2").value : ""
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
    var ops = operatorsOf(data || { logs: [] });
    var drawOpts = [["", "Any Draw"]].concat([1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (d) { return [String(d), "Draw " + d]; }));
    var opOpts = [["", "Any operator"]].concat(ops.map(function (n) { return [n, n]; }));
    host.innerHTML = '<div class="sch-screen"><h3 class="vw-title" style="margin-top:16px">SCHEDULER LOOKUP</h3>' +
      '<p class="sch-sub">Look up how matching jobs actually ran. Start and finish size, grade, area reduction, and run conditions are the main search. Card #, machine, and operator sit under More filters. Every search box is optional. Area reduction is worked out from start and finish when both are filled. Mixed-job logs split run hours by footage when every coil row has a round finish size. Results are recorded history; the calculator below uses those same runs.</p>' +
      '<div class="row2">' + fld("Start size (in)", "sch-start", "", 'inputmode="decimal" placeholder=".750"') +
      fld("Finish size (in)", "sch-finish", "", 'inputmode="decimal" placeholder=".600"') + "</div>" +
      '<div class="row2">' + fld("Grade", "sch-grade", "", 'placeholder="10B21" autocapitalize="characters" style="text-transform:uppercase"') +
      fld("Area reduction %", "sch-red", "", 'inputmode="decimal" placeholder="36"') + "</div>" +
      '<p class="snote" id="sch-ra"></p>' +
      '<div class="field"><span class="lbl">Run condition</span><div class="fchips" id="sch-conds">' +
      CONDS.map(function (t) { return '<button type="button" data-cond="' + esc(t) + '">' + esc(t) + "</button>"; }).join("") + "</div></div>" +
      '<label class="sch-pass2"><input type="checkbox" id="sch-twopass"> Second pass</label>' +
      '<div class="sch-pass2" id="sch-pass2" hidden>' + fld("Second-pass finish size (in)", "sch-finish2", "", 'inputmode="decimal" placeholder=".500"') + "</div>" +
      '<div class="sch-tol">' + stepBox("Size tolerance (in)", "sch-stol", SIZE_TOL.toFixed(3)) +
      stepBox("Area reduction tolerance (points)", "sch-rtol", String(RED_TOL)) + "</div>" +
      '<details class="filters sch-more" id="sch-more"><summary>MORE FILTERS <span>card #, machine, operator</span></summary>' +
      fld("Card #", "sch-card", "", 'placeholder="336000"') +
      '<div class="row2">' + sel("Draw", "sch-draw", drawOpts, "") + sel("Operator", "sch-op", opOpts, "") + "</div></details>" +
      '<button type="button" class="big solid" id="sch-go">SEARCH</button>' +
      '<button type="button" class="big" id="sch-sim" style="margin-top:8px">SHOW SIMILAR</button>' +
      '<div class="msg" id="sch-st" hidden role="status"></div><div id="sch-res"></div>' +
      '<div id="sch-saved"></div></div><div class="sch-print" id="sch-print"></div>';
    $("sch-start").addEventListener("input", paintRa);
    $("sch-finish").addEventListener("input", paintRa);
    $("sch-twopass").onchange = function () { $("sch-pass2").hidden = !this.checked; };
    Array.prototype.forEach.call(host.querySelectorAll("[data-cond]"), function (b) {
      b.onclick = function () { b.classList.toggle("on"); };
    });
    Array.prototype.forEach.call(host.querySelectorAll("[data-step]"), function (b) {
      b.onclick = function () { bump(b.getAttribute("data-step"), +b.getAttribute("data-dir")); };
    });
    $("sch-go").onclick = function () { runSearch(false); };
    $("sch-sim").onclick = function () { runSearch(true); };
    host.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.tagName === "INPUT" && /^(sch-card|sch-grade|sch-red|sch-start|sch-finish|sch-finish2|sch-stol|sch-rtol)$/.test(e.target.id)) {
        e.preventDefault(); runSearch(false);
      }
    });
    paintSaved();
  }
  function packHtml(v) { return root.Fields && Fields.packView ? Fields.packView(v) : esc(v); }
  function packListHtml(list) { return (list || []).map(packHtml).filter(Boolean).join(", "); }
  function dateSpan(c) {
    if (!c.dateFrom) return "";
    if (!c.dateTo || c.dateFrom === c.dateTo) return C.day(c.dateFrom, true);
    return C.day(c.dateFrom, true) + " \u2013 " + C.day(c.dateTo, true);
  }
  function joinOrDash(list) { return list && list.length ? list.join(", ") : "\u2013"; }
  function jobCard(c) {
    var ids = uniq((c.logs || []).map(function (r) { return r.log_id; })).join(",");
    var spec = [
      c.starts.length ? "from " + c.starts.join(", ") : "",
      c.finishes.length ? "to " + c.finishes.join(", ") : "",
      c.reductions.length ? c.reductions.join(", ") + "% RA" : "",
      c.grades.join(", "),
      c.tags.join(" + ")
    ].filter(Boolean).join(" \u00b7 ");
    var pack = packListHtml(c.packs), cust = c.custs.length ? c.custs.join(", ") : "";
    var h = '<details class="sch-job" data-logs="' + esc(ids) + '"><summary>' +
      '<div class="lc1"><b>' + esc(c.card ? "Card " + c.card : "No card #") + "</b><span>" + esc(dateSpan(c)) + "</span></div>" +
      '<div class="lc3 four"><div><i>LB/HR</i><b>' + (c.lbhr !== null ? n0(c.lbhr) : "\u2013") +
      "</b></div><div><i>FT/HR</i><b>" + (c.fthr !== null ? n0(c.fthr) : "\u2013") +
      "</b></div><div><i>RUN HOURS</i><b>" + (c.hours > 0 ? n1(c.hours) : "\u2013") +
      "</b></div><div><i>LBS</i><b>" + n0(c.lbs) + "</b></div></div>" +
      '<p class="sch-meta">' + n1(c.coils) + " coils \u00b7 " + esc(joinOrDash(c.ops)) + " \u00b7 " + esc(joinOrDash(c.machines)) +
      (c.mixed ? ' <span class="sch-mixed">MIXED</span>' : "") + "</p>" +
      (spec ? '<p class="sch-meta">' + esc(spec) + "</p>" : "") +
      '<p class="sch-meta">' + (pack ? pack + " \u00b7 " : "") + (cust ? "customer " + esc(cust) : "customer \u2013") + "</p>" +
      "</summary><div class=\"sch-morebit\">";
    h += '<p class="snote">Card # ' + esc(c.label) + " \u00b7 " + n0(c.lbs) + " lbs \u00b7 " + n1(c.coils) + " coils \u00b7 " +
      (c.hours > 0 ? n1(c.hours) : "\u2013") + " run hours \u00b7 " + (c.lbhr !== null ? n0(c.lbhr) : "\u2013") + " lb/hr \u00b7 " +
      (c.fthr !== null ? n0(c.fthr) : "\u2013") + " ft/hr.</p>";
    h += '<p class="snote">Date: ' + esc(dateSpan(c) || "\u2013") + " \u00b7 operator" + (c.ops.length === 1 ? "" : "s") + ": " + esc(joinOrDash(c.ops)) +
      " \u00b7 machine" + (c.machines.length === 1 ? "" : "s") + ": " + esc(joinOrDash(c.machines)) + ".</p>";
    h += '<p class="snote">Start ' + esc(joinOrDash(c.starts)) + " \u00b7 finish " + esc(joinOrDash(c.finishes)) +
      " \u00b7 area reduction " + esc(c.reductions.length ? c.reductions.join(", ") + "%" : "\u2013") +
      " \u00b7 grade " + esc(joinOrDash(c.grades)) +
      " \u00b7 conditions " + esc(c.tags.length ? c.tags.join(" + ") : "\u2013") + ".</p>";
    h += '<p class="snote">Packaging: ' + (pack || "\u2013") + " \u00b7 customer code: " + esc(cust || "\u2013") + ".</p>";
    h += "<h3 class=\"ovh\">LOGS</h3>";
    (c.logs || []).forEach(function (r) {
      h += '<div class="sch-log"><div class="lc1"><b>' + esc(C.day(r.date, true)) + "</b><span>" + esc(r.machine) + "</span></div>" +
        '<p class="sch-meta">' + esc(r.op || "\u2013") + (r.mixed ? ' <span class="sch-mixed">MIXED</span>' : "") + "</p>" +
        '<div class="lc3 four"><div><i>LBS</i><b>' + n0(r.lbs) + "</b></div><div><i>RUN HOURS</i><b>" + (r.hours > 0 ? n1(r.hours) : "\u2013") +
        "</b></div><div><i>LB/HR</i><b>" + (r.lbhr !== null ? n0(r.lbhr) : "\u2013") + "</b></div><div><i>FT/HR</i><b>" + (r.fthr !== null ? n0(r.fthr) : "\u2013") +
        "</b></div></div>" +
        '<p class="sch-meta">' + n1(r.coils) + " coils" +
        (r.start != null ? " \u00b7 from " + esc(fmtSize(r.start)) : "") +
        (r.finish != null ? " \u00b7 to " + esc(fmtSize(r.finish)) : "") +
        (r.reduction != null ? " \u00b7 " + r.reduction + "% RA" : "") +
        (r.grade ? " \u00b7 " + esc(r.grade) : "") +
        ((r.tags || []).length ? " \u00b7 " + esc(r.tags.join(" + ")) : "") +
        (r.pack ? " \u00b7 " + packHtml(r.pack) : "") +
        (r.cust ? " \u00b7 " + esc(r.cust) : "") + "</p></div>";
    });
    if (c.dtMin > 0 || (c.downs && c.downs.length)) {
      h += "<h3 class=\"ovh\">DOWNTIME</h3>";
      if (c.downs && c.downs.length) {
        h += '<ul class="list">' + c.downs.map(function (d) {
          return "<li>" + esc((d.machine || (d.draw ? "Draw " + d.draw : "All machines")) + ": " + n0(d.minutes) + " min" + (d.reason ? " \u00b7 " + d.reason : "")) + "</li>";
        }).join("") + "</ul>";
      } else h += '<p class="snote">' + n0(c.dtMin) + " min recorded on these logs.</p>";
    }
    if (c.notes && c.notes.length) {
      h += "<h3 class=\"ovh\">NOTES</h3>" + c.notes.map(function (n) { return '<div class="daynotes">' + esc(n) + "</div>"; }).join("");
    }
    return h + "</div></details>";
  }
  function summaryStats(sum, title) {
    return (title ? '<h3 class="ovh">' + esc(title) + "</h3>" : "") +
      '<div class="stats">' +
      '<div class="stat"><i>Past runs</i><b>' + sum.n + "</b><small>matching runs</small></div>" +
      '<div class="stat"><i>Average lb/hr</i><b>' + (sum.lbhr !== null ? n0(sum.lbhr) : "\u2013") + "</b><small>total lbs / total run hours" + thinTag(sum.hours) + "</small></div>" +
      '<div class="stat"><i>Average ft/hr</i><b>' + (sum.fthr !== null ? n0(sum.fthr) : "\u2013") + "</b><small>total feet / total run hours</small></div>" +
      '<div class="stat"><i>Slowest run</i><b>' + (sum.slow ? n0(sum.slow.lbhr) : "\u2013") + "</b><small>" + (sum.slow ? esc(C.day(sum.slow.date, true) + " \u00b7 " + sum.slow.machine) : "no run hours") + "</small></div>" +
      '<div class="stat"><i>Fastest run</i><b>' + (sum.fast ? n0(sum.fast.lbhr) : "\u2013") + "</b><small>" + (sum.fast ? esc(C.day(sum.fast.date, true) + " \u00b7 " + sum.fast.machine) : "no run hours") + "</small></div></div>" +
      (sum.thin ? '<p class="snote">THIN DATA: under ' + THIN() + " run hours in these matching runs. Treat the rate as a hint.</p>" : "") +
      '<p class="snote">' + n0(sum.lbs) + " lbs \u00b7 " + n1(sum.hours) + " run hours" + (sum.feet !== null ? " \u00b7 " + n0(sum.feet) + " ft" : "") +
      (sum.downPct ? " \u00b7 downtime " + n1(sum.downPct) + "% of run hours" : "") +
      (sum.q.similar ? " \u00b7 similar sizes \u00b1" + sum.q.sizeTol.toFixed(3) + " in, reduction \u00b1" + sum.q.redTol + " points" : "") + ".</p>";
  }
  function renderResults(sum) {
    var box = $("sch-res");
    lastCard = sum.q.card ? cardProgress(data, sum.q.card) : null;
    var h = "";
    if (lastCard) h += cardHtml(lastCard);
    if (!sum.n) {
      h += '<p class="snote">No past runs match.</p>';
      box.innerHTML = h; wireCard(); paintPrint(); return;
    }
    h += summaryStats(sum, sum.pass2 ? "FIRST PASS" : "");
    h += (sum.cards || []).map(jobCard).join("");
    if (sum.pass2) {
      h += summaryStats(sum.pass2, "SECOND PASS");
      if (!sum.pass2.n) h += '<p class="snote">No past runs match the second pass.</p>';
      else h += (sum.pass2.cards || []).map(jobCard).join("");
    }
    h += '<div class="sch-calc panel"><h3 style="margin-top:0">RUN TIME</h3>' +
      '<p class="snote">Based on the matching past runs shown. Net hours already exclude downtime. With a finish size and footage on these runs, hours = job feet \u00f7 average ft/hr. Otherwise hours = pounds \u00f7 average lb/hr. Downtime % is added on top of those net hours. Days = total hours \u00f7 run hours per day.</p>' +
      '<div class="row2">' + fld("Total pounds", "sch-lbs", "", 'inputmode="decimal" placeholder="20000"') +
      fld("Coils (optional)", "sch-coils", "", 'inputmode="decimal" placeholder="4"') + "</div>" +
      '<div class="row2">' + fld("Run hours per day", "sch-day", String(sum.dayHours), 'inputmode="decimal"') +
      fld("Minutes per coil changeover", "sch-chg", "", 'inputmode="decimal" placeholder="5"') + "</div>" +
      fld("Downtime %", "sch-down", String(sum.downPct || 0), 'inputmode="decimal"') +
      '<p class="snote">Prefilled from recorded downtime on the matching runs, relative to their run hours.</p>' +
      '<div id="sch-plan"></div>' +
      '<div class="sch-actions"><button type="button" class="big" id="sch-save">SAVE ESTIMATE</button>' +
      '<button type="button" class="big" id="sch-printbtn">PRINT ESTIMATE</button></div></div>';
    box.innerHTML = h;
    ["sch-lbs", "sch-coils", "sch-day", "sch-chg", "sch-down"].forEach(function (id) { $(id).addEventListener("input", paintPlan); });
    $("sch-save").onclick = saveEstimate;
    $("sch-printbtn").onclick = printEstimate;
    wireCard();
    paintPlan();
  }
  function cardHtml(prog) {
    var rem = remainingOf(prog, "", "");
    var h = '<div class="panel" id="sch-cardbox"><h3 style="margin-top:0">CARD ' + esc(prog.card) + "</h3>" +
      '<div class="stats"><div class="stat"><i>Logged so far</i><b>' + n0(prog.lbs) + " lb</b><small>" + n1(prog.coils) + " coils \u00b7 " + n1(prog.hours) + " run hours</small></div>";
    if (prog.totLbs !== null || prog.totCoils !== null) {
      h += '<div class="stat"><i>Card total</i><b>' + (prog.totLbs !== null ? n0(prog.totLbs) + " lb" : "\u2013") + "</b><small>" +
        (prog.totCoils !== null ? n1(prog.totCoils) + " coils on the card" : "coils not stored") + "</small></div></div>";
    } else {
      h += '</div><div class="sch-cardtot" id="sch-cardtot"><p class="snote">This card total is not stored. Enter it to see what is left.</p>' +
        '<div class="row2">' + fld("Card total pounds", "sch-totlbs", "", 'inputmode="decimal" placeholder="20000"') +
        fld("Card total coils", "sch-totcoils", "", 'inputmode="decimal" placeholder="8"') + "</div></div>";
    }
    h += '<div id="sch-left"></div></div>';
    return h;
  }
  function wireCard() {
    ["sch-totlbs", "sch-totcoils"].forEach(function (id) { var el = $(id); if (el) el.addEventListener("input", paintLeft); });
    paintLeft();
  }
  function paintLeft() {
    var box = $("sch-left"); if (!box || !lastCard) { paintPrint(); return; }
    var rem = remainingOf(lastCard, $("sch-totlbs") ? $("sch-totlbs").value.trim() : "", $("sch-totcoils") ? $("sch-totcoils").value.trim() : "");
    if (!rem || (rem.leftLbs === null && rem.leftCoils === null)) { box.innerHTML = ""; paintPrint(); return; }
    var h = '<div class="stats">';
    if (rem.leftLbs !== null) h += '<div class="stat"><i>Pounds left</i><b>' + n0(rem.leftLbs) + "</b><small>" + n0(rem.lbs) + " of " + n0(rem.totLbs) + " lb logged</small></div>";
    if (rem.leftCoils !== null) h += '<div class="stat"><i>Coils left</i><b>' + n1(rem.leftCoils) + "</b><small>" + n1(rem.coils) + " of " + n1(rem.totCoils) + " coils logged</small></div>";
    h += "</div>";
    if (last && last.n && rem.leftLbs > 0) {
      var day = $("sch-day") ? $("sch-day").value.trim() : last.dayHours;
      var down = $("sch-down") ? $("sch-down").value.trim() : last.downPct;
      var chg = $("sch-chg") ? $("sch-chg").value.trim() : "";
      var plan = planJob(last, rem.leftLbs, rem.leftCoils > 0 ? rem.leftCoils : "", day, chg, down);
      if (plan.ok) h += '<p class="snote">Estimated time left: ' + n1(plan.hours) + " hours \u00b7 " + n1(plan.days) + " days" +
        (plan.downHours ? " (includes " + n1(plan.downHours) + " hr downtime)" : "") + ".</p>";
    } else if (rem.leftLbs === 0) h += '<p class="snote">Logged pounds already meet the card total.</p>';
    box.innerHTML = h;
    paintPrint();
  }
  function paintPlan() {
    var box = $("sch-plan"); if (!box || !last) return;
    var plan = planJob(last, $("sch-lbs").value.trim(), $("sch-coils").value.trim(), $("sch-day").value.trim(), $("sch-chg").value.trim(), $("sch-down").value.trim());
    lastPlan = plan.ok ? plan : null;
    if (!plan.ok) { box.innerHTML = plan.error && ($("sch-lbs").value.trim() || $("sch-coils").value.trim()) ? '<p class="snote">' + esc(plan.error) + "</p>" : ""; paintLeft(); return; }
    var h = '<div class="stats">' +
      '<div class="stat"><i>Hours needed</i><b>' + n1(plan.hours) + "</b><small>" + n0(plan.lbs) + " lbs" + (plan.fromCoils ? " from " + plan.coils + " coils \u00d7 avg coil weight" : "") +
      " \u00b7 " + n1(plan.netHours) + " net hr" + (plan.changeHours ? " incl. changeover" : "") +
      (plan.downHours ? " \u00b7 +" + n1(plan.downHours) + " hr downtime (" + n1(plan.downPct) + "%)" : "") + "</small></div>" +
      '<div class="stat"><i>Days</i><b>' + n1(plan.days) + "</b><small>" + n1(plan.hours) + " hours \u00f7 " + n1(plan.dayHours) + " per day</small></div>" +
      (plan.pass1 && plan.pass1.useFeet ? '<div class="stat"><i>Implied lb/hr</i><b>' + n0(plan.impliedLbhr) + "</b><small>pounds \u00f7 footage hours</small></div>" : (!plan.twoPass && plan.useFeet ? '<div class="stat"><i>Implied lb/hr</i><b>' + n0(plan.impliedLbhr) + "</b><small>pounds \u00f7 footage hours</small></div>" : "")) +
      "</div>";
    if (plan.twoPass) {
      h += '<p class="snote">First pass ' + n1(plan.pass1.hours) + " hr \u00b7 second pass " + n1(plan.pass2.hours) + " hr \u00b7 combined " + n1(plan.hours) + " hr.</p>";
    }
    if (plan.slowHours !== null && plan.fastHours !== null) {
      h += '<div class="sch-range stats"><div class="stat"><i>Slowest pace</i><b>' + n1(plan.slowHours) + " hr</b><small>" + n1(plan.slowDays) + " days at " +
        n0(plan.slowRate) + (plan.useFeet ? " ft/hr" : " lb/hr") + "</small></div>" +
        '<div class="stat"><i>Fastest pace</i><b>' + n1(plan.fastHours) + " hr</b><small>" + n1(plan.fastDays) + " days at " +
        n0(plan.fastRate) + (plan.useFeet ? " ft/hr" : " lb/hr") + "</small></div></div>";
    }
    h += '<p class="snote">Based on the ' + last.n + " past run" + (last.n === 1 ? "" : "s") + " shown" +
      (last.pass2 ? " and " + last.pass2.n + " second-pass run" + (last.pass2.n === 1 ? "" : "s") : "") + ".</p>";
    box.innerHTML = h;
    paintLeft();
    paintPrint();
  }
  function saveEstimate() {
    if (!lastPlan) { status("bad", "Work out an estimate before saving it."); return; }
    var card = ($("sch-card") && $("sch-card").value.trim()) || (last && last.q.card) || "";
    if (!card) { if ($("sch-more")) $("sch-more").open = true; status("bad", "Enter a card number to save this estimate."); return; }
    var list = loadEstimates();
    list.unshift({
      id: "est_" + Date.now().toString(36), card: card, saved: new Date().toISOString().slice(0, 10),
      hours: Math.round(lastPlan.hours * 10) / 10, days: Math.round(lastPlan.days * 10) / 10,
      lbs: Math.round(lastPlan.lbs), downPct: lastPlan.downPct, query: queryText(last.q)
    });
    if (!saveEstimates(list.slice(0, 40))) { status("bad", "This browser could not save the estimate."); return; }
    status("", "");
    $("sch-st").hidden = true;
    paintSaved();
    if (C.toast) C.toast("Estimate saved for card " + card + ".");
  }
  function paintSaved() {
    var box = $("sch-saved"); if (!box) return;
    var list = loadEstimates();
    if (!list.length) { box.innerHTML = ""; return; }
    var h = '<div class="panel"><h3 style="margin-top:0">ESTIMATE VS ACTUAL</h3>' +
      '<p class="snote">Saved on this browser. Actual hours are the run hours logged on that card.</p>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>Card</th><th>Saved</th><th>Est. hr</th><th>Actual hr</th><th>Diff</th></tr></thead><tbody>';
    list.forEach(function (e) {
      var actual = actualHoursOnCard(parts, e.card);
      var diff = actual - e.hours;
      h += "<tr><td>" + esc(e.card) + "</td><td>" + esc(e.saved) + "</td><td>" + n1(e.hours) + "</td><td>" + (actual > 0 ? n1(actual) : "\u2013") +
        "</td><td>" + (actual > 0 ? (diff > 0 ? "+" : "") + n1(diff) : "\u2013") + "</td></tr>";
    });
    box.innerHTML = h + "</tbody></table></div></div>";
  }
  function paintPrint() {
    var box = $("sch-print"); if (!box) return;
    if (!last) { box.innerHTML = ""; return; }
    var rem = lastCard ? remainingOf(lastCard, $("sch-totlbs") ? $("sch-totlbs").value.trim() : "", $("sch-totcoils") ? $("sch-totcoils").value.trim() : "") : null;
    var h = "<h1>Scheduler estimate</h1><p>" + esc(queryText(last.q)) + "</p>";
    h += "<h2>Matching runs</h2><p>" + last.n + " past run" + (last.n === 1 ? "" : "s") +
      (last.lbhr !== null ? " · " + n0(last.lbhr) + " lb/hr" : "") +
      (last.fthr !== null ? " · " + n0(last.fthr) + " ft/hr" : "") +
      " · " + n0(last.lbs) + " lbs · " + n1(last.hours) + " run hours" +
      (last.thin ? " · THIN" : "") + ".</p>";
    (last.cards || []).forEach(function (c) {
      h += "<p>" + esc(c.card ? "Card " + c.card : "No card #") +
        (c.lbhr !== null ? " · " + n0(c.lbhr) + " lb/hr" : "") +
        (c.fthr !== null ? " · " + n0(c.fthr) + " ft/hr" : "") +
        " · " + n1(c.hours) + " hr · " + n0(c.lbs) + " lbs · " + n1(c.coils) + " coils" +
        (dateSpan(c) ? " · " + esc(dateSpan(c)) : "") + ".</p>";
    });
    if (last.pass2) h += "<p>Second pass: " + last.pass2.n + " past run" + (last.pass2.n === 1 ? "" : "s") +
      (last.pass2.lbhr !== null ? " · " + n0(last.pass2.lbhr) + " lb/hr" : "") +
      " · " + n1(last.pass2.hours) + " run hours.</p>";
    if (rem) {
      h += "<h2>Card " + esc(rem.card) + "</h2><p>Logged so far: " + n0(rem.lbs) + " lb · " + n1(rem.coils) + " coils · " + n1(rem.hours) + " run hours.";
      if (rem.leftLbs !== null) h += " Left: " + n0(rem.leftLbs) + " lb.";
      if (rem.leftCoils !== null) h += " Left: " + n1(rem.leftCoils) + " coils.";
      h += "</p>";
    }
    h += "<h2>Estimate</h2>";
    if (lastPlan) {
      h += "<p>" + n0(lastPlan.lbs) + " lbs · " + n1(lastPlan.netHours) + " net hours";
      if (lastPlan.downHours) h += " · +" + n1(lastPlan.downHours) + " hr downtime (" + n1(lastPlan.downPct) + "%)";
      h += " · " + n1(lastPlan.hours) + " hours · " + n1(lastPlan.days) + " days at " + n1(lastPlan.dayHours) + " hours per day.</p>";
      if (lastPlan.twoPass) h += "<p>First pass " + n1(lastPlan.pass1.hours) + " hr · second pass " + n1(lastPlan.pass2.hours) + " hr.</p>";
    } else h += "<p>No estimate entered.</p>";
    box.innerHTML = h;
  }
  function printEstimate() {
    paintPrint();
    var title = document.title;
    document.title = "Scheduler estimate";
    var back = function () { document.title = title; window.removeEventListener("afterprint", back); };
    window.addEventListener("afterprint", back);
    try { window.print(); } catch (e) {}
    setTimeout(back, 1500);
  }
  function runSearch(similar) {
    if (!parts.length && data) parts = buildSchedParts(data);
    var raw = readForm(similar), sum = search(parts, raw);
    if (!sum.ok) { status("bad", sum.error); $("sch-res").innerHTML = ""; last = null; lastPlan = null; lastCard = null; paintPrint(); return; }
    last = sum;
    status("", "");
    $("sch-st").hidden = true;
    if ($("sch-more") && (raw.card || raw.draw || raw.op)) $("sch-more").open = true;
    renderResults(sum);
    paintSaved();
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
  root.Scheduler = { show: show, reset: function () { data = null; parts = []; last = null; lastPlan = null; lastCard = null; }, engine: engine };
})(typeof window !== "undefined" ? window : globalThis);
