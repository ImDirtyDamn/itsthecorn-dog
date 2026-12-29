/* Draw Rate Tracker - round-wire footage from coil weight and finish diameter.
   Display only: not stored on coils and not sent to the master log.
   lb/ft = 2.67 × d² (d in inches); feet = lbs / (2.67 × d²).
   Typical ft/hr per draw is the median of Master Log history. */
(function (root) {
  "use strict";
  var K = 2.67;
  var TYPICAL_FT_HR = { 1: 10090, 2: 6420, 3: 6190, 4: 7300, 5: 1910, 6: 2240, 7: 3180, 8: 6590, 9: 2890 };
  function feet(lbs, diaIn) {
    var w = +lbs, d = +diaIn;
    if (!(w > 0) || !(d > 0) || !isFinite(w) || !isFinite(d)) return null;
    var ft = w / (K * d * d);
    return isFinite(ft) && ft > 0 ? ft : null;
  }
  function coilFeet(c, sizeInch) {
    if (!c || c.shape === "shape") return null;
    var d = typeof sizeInch === "function" ? sizeInch(c.size) : +c.size;
    return feet(c.weight, d);
  }
  function dayFeet(coils, sizeInch) {
    var sum = 0, n = 0;
    (coils || []).forEach(function (c) {
      var ft = coilFeet(c, sizeInch);
      if (ft != null) { sum += ft; n++; }
    });
    return n ? sum : null;
  }
  function completeFeet(coils, sizeInch) {
    var list = coils || [];
    if (!list.length) return null;
    var sum = 0;
    for (var i = 0; i < list.length; i++) {
      var ft = coilFeet(list[i], sizeInch);
      if (ft == null) return null;
      sum += ft;
    }
    return sum > 0 ? sum : null;
  }
  function typicalFtHr(draw) {
    var v = TYPICAL_FT_HR[+draw];
    return v > 0 ? v : null;
  }
  function ftHr(ft, hours) {
    var f = +ft, h = +hours;
    if (!(f > 0) || !(h > 0) || !isFinite(f) || !isFinite(h)) return null;
    var r = f / h;
    return isFinite(r) && r > 0 ? r : null;
  }
  function fmtHr(n) {
    if (n == null || !isFinite(n) || !(n > 0)) return "";
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function fmtFt(ft) {
    if (ft == null || !isFinite(ft) || !(ft > 0)) return "";
    var n = Math.round(ft), s = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return s + " ft";
  }
  function smallDiameterHint(opts) {
    opts = opts || {};
    var typical = typicalFtHr(opts.draw);
    var ft = completeFeet(opts.coils, opts.sizeInch);
    var rate = ftHr(ft, opts.hours);
    if (typical == null || rate == null) return null;
    var preselect = rate + 1e-9 >= typical;
    return {
      preselect: preselect,
      ftHr: rate,
      typical: typical,
      feet: ft,
      line: preselect ? ("This draw is at " + fmtHr(rate) + " ft/hr vs typical " + fmtHr(typical) + " ft/hr.") : ""
    };
  }
  var api = {
    K: K, TYPICAL_FT_HR: TYPICAL_FT_HR, feet: feet, coilFeet: coilFeet, dayFeet: dayFeet,
    completeFeet: completeFeet, typicalFtHr: typicalFtHr, ftHr: ftHr, fmtFt: fmtFt, smallDiameterHint: smallDiameterHint
  };
  root.Footage = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
