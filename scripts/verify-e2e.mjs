// End-to-end verification script for DailySale
// Runs against a live Next.js server on BASE_URL (default http://127.0.0.1:3099)

import assert from "node:assert/strict";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3099";

function createCookieJar() {
  const jar = new Map();
  return {
    capture(res) {
      const setCookies =
        typeof res.headers.getSetCookie === "function"
          ? res.headers.getSetCookie()
          : [];
      for (const raw of setCookies) {
        const pair = raw.split(";")[0];
        const eq = pair.indexOf("=");
        if (eq > 0) {
          const name = pair.slice(0, eq).trim();
          const val = pair.slice(eq + 1).trim();
          if (val === "") jar.delete(name);
          else jar.set(name, val);
        }
      }
    },
    header() {
      return Array.from(jar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    },
  };
}

async function req(path, { method = "GET", body, jar } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (jar && jar.header()) headers["Cookie"] = jar.header();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  if (jar) jar.capture(res);
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json")
    ? await res.json()
    : await res.text();
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  let passed = 0;
  function ok(label) {
    passed++;
    console.log(`PASS [${passed}]: ${label}`);
  }

  // 1. HTML routes respond cleanly (login=200, protected redirect=307 to /login)
  const loginPage = await req("/login");
  assert.equal(loginPage.status, 200);
  ok("/login renders HTTP 200");

  for (const route of ["/", "/charts", "/sheet", "/admin"]) {
    const r = await req(route);
    assert.ok(r.status === 307 || r.status === 302, `${route} expected redirect, got ${r.status}`);
    ok(`Unauthenticated ${route} redirects to /login`);
  }

  // 2. Unauthenticated API access returns 401
  for (const api of ["/api/sales/daily", "/api/charts", "/api/sheet", "/api/admin/users"]) {
    const r = await req(api);
    assert.equal(r.status, 401, `${api} expected 401, got ${r.status}`);
    ok(`Unauthenticated ${api} returns 401`);
  }

  // 3. Self-registering a second FC is blocked with 409
  const dupFcReg = await req("/api/auth/register", {
    method: "POST",
    body: {
      full_name: "Test FC Two",
      email: "fc2.self@gmail.com",
      password: "password123",
      position: "FC",
      branch_code: "5400",
    },
  });
  assert.equal(dupFcReg.status, 409, `Expected 409 for duplicate self-registered FC, got ${dupFcReg.status}`);
  ok("Self-registering a 2nd FC is rejected (409)");

  // 4. Admin login & creating a 2nd FC + banning/unbanning test user
  const adminJar = createCookieJar();
  const adminLogin = await req("/api/auth/login", {
    method: "POST",
    jar: adminJar,
    body: { email: "admin@gmail.com", password: "password123" },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, "admin");
  ok("Admin login succeeds");

  const adminAddFc = await req("/api/admin/users", {
    method: "POST",
    jar: adminJar,
    body: {
      full_name: "FC Admin Added",
      email: "fc2.admin@gmail.com",
      password: "password123",
      position: "FC",
      branch_code: "16344",
    },
  });
  assert.equal(adminAddFc.status, 201);
  assert.equal(adminAddFc.data.user.role, "fc");
  const secondFcId = adminAddFc.data.user.id;
  ok("Admin can add a 2nd FC (201)");

  // Ban 2nd FC -> login blocked with 403
  const banRes = await req(`/api/admin/users/${secondFcId}`, {
    method: "PATCH",
    jar: adminJar,
    body: { is_banned: true },
  });
  assert.equal(banRes.status, 200);
  const bannedLogin = await req("/api/auth/login", {
    method: "POST",
    body: { email: "fc2.admin@gmail.com", password: "password123" },
  });
  assert.equal(bannedLogin.status, 403);
  ok("Banned user login is rejected (403)");

  // Unban 2nd FC -> login succeeds
  const unbanRes = await req(`/api/admin/users/${secondFcId}`, {
    method: "PATCH",
    jar: adminJar,
    body: { is_banned: false },
  });
  assert.equal(unbanRes.status, 200);
  const fc2Login = await req("/api/auth/login", {
    method: "POST",
    body: { email: "fc2.admin@gmail.com", password: "password123" },
  });
  assert.equal(fc2Login.status, 200);
  ok("Unbanned user login succeeds (200)");

  // Delete test 2nd FC
  const delFc2 = await req(`/api/admin/users/${secondFcId}`, {
    method: "DELETE",
    jar: adminJar,
  });
  assert.equal(delFc2.status, 200);
  ok("Admin can delete user (200)");

  // 5. Normal user login (branch 5400) & RBAC checks
  const mgrJar = createCookieJar();
  const mgrLogin = await req("/api/auth/login", {
    method: "POST",
    jar: mgrJar,
    body: { email: "mgr.5400@gmail.com", password: "password123" },
  });
  assert.equal(mgrLogin.status, 200);
  assert.equal(mgrLogin.data.user.role, "user");
  ok("Normal user (5400 manager) login succeeds");

  const userSheet = await req("/api/sheet", { jar: mgrJar });
  assert.equal(userSheet.status, 403);
  ok("Normal user blocked from /api/sheet (403)");

  const userAdmin = await req("/api/admin/users", { jar: mgrJar });
  assert.equal(userAdmin.status, 403);
  ok("Normal user blocked from /api/admin/users (403)");

  const userCharts = await req("/api/charts?days=30", { jar: mgrJar });
  assert.equal(userCharts.status, 200);
  assert.equal(userCharts.data.effectiveDays, 7);
  ok("Normal user charts lookback capped at 7 days (1 week)");

  // Verify branch sorting ascending
  const branchCodes = userCharts.data.branches.map((b) => b.branch_code);
  assert.deepEqual(branchCodes, ["5400", "14613", "16344", "19051", "19266", "19998", "24209"]);
  ok("Branch columns sorted ascending (5400 < 14613 < 16344 < 19051 < 19266 < 19998 < 24209)");

  // 6. Test future/clean date submission: NULL preservation, duplicate block, night auto-SUM, update re-SUM
  const testDate = "2027-01-15";
  const nextDate = "2027-01-16";

  // Verify all 11 fixed rows exist and deleting a fixed row is rejected
  const dailyCheck = await req(`/api/sales/daily?date=${testDate}`, { jar: mgrJar });
  assert.equal(dailyCheck.status, 200);
  const fixedRows = dailyCheck.data.rows.filter((r) => r.is_fixed);
  assert.equal(fixedRows.length, 11);
  ok("Exactly 11 fixed non-deletable rows present");

  const delFixed = await req(`/api/rows/fixed_sales?date=${testDate}`, {
    method: "DELETE",
    jar: mgrJar,
  });
  assert.equal(delFixed.status, 400);
  ok("Deleting fixed row is rejected (400)");

  // Submit morning shift (explicit 0 for fixed_card, NULL for fixed_customers)
  const submitMorning = await req("/api/sales/submit", {
    method: "POST",
    jar: mgrJar,
    body: {
      sale_date: testDate,
      branch_code: "5400",
      shift: "morning",
      entries: [
        { row_id: "fixed_sales", val1: 1000, val2: null },
        { row_id: "fixed_card", val1: 0, val2: null },
        { row_id: "fixed_customers", val1: null, val2: null },
        { row_id: "fixed_all_cafe", val1: 10, val2: 450 },
      ],
    },
  });
  assert.equal(submitMorning.status, 201);
  ok("Submit morning shift succeeds (201)");

  // Duplicate morning submit blocked (409)
  const dupMorning = await req("/api/sales/submit", {
    method: "POST",
    jar: mgrJar,
    body: {
      sale_date: testDate,
      branch_code: "5400",
      shift: "morning",
      entries: [{ row_id: "fixed_sales", val1: 9999, val2: null }],
    },
  });
  assert.equal(dupMorning.status, 409);
  ok("Duplicate shift submit blocked (409)");

  // Verify NULL stays null and explicit 0 stays 0
  const afterMorning = await req(`/api/sales/daily?date=${testDate}`, { jar: mgrJar });
  const getVal = (payload, branch, shift, rowId) =>
    payload.entries.find(
      (e) => e.branch_code === branch && e.shift === shift && e.row_id === rowId
    );
  assert.equal(getVal(afterMorning.data, "5400", "morning", "fixed_card")?.val1, 0);
  assert.equal(getVal(afterMorning.data, "5400", "morning", "fixed_customers")?.val1, null);
  ok("NULL preserved distinct from explicit 0");

  // Submit afternoon and night
  const submitAfternoon = await req("/api/sales/submit", {
    method: "POST",
    jar: mgrJar,
    body: {
      sale_date: testDate,
      branch_code: "5400",
      shift: "afternoon",
      entries: [
        { row_id: "fixed_sales", val1: 2500, val2: null },
        { row_id: "fixed_all_cafe", val1: 15, val2: 675 },
      ],
    },
  });
  assert.equal(submitAfternoon.status, 201);

  const submitNight = await req("/api/sales/submit", {
    method: "POST",
    jar: mgrJar,
    body: {
      sale_date: testDate,
      branch_code: "5400",
      shift: "night",
      entries: [
        { row_id: "fixed_sales", val1: 500, val2: null },
        { row_id: "fixed_all_cafe", val1: 5, val2: 225 },
      ],
    },
  });
  assert.equal(submitNight.status, 201);
  assert.ok(submitNight.data.totalSubmission, "Total submission should be auto-created on night submit");
  ok("Night shift triggers auto-SUM total submission");

  const afterNight = await req(`/api/sales/daily?date=${testDate}`, { jar: mgrJar });
  assert.equal(getVal(afterNight.data, "5400", "total", "fixed_sales")?.val1, 4000);
  assert.equal(getVal(afterNight.data, "5400", "total", "fixed_all_cafe")?.val1, 30);
  assert.equal(getVal(afterNight.data, "5400", "total", "fixed_all_cafe")?.val2, 1350);
  ok("Auto-SUM exact match: sales=4000, AllCafe=30/1350");

  // Update morning shift and verify total recalculates
  const patchMorning = await req("/api/sales/update", {
    method: "PATCH",
    jar: mgrJar,
    body: {
      sale_date: testDate,
      branch_code: "5400",
      shift: "morning",
      entries: [
        { row_id: "fixed_sales", val1: 1500, val2: null },
        { row_id: "fixed_all_cafe", val1: 12, val2: 540 },
      ],
    },
  });
  assert.equal(patchMorning.status, 200);
  const afterUpdate = await req(`/api/sales/daily?date=${testDate}`, { jar: mgrJar });
  assert.equal(getVal(afterUpdate.data, "5400", "total", "fixed_sales")?.val1, 4500);
  assert.equal(getVal(afterUpdate.data, "5400", "total", "fixed_all_cafe")?.val1, 32);
  assert.equal(getVal(afterUpdate.data, "5400", "total", "fixed_all_cafe")?.val2, 1440);
  ok("Updating morning shift automatically recalculates total (sales=4500)");

  // 7. Custom row carry-over, cross-branch isolation, and non-destructive delete
  const addRowRes = await req("/api/rows", {
    method: "POST",
    jar: mgrJar,
    body: {
      name: "ชุดทดสอบพิเศษ",
      sale_date: testDate,
      carry_over: true,
    },
  });
  assert.equal(addRowRes.status, 201);
  const customRowId = addRowRes.data.row.id;
  assert.equal(addRowRes.data.row.unit1, "ชุด");
  ok("User adds custom row with carry_over=true (unit=ชุด)");

  // Branch 14613 user sees the custom row on testDate and nextDate with isolated values
  const staffJar = createCookieJar();
  const staffLogin = await req("/api/auth/login", {
    method: "POST",
    jar: staffJar,
    body: { email: "staff.14613@gmail.com", password: "password123" },
  });
  assert.equal(staffLogin.status, 200);

  const staffDaily = await req(`/api/sales/daily?date=${testDate}`, { jar: staffJar });
  assert.ok(
    staffDaily.data.rows.some((r) => r.id === customRowId),
    "Branch 14613 should see branch 5400's custom row"
  );
  // Submit branch 14613 isolated value
  const staffSubmit = await req("/api/sales/submit", {
    method: "POST",
    jar: staffJar,
    body: {
      sale_date: testDate,
      branch_code: "14613",
      shift: "morning",
      entries: [{ row_id: customRowId, val1: 7, val2: null }],
    },
  });
  assert.equal(staffSubmit.status, 201);
  const mgrCheckIsolation = await req(`/api/sales/daily?date=${testDate}`, { jar: mgrJar });
  assert.equal(getVal(mgrCheckIsolation.data, "14613", "morning", customRowId), undefined);
  ok("Custom row visible across branches with isolated branch data");

  // Delete custom row on nextDate -> nextDate hides it, testDate STILL has it!
  const nextBefore = await req(`/api/sales/daily?date=${nextDate}`, { jar: mgrJar });
  assert.ok(nextBefore.data.rows.some((r) => r.id === customRowId));

  const delNext = await req(`/api/rows/${customRowId}?date=${nextDate}`, {
    method: "DELETE",
    jar: mgrJar,
  });
  assert.equal(delNext.status, 200);

  const nextAfter = await req(`/api/sales/daily?date=${nextDate}`, { jar: mgrJar });
  assert.ok(!nextAfter.data.rows.some((r) => r.id === customRowId));

  const prevAfter = await req(`/api/sales/daily?date=${testDate}`, { jar: mgrJar });
  assert.ok(prevAfter.data.rows.some((r) => r.id === customRowId));
  ok("Deleting custom row on day D+1 hides it on D+1 while day D retains it");

  // 8. FC login & privileges
  const fcJar = createCookieJar();
  const fcLogin = await req("/api/auth/login", {
    method: "POST",
    jar: fcJar,
    body: { email: "fc.somchai@gmail.com", password: "password123" },
  });
  assert.equal(fcLogin.status, 200);
  const fcCharts = await req("/api/charts?days=30", { jar: fcJar });
  assert.equal(fcCharts.status, 200);
  assert.equal(fcCharts.data.effectiveDays, 30);
  const fcSheet = await req("/api/sheet", { jar: fcJar });
  assert.equal(fcSheet.status, 200);
  assert.equal(fcSheet.data.branches.length, 7);
  ok("FC can view 30-day charts and Google Sheet (200)");

  // 9. Authenticated HTML page checks
  for (const [label, route, jar] of [
    ["Admin /", "/", adminJar],
    ["Admin /charts", "/charts", adminJar],
    ["Admin /sheet", "/sheet", adminJar],
    ["Admin /admin", "/admin", adminJar],
    ["FC /sheet", "/sheet", fcJar],
  ]) {
    const r = await req(route, { jar });
    assert.equal(r.status, 200, `${label} expected 200, got ${r.status}`);
    ok(`${label} renders HTTP 200`);
  }

  console.log(`\nALL ${passed} E2E CHECKS PASSED!`);
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
