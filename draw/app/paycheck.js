/* Draw Rate Tracker - PAYCHECK ESTIMATE math (no UI, no network).
   Used by the phone app's PAYCHECK sheet; the inputs stay on this device only.

   Federal: IRS Pub 15-T (2026), Worksheet 1A, percentage method for automated payroll,
   2020-or-later Form W-4, STANDARD schedules (Step 2 box not checked), Step 3 credit = dependents x $2,200.
   FICA: Social Security 6.2% (2026 wage base $184,500, not tracked per year here), Medicare 1.45%.
   401k is pre-tax for federal and state income tax but still pays FICA. "Other pre-tax" is treated as
   Section 125 (health/dental/vision), which skips income tax AND FICA.
   State: simple approximation per state (annualized wages, a rough deduction/exemption, single brackets;
   married doubles the deduction and the brackets). Not tax advice. City/county/school taxes not included. */
(function (root) {
  "use strict";
  var PERIODS = { weekly: 52, biweekly: 26 };
  var FED_YEAR = 2026;
  // [at least, base tax, rate] (annual, STANDARD schedules, Pub 15-T 2026 page 11)
  var FED = {
    single: [[0, 0, 0], [7500, 0, 0.10], [19900, 1240, 0.12], [57900, 5800, 0.22], [113200, 17966, 0.24], [209275, 41024, 0.32], [263725, 58448, 0.35], [648100, 192979.25, 0.37]],
    married: [[0, 0, 0], [19300, 0, 0.10], [44100, 2480, 0.12], [120100, 11600, 0.22], [230700, 35932, 0.24], [422850, 82048, 0.32], [531750, 116896, 0.35], [788000, 206583.5, 0.37]],
    hoh: [[0, 0, 0], [15550, 0, 0.10], [33250, 1770, 0.12], [83000, 7740, 0.22], [121250, 16155, 0.24], [217300, 39207, 0.32], [271750, 56631, 0.35], [656150, 191171, 0.37]]
  };
  var FED_LINE_1G = { single: 8600, married: 12900, hoh: 8600 };   // Worksheet 1A line 1g (box in Step 2 not checked)
  var CHILD_CREDIT = 2200;                                          // W-4 Step 3, per qualifying child under 17
  var SS = 0.062, MED = 0.0145;

  /* States: name, b = brackets [[taxable at least, rate]] (single), d = deduction/exemption for the filer (single),
     p = extra exemption per dependent (and per spouse when married, where the state does it per person),
     note = shown under the state line. Rough 2025-2026 figures. */
  var FS = 16100;   // federal standard deduction 2026 (single), for states that start from federal taxable income
  var NONE = { b: [] };
  var STATES = {
    AL: { n: "Alabama", b: [[0, .02], [500, .04], [3000, .05]], d: 4000, p: 500 },
    AK: { n: "Alaska", b: [] },
    AZ: { n: "Arizona", b: [[0, .025]], d: FS },
    AR: { n: "Arkansas", b: [[0, 0], [5500, .02], [10900, .03], [15600, .034], [25700, .039]], d: 2410 },
    CA: { n: "California", b: [[0, .01], [11079, .02], [26264, .04], [41452, .06], [57542, .08], [72724, .093], [371479, .103], [445771, .113], [742953, .123]], d: 5540, note: "State disability insurance (SDI) not included." },
    CO: { n: "Colorado", b: [[0, .044]], d: FS },
    CT: { n: "Connecticut", b: [[0, .02], [10000, .045], [50000, .055], [100000, .06], [200000, .065], [250000, .069], [500000, .0699]], d: 15000 },
    DE: { n: "Delaware", b: [[0, 0], [2000, .022], [5000, .039], [10000, .048], [20000, .052], [25000, .0555], [60000, .066]], d: 3250 },
    DC: { n: "District of Columbia", b: [[0, .04], [10000, .06], [40000, .065], [60000, .085], [250000, .0925], [500000, .0975], [1000000, .1075]], d: FS },
    FL: { n: "Florida", b: [] },
    GA: { n: "Georgia", b: [[0, .0519]], d: 12000, p: 4000 },
    HI: { n: "Hawaii", b: [[0, .014], [9600, .032], [14400, .055], [19200, .064], [24000, .068], [36000, .072], [48000, .076], [125000, .079], [175000, .0825], [225000, .09], [275000, .10], [325000, .11]], d: 5544, p: 1144 },
    ID: { n: "Idaho", b: [[0, 0], [4673, .053]], d: FS },
    IL: { n: "Illinois", b: [[0, .0495]], d: 2850, p: 2850, perPerson: true },
    IN: { n: "Indiana", b: [[0, .0295]], d: 1000, p: 1000, perPerson: true, note: "County income tax not included." },
    IA: { n: "Iowa", b: [[0, .038]], d: FS },
    KS: { n: "Kansas", b: [[0, .052], [23000, .0558]], d: 12765, p: 2320 },
    KY: { n: "Kentucky", b: [[0, .035]], d: 3270 },
    LA: { n: "Louisiana", b: [[0, .03]], d: 12500 },
    ME: { n: "Maine", b: [[0, .058], [26800, .0675], [63450, .0715]], d: 20150, p: 5150 },
    MD: { n: "Maryland", b: [[0, .02], [1000, .03], [2000, .04], [3000, .0475], [100000, .05], [125000, .0525], [150000, .055], [250000, .0575], [500000, .0625], [1000000, .065]], d: 6550, p: 3200, note: "County income tax not included." },
    MA: { n: "Massachusetts", b: [[0, .05], [1083150, .09]], d: 4400, p: 1000 },
    MI: { n: "Michigan", b: [[0, .0425]], d: 5800, p: 5800, perPerson: true, note: "City income tax (e.g. Detroit) not included." },
    MN: { n: "Minnesota", b: [[0, .0535], [32570, .068], [107000, .0785], [198630, .0985]], d: 14950, p: 5050 },
    MS: { n: "Mississippi", b: [[0, 0], [10000, .04]], d: 8300, p: 1500 },
    MO: { n: "Missouri", b: [[0, 0], [1313, .02], [2626, .025], [3939, .03], [5252, .035], [6565, .04], [7878, .045], [9191, .047]], d: FS },
    MT: { n: "Montana", b: [[0, .047], [21100, .059]], d: FS },
    NE: { n: "Nebraska", b: [[0, .0246], [4030, .0351], [24120, .0455]], d: 8600 },
    NV: { n: "Nevada", b: [] },
    NH: { n: "New Hampshire", b: [] },
    NJ: { n: "New Jersey", b: [[0, .014], [20000, .0175], [35000, .035], [40000, .05525], [75000, .0637], [500000, .0897], [1000000, .1075]], d: 1000, p: 1500, note: "State disability / family leave payroll deductions not included." },
    NM: { n: "New Mexico", b: [[0, .015], [5500, .032], [16500, .043], [33500, .047], [66500, .049], [210000, .059]], d: FS },
    NY: { n: "New York", b: [[0, .04], [8500, .045], [11700, .0525], [13900, .055], [80650, .06], [215400, .0685], [1077550, .0965], [5000000, .103], [25000000, .109]], d: 8000, p: 1000, note: "New York City / Yonkers tax and SDI / family leave not included." },
    NC: { n: "North Carolina", b: [[0, .0399]], d: 12750 },
    ND: { n: "North Dakota", b: [[0, 0], [48475, .0195], [244825, .025]], d: FS },
    OH: { n: "Ohio", b: [[0, 0], [26050, .0275]], d: 0, note: "City and school district income tax not included." },
    OK: { n: "Oklahoma", b: [[0, .0025], [1000, .0075], [2500, .0175], [3750, .0275], [4900, .0375], [7200, .0475]], d: 7350, p: 1000 },
    OR: { n: "Oregon", b: [[0, .0475], [4400, .0675], [11050, .0875], [125000, .099]], d: 2835, note: "Statewide transit tax (0.1%) not included." },
    PA: { n: "Pennsylvania", b: [[0, .0307]], d: 0, note: "Local earned income tax not included." },
    RI: { n: "Rhode Island", b: [[0, .0375], [79900, .0475], [181650, .0599]], d: 16000, p: 5100 },
    SC: { n: "South Carolina", b: [[0, 0], [3560, .03], [17830, .06]], d: FS },
    SD: { n: "South Dakota", b: [] },
    TN: { n: "Tennessee", b: [] },
    TX: { n: "Texas", b: [] },
    UT: { n: "Utah", b: [[0, .045]], d: 12000 },
    VT: { n: "Vermont", b: [[0, .0335], [47900, .066], [116000, .076], [242000, .0875]], d: 12500, p: 5100 },
    VA: { n: "Virginia", b: [[0, .02], [3000, .03], [5000, .05], [17000, .0575]], d: 9430, p: 930 },
    WA: { n: "Washington", b: [], note: "Paid family leave / WA Cares payroll deductions not included." },
    WV: { n: "West Virginia", b: [[0, .0216], [10000, .0288], [25000, .0324], [40000, .0432], [60000, .0482]], d: 2000, p: 2000, perPerson: true },
    WI: { n: "Wisconsin", b: [[0, .035], [14680, .044], [29370, .053], [323290, .0765]], d: 12000, p: 700 },
    WY: { n: "Wyoming", b: [] }
  };
  function stateList() {
    return Object.keys(STATES).map(function (k) { return [k, STATES[k].n]; })
      .sort(function (a, b) { return a[1].localeCompare(b[1]); });
  }
  function r2(n) { return Math.round(n * 100) / 100; }
  function num(v) { var n = parseFloat(String(v == null ? "" : v).replace(/[$,\s%]/g, "")); return isFinite(n) ? n : 0; }

  function fedAnnual(status, wage) {
    var t = FED[status] || FED.single, row = t[0];
    for (var i = 0; i < t.length; i++) if (wage >= t[i][0]) row = t[i];
    return row[1] + (wage - row[0]) * row[2];
  }
  function fedWithholding(taxable, periods, status, deps) {
    var adj = Math.max(0, taxable * periods - (FED_LINE_1G[status] || 8600));   // 1c - 1h (no Step 4a/4b)
    var tent = fedAnnual(status, adj) / periods;                                   // 2h
    return Math.max(0, tent - (deps * CHILD_CREDIT) / periods);                    // 3c
  }
  function stateAnnual(code, status, deps, annual) {
    var s = STATES[code]; if (!s || !s.b.length) return 0;
    var mult = status === "married" ? 2 : 1;
    var ded = (s.d || 0) * mult + (s.p || 0) * deps;
    if (s.perPerson && status === "married") ded = (s.d || 0) * 2 + (s.p || 0) * deps;
    var income = Math.max(0, annual - ded), tax = 0;
    for (var i = 0; i < s.b.length; i++) {
      var lo = s.b[i][0] * mult, hi = i + 1 < s.b.length ? s.b[i + 1][0] * mult : Infinity;
      if (income > lo) tax += (Math.min(income, hi) - lo) * s.b[i][1];
    }
    return tax;
  }

  /* weeks: [hours in week 1, hours in week 2] (one item for weekly). Overtime is per week over 40. */
  function estimate(o) {
    var freq = o.freq === "biweekly" ? "biweekly" : "weekly", periods = PERIODS[freq];
    var rate = num(o.rate), diff = num(o.diff), otx = o.otMult === "" || o.otMult == null ? 1.5 : num(o.otMult);
    if (!(otx >= 1)) otx = 1.5;
    var status = FED[o.status] ? o.status : "single";
    var deps = Math.max(0, Math.floor(num(o.deps)));
    var weeks = (o.weeks || []).map(function (h) { return Math.max(0, num(h)); });
    var regH = 0, otH = 0;
    weeks.forEach(function (h) { regH += Math.min(40, h); otH += Math.max(0, h - 40); });
    var base = rate + diff;                                        // the differential is part of the regular rate (FLSA)
    var regPay = regH * base, otPay = otH * base * otx;
    var gross = regPay + otPay;
    var k401 = gross * Math.min(100, Math.max(0, num(o.k401))) / 100;
    var pre = Math.min(Math.max(0, num(o.pre)), Math.max(0, gross - k401));
    var post = Math.max(0, num(o.post));
    var incomeTaxable = Math.max(0, gross - k401 - pre);
    var ficaWages = Math.max(0, gross - pre);
    var fed = fedWithholding(incomeTaxable, periods, status, deps);
    var ss = ficaWages * SS, med = ficaWages * MED;
    var st = stateAnnual(o.state, status, deps, incomeTaxable * periods) / periods;
    var lines = {
      regH: regH, otH: otH, hours: regH + otH, base: base, otRate: base * otx, regPay: r2(regPay), otPay: r2(otPay), gross: r2(gross),
      k401: r2(k401), pre: r2(pre), fed: r2(fed), ss: r2(ss), med: r2(med), state: r2(st), post: r2(post), incomeTaxable: r2(incomeTaxable), ficaWages: r2(ficaWages)
    };
    lines.net = r2(lines.gross - lines.k401 - lines.pre - lines.fed - lines.ss - lines.med - lines.state - lines.post);
    lines.freq = freq; lines.periods = periods; lines.status = status; lines.deps = deps; lines.otMult = otx;
    lines.stateInfo = STATES[o.state] || null;
    return lines;
  }
  var api = { estimate: estimate, fedWithholding: fedWithholding, stateAnnual: stateAnnual, stateList: stateList, STATES: STATES, FED_YEAR: FED_YEAR, num: num };
  root.Paycheck = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
