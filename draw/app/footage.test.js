/* Footage math for the operator app. Run: node draw/app/footage.test.js */
"use strict";
var Footage = require("./footage.js");
var failed = 0;
function eq(name, got, want) {
  var ok = got === want || (typeof got === "number" && typeof want === "number" && Math.abs(got - want) < 1e-9);
  if (!ok) { failed++; console.error("FAIL " + name + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
}
function close(name, got, want, eps) {
  var ok = typeof got === "number" && Math.abs(got - want) <= (eps || 1e-6);
  if (!ok) { failed++; console.error("FAIL " + name + ": got " + JSON.stringify(got) + ", want ~" + want); }
  else console.log("ok   " + name);
}

// lb/ft = 2.67 × d², feet = lbs / (2.67 × d²)
close("0.275 in, 1603 lb", Footage.feet(1603, 0.275), 1603 / (2.67 * 0.275 * 0.275));
eq("format rounds with commas", Footage.fmtFt(1603 / (2.67 * 0.275 * 0.275)), "7,939 ft");
eq("format example", Footage.fmtFt(7940.4), "7,940 ft");
eq("no diameter", Footage.feet(1603, 0), null);
eq("no weight", Footage.feet(0, 0.275), null);
eq("shape coil skipped", Footage.coilFeet({ weight: 1603, size: ".275", shape: "shape" }, function () { return 0.275; }), null);
eq("missing size skipped", Footage.coilFeet({ weight: 1603, size: "", shape: "" }, function () { return null; }), null);
close("round coil uses its own size", Footage.coilFeet({ weight: 1603, size: ".275", shape: "" }, function (s) { return s === ".275" ? 0.275 : null; }), 1603 / (2.67 * 0.275 * 0.275));

var coils = [
  { weight: 1603, size: ".275", shape: "" },
  { weight: 2000, size: ".400", shape: "" },
  { weight: 1800, size: ".275", shape: "shape" },
  { weight: 1500, size: "", shape: "" }
];
function inch(s) { return s === ".275" ? 0.275 : s === ".400" ? 0.4 : null; }
var day = Footage.dayFeet(coils, inch);
close("day total uses each coil size and skips shape / blank", day,
  1603 / (2.67 * 0.275 * 0.275) + 2000 / (2.67 * 0.4 * 0.4));
eq("no computable coils", Footage.dayFeet([{ weight: 1000, size: "", shape: "" }], inch), null);
eq("empty day", Footage.dayFeet([], inch), null);

if (failed) { console.error(failed + " failed"); process.exit(1); }
console.log("all passed");
