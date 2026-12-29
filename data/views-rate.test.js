/* Executive Report lb/hr and ft/hr. Run: node data/views-rate.test.js */
"use strict";
var engine = require("./analyze.js");
global.window = global;
global.localStorage = { getItem: function () { return null; }, setItem: function () {} };
global.sessionStorage = { getItem: function () { return null; }, setItem: function () {} };
global.document = { title: "Master Log", getElementById: function () { return null; }, addEventListener: function () {} };
global.addEventListener = function () {};
global.Analyze = { engine: engine };
global.Report = require("./report.js");
require("./views.js");

var failed = 0;
function eq(name, got, want) {
  var ok = got === want || (typeof got === "number" && typeof want === "number" && Math.abs(got - want) < 1e-6);
  if (!ok) { failed++; console.error("FAIL " + name + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
}

var A = {
  logs: [{ id: "L1", shift_date: "2026-12-01", draws: "1", net_hours: 10, total_lbs: 2000, operator: "A" }],
  coils: [
    { log_id: "L1", draw: 1, weight: 1000, finish: ".275", shape: "round" },
    { log_id: "L1", draw: 1, weight: 600, finish: ".275", shape: "shape" },
    { log_id: "L1", draw: 1, weight: 400, finish: "", shape: "round" }
  ]
};
var pack = Views._t.ratePack(A);
var d1 = pack.draws[0], ft = 1000 / (2.67 * 0.275 * 0.275);
eq("draw 1 hours are the round coil share", d1.hrs, 5);
eq("draw 1 lb/hr from covered coils only", d1.lbhr, 1000 / 5);
eq("draw 1 ft/hr", d1.fthr, ft / 5);
eq("draw 2 empty", pack.draws[1].lbhr, null);
eq("total matches draw 1", pack.tot.lbhr, d1.lbhr);
eq("coverage is covered coil lbs / all coil lbs", pack.tot.cover, 50);
eq("period pounds are the covered coils", pack.tot.lbs, 1000);
eq("period feet use each coil finish size", pack.tot.ft, ft);
eq("nine draw rows", pack.draws.length, 9);

if (failed) { console.error(failed + " failed"); process.exit(1); }
console.log("all passed");
