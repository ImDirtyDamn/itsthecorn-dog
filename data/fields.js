/* Shared input helpers for the tracker app, the calculators, the scan review and /data/.
   1) TIME BOXES. Every duration is typed in two boxes, "hrs" and "mins" (number keypad; mins 0 to 59).
      Mark the original input with data-hm="min" (it holds total minutes), "hm" ("h:mm" text, like "7:30"),
      or "dec" (decimal hours, like "7.5"). The original stays in the page, hidden, and keeps its stored
      format, ids and listeners: the two boxes write into it and fire its input/change events. Values saved
      before load into the two boxes ("90" min -> 1 hrs 30 mins, "7:30" or "7.5" -> 7 hrs 30 mins,
      "15 30" min -> 0 hrs 45 mins). Inputs are found by themselves when they appear in the page.
      Call input._hmSync() after setting the original's value from code.
   2) SIZES. Anything typed with a decimal point is kept as typed. A whole number of 10 or more with no point
      ("600", "1250") isn't guessed: Fields.sizePick shows ".600 in / 6.00 in / Keep 600" and waits for a tap.
   3) COMPOUND. A text input marked data-compound gets a dropdown in front of it: 4392, 3814, TN5, 1360, Drawsol,
      Salvia, Other. The input stays the stored value (a plain string) and keeps its listeners; it only shows
      when Other is picked, for typing the compound. A saved known value picks it; anything else picks Other.
   4) GRADE. Fields.grade(v): uppercase, trimmed, letter suffix dropped ("4037 CHQ" -> "4037"), B in 10B21 kept.
   5) DATES. Fields.niceDate("2026-11-13") -> "Fri Nov 13, 2026"; niceDate(v, true) -> "Fri Nov 13". Display only.
   6) DRAW NEED RATES. Default lb/hr for Draw 1-9. Unknown draws use 2800. Used by the tracker setup, the
      Master Log views when a log has no recorded goal, and the sheet reader when a need-rate box is blank.
   7) PACKAGING ABBREVIATIONS. Display and Master Log text use one short form, e.g. "3B · STL · 1/2 · CB, NWB".
      Job-card checkbox labels stay spelled out. Stored long and short text is mapped on display only.
      On the data site, Fields.packView wraps that short form so a tight cell ends in … and hover or tap
      shows the spelled-out packaging. Print and PDF keep the full short form. */
(function () {
  "use strict";
  if (window.Fields) return;
  var css = ".hm{display:grid;grid-template-columns:1fr 1fr;gap:8px;min-width:0}.hm-c{display:flex;align-items:center;gap:6px;min-width:0}" +
    ".hm-c input{flex:1 1 auto;min-width:0;width:100%}.hm-u{flex:0 0 auto;font-size:14px;letter-spacing:.04em;color:var(--fg-dim,#7fbf8f);text-transform:none;margin:0}" +
    ".hm-err{grid-column:1/-1;color:var(--red,#ff5c5c);font-size:14px;margin:2px 0 0}.hm-err:empty{display:none}" +
    ".sz-pick{border:2px solid var(--amber,#ffb000);color:var(--amber,#ffb000);padding:8px 10px;margin:6px 0 4px;font-size:15px;line-height:1.35}" +
    ".cp-other{margin-top:8px}" +
    ".sz-pick button{display:block;width:100%;min-height:48px;margin-top:6px;background:#000;color:var(--fg,#39ff6a);border:2px solid var(--fg,#39ff6a);font:inherit;font-weight:700;cursor:pointer}";
  function addCss() { if (document.getElementById("fields-css")) return; var s = document.createElement("style"); s.id = "fields-css"; s.textContent = css; (document.head || document.documentElement).appendChild(s); }

  /* ---- time boxes ---- */
  function hmSplit(v, kind) {
    var t = String(v == null ? "" : v).trim();
    if (!t) return null;
    var m = /^(\d{1,3}):(\d{1,2})$/.exec(t);
    if (m) return kind === "min" ? { h: +m[1], m: +m[2] } : { h: +m[1], m: +m[2] };
    if (kind === "min") {
      var parts = t.replace(/,/g, " ").split(/[\s+]+/).filter(Boolean), sum = 0;
      for (var i = 0; i < parts.length; i++) { var n = Number(parts[i]); if (!isFinite(n) || n < 0) return null; sum += n; }
      sum = Math.round(sum);
      return { h: Math.floor(sum / 60), m: sum % 60 };
    }
    var x = Number(t);
    if (!isFinite(x) || x < 0) return null;
    var tot = Math.round(x * 60);
    return { h: Math.floor(tot / 60), m: tot % 60 };
  }
  function hmJoin(h, m, kind) {
    if (h === "" && m === "") return "";
    var H = h === "" ? 0 : +h, M = m === "" ? 0 : +m;
    if (kind === "min") return String(H * 60 + M);
    if (kind === "hm") return M ? H + ":" + (M < 10 ? "0" : "") + M : String(H);
    return String(Math.round((H + M / 60) * 100) / 100);
  }
  function enhance(orig) {
    if (orig._hm || !orig.id) return;
    var kind = orig.getAttribute("data-hm") || "min";
    orig._hm = true;
    addCss();
    var w = document.createElement("div"); w.className = "hm"; w.setAttribute("role", "group");
    var lab = document.querySelector('label[for="' + orig.id + '"]'), name = (lab ? lab.textContent : orig.getAttribute("aria-label") || "Time").trim();
    if (lab) lab.setAttribute("for", orig.id + "-h");
    w.setAttribute("aria-label", name);
    var mk = function (suf, unit, max) {
      var c = document.createElement("div"); c.className = "hm-c";
      var i = document.createElement("input");
      i.className = orig.className.replace(/\bscan-(unclear|check)\b/g, "").trim() || "in";
      i.type = "text"; i.id = orig.id + suf;
      i.setAttribute("inputmode", "numeric"); i.setAttribute("pattern", "[0-9]*"); i.setAttribute("autocomplete", "off");
      i.setAttribute("maxlength", String(max)); i.setAttribute("placeholder", unit); i.setAttribute("aria-label", name + ", " + (unit === "hrs" ? "hours" : "minutes"));
      if (orig.getAttribute("enterkeyhint")) i.setAttribute("enterkeyhint", orig.getAttribute("enterkeyhint"));
      var u = document.createElement("span"); u.className = "hm-u"; u.textContent = unit;
      c.appendChild(i); c.appendChild(u); w.appendChild(c);
      return i;
    };
    var hi = mk("-h", "hrs", 3), mi = mk("-m", "mins", 2);
    var err = document.createElement("p"); err.className = "hm-err"; err.id = orig.id + "-hmerr"; err.setAttribute("role", "alert"); w.appendChild(err);
    var sync = function () {
      var s = hmSplit(orig.value, kind);
      hi.value = s ? String(s.h) : ""; mi.value = s ? String(s.m) : "";
      hi.readOnly = mi.readOnly = !!orig.readOnly; err.textContent = "";
    };
    var put = function () {
      [hi, mi].forEach(function (x) { var d = x.value.replace(/\D/g, ""); if (d !== x.value) x.value = d; });
      var bad = mi.value !== "" && +mi.value > 59;
      err.textContent = bad ? "Minutes go 0 to 59. Put whole hours in the hrs box." : "";
      mi.setAttribute("aria-invalid", bad ? "true" : "false");
      // a bad time counts as blank, so a half-typed value is never saved or used in the math
      var v = bad ? "" : hmJoin(hi.value, mi.value, kind);
      if (v === orig.value) return;
      orig.value = v;
      orig.dispatchEvent(new Event("input", { bubbles: true }));
      orig.dispatchEvent(new Event("change", { bubbles: true }));
    };
    hi.addEventListener("input", put); mi.addEventListener("input", put);
    orig.parentNode.insertBefore(w, orig);
    orig.style.display = "none"; orig.setAttribute("aria-hidden", "true"); orig.tabIndex = -1;
    w.appendChild(orig);
    orig._hmSync = sync;
    sync();
    // two boxes need the full width: if the field sits in a 2-column grid, give it the whole row
    for (var n = w.parentNode, k = 0; n && n.parentNode && k < 3; n = n.parentNode, k++) {
      var g = window.getComputedStyle ? getComputedStyle(n.parentNode) : null;
      if (g && g.display === "grid" && g.gridTemplateColumns.split(" ").length > 1) { n.style.gridColumn = "1 / -1"; break; }
    }
  }
  /* ---- plausible weight of one coil (lbs). One place to change it: the photo review and the calculator both warn
     (a soft warning, never a block) when a coil or an average falls outside it, and the tracker asks to confirm. ---- */
  var COIL_LBS = { min: 3000, max: 6000 };   // the tracker's log-a-coil confirm uses it too
  /* ---- compound ---- */
  var COMPOUNDS = ["4392", "3814", "TN5", "1360", "Drawsol", "Salvia"], OTHER = "__other";
  function compoundKnown(v) {
    var t = String(v == null ? "" : v).trim().toLowerCase();
    for (var i = 0; i < COMPOUNDS.length; i++) if (COMPOUNDS[i].toLowerCase() === t) return COMPOUNDS[i];
    return null;
  }
  function compound(orig) {
    if (orig._cp || !orig.id) return;
    orig._cp = true;
    addCss();
    var sel = document.createElement("select");
    sel.id = orig.id + "-pick";
    sel.className = orig.className.replace(/\bscan-(unclear|check)\b/g, "").trim() || "in";
    var opts = [["", "Pick a compound"]].concat(COMPOUNDS.map(function (c) { return [c, c]; }), [[OTHER, "Other"]]);
    opts.forEach(function (o) { var e = document.createElement("option"); e.value = o[0]; e.textContent = o[1]; sel.appendChild(e); });
    var lab = document.querySelector('label[for="' + orig.id + '"]');
    if (lab) lab.setAttribute("for", sel.id);
    orig.classList.add("cp-other");
    orig.setAttribute("placeholder", "type the compound");
    orig.setAttribute("aria-label", ((lab ? lab.textContent : "Compound") || "Compound").trim() + ", other");
    var show = function (b) { orig.style.display = b ? "" : "none"; };
    var sync = function () {
      var v = String(orig.value || "").trim(), k = compoundKnown(v);
      if (!v && sel.value !== OTHER) { sel.value = ""; show(false); }
      else if (k) { sel.value = k; show(false); }
      else if (v) { sel.value = OTHER; show(true); }
    };
    var put = function (v) {
      if (orig.value === v) return;
      orig.value = v;
      orig.dispatchEvent(new Event("input", { bubbles: true }));
      orig.dispatchEvent(new Event("change", { bubbles: true }));
    };
    sel.addEventListener("change", function () {
      if (sel.value === OTHER) {
        show(true);
        if (compoundKnown(orig.value)) put("");
        try { orig.focus(); } catch (e) {}
      } else { show(false); put(sel.value); }
    });
    orig.parentNode.insertBefore(sel, orig);
    orig._cpSync = sync;
    sync();
  }
  function niceDate(v, short) {
    var t = String(v == null ? "" : v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t), d;
    if (m) d = new Date(+m[1], +m[2] - 1, +m[3]);
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t))) d = new Date(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]);
    else return t;
    if (isNaN(d.getTime())) return t;
    var DN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return DN[d.getDay()] + " " + MN[d.getMonth()] + " " + d.getDate() + (short ? "" : ", " + d.getFullYear());
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches("input[data-hm]")) enhance(root);
    Array.prototype.forEach.call(root.querySelectorAll("input[data-hm]"), enhance);
    if (root.matches && root.matches("input[data-compound]")) compound(root);
    Array.prototype.forEach.call(root.querySelectorAll("input[data-compound]"), compound);
  }
  function watch() {
    scan(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (r) { Array.prototype.forEach.call(r.addedNodes, function (n) { if (n.nodeType === 1) scan(n); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) watch(); else document.addEventListener("DOMContentLoaded", watch);

  /* ---- sizes ---- */
  function sizeBare(v) { return String(v == null ? "" : v).trim().toLowerCase().replace(/\s*(?:"|''|in\.?|inch(?:es)?)$/, ""); }
  function sizeAmbig(v) { var t = sizeBare(v); return /^\d+$/.test(t) && +t >= 10; }
  function sizeChoices(v) {
    var t = sizeBare(v), n = +t, out = [];
    out.push(t.length >= 3 ? (n / 1000).toFixed(3).replace(/^0\./, ".") : "." + t);
    if (n >= 100) out.push((n / 100).toFixed(2));
    return out;
  }
  /* show the choice right under input el; done(value) after a tap (the box is updated and fires "input") */
  function sizePick(el, what, done) {
    addCss();
    var v = el.value.trim(), old = el.parentNode.querySelector(".sz-pick");
    if (old) old.parentNode.removeChild(old);
    var box = document.createElement("div"); box.className = "sz-pick"; box.setAttribute("role", "alert");
    box.appendChild(document.createTextNode((what || "Size") + " " + v + " has no decimal point. Which did you mean?"));
    sizeChoices(v).map(function (x) { return [x + " in", x]; }).concat([["Keep " + v, null]]).forEach(function (o, i) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = o[0]; b.className = "sz-pick-" + i;
      b.onclick = function () {
        if (o[1] !== null) { el.value = o[1]; el.dispatchEvent(new Event("input", { bubbles: true })); }
        el._sizeKeep = el.value.trim();
        if (box.parentNode) box.parentNode.removeChild(box);
        if (done) done(el.value.trim());
      };
      box.appendChild(b);
    });
    el.parentNode.insertBefore(box, el.nextSibling);
    for (var d = box.parentNode; d; d = d.parentNode) if (d.tagName === "DETAILS") d.open = true;
    try { box.scrollIntoView({ block: "center" }); } catch (e) {}
    return box;
  }
  /* first box in the list with a size that still needs a pick, or null */
  function sizeNeedsPick(els) {
    for (var i = 0; i < els.length; i++) { var e = els[i], v = e.value.trim(); if (v && sizeAmbig(v) && e._sizeKeep !== v) return e; }
    return null;
  }
  /* GRADE. One box, uppercased and trimmed: "10b21" -> "10B21", "1018" -> "1018". A letter inside the number (the B in
     10B21 / 15B41, the L in 12L14) is part of the grade and always kept. A letter suffix after it isn't needed and comes off:
     "4037 CHQ" -> "4037", "1018CHQ" / "1018 CHO" -> "1018", "10B21 CHQ" -> "10B21". Anything else is kept as typed (uppercased). */
  function gradeNorm(v) {
    var t = String(v == null ? "" : v).toUpperCase().replace(/\s+/g, " ").trim().slice(0, 40);
    var m = /^(\d+(?:[A-Z]\d+)?)(?:\s+[A-Z]{1,5}|\s*CH[QO0])$/.exec(t);
    return m ? m[1] : t;
  }
  /* Default need rates (lb/hr). Draw 1+4 and Draw 2+6 are paired; the seven operator totals average 2800. */
  var DRAW_NEED_RATES = { 1: 1250, 2: 2050, 3: 2800, 4: 1250, 5: 3300, 6: 850, 7: 2800, 8: 2500, 9: 2800 };
  var DRAW_NEED_FALLBACK = 2800;
  var OLD_GENERIC_RATE = 2800;
  function drawNum(v) {
    if (v === null || v === undefined || v === "") return null;
    var m = /^\s*(?:draw|d)?\s*#?\s*([1-9])\s*$/i.exec(String(v));
    if (m) return +m[1];
    var n = +v;
    return n >= 1 && n <= 9 && n % 1 === 0 ? n : null;
  }
  function needRateForDraw(draw) {
    var n = drawNum(draw);
    return n && DRAW_NEED_RATES[n] ? DRAW_NEED_RATES[n] : DRAW_NEED_FALLBACK;
  }
  function needRateForDraws(draws) {
    var seen = {}, sum = 0, any = false;
    (draws || []).forEach(function (d) {
      var n = drawNum(d);
      if (!n || seen[n]) return;
      seen[n] = 1; any = true; sum += needRateForDraw(n);
    });
    return any ? sum : 0;
  }
  function posNum(v) { var n = +v; return isFinite(n) && n > 0 ? n : 0; }
  function logDraws(l, machines, coils) {
    var draws = String(l && l.draws || "").split(",").filter(Boolean);
    if (!draws.length) (machines || []).forEach(function (m) { if (m && (m.draw != null && m.draw !== "" || m.machine)) draws.push(m.draw != null && m.draw !== "" ? m.draw : m.machine); });
    if (!draws.length) (coils || []).forEach(function (c) { if (c && c.draw != null && c.draw !== "") draws.push(c.draw); });
    return draws;
  }
  /* Fill missing goals on a GET /analyze, /logs or /logs/:id answer. In-memory only: stored logs stay as they are. */
  function fillGoalFallbacks(j) {
    if (!j || typeof j !== "object") return j;
    var logs = Array.isArray(j.logs) ? j.logs : (j.log ? [j.log] : []);
    var machines = Array.isArray(j.machines) ? j.machines : [];
    var coils = Array.isArray(j.coils) ? j.coils : [];
    var byM = {}, byC = {};
    machines.forEach(function (m) { if (m && m.log_id != null) (byM[m.log_id] = byM[m.log_id] || []).push(m); });
    coils.forEach(function (c) { if (c && c.log_id != null) (byC[c.log_id] = byC[c.log_id] || []).push(c); });
    machines.forEach(function (m) {
      if (!m || posNum(m.goal_lbhr)) return;
      var rate = needRateForDraw(m.draw != null && m.draw !== "" ? m.draw : m.machine);
      m.goal_lbhr = rate;
      if (!posNum(m.goal_lbs) && posNum(m.run_hours)) m.goal_lbs = Math.round(rate * +m.run_hours);
    });
    logs.forEach(function (l) {
      if (!l || posNum(l.goal_lbhr) || posNum(l.goal_lbs)) return;
      var rate = needRateForDraws(logDraws(l, byM[l.id], byC[l.id]));
      if (!(rate > 0)) return;
      l.goal_lbhr = rate;
      if (!posNum(l.goal_lbs) && posNum(l.net_hours)) l.goal_lbs = Math.round(rate * +l.net_hours);
      if (l.goal_met !== 0 && l.goal_met !== 1 && l.goal_met !== true && l.goal_met !== false && posNum(l.goal_lbs) && l.total_lbs != null && isFinite(+l.total_lbs) && posNum(l.net_hours))
        l.goal_met = +l.total_lbs >= +l.goal_lbs ? 1 : 0;
    });
    return j;
  }
  function recomputeLogSummary(logs) {
    var s = { count: 0, total_lbs: 0, net_hours: 0, goal_lbs: 0, met: 0, not_met: 0, downtime_minutes: 0 }, rl = 0, rh = 0;
    (logs || []).forEach(function (l) {
      s.count++;
      s.total_lbs += +l.total_lbs || 0; s.net_hours += +l.net_hours || 0; s.goal_lbs += +l.goal_lbs || 0; s.downtime_minutes += +l.downtime_minutes || 0;
      if (l.goal_met === 1 || l.goal_met === true) s.met++; else if (l.goal_met === 0 || l.goal_met === false) s.not_met++;
      if (l.total_lbs != null && +l.net_hours > 0) { rl += +l.total_lbs; rh += +l.net_hours; }
    });
    s.avg_lbhr = rh > 0 ? Math.round(rl * 10 / rh) / 10 : null;
    return s;
  }

  var PACK_ABBREV_HELP = "Packaging is shown in short form: bands 0B-4B, 4B+BELLY, FURN; band type NYL, STL, NONE; coil FULL, 1/2, 1/3; add-ons CB, SLV, NWB. Example: 3B · STL · 1/2 · CB, NWB. Older long and short text is shown the same way so matching packaging groups together. Custom Other text is left as typed.";
  var PACK_OLD_MENU = {
    "furnace work": "FURN",
    "full coil, 4 steel bands": "4B · STL · FULL",
    "full coil, nylon": "NYL · FULL",
    "1/2 cut, nylon": "NYL · 1/2",
    "1/2 cut, 4 steel bands": "4B · STL · 1/2",
    "cut in thirds, 4 steel bands": "4B · STL · 1/3",
    "no banding": "0B"
  };
  function packNorm(s) { return String(s == null ? "" : s).trim().replace(/\s+/g, " "); }
  function packKey(s) { return packNorm(s).toLowerCase(); }
  function packJoin(parts, adds) {
    var out = parts.filter(Boolean);
    if (adds && adds.length) out.push(adds.join(", "));
    return out.join(" · ");
  }
  function packFromPkg(v) {
    if (!v || typeof v !== "object") return "";
    var bands = String(v.bands == null ? "" : v.bands), type = String(v.type == null ? "" : v.type), coil = String(v.coil == null ? "" : v.coil);
    var add = Array.isArray(v.add) ? v.add : [];
    var b = bands === "furnace" ? "FURN" : bands === "belly" ? "4B+BELLY" : /^[0-4]$/.test(bands) ? bands + "B" : "";
    var t = type === "Nylon" ? "NYL" : type === "Steel" ? "STL" : type === "None" ? "NONE" : "";
    var c = coil === "full" ? "FULL" : coil === "half" ? "1/2" : coil === "third" ? "1/3" : "";
    var adds = [];
    if (add.indexOf("Cardboard") >= 0) adds.push("CB");
    if (add.indexOf("Sleeves") >= 0) adds.push("SLV");
    if (add.indexOf("Nylon + wire buckle") >= 0) adds.push("NWB");
    return packJoin([b, t, c], adds);
  }
  function packToken(tok) {
    var t = packKey(tok).replace(/\s*·\s*/g, "");
    if (!t) return null;
    if (t === "furn" || t === "furnace" || t === "furnace work") return { k: "b", v: "FURN" };
    if (t === "4b+belly" || t === "4+belly" || t === "4 bands plus a belly" || t === "4 plus a belly") return { k: "b", v: "4B+BELLY" };
    var bm = /^([0-4])\s*b(?:ands?)?$/.exec(t) || /^([0-4]) bands?$/.exec(t) || /^([0-4]) band$/.exec(t);
    if (bm) return { k: "b", v: bm[1] + "B" };
    if (t === "nyl" || t === "nylon") return { k: "t", v: "NYL" };
    if (t === "stl" || t === "steel") return { k: "t", v: "STL" };
    if (t === "none") return { k: "t", v: "NONE" };
    if (t === "full" || t === "full coil") return { k: "c", v: "FULL" };
    if (t === "1/2" || t === "1/2 cut" || t === "cut in 1/2" || t === "half") return { k: "c", v: "1/2" };
    if (t === "1/3" || t === "1/3 cut" || t === "cut in 1/3" || t === "third" || t === "thirds") return { k: "c", v: "1/3" };
    if (t === "cb" || t === "cardboard") return { k: "a", v: "CB" };
    if (t === "slv" || t === "sleeves") return { k: "a", v: "SLV" };
    if (t === "nwb" || t === "nylon+wire buckle" || t === "nylon + wire buckle") return { k: "a", v: "NWB" };
    return null;
  }
  function packAbbrevText(text) {
    var raw = packNorm(text);
    if (!raw) return "";
    var key = packKey(raw);
    if (PACK_OLD_MENU[key]) return PACK_OLD_MENU[key];
    var bits = raw.split(/\s*·\s*|\s*,\s*/).filter(Boolean), got = { b: "", t: "", c: "", a: [] }, i, tok;
    if (!bits.length) return raw;
    for (i = 0; i < bits.length; i++) {
      tok = packToken(bits[i]);
      if (!tok) return raw;
      if (tok.k === "a") { if (got.a.indexOf(tok.v) < 0) got.a.push(tok.v); }
      else if (got[tok.k]) return raw;
      else got[tok.k] = tok.v;
    }
    return packJoin([got.b, got.t, got.c], got.a) || raw;
  }
  function packAbbrevStored(packaging, other) {
    var p = packNorm(packaging), o = packNorm(other);
    if (p === "Other" || /^other:/i.test(p)) {
      var typed = o || p.replace(/^other:\s*/i, "");
      return packAbbrevText(typed);
    }
    if (!p && o) return packAbbrevText(o);
    return packAbbrevText(p);
  }
  function packAbbrevDetail(d) {
    if (!d) return "";
    var fromPkg = packFromPkg(d.pkg);
    if (fromPkg) return fromPkg;
    if (d.pack === "Other") return packAbbrevText(d.packOther || "");
    if (d.pack) return packAbbrevText(d.pack);
    return "";
  }
  var PACK_SPELL = {
    FURN: "Furnace work", "4B+BELLY": "4 bands plus a belly",
    "0B": "0 bands", "1B": "1 band", "2B": "2 bands", "3B": "3 bands", "4B": "4 bands",
    NYL: "Nylon", STL: "Steel", NONE: "None",
    FULL: "Full coil", "1/2": "Cut in 1/2", "1/3": "Cut in 1/3",
    CB: "Cardboard", SLV: "Sleeves", NWB: "Nylon + wire buckle"
  };
  function packSpellText(text) {
    var raw = packNorm(text);
    if (!raw) return "";
    var abbr = packAbbrevText(raw), bits = abbr.split(/\s*·\s*/).filter(Boolean), parts = [], adds = [], i, j, sub, tok;
    if (!bits.length) return raw;
    for (i = 0; i < bits.length; i++) {
      sub = bits[i].split(/\s*,\s*/).filter(Boolean);
      if (!sub.length) return raw;
      for (j = 0; j < sub.length; j++) {
        tok = packToken(sub[j]);
        if (!tok || !PACK_SPELL[tok.v]) return raw;
        if (tok.k === "a") { if (adds.indexOf(PACK_SPELL[tok.v]) < 0) adds.push(PACK_SPELL[tok.v]); }
        else parts.push(PACK_SPELL[tok.v]);
      }
    }
    return packJoin(parts, adds) || raw;
  }
  function packEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function packBlank(s) { return !s || s === "\u2013" || s === "(not written)" || s === "Not written" || s === "(unknown)" || s === "(none)"; }
  /* short form on screen; data-tip is the spelled-out packaging for hover.js (hover, or a tap) */
  function packView(text) {
    var abbr = packNorm(text);
    if (packBlank(abbr)) return packEsc(abbr);
    return '<span class="packv" data-tip="' + packEsc(packSpellText(abbr)) + '">' + packEsc(abbr) + '</span>';
  }
  function packViewList(list) {
    var a = Array.isArray(list) ? list : String(list == null ? "" : list).split(/\s*;\s*/);
    a = a.map(function (x) { return packNorm(x); }).filter(Boolean);
    if (!a.length) return "";
    return a.map(packView).join(", ");
  }

  window.Fields = { grade: gradeNorm, hmSplit: hmSplit, hmJoin: hmJoin, enhance: enhance, scan: scan, sizeAmbig: sizeAmbig, sizeChoices: sizeChoices, sizePick: sizePick, sizeNeedsPick: sizeNeedsPick,
    COIL_LBS: COIL_LBS, compound: compound, compoundKnown: compoundKnown, COMPOUNDS: COMPOUNDS, niceDate: niceDate,
    DRAW_NEED_RATES: DRAW_NEED_RATES, DRAW_NEED_FALLBACK: DRAW_NEED_FALLBACK, OLD_GENERIC_RATE: OLD_GENERIC_RATE,
    drawNum: drawNum, needRateForDraw: needRateForDraw, needRateForDraws: needRateForDraws,
    fillGoalFallbacks: fillGoalFallbacks, recomputeLogSummary: recomputeLogSummary,
    PACK_ABBREV_HELP: PACK_ABBREV_HELP, packFromPkg: packFromPkg, packAbbrevText: packAbbrevText,
    packAbbrevStored: packAbbrevStored, packAbbrevDetail: packAbbrevDetail,
    packSpellText: packSpellText, packView: packView, packViewList: packViewList };
})();
