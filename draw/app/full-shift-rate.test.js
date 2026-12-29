/* Full-shift rate for the operator app. Run: node draw/app/full-shift-rate.test.js */
"use strict";
var fs = require("fs");
var html = fs.readFileSync(__dirname + "/index.html", "utf8");
var start = html.indexOf("var Calc = (function () {");
var end = html.indexOf("if (typeof window !== \"undefined\") window.DrawRateCalc = Calc;");
if (start < 0 || end < 0) { console.error("FAIL could not find Calc module in index.html"); process.exit(1); }
var Calc = eval(html.slice(start, end) + "\nCalc;");

var failed = 0;
function eq(name, got, want) {
  var ok = got === want || (typeof got === "number" && typeof want === "number" && Math.abs(got - want) < 1e-6);
  if (!ok) { failed++; console.error("FAIL " + name + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
}
function close(name, got, want, eps) {
  var ok = typeof got === "number" && Math.abs(got - want) <= (eps || 1e-6);
  if (!ok) { failed++; console.error("FAIL " + name + ": got " + JSON.stringify(got) + ", want ~" + want); }
  else console.log("ok   " + name);
}

function isoLocal(y, mo, d, h, mi) {
  return new Date(y, mo - 1, d, h, mi, 0, 0).toISOString();
}

var state = {
  shift: { date: "2026-12-29", start: "06:00", end: "18:00", breakMode: "total", breakTotalMin: 30, breaks: [] },
  machines: [{ id: "m1", name: "Draw 1", needRate: 1250, draw: 1, off: [] }],
  coils: [{ id: "c1", machineId: "m1", loggedAt: isoLocal(2026, 12, 29, 10, 0), weight: 5000 }],
  downtime: []
};

// 12h shift minus 30 min break = 11.5 scheduled hours. Mid-shift live pace uses hours so far.
var mid = new Date(2026, 11, 29, 12, 0, 0, 0).getTime();
var rMid = Calc.compute(state, mid);
eq("full shift hours are scheduled minus breaks", rMid.workedTotalMs / 3600000, 11.5);
close("full shift rate uses full scheduled hours", rMid.fullShiftRate, 5000 / 11.5);
eq("live pace still uses hours so far", rMid.pace != null && rMid.pace > rMid.fullShiftRate, true);

state.downtime = [{ id: "d1", machineId: "m1", startAt: isoLocal(2026, 12, 29, 8, 0), endAt: isoLocal(2026, 12, 29, 9, 0), minutes: 60, reason: "die" }];
var rDown = Calc.compute(state, mid);
close("logged downtime comes off full shift hours", rDown.fullShiftRate, 5000 / 10.5);

var after = new Date(2026, 11, 29, 19, 0, 0, 0).getTime();
var rAfter = Calc.compute(state, after);
close("after scheduled end still uses scheduled end", rAfter.fullShiftRate, 5000 / 10.5);
eq("end of shift summary has the full shift rate", rAfter.phase, "after");

state.downtime = [{ id: "d2", machineId: "m1", startAt: isoLocal(2026, 12, 29, 17, 30), endAt: isoLocal(2026, 12, 29, 19, 0), minutes: 90, reason: "late" }];
var rClip = Calc.compute(state, after);
close("downtime after scheduled end is not counted", rClip.fullShiftRate, 5000 / 11);

if (failed) { console.error(failed + " failed"); process.exit(1); }
console.log("all passed");
