/**
 * Build data.json for the CEO dashboard from the three Meridian Analytics XLSX files.
 *
 * Output shape:
 *   {
 *     asOf: "YYYY-MM-DD",
 *     departments: [{name, color}],
 *     employees: [{id,name,dept,title,isManager,managerId,salary,rating,ratingLabel,
 *                  hireDate,terminated,termDate,terminationReason}, ...]
 *   }
 */
const XLSX = require("xlsx");
const path = require("path");
const fs = require("fs");

const SRC = "C:/Users/erubi/Desktop/Bootcamps/Meridian Analytics";
const OUT = path.join(__dirname, "data.json");

const TEXT_RATING_MAP = {
  "Significantly Exceeded Expectations": 5.0,
  "Exceeded Expectations": 4.3,
  "Met Expectations": 3.5,
  "Partially Met Expectations": 2.5,
  "Did Not Meet Expectations": 1.5,
  "Too New to Rate": null,
};

function readSheet(file, sheetName, opts = {}) {
  const wb = XLSX.readFile(path.join(SRC, file), { cellDates: true });
  const ws = wb.Sheets[sheetName];
  return XLSX.utils.sheet_to_json(ws, { defval: null, ...opts });
}

function toISODate(d) {
  if (!d) return null;
  if (d instanceof Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return String(d).slice(0, 10);
}

// --- Load employee master (header is on the 2nd row) ---
const empRaw = readSheet("meridian_employee_master.xlsx", "Employee Master", { range: 1 });

// --- Load performance review history ---
const perfRaw = readSheet("meridian_performance_review_history.xlsx", "Performance Review History");

// Build a map: employeeId -> latest review (by effective_date)
const latestReview = {};
for (const r of perfRaw) {
  const eid = r.employee_id;
  if (!eid) continue;
  if (r.review_status && r.review_status !== "Complete") continue;
  const dt = r.effective_date instanceof Date ? r.effective_date : new Date(r.effective_date);
  if (isNaN(+dt)) continue;
  const cur = latestReview[eid];
  if (!cur || dt > cur._dt) {
    latestReview[eid] = { ...r, _dt: dt };
  }
}

// --- Build employees array ---
const employees = empRaw.map((r) => {
  const id = r.employee_id;
  const first = r.preferred_name || r.first_name || "";
  const last = r.last_name || "";
  const name = `${first} ${last}`.trim();
  const dept = r.department || "Unknown";
  const title = r.job_title || "";
  const managerId = r.manager_employee_id || null;
  const directReports = Number(r.number_of_direct_reports) || 0;
  const isManager = directReports > 0;
  const salary = Number(r.base_salary) || 0;
  const hireDate = toISODate(r.hire_date);
  const termDate = toISODate(r.termination_date);
  const terminated = !!termDate || (r.employment_status && r.employment_status !== "Active");

  // Performance: latest review.competency_score (numeric, 1-5) preferred,
  //              else map current_perf_rating text -> numeric.
  let rating = null;
  let ratingLabel = r.current_perf_rating || null;
  const lr = latestReview[id];
  if (lr && typeof lr.competency_score === "number" && !isNaN(lr.competency_score)) {
    rating = lr.competency_score;
    ratingLabel = lr.final_rating || ratingLabel;
  } else if (ratingLabel && TEXT_RATING_MAP[ratingLabel] != null) {
    rating = TEXT_RATING_MAP[ratingLabel];
  }

  return {
    id,
    name,
    dept,
    title,
    isManager,
    managerId,
    directReports,
    salary,
    rating,
    ratingLabel,
    hireDate,
    terminated: !!terminated,
    termDate,
    terminationReason: r.termination_reason || null,
    flightRisk: r.flight_risk_rating || null,
    onPip: r.on_pip_flag === "Yes",
    tenureYears: typeof r.tenure_years === "number" ? r.tenure_years : null,
  };
});

// --- Build department list (data-driven, with stable colors) ---
const palette = [
  "#6ea8ff","#8be3c2","#c39bff","#ffb86b","#ff9ec7","#7fd1ff",
  "#b6e08a","#ffd479","#f6a5c0","#9fd8d8","#ffa07a","#a3b4ff"
];
const deptCounts = {};
for (const e of employees) if (!e.terminated) deptCounts[e.dept] = (deptCounts[e.dept]||0)+1;
const departments = Object.keys(deptCounts)
  .sort((a,b) => deptCounts[b] - deptCounts[a])
  .map((name, i) => ({ name, color: palette[i % palette.length] }));

// --- Compute the snapshot's "as of" date as the max of any meaningful date in the data ---
const allDates = [];
for (const e of employees) {
  if (e.hireDate) allDates.push(new Date(e.hireDate));
  if (e.termDate) allDates.push(new Date(e.termDate));
}
const maxDate = allDates.reduce((a,b)=> a>b?a:b, new Date(0));
const asOf = toISODate(maxDate);

const out = { asOf, departments, employees };
fs.writeFileSync(OUT, JSON.stringify(out));
// Also emit a JS file the HTML can load via <script> tag (works under file://).
fs.writeFileSync(
  path.join(__dirname, "data.js"),
  "window.DASHBOARD_DATA = " + JSON.stringify(out) + ";\n"
);

// --- Summary log ---
const active = employees.filter(e=>!e.terminated);
const terms = employees.filter(e=>e.terminated);
const ttmCutoff = new Date(asOf); ttmCutoff.setMonth(ttmCutoff.getMonth()-12);
const termsTTM = terms.filter(e=> e.termDate && new Date(e.termDate) >= ttmCutoff);
const ratedActive = active.filter(e=> typeof e.rating === "number");

console.log("Wrote", OUT);
console.log("As of:", asOf);
console.log("Total employees in file:", employees.length);
console.log("Active:", active.length);
console.log("Terminated total:", terms.length, " | TTM:", termsTTM.length);
console.log("Active with numeric rating:", ratedActive.length, "/", active.length);
console.log("Departments:", departments.length);
for (const d of departments) {
  const a = active.filter(e=>e.dept===d.name).length;
  const t = termsTTM.filter(e=>e.dept===d.name).length;
  console.log(`  ${d.name.padEnd(30)} active=${a}  termsTTM=${t}`);
}
