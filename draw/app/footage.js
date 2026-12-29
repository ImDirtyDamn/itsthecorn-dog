/* Draw Rate Tracker - round-wire footage from coil weight and finish diameter.
   Display only: not stored on coils and not sent to the master log.
   lb/ft = 2.67 × d² (d in inches); feet = lbs / (2.67 × d²). */
(function (root) {
  "use strict";
  var K = 2.67;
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
  function fmtFt(ft) {
    if (ft == null || !isFinite(ft) || !(ft > 0)) return "";
    var n = Math.round(ft), s = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return s + " ft";
  }
  var api = { K: K, feet: feet, coilFeet: coilFeet, dayFeet: dayFeet, fmtFt: fmtFt };
  root.Footage = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
