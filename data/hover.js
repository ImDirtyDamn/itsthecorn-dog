/* REMOVED POINTS (view only). The supervisor can take a shift out of every number on this page: HOME, ANALYZE, GRANULAR, the REPORT and its PDF.
   It is only kept in this browser tab (sessionStorage), never sent anywhere and never written to the database; the logs are untouched.
   Excl.filter(answer) drops the removed shifts (and their coil, machine and downtime rows) from a GET /analyze answer. */
(function () {
  "use strict";
  if (window.Excl) return;
  var KEY = "logdbExcl", ids = {}, meta = {}, subs = [];
  try { var sv = JSON.parse(sessionStorage.getItem(KEY) || "{}"); if (sv && typeof sv === "object") Object.keys(sv).forEach(function (k) { ids[k] = String(sv[k]).slice(0, 160); }); } catch (e) {}
  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function label(l) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(l.shift_date || ""), d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
    var dr = String(l.draws || "").split(",").filter(Boolean).map(function (x) { return "Draw " + x; }).join(", ");
    return [d ? DOW[d.getDay()] + " " + MON[d.getMonth()] + " " + d.getDate() : "", String(l.operator || "").trim() || "Unknown", l.shift_label || "", dr].filter(Boolean).join(" \u00b7 ");
  }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) {} }
  function fire() { subs.forEach(function (f) { try { f(); } catch (e) {} }); }
  var api = {
    has: function (id) { return Object.prototype.hasOwnProperty.call(ids, id); },
    count: function () { return Object.keys(ids).length; },
    list: function () { return Object.keys(ids).map(function (k) { return { id: k, label: ids[k] }; }); },
    add: function (list) { var n = 0; (list || []).forEach(function (id) { id = String(id); if (id && !api.has(id)) { ids[id] = meta[id] || id; n++; } }); if (n) { save(); fire(); } return n; },
    restore: function (id) { if (api.has(id)) { delete ids[id]; save(); fire(); } },
    clear: function () { if (api.count()) { ids = {}; save(); fire(); } },
    onChange: function (f) { subs.push(f); },
    /* a /analyze answer without the removed shifts. Also remembers how each shift reads (for the restore list) and which removed ones fell in this answer. */
    filter: function (A) {
      if (!A || typeof A !== "object" || !Array.isArray(A.logs)) return A;
      A.logs.forEach(function (l) { if (l && l.id) { meta[l.id] = label(l); if (api.has(l.id) && ids[l.id] === l.id) { ids[l.id] = meta[l.id]; save(); } } });
      var gone = A.logs.filter(function (l) { return l && api.has(l.id); });
      if (!gone.length) { A._excluded = []; return A; }
      var out = {}; Object.keys(A).forEach(function (k) {
        var v = A[k];
        out[k] = Array.isArray(v) ? v.filter(function (r) { var id = r && (k === "logs" ? r.id : r.log_id); return !(id !== undefined && id !== null && api.has(String(id))); }) : v;
      });
      out._excluded = gone.map(function (l) { return { id: l.id, label: meta[l.id] || l.id }; });
      return out;
    },
    labelOf: label
  };
  window.Excl = api;
})();
/* HOVER BUBBLES for the Master Log (supervisor dashboard).
   1) TEXT: hold the pointer on a label, tile, column header, table number, flag or section title for 3 seconds and a bubble says what it
      means and how it is worked out. On a phone or tablet, press and hold for 3 seconds. Moving away hides it and cancels the wait.
   2) CHARTS: anything with data-tip (chart dots, bars, slices, the little bars on HOME) shows its bubble at once on hover, or on a tap.
      data-tip = what it is and its value (first line bold); data-why = how that value is worked out.
   Wording here follows the code in report.js / analyze.js / granular.js / overview.js. Nothing is sent anywhere; no AI. */
(function () {
  "use strict";
  if (window.HoverTips) return;
  var DELAY = 3000;

  /* ---------------- the words ---------------- */
  var RUNHRS = "Run hours are the shift\u2019s hours left after breaks and downtime.";
  var T = {};
  function add(keys, title, body) { keys.split("|").forEach(function (k) { T[k] = [title, body]; }); }

  add("output|total lbs|lbs|output (lbs)|total output (lbs)", "Output (lbs)",
    "Pounds produced: each log\u2019s total lbs added up for the period or group. The small line under the number is coils and run hours (a shift is not a unit: hours come from each log\u2019s actual start and end). If COMPARE is switched on, the box under the tiles sets this period against the earlier one you chose.");
  add("avg lb/hr|lb/hr|lbs/hr|average lbs/hr|average", "Pounds per run hour",
    "All lbs \u00f7 all run hours, counting only logs that have hours. Logs with no hours are left out of this rate, and the tile says how many were left out. It is total over total, not an average of each log\u2019s rate. " + RUNHRS);
  add("% of goal|% goal|% of goal (rated shifts)", "% of goal",
    "Pounds made \u00f7 goal pounds, counting only shifts that have a goal. 100% or more is on goal. By Draw it only counts the Draws that had a goal rate on that log.");
  add("% of base", "% of baseline", "This row\u2019s lbs/hr as a percent of the machine\u2019s own baseline lbs/hr over everything in the filters. Over 100% runs faster than usual.");
  add("downtime|down hr|down hrs|downtime hr|total downtime (hrs)|down hours", "Downtime",
    "Hours of downtime logged, all reasons added up. Under the number, \u201crunning\u201d is run hours \u00f7 (run hours + down hours).");
  add("coils drawn|coils|coils drawn (a half counts as 1/2)", "Coils",
    "Coils drawn. A coil cut in half counts as 1/2 and one cut in thirds as 1/3, so three thirds show as 1 coil and a part shows as 2.5 or 2.33.");
  add("shifts|shifts logged", "Shifts",
    "Number of shift logs counted, not a unit of output (shifts can be 8, 10, 12 hours or more). The line under the number is the run hours those logs add up to. If a shift was sent twice (tracker and scanned sheet) both copies count until one is deleted in LOGS; HOME flags those as possible duplicates.");
  add("hours|run hr|run hrs|run hours", "Run hours", RUNHRS + " On a coil row the hours are the shift\u2019s, split across its rows by coil weight.");
  add("goal lb/hr|goal/hr|goal rate|goal lbs/hr", "Goal lb/hr", "The goal rate written on the log: pounds per hour the shift was aiming for.");
  add("goal|goal (lbs)|goal lbs", "Goal pounds", "The pounds a shift needed to make to hit its goal. Only shifts that have a goal are counted in % of goal.");
  add("lbs short", "Lbs short", "Goal lbs minus lbs made, on shifts that missed their goal.");
  add("under goal|shifts under goal", "Under goal", "Rated shifts that finished below their goal.");
  add("under goal, no reason", "Under goal, no reason", "Shifts that missed goal with no reason picked, no day notes and no downtime logged, so nothing explains the miss.");
  add("avg coil weight|avg coil (lbs)|average coil weight", "Average coil weight", "Pounds from the coil rows \u00f7 coils drawn.");
  add("coils split", "Coils split", "Coils cut in half or in thirds. The line under the number gives the halves and thirds.");
  add("running vs down|running vs down %|running %", "Running vs down", "Run hours \u00f7 (run hours + down hours). Downtime not tied to one Draw counts for the whole shop only.");
  add("logs", "Logs", "Number of logs that match the filters above. The line under it adds up their run hours.");
  add("goal met", "Goal met", "Of the rated shifts, how many made their goal. A shift is rated once it is finished and has a goal; shifts sent mid-shift or with no goal are left out.");
  add("best shift", "Best shift", "The shift with the highest lbs/hr in the picked dates. (In the PDF operator table it is the shift with the highest % of goal.)");
  add("worst shift", "Worst shift", "The rated shift with the lowest % of goal for that operator.");
  add("change (trend)", "Change (trend)", "How far the best straight-line fit through the shifts rose or fell from the first shift to the last, so one great or bad night does not swing it. Needs 2 or more shifts on different days.");
  add("goal hit", "Goal hit", "Shifts whose lbs/hr was at or above the goal lbs/hr written on their log, out of shifts that have a goal rate.");
  add("baseline", "Baseline", "This machine\u2019s own lbs/hr over everything in the filters. Every other row is shown as a percent of it.");
  add("consistency", "Consistency", "How much an operator\u2019s % of goal moves from shift to shift (standard deviation, in points). Under 5 = Steady, 5 to 12 = Some swing, over 12 = Swings a lot. Needs 2 or more rated shifts.");
  add("shift", "Shift", "Which shift the log was for (first, second, third) as written on the log.");
  add("draw", "Draw", "The drawing machine, Draw 1 to Draw 9.");
  add("draws", "Draws", "The Draws the shift ran on.");
  add("operator", "Operator", "Who ran the shift. Operators who ran together are one crew, whatever order the names were typed in.");
  add("hr / 10k lbs", "Hours per 10,000 lbs", "How long 10,000 lbs takes at that row\u2019s lbs/hr, for scheduling.");
  add("series", "Series", "One filter set on the chart. It only counts the coil rows that match its filters.");
  add("date", "Date", "The shift date written on the log.");
  add("packaging|packaging, other", "Packaging", "How the coil was packaged, as picked on the operator\u2019s job setup. Shown in short form: bands 0B-4B, 4B+BELLY, FURN; band type NYL, STL, NONE; coil FULL, 1/2, 1/3; add-ons CB (cardboard), SLV (sleeves), NWB (nylon + wire buckle). Example: 3B · STL · 1/2 · CB, NWB. Older long and short text is shown the same way so matching packaging groups together. Custom Other text is left as typed. Rows sent before this was asked show as not written.");
  add("customer code|customer codes", "Customer code", "The customer code typed on the operator\u2019s job setup, usually two letters, shown in capitals. Rows sent before this was asked show as not written.");
  add("grade|grades", "Grade", "The steel grade written on the coil row.");
  add("start size", "Start size", "The size of the wire going into the draw, in inches.");
  add("finish size|finish sizes|finish", "Finish size", "The size the coil was drawn down to, in inches.");
  add("shape", "Shape", "Round or shaped draw, as picked on the coil row.");
  add("draft % (area)", "Draft % (area)", "How much the cross-section area shrank: (start\u00b2 \u2212 finish\u00b2) \u00f7 start\u00b2.");
  add("draft % (diameter)", "Draft % (diameter)", "How much the diameter shrank: (start \u2212 finish) \u00f7 start.");
  add("condition", "Condition", "Run conditions the operator tagged on the coil (Grease, Shape change, Stainless, Dead-cast no-helix, Other), and First pass / Second pass.");
  add("coil weight (lbs)", "Coil weight", "The weight written on the coil row.");
  add("break min", "Break minutes", "Break time logged on the shift.");
  add("rows", "Rows", "Number of rows in the group. Each coil on a log is one row.");
  add("under-goal reason", "Under-goal reason", "The reason the operator picked for missing goal. A shift with two reasons counts under both. \u201cNo reason\u201d = missed goal with no reason, no notes and no downtime.");
  add("week", "Week", "Monday to Sunday, labeled by its Monday.");
  add("day", "Day", "The shift date.");
  add("card #", "Card #", "The work order number written on the card row.");
  add("by day", "By day", "Each dot on the chart is one day.");
  add("by week", "By week", "Each dot on the chart is one Monday-to-Sunday week.");

  /* badges, tags and flags */
  var BADGE = {
    "goal met": "The shift was finished and made its goal.",
    "not met": "The shift was finished and came in below its goal.",
    "not finished": "Sent before the shift was done (mid-shift, or without hours), so it has a goal but is not rated yet.",
    "no goal set": "The log has no goal rate or goal lbs, so it cannot be rated.",
    "no goal": "The log has no goal rate or goal lbs, so it cannot be rated.",
    "no reason": "Missed goal with no reason picked, no day notes and no downtime logged: nothing explains the miss.",
    "notes": "The operator wrote notes about the day on this log.",
    "thin": "Fewer than 16 run hours behind this number. Treat it as a hint, not something to plan on.",
    "thin data": "Fewer than 16 run hours behind this number. Treat it as a hint, not something to plan on."
  };

  /* section titles */
  var HEAD = {
    "needs a look": "Shifts and notes worth a second look, found by fixed rules on the numbers (no AI): misses with no reason, repeat downtime or repeat reasons (3+ times), an operator under goal on 3+ shifts, a Draw under 90% of goal, shifts sent unfinished, possible duplicates, and maintenance notes. Tap a shift to open it.",
    "top downtime": "Downtime hours grouped by the reason written, biggest first. The percent is that reason \u00f7 all downtime hours. \u201cNo reason given\u201d covers downtime where no reason was typed and downtime logged only as a shift total.",
    "daily output": "Pounds per day from every shift dated that day, with shifts and coils. Each bar is sized against the biggest day in the period.",
    "by draw": "Each Draw (1 to 9) on its own. Lb/hr is per machine, so Draws run together as a pair each show their own share. % goal only counts shifts that had a goal rate on that Draw.",
    "by operator": "Each operator or crew on its own. Lb/hr and % goal use the same rules as the summary tiles.",
    "latest day": "Every shift logged for the most recent day in the period, biggest output first.",
    "under goal": "Shifts that finished below their goal, newest first, with the reason when there is one. Tap one to open it.",
    "maintenance notes": "Shifts where the operator wrote a maintenance note that is more than \u201cnone\u201d or \u201cok\u201d.",
    "possible duplicate": "Same day, same crew and at least one Draw in common: probably the same shift sent twice (tracker plus scanned sheet). Both are counted in every total until one is deleted in LOGS.",
    "totals per series": "One line per chart series: its shifts, lbs, coils, hours, lbs/hr and downtime hours over all the dates.",
    "by finish size": "Lbs/hr of just the coil rows that finished at each size, as a percent of the machine\u2019s baseline.",
    "by run condition": "Lbs/hr of coil rows with and without each tagged run condition, against the machine\u2019s baseline.",
    "by packaging": "Lbs/hr of the coil rows for each packaging choice, against the machine\u2019s baseline.",
    "by customer code": "Lbs/hr of the coil rows for each customer code, against the machine\u2019s baseline.",
    "what stands out": "Sentences built from the factor numbers below (no AI): which conditions and sizes run noticeably above or below baseline.",
    "machines": "The Draw(s) the shift ran on, with run hours and goal rate for each.",
    "coils": "Each coil row on the log: grade, sizes, weight and notes.",
    "breaks": "Breaks logged during the shift. Break time is taken out of run hours.",
    "downtime and problems": "Downtime entries with minutes and reasons, plus any problems the operator wrote.",
    "notes about the day": "The operator\u2019s own notes for the shift, as typed.",
    "maintenance to follow up": "Anything the operator flagged for maintenance to look at.",
    "record": "When the log was sent and where it came from."
  };

  /* buttons, tabs and picks */
  var BTN = {
    "off": "No comparison. Only the dates you picked are shown. Turn on PREVIOUS PERIOD or PICK DATES to set them against an earlier stretch.",
    "previous period": "Compare with the stretch of days right before this one, same length. For THIS WEEK it is last Monday through the same weekday.",
    "pick dates": "Compare with any earlier dates you choose.",
    "home": "The week at a glance: totals, what needs a look, downtime, daily output, by Draw and by operator.",
    "logs": "Every log sent in, newest first. Open one to read it or correct it.",
    "analyze": "Charts and tables to compare shifts, operators, Draws, grades and sizes over time.",
    "lookup": "Search past runs and job tips by finish size, grade, start size and area reduction.",
    "report": "Build the printable PDF: pick the dates and which sections go on it.",
    "this week": "Monday through today. It is compared with last Monday through the same weekday.",
    "last week": "Last Monday through Sunday, compared with the 7 days before it.",
    "7 days": "The last 7 days, today included, compared with the 7 days before.",
    "compare": "Chart any number of filter sets over time, side by side.",
    "group by": "Total by day, week, operator, Draw, grade, size, packaging, customer code, condition, shift or under-goal reason.",
    "operator": "One operator\u2019s lbs/hr shift by shift, with a trend line and the goal.",
    "factors": "What finish size, run conditions, packaging and customer code do to a machine\u2019s lbs/hr.",
    "standard views": "The ready-made Compare, Group by, Operator and Factors views.",
    "granular analysis": "Build your own tables like filters in Excel: pick rows, columns, filters, grouping and a chart.",
    "volume (lbs)": "Chart pounds produced.", "total lbs": "Chart pounds produced.", "coils": "Chart coils drawn.", "hours": "Chart run hours.",
    "lbs/hr": "Chart pounds per run hour.", "shifts": "Chart the number of shifts.", "downtime hr": "Chart downtime hours.", "lbs short": "Chart goal lbs minus lbs made on shifts that missed goal.",
    "by day": "Each dot is one day.", "by week": "Each dot is one Monday-to-Sunday week.",
    "off": "Show only the one operator.", "2nd operator": "Add a second operator to the same chart.", "2nd period": "Show the same operator over a second set of dates, lined up from the first day of each."
  };

  /* the new data site tabs (views.js) */
  add("operators", "Operators", "How many different operators (or crews, as logged) ran in that row.");
  add("best lb/hr", "Best lb/hr", "The highest lbs/hr on a single log in these dates, with the day it happened. Logs with no run hours are left out.");
  add("avg log lb/hr", "Average log lb/hr", "The plain average of each log\u2019s own lbs/hr. Lb/hr in the column before it is total lbs \u00f7 total run hours, so long logs weigh more there.");
  add("trend", "Trend", "How much lbs/hr rose or fell from the first log to the last, as a percent, read off a best-fit line through each log\u2019s lbs/hr. Needs at least 2 logs with hours.");
  add("share", "Share", "This row\u2019s lbs as a percent of all lbs in these dates.");
  add("customer", "Customer", "The customer code typed on the job card. Coil rows with no code show as Unknown.");
  add("month", "Month", "A calendar month, first day through last.");
  add("goal met (logs)", "Goal met", "Of the logs that have a goal, how many made it.");
  function addMap(map, o) { Object.keys(o).forEach(function (k) { if (map[k] === undefined) map[k] = o[k]; }); }
  addMap(HEAD, {
    "daily summary": "Everything sent in for one day, or a range of days: totals, who ran, each Draw, downtime and notes.",
    "executive report": "One page for the period: headline numbers against the period before, highlights, best and worst against goal, machines and downtime. PRINT / SAVE AS PDF makes a copy.",
    "by operator": "Each operator (or crew, as logged): run hours, lbs, coils, lbs/hr against goal, best log and trend. Pick up to 4 to compare side by side.",
    "by machine": "Each Draw: run hours, lbs, coils, lbs/hr against goal, downtime and how much of the time it was running.",
    "by customer": "Lbs, coils and run hours by the customer code on the job card.",
    "by date": "Totals for each day, week or month. Tap a day to open its Daily Summary.",
    "who ran": "Each log that day, or each operator over a range of days.",
    "day by day": "Totals for each day in the range. Tap a day to open it on its own.",
    "downtime": "Downtime logged in these dates, by reason. Longest first.",
    "notes": "Under-goal reasons, day notes and maintenance written on the logs.",
    "production logs": "The logs behind these numbers. Tap one to see the whole log.",
    "highlights": "Plain-language points picked by fixed rules on the numbers, not AI.",
    "output by day": "Lbs produced each day.", "output by week": "Lbs produced each Monday-to-Sunday week.", "output by month": "Lbs produced each month.",
    "output": "Lbs produced in each bar. Green met goal, red was under, grey had no goal.",
    "top and bottom performers": "Operators with 16 or more run hours, ranked by % of goal, then lbs/hr. Fewer hours than that are THIN and left out of the ranking.",
    "machine utilization": "Running % = run hours \u00f7 (run hours + down hours) on each Draw.",
    "biggest downtime causes": "The 5 downtime reasons with the most minutes.",
    "hours worked": "Run hours each operator logged in these dates.",
    "compare": "Pick up to 4 operators to see side by side, with lbs/hr over time.",
    "lb/hr vs goal": "Each Draw\u2019s lbs/hr against its average goal rate.",
    "lb/hr by day": "Lbs/hr each day for the Draws picked.", "lb/hr by week": "Lbs/hr each week for the Draws picked.", "lb/hr by month": "Lbs/hr each month for the Draws picked.",
    "each draw": "Tap a Draw to see who ran it and what stopped it.",
    "share of output": "Each customer\u2019s lbs as a share of all lbs.",
    "each customer": "Tap a customer to see which Draws and operators ran it.",
    "each day": "One row per day. Tap a day to open its Daily Summary.", "each week": "One row per Monday-to-Sunday week.", "each month": "One row per month."
  });
  addMap(BTN, {
    "daily summary": "One day at a time, or a range of days, summed up.",
    "executive report": "The one-page summary for the period, ready to print.",
    "by operator": "Operator performance and comparison.",
    "by machine": "Each Draw\u2019s numbers side by side.",
    "by customer": "Totals by customer code.",
    "by date": "Totals per day, week or month, with a calendar.",
    "more \u25be": "Logs, Week at a glance, Analyze, Job Lookup, PDF Report and the old version of this site.",
    "one day": "One day at a time. The arrows step to the day before or after that has logs.",
    "date range": "Sum up every day from one date to another.",
    "crews as logged": "A crew that logged together counts as one row, as written on the log.",
    "each person": "Each person in a crew gets their own row, and each crew log counts in full for every member.",
    "30 days": "The last 30 days, today included.", "90 days": "The last 90 days, today included.", "14 days": "The last 14 days that have logs.",
    "this month": "The 1st of this month through today, compared with the same dates last month.",
    "last month": "All of last month, compared with the month before.",
    "refresh": "Load the logs again to pick up anything just sent in.",
    "print / save as pdf": "Print this page or save it as a PDF from the print window.",
    "latest day": "Jump to the newest day that has logs.",
    "day": "One row and one calendar square per day.", "week": "One row per Monday-to-Sunday week.", "month": "One row per month."
  });

  /* executive report rebuild (Dec 16, 2026) */
  add("output, tons", "Output, tons", "Pounds produced in these dates, shown in short tons (2,000 lb). The small line gives the pounds and the coils (a half counts 1/2, a third 1/3).");
  add("downtime vs uptime", "Downtime vs uptime", "Hours of downtime, with the uptime (run hours, after breaks and downtime) and running % = run hours \u00f7 (run hours + down hours).");
  add("tons|tons per run hr", "Tons", "Short tons: pounds \u00f7 2,000. Tons per run hr = tons \u00f7 run hours.");
  add("hours lost", "Hours lost", "Friction: the total hours of downtime logged with this reason.");
  add("% of downtime", "% of downtime", "This reason\u2019s hours \u00f7 all downtime hours in these dates.");
  add("draws affected", "Draws affected", "The Draws this reason was logged against. An entry with no Draw written counts for every Draw on its log.");
  add("#", "Rank", "Rank by hours lost, highest first.");
  add("time of day", "Time of day", "When the log started: its start time when one was written, otherwise the time-of-day label on the log.");
  add("weighted by run hours", "Weighted by run hours", "Each quarter\u2019s numbers per run hour, so quarters with different amounts of running compare fairly.");
  add("% of goal (weighted by rated hrs)", "% of goal, weighted", "Each log with a goal counts by its run hours: the log\u2019s % of goal \u00d7 its run hours, added up and \u00f7 those run hours.");
  add("downtime per 100 run hrs", "Downtime per 100 run hrs", "Down hours \u00f7 run hours \u00d7 100.");
  addMap(HEAD, {
    "1 \u00b7 summary": "The selected dates: output in tons, average lb/hr, % of goal, and downtime vs uptime, compared with the period before.",
    "2 \u00b7 production breakdown": "Production split by time of day, day, week or month. Pick one with the buttons.",
    "3 \u00b7 machine utilization": "Each Draw\u2019s run hours, down hours, running %, tons, lbs, coils, lb/hr and % of goal, with a chart for production and one for downtime.",
    "4 \u00b7 downtime reasons by friction": "Every downtime reason in these dates, ranked by hours lost, highest first.",
    "5 \u00b7 last quarter vs this quarter": "The previous calendar quarter against this quarter to date, whatever dates are picked above.",
    "production by draw (tons)": "Tons made on each Draw.", "downtime by draw (hours)": "Hours of downtime tied to each Draw.",
    "lb/hr vs goal": "Lb/hr in each group against the goal rate on those logs.", "output (tons)": "Tons produced in each group."
  });
  addMap(BTN, { "time of day": "Split by when the log started (1st or 3rd).", "day": "One row per day.", "week": "One row per Monday-to-Sunday week.", "month": "One row per calendar month." });

  /* PDF report builder: section titles, and the column/tile picks */
  var SEC = {
    "summary": "Page 1: tiles for output, lb/hr, % of goal, downtime, coils and shifts, the comparison with an earlier period (only when COMPARE is on), the top flags and the top downtime reasons.",
    "by draw": "One row per Draw (1 to 9) with shifts, output, coils, run hours, lb/hr, % of goal and downtime.",
    "by operator": "One row per operator or crew, same columns as the Draws table plus goal met, best and worst shift, and consistency.",
    "shifts under goal": "Every shift that missed its goal, with % of goal, the reason and the day notes.",
    "maintenance notes and job tips": "Maintenance notes from the logs and job tips added in the period.",
    "all flags": "Every flag found, not just the top few.",
    "change vs previous period": "Only shown when COMPARE is on. This period against the period you chose to compare with. If their run hours differ by more than 25% the totals are not compared and lbs/hr is the rate to use.",
    "daily output table": "Output, logs, coils, run hours, goal and downtime for each day.",
    "downtime by reason": "Downtime hours grouped by the reason written.",
    "downtime by draw": "Downtime hours for each Draw.",
    "downtime by operator": "Downtime hours for each operator.",
    "running vs down time": "Run hours against down hours, per Draw and for the shop.",
    "shifts under goal, by reason": "How many under-goal shifts gave each reason. A shift with two reasons counts under both.",
    "draw share of total output": "Each Draw\u2019s share of all pounds.",
    "operator share of each draw's run time": "Which operators ran each Draw, as a share of its run hours.",
    "output by shift": "Output for each shift (first, second, third).",
    "output by day of week": "Output for Monday through Sunday, added up across the dates.",
    "coils and splits": "Coils drawn, average coil weight and how many coils were cut in half or thirds.",
    "output by size and grade": "Pounds and coils for each finish size and grade, with each one\u2019s share of the total.",
    "output by packaging": "Pounds and coils for each packaging choice, shown in short form (0B-4B, 4B+BELLY, FURN, NYL, STL, NONE, FULL, 1/2, 1/3, CB, SLV, NWB), with each one\u2019s share of the total. Coils logged before packaging was asked show as not written.",
    "output by customer code": "Pounds and coils for each customer code typed on the job setup, with each one\u2019s share of the total. Coils logged before it was asked show as not written."
  };
  var COLS = {
    "tiles": "Pick which summary tiles print on page 1.", "columns": "Pick which columns print in this table.",
    "downtime and running %": "Downtime hours with the running % under it.", "goal (lbs)": T["goal"][1], "running vs down %": T["running vs down"][1],
    "top downtime reasons": "The three biggest downtime reasons for each Draw.", "operator time share": "Which operators ran each Draw and their share of its run hours.",
    "table under chart": "Print the numbers as a table under the chart."
  };

  /* what a flag means, by its wording (report.js writes the sentences) */
  var FLAGS = [
    [/under goal with no reason/i, "A shift that missed goal with no reason picked, no day notes and no downtime logged."],
    [/repeat downtime/i, "The same downtime reason on the same Draw 3 or more times in the period."],
    [/repeat under-goal reason/i, "The same under-goal reason picked on 3 or more shifts."],
    [/was under goal on \d+ of \d+/i, "Flagged when an operator or crew is under goal on 3 or more rated shifts."],
    [/% of goal \(under 90%\)/i, "Flagged when a Draw with at least 8 run hours is under 90% of goal."],
    [/sent before the shift was done/i, "These logs were sent mid-shift, so they are not rated against goal."],
    [/possible duplicate/i, "Same day, same crew and a Draw in common: probably sent twice. Both count in the totals until one is deleted in LOGS."],
    [/run hours differ|previous period has/i, "The two periods\u2019 run hours differ by more than 25%, so totals are not compared; lbs/hr is the rate to use."],
    [/no reason written|nothing flagged/i, ""]
  ];
  var CMP = {
    "vs the period before": "Only shown when COMPARE is on. Sets this period against the earlier one: the period right before it (same length; for THIS WEEK, last Monday through the same weekday) or the dates you picked.",
    "previous period incomplete": "The shift counts of the two periods differ by more than 25%, so totals are not compared. Per-shift output and the rates (lb/hr, % of goal) still are.",
    "nothing to compare": "No shifts were logged in the period before, so there is nothing to compare with."
  };

  /* ---------------- helpers ---------------- */
  function norm(s) { return String(s || "").toLowerCase().replace(/[\u25b2\u25bc\u24d8\u2713]/g, "").replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim(); }
  function txt(el) { return el ? String(el.textContent || "").replace(/\s+/g, " ").trim() : ""; }
  function lookup(map, s) {
    var k = norm(s); if (map[k] !== undefined) return map[k];
    var p = norm(String(s).split("\u00b7")[0]); if (map[p] !== undefined) return map[p];
    return undefined;
  }
  function firstText(el) { for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return n.nodeValue; return txt(el); }
  function part(el, title, body, line) { return body ? { el: el, t: title, l: line || "", b: body } : null; }

  function tile(el) {
    var i = el.querySelector("i"), b = el.querySelector("b"), sm = el.querySelector("small"); if (!i) return null;
    var label = txt(i), key = /^baseline/i.test(label) ? "baseline" : label, e = lookup(T, key); if (!e) return null;
    var v = txt(b), s = sm ? txt(sm) : "";
    return part(el, e[0], e[1], (v ? "Now: " + v : "") + (s ? " \u2014 " + s : ""));
  }
  function cell(td) {
    var tb = td.closest("table"); if (!tb || td.colSpan > 1 || td.cellIndex === 0 || !tb.tHead || !tb.tHead.rows[0]) return null;
    var th = tb.tHead.rows[0].cells[td.cellIndex]; if (!th) return null;
    var h = txt(th).replace(/[\u25b2\u25bc]/g, "").trim(), e = lookup(T, h); if (!e) return null;
    var row = td.parentNode.cells[0], who = txt(row).replace(/THIN/g, "").trim(), v = txt(td);
    if (!v) return null;
    return part(td, (who ? who + " \u00b7 " : "") + e[0], e[1], e[0] + ": " + v);
  }
  function resolve(t) {
    if (!t || !t.closest || t.nodeType !== 1) return null;
    if (t.closest("[data-tip],input,select,textarea,#hvb,.gsheet,.confirm")) return null;
    var el, e;
    if ((el = t.closest(".badge,.tag,.thin"))) {
      var bt = txt(el), isD = /^D([1-9])$/.exec(bt);
      if (isD) return part(el, "Draw " + isD[1], "This shift ran on Draw " + isD[1] + ".");
      if (/^COPY \d/i.test(bt)) return part(el, bt, "Possible duplicate: same day, same crew and a Draw in common. Both copies count in the totals until one is deleted in LOGS.");
      var pm = /^(\d+)% OF GOAL$/i.exec(bt);
      if (pm) return part(el, bt, "This shift\u2019s lbs \u00f7 its goal lbs. Under 100% means it missed its goal.");
      return part(el, bt, BADGE[norm(bt)]);
    }
    if ((el = t.closest(".lc3 > div"))) { var li = el.querySelector("i"); e = li && lookup(T, txt(li)); return e ? part(el, e[0], e[1], txt(li) + ": " + txt(el.querySelector("b"))) : null; }
    if ((el = t.closest(".ovflag"))) {
      var ft = txt(el), why = ""; FLAGS.some(function (f) { if (f[0].test(ft)) { why = f[1]; return true; } });
      return part(el, el.querySelector("b") ? txt(el.querySelector("b")) : "Flag", why ? why + " Flags come from fixed rules on the numbers, not AI." : "A flag from fixed rules on the numbers, not AI.");
    }
    if ((el = t.closest(".ovcmp"))) { var cb = el.querySelector("b"), cm = cb && lookup(CMP, txt(cb)); return cm ? part(el, txt(cb), cm) : null; }
    if ((el = t.closest(".why"))) return part(el, "Why it missed", "The reason picked by the operator, or the first line of the day notes when no reason was picked.");
    if ((el = t.closest(".stat"))) return tile(el);
    if ((el = t.closest("th"))) { var h = txt(el).replace(/[\u25b2\u25bc]/g, "").trim(); e = lookup(T, h); return e ? part(el, e[0], e[1]) : null; }
    if ((el = t.closest("td"))) return t.closest(".tbl,.gtbl") ? cell(el) : null;
    if ((el = t.closest("h3,.lbl.ovl,.rp-pg"))) {
      var ht = firstText(el), hb = lookup(HEAD, ht); if (el.classList.contains("rp-pg")) return null;
      return hb ? part(el, norm(ht).toUpperCase(), hb) : null;
    }
    if ((el = t.closest("#tabs button,.ovq button[data-r],.subtabs button,.amode button,.seg button,.quick button"))) {
      var bb = lookup(BTN, firstText(el)); return bb ? part(el, txt(el), bb) : null;
    }
    if ((el = t.closest(".rp-chk"))) {
      var sp = el.querySelector("span"), name = txt(sp).replace(/^\d+\.\s*/, ""), inTop = !!el.closest(".rp-top");
      var m = inTop ? lookup(SEC, name) : lookup(T, name) ? lookup(T, name)[1] : lookup(COLS, name);
      return m ? part(el, name, m) : null;
    }
    if ((el = t.closest(".rp-cols > summary"))) { var cs = lookup(COLS, firstText(el)); return cs ? part(el, norm(firstText(el)).toUpperCase(), cs) : null; }
    if ((el = t.closest(".snote"))) {
      var sn = txt(el);
      if (/ \u2013 /.test(sn) && /\d{4}|[A-Z][a-z]{2} \d/.test(sn)) return part(el, "Dates shown", "The days this page covers" + (/compared with/.test(sn) ? ", and the earlier dates it is being compared with (COMPARE is on)." : "."));
      if (/^Nothing flagged/.test(sn)) return part(el, "Nothing flagged", "No repeat problems, every miss has a reason and every shift has a goal.");
      if (/^Lb\/hr is per machine/.test(sn)) return part(el, "Per machine", "When one person runs two Draws together, each Draw shows its own share of the pounds and hours.");
      return null;
    }
    return null;
  }

  /* ---------------- the bubble ---------------- */
  var css = "#hvb{position:fixed;z-index:200;left:0;top:0;max-width:min(320px,calc(100vw - 16px));background:#000;border:1px solid var(--amber,#ffc23d);color:var(--white,#eaffea);font:13px/1.45 var(--font,monospace);padding:8px 10px;box-shadow:0 0 14px rgba(0,0,0,.85);pointer-events:none;display:none;overflow-wrap:anywhere}" +
    "#hvb .hvt{color:var(--amber,#ffc23d);font-weight:bold;letter-spacing:.04em}#hvb .hvl{margin-top:2px}#hvb .hvw{margin-top:5px;color:var(--fg-dim,#8bd49a);font-size:12px}#hvb .hvw.txt{color:var(--white,#eaffea);font-size:13px}" +
    "#hvb.act{pointer-events:auto}#hvb .hvx{display:block;width:100%;margin-top:8px;min-height:36px;min-width:0;padding:6px 10px;font-size:13px;letter-spacing:.04em;background:#000;color:var(--red,#ff5f56);border:1px solid var(--red,#ff5f56);cursor:pointer}#hvb .hvx:hover,#hvb .hvx:active{background:var(--red,#ff5f56);color:#000}#hvb .hvn{margin-top:4px;font-size:11px;color:var(--fg-dim,#8bd49a)}" +
    "#hvp{position:fixed;left:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:150;min-height:40px;min-width:0;padding:6px 12px;font-size:13px;letter-spacing:.04em;background:#000;color:var(--amber,#ffc23d);border:1px solid var(--amber,#ffc23d);display:none}" +
    "#hvq{position:fixed;left:10px;bottom:calc(58px + env(safe-area-inset-bottom));z-index:150;width:min(420px,calc(100vw - 20px));max-height:55vh;overflow-y:auto;background:#000;border:1px solid var(--amber,#ffc23d);color:var(--white,#eaffea);font:13px/1.45 var(--font,monospace);padding:10px;display:none}" +
    "#hvq .hvr{display:flex;gap:8px;align-items:center;justify-content:space-between;border-top:1px solid var(--fg-faint,rgba(57,255,106,.16));padding:6px 0}#hvq .hvr span{min-width:0;overflow-wrap:anywhere}#hvq button{min-height:36px;min-width:0;padding:4px 10px;font-size:12px;flex:none}" +
    "@media print{#hvp,#hvq{display:none!important}}" +
    "svg.chart .hit{cursor:crosshair}svg.chart circle.hit:hover,svg.chart path.hit:hover,svg.chart rect.hit:hover{stroke:#eaffea;stroke-width:2}svg.chart rect.hit[fill-opacity='0']:hover{fill:#39ff6a;fill-opacity:.1;stroke:none}" +
    ".ovbar[data-tip]:hover{background:rgba(57,255,106,.08)}.meter[data-tip]{cursor:crosshair}" +
    "@media print{#hvb{display:none!important}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  var bub = document.createElement("div"); bub.id = "hvb"; bub.setAttribute("role", "tooltip"); document.body.appendChild(bub);
  var shownFor = null, curIds = [], graceT = 0;
  function h(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function place(x, y, r, act) {
    var pad = 8, vw = document.documentElement.clientWidth, vh = window.innerHeight, w = bub.offsetWidth, hh = bub.offsetHeight, px, py;
    if (r) { px = Math.min(Math.max(x, r.left), r.right); py = r.bottom + 4; if (py + hh > vh - pad) py = Math.max(r.top - hh - 4, pad); }
    else { px = x + (act ? 6 : 14); py = y + (act ? 8 : 18); if (py + hh > vh - pad) py = y - hh - (act ? 6 : 12); }
    if (px + w > vw - pad) px = vw - pad - w; if (px < pad) px = pad; if (py < pad) py = pad;
    bub.style.left = px + "px"; bub.style.top = py + "px";
  }
  /* the shifts behind a point: data-logs on the point, its row, or its card */
  function logsOf(el) {
    var n = el && el.closest ? el.closest("[data-logs]") : null; if (!n || !window.Excl) return [];
    return String(n.getAttribute("data-logs")).split(",").filter(function (id) { return id && !Excl.has(id); });
  }
  function clearGrace() { if (graceT) { clearTimeout(graceT); graceT = 0; } }
  function showHtml(html, x, y, r, el) {
    clearGrace(); curIds = logsOf(el);
    var act = curIds.length > 0;
    if (act) {
      var n = curIds.length;
      html += '<button type="button" class="hvx">' + (n === 1 ? "REMOVE THIS SHIFT" : "REMOVE THESE " + n + " SHIFTS") + '</button><div class="hvn">Only in this view. Nothing is deleted from the logs.</div>';
    }
    bub.className = act ? "act" : ""; bub.innerHTML = html; bub.style.display = "block"; shownFor = el; place(x, y, r, act);
  }
  function showText(m, x, y) {
    var r = m.el.getBoundingClientRect();
    showHtml('<div class="hvt">' + h(m.t) + '</div>' + (m.l ? '<div class="hvl">' + h(m.l) + '</div>' : "") + '<div class="hvw txt">' + h(m.b) + '</div>', x, y, r, m.el);
  }
  function showChart(el, x, y, r) {
    var lines = String(el.getAttribute("data-tip")).split("\n"), why = el.getAttribute("data-why");
    showHtml('<div class="hvt">' + h(lines[0]) + '</div>' + lines.slice(1).map(function (l) { return '<div class="hvl">' + h(l) + '</div>'; }).join("") + (why ? '<div class="hvw">' + h(why) + '</div>' : ""), x, y, r, el);
  }
  function hide() { clearGrace(); bub.style.display = "none"; bub.className = ""; shownFor = null; curIds = []; }
  /* a bubble with a REMOVE button stays a moment after the pointer leaves, so the pointer can reach it */
  function softHide() { if (bub.style.display !== "block") return; if (bub.className !== "act") return hide(); clearGrace(); graceT = setTimeout(hide, 450); }
  bub.addEventListener("pointerenter", clearGrace);
  bub.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" || e.pointerType === "pen") { clearGrace(); graceT = setTimeout(hide, 250); } });
  bub.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".hvx") : null; if (!b) return;
    e.preventDefault(); e.stopPropagation(); var list = curIds.slice(); hide(); if (window.Excl) Excl.add(list);
  });

  /* ---------------- mouse: charts at once, text after 3 seconds ---------------- */
  var timer = 0, timerEl = null, mx = 0, my = 0;
  function cancel() { if (timer) { clearTimeout(timer); timer = 0; } timerEl = null; }
  function mouse(e) { return e.pointerType === "mouse" || e.pointerType === "pen"; }
  document.addEventListener("pointermove", function (e) { if (mouse(e)) { mx = e.clientX; my = e.clientY; } }, true);
  document.addEventListener("pointerover", function (e) {
    if (!mouse(e)) return; mx = e.clientX; my = e.clientY;
    if (e.target.closest && e.target.closest("#hvb")) { clearGrace(); return; }
    var c = e.target.closest ? e.target.closest("[data-tip]") : null;
    if (c) { cancel(); if (c !== shownFor) showChart(c, mx, my); else clearGrace(); return; }
    if (shownFor && shownFor.hasAttribute && shownFor.hasAttribute("data-tip")) softHide();
    var m = resolve(e.target);
    if (m && m.el === timerEl) return;
    if (m && m.el === shownFor) { clearGrace(); return; }
    cancel(); softHide();
    if (!m) return;
    timerEl = m.el; timer = setTimeout(function () { timer = 0; if (timerEl === m.el) showText(m, mx, my); }, DELAY);
  }, true);
  document.addEventListener("pointerleave", function () { cancel(); softHide(); }, true);
  document.documentElement.addEventListener("mouseleave", function () { cancel(); softHide(); });
  document.addEventListener("pointerdown", function (e) { if (mouse(e) && !(e.target.closest && e.target.closest("#hvb,#hvp,#hvq"))) { cancel(); hide(); } }, true);
  document.addEventListener("scroll", function () { cancel(); hide(); }, true);
  document.addEventListener("keydown", function (e) { cancel(); if (e.key === "Escape") { hide(); closePanel(); } }, true);

  /* ---------------- touch: tap a chart point, or press and hold text for 3 seconds ---------------- */
  var lastFire = 0, tTimer = 0, tStart = null, tFired = false, tActive = false, tEl = null;
  function tCancel() { if (tTimer) { clearTimeout(tTimer); tTimer = 0; } tActive = false; }
  document.addEventListener("touchstart", function (e) {
    tCancel(); tFired = false; tEl = null;
    if (e.touches.length !== 1) return;
    var t = e.touches[0], target = e.target;
    if (target.closest && target.closest("#hvb,#hvp,#hvq")) return;
    hide(); tStart = { x: t.clientX, y: t.clientY };
    var c = target.closest ? target.closest("[data-tip]") : null; if (c) { tEl = c; return; }
    var m = resolve(target); if (!m) return;
    tActive = true;
    tTimer = setTimeout(function () { tTimer = 0; tFired = true; showText(m, tStart.x, tStart.y); }, DELAY);
  }, { passive: true, capture: true });
  document.addEventListener("touchmove", function (e) {
    if (!tStart) return; var t = e.touches[0];
    if (Math.abs(t.clientX - tStart.x) > 10 || Math.abs(t.clientY - tStart.y) > 10) { tCancel(); tEl = null; if (!tFired) hide(); }
  }, { passive: true, capture: true });
  document.addEventListener("touchend", function (e) {
    var wasActive = tActive; tCancel();
    if (tFired) { if (e.cancelable) e.preventDefault(); lastFire = Date.now(); tFired = false; tEl = null; return; }
    if (tEl && tStart) { var ch = e.changedTouches[0]; showChart(tEl, ch.clientX, ch.clientY); }
    tEl = null; void wasActive;
  }, { passive: false, capture: true });
  document.addEventListener("touchcancel", function () { tCancel(); tEl = null; }, true);
  document.addEventListener("contextmenu", function (e) { if (tActive || tFired) e.preventDefault(); }, true);
  document.addEventListener("selectstart", function (e) { if (tActive) e.preventDefault(); }, true);
  document.addEventListener("click", function (e) { if (Date.now() - lastFire < 700) { e.preventDefault(); e.stopPropagation(); } }, true);


  /* ---------------- "N points removed": the list, restore one, restore all ---------------- */
  var pill = document.createElement("button"), panel = document.createElement("div");
  pill.id = "hvp"; pill.type = "button"; panel.id = "hvq"; document.body.appendChild(pill); document.body.appendChild(panel);
  function closePanel() { panel.style.display = "none"; }
  function drawPanel() {
    var list = window.Excl ? Excl.list() : [];
    pill.style.display = list.length ? "block" : "none"; pill.textContent = list.length + " POINT" + (list.length === 1 ? "" : "S") + " REMOVED";
    if (!list.length) { closePanel(); return; }
    panel.innerHTML = '<div class="hvt">REMOVED FROM THIS VIEW</div><div class="hvw txt" style="margin:4px 0 8px">These shifts are left out of every total, average, coil count, chart and the PDF. This is only kept in this browser tab. Nothing is deleted from the logs.</div>' +
      list.map(function (x) { return '<div class="hvr"><span>' + h(x.label) + '</span><button type="button" data-rs="' + h(x.id) + '">RESTORE</button></div>'; }).join("") +
      '<div style="margin-top:8px"><button type="button" id="hvall" style="width:100%">RESTORE ALL</button></div>';
  }
  pill.onclick = function () { panel.style.display = panel.style.display === "block" ? "none" : "block"; if (panel.style.display === "block") drawPanel(); };
  panel.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("button") : null; if (!b) return;
    if (b.id === "hvall") Excl.clear(); else if (b.dataset.rs) Excl.restore(b.dataset.rs);
  });
  if (window.Excl) { Excl.onChange(function () { var open = panel.style.display === "block"; drawPanel(); if (open && Excl.count()) panel.style.display = "block"; }); drawPanel(); }

  window.HoverTips = { resolve: resolve, hide: hide, terms: T, closePanel: closePanel };
})();
