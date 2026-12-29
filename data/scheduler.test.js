/* Scheduler Lookup engine. Run: node data/scheduler.test.js */
"use strict";
var engineA = require("./analyze.js");
global.window = global;
global.Analyze = { engine: engineA };
var S = require("./scheduler.js");

var failed = 0;
function eq(name, got, want) {
  var ok = got === want || (typeof got === "number" && typeof want === "number" && Math.abs(got - want) < 1e-6);
  if (!ok) { failed++; console.error("FAIL " + name + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
}
function ok(name, cond) { eq(name, !!cond, true); }

var A = {
  logs: [
    { id: "L1", shift_date: "2026-12-01", draws: "1", net_hours: 10, total_lbs: 2000, operator: "Ann", downtime_minutes: 60 },
    { id: "L2", shift_date: "2026-12-02", draws: "2", net_hours: 8, total_lbs: 1600, operator: "Ben", downtime_minutes: 0 },
    { id: "L3", shift_date: "2026-12-03", draws: "1", net_hours: 5, total_lbs: 1000, operator: "Ann", downtime_minutes: 30 }
  ],
  coils: [
    { log_id: "L1", draw: 1, weight: 2000, finish: ".600", start_size: ".750", grade: "10B21", shape: "round", work_order: "336000", part: "A-1042", coils_in: 4, tot_avg_wgt: 5000, wo_coils: 10 },
    { log_id: "L2", draw: 2, weight: 1600, finish: ".600", start_size: ".750", grade: "10B21", shape: "round", work_order: "336001", part: "B-2000", coils_in: 4 },
    { log_id: "L3", draw: 1, weight: 1000, finish: ".500", start_size: ".600", grade: "10B21", shape: "round", work_order: "336000", part: "A-1042", coils_in: 2 }
  ],
  downtime: []
};

var parts = S.buildSchedParts(A);
eq("three parts", parts.length, 3);
eq("L1 downtime share is 60 min", parts.filter(function (p) { return p.log_id === "L1"; })[0].dtMin, 60);

var draw1 = S.search(parts, { draw: "1" });
eq("Draw 1 matches two runs", draw1.n, 2);
var opAnn = S.search(parts, { op: "Ann" });
eq("Ann matches two runs", opAnn.n, 2);
var card = S.search(parts, { card: "336000" });
eq("card 336000 matches two runs", card.n, 2);
var part = S.search(parts, { partNo: "a-1042" });
eq("part A-1042 matches two runs", part.n, 2);

eq("L1 downtime % is 10", parts.filter(function (p) { return p.log_id === "L1"; })[0].hours, 10);
var one = S.search(parts, { card: "336001" });
eq("card 336001 downtime % is 0", one.downPct, 0);
var l1 = S.search(parts, { finish: ".600", draw: "1" });
eq("Draw 1 .600 downtime % is 10", l1.downPct, 10);

var plan = S.planTime(l1, 2000, "", 10, "", 10);
ok("plan ok", plan.ok);
eq("net hours stay pounds/lbhr", plan.netHours, 2000 / l1.lbhr);
eq("downtime hours added", plan.downHours, plan.netHours * 0.1);
eq("total hours include downtime", plan.hours, plan.netHours * 1.1);
eq("days use hours with downtime", plan.days, plan.hours / 10);

var two = S.search(parts, { grade: "10B21", start: ".750", finish: ".600", twoPass: true, finish2: ".500" });
ok("two-pass search ok", two.ok);
eq("first pass runs", two.n, 2);
eq("second pass runs", two.pass2.n, 1);
var job = S.planJob(two, 2000, "", 10, "", 0);
ok("two-pass plan ok", job.ok);
ok("combined hours are both passes", job.hours > job.pass1.hours);

var prog = S.cardProgress(A, "336000");
eq("card logged lbs", prog.lbs, 3000);
eq("card logged coils", prog.coils, 6);
eq("stored card total lbs", prog.totLbs, 5000);
eq("stored card total coils", prog.totCoils, 10);
var rem = S.remainingOf(prog, "", "");
eq("pounds left from stored total", rem.leftLbs, 2000);
eq("coils left from stored total", rem.leftCoils, 4);

var bare = S.cardProgress(A, "336001");
eq("card without stored total", bare.totLbs, null);
var rem2 = S.remainingOf(bare, 4000, 8);
eq("entered card total pounds left", rem2.leftLbs, 2400);

eq("actual hours on card 336000", S.actualHoursOnCard(parts, "336000"), 15);

if (failed) { console.error(failed + " failed"); process.exit(1); }
console.log("all passed");
