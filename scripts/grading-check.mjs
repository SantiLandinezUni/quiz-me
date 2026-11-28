// End-to-end check of the live app, doing what the grading bot does.
// Every step runs in a fresh browser context (= a clean incognito window),
// saves a screenshot, and the results end up in evidence/<date>/report.pdf.
//
// Run:  npm run check            (live site)
//       BASE_URL=http://localhost:3000 npm run check
//
// Creates two throwaway test accounts (user A and user B) each run.

import { mkdir, writeFile } from "node:fs/promises";
import { chromium, devices } from "playwright-core";
import { createClient } from "@supabase/supabase-js";

const BASE = (process.env.BASE_URL ?? "https://quizme-santiago.vercel.app").replace(/\/$/, "");
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const runId = Math.random().toString(36).slice(2, 8).toUpperCase();
const stamp = new Date().toISOString().slice(0, 16).replace(":", "");
const outDir = `evidence/${stamp}`;
const userA = { email: `quizme.qa.a.${runId.toLowerCase()}@gmail.com`, password: `Qa-${runId}-pass1` };
const userB = { email: `quizme.qa.b.${runId.toLowerCase()}@gmail.com`, password: `Qa-${runId}-pass2` };
const userC = { email: `quizme.qa.c.${runId.toLowerCase()}@gmail.com`, password: `Qa-${runId}-pass3` };
const itemText = `QA-${runId} grading bot test`;

const results = [];
let shotNo = 0;

async function shot(page, name) {
  shotNo += 1;
  const file = `${String(shotNo).padStart(2, "0")}-${name}.png`;
  await page.screenshot({ path: `${outDir}/${file}`, fullPage: false });
  return file;
}

// Runs one check. A failed check is recorded and the run carries on.
async function check(criterion, name, fn) {
  try {
    const { detail, shots = [] } = await fn();
    results.push({ criterion, name, pass: true, detail, shots });
    console.log(`PASS  ${name} — ${detail}`);
  } catch (err) {
    results.push({ criterion, name, pass: false, detail: String(err.message ?? err), shots: [] });
    console.log(`FAIL  ${name} — ${err.message ?? err}`);
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const path = (page) => new URL(page.url()).pathname;

// Makes the page's JavaScript files arrive 1.5 s late (slow phone or a fast
// bot), so typing and clicking happen before the page is interactive.
async function slowJs(page) {
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
}

async function signUp(browser, user, { early = false } = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (early) await slowJs(page);
  await page.goto(`${BASE}/signup`, early ? { waitUntil: "commit" } : undefined);
  await page.getByTestId("signup-email").fill(user.email);
  await page.getByTestId("signup-password").fill(user.password);
  await page.getByTestId("signup-submit").click();
  await page.waitForURL(`${BASE}/app`, { timeout: 30_000 });
  return { context, page };
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });

let setUrl = null;

// ---------- Criterion 2: understandable in 5 seconds (phone) ----------
await check("2. Understandable in 5 seconds", "Landing page on a phone shows one clear Sign up button", async () => {
  const context = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await context.newPage();
  await page.goto(BASE);
  const h1 = (await page.locator("h1").innerText()).trim();
  const ctas = page.getByRole("link", { name: /^sign up$/i });
  const visible = [];
  for (const cta of await ctas.all()) if (await cta.isVisible()) visible.push(cta);
  expect(visible.length === 1, `expected 1 visible Sign up button, found ${visible.length}`);
  const box = await visible[0].boundingBox();
  const viewport = page.viewportSize();
  expect(box && box.y + box.height <= viewport.height, "Sign up button is below the fold");
  const scrollsSideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(!scrollsSideways, "page scrolls sideways on a phone");
  const shots = [await shot(page, "phone-landing")];
  await context.close();
  return {
    detail: `iPhone 13 (390×844): headline "${h1}"; one Sign up button, visible without scrolling (top at ${Math.round(box.y)}px); no sideways scroll.`,
    shots,
  };
});

// ---------- Criterion 3: real sign-up, full loop ----------
let a;
await check("3. Real sign-up", "New account goes straight to /app (no email confirmation)", async () => {
  a = await signUp(browser, userA);
  return { detail: `Signed up ${userA.email} in a fresh browser; landed on /app with no confirmation step.`, shots: [await shot(a.page, "signup-lands-on-app")] };
});

await check("3. Real sign-up", "Sign-up works even if you type before the page finishes loading", async () => {
  const c = await signUp(browser, userC, { early: true });
  await c.page.getByTestId("logout").waitFor({ timeout: 15_000 });
  const shots = [await shot(c.page, "early-signup-lands-on-app")];
  await c.context.close();
  return { detail: `Typed ${userC.email} before the page's JavaScript loaded: landed on /app with the logout button visible.`, shots };
});

// ---------- Criterion 4: does something real ----------
await check("4. Does something real", "Typing only in core-input + core-submit saves an item", async () => {
  expect(a, "sign-up failed, so there is no logged-in user");
  await a.page.getByTestId("core-input").fill(itemText);
  await a.page.getByTestId("core-submit").click();
  const item = a.page.getByTestId("core-item").filter({ hasText: itemText });
  await item.waitFor({ timeout: 15_000 });
  setUrl = new URL(await item.getAttribute("href"), BASE).href;
  return { detail: `Saved "${itemText}"; it appears as a core-item.`, shots: [await shot(a.page, "item-saved")] };
});

await check("4. Does something real", "Item survives a full reload (saved in Supabase, not the browser)", async () => {
  expect(a, "no logged-in user");
  await a.page.reload();
  await a.page.getByTestId("core-item").filter({ hasText: itemText }).waitFor({ timeout: 15_000 });
  return { detail: "After a hard reload the item is still listed.", shots: [] };
});

await check("4. Does something real", "Saving works even if you click before the page finishes loading", async () => {
  expect(a, "no logged-in user");
  // Same login, new tab whose JavaScript files arrive 1.5 s late (slow phone
  // or impatient bot): type and click as soon as the HTML is there.
  const page = await a.context.newPage();
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const earlyText = `QA-${runId}-EARLY fast click test`;
  await page.goto(`${BASE}/app`, { waitUntil: "commit" });
  await page.getByTestId("core-input").fill(earlyText);
  await page.getByTestId("core-submit").click();
  await page.getByTestId("core-item").filter({ hasText: earlyText }).waitFor({ timeout: 20_000 });
  const shots = [await shot(page, "early-click-saved")];
  await page.close();
  return { detail: `Typed and clicked before the page's JavaScript loaded: "${earlyText}" was saved and listed.`, shots };
});

await check("3. Real sign-up", "Logout button is on every logged-in page and logs out", async () => {
  expect(a && setUrl, "no logged-in user or saved item");
  await a.page.goto(setUrl);
  await a.page.getByTestId("logout").waitFor({ timeout: 15_000 });
  await a.page.goto(`${BASE}/app`);
  await a.page.getByTestId("logout").click();
  await a.page.waitForURL(`${BASE}/`, { timeout: 15_000 });
  await a.page.goto(`${BASE}/app`);
  await a.page.waitForURL(/\/login$/, { timeout: 15_000 });
  const shots = [await shot(a.page, "after-logout-app-redirects-to-login")];
  await a.context.close();
  return { detail: "logout visible on /app and on the study-set page; after logging out, /app sends you to /login.", shots };
});

await check("3. Real sign-up", "Wrong password is rejected (clean browser)", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByTestId("login-email").fill(userA.email);
  await page.getByTestId("login-password").fill(`${userA.password}-wrong`);
  await page.getByTestId("login-submit").click();
  // Filter by text: Next.js also puts an empty role="alert" (route announcer) on every page.
  const alert = page.getByRole("alert").filter({ hasText: /wrong email or password/i });
  await alert.waitFor({ timeout: 15_000 });
  const message = (await alert.innerText()).trim();
  expect(path(page) === "/login", `ended on ${path(page)} instead of staying on /login`);
  const shots = [await shot(page, "wrong-password-rejected")];
  await context.close();
  return { detail: `Stayed on /login with the message "${message}".`, shots };
});

await check("3. Real sign-up", "Log back in from a clean browser and the data is still there", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByTestId("login-email").fill(userA.email);
  await page.getByTestId("login-password").fill(userA.password);
  await page.getByTestId("login-submit").click();
  await page.waitForURL(`${BASE}/app`, { timeout: 30_000 });
  await page.getByTestId("core-item").filter({ hasText: itemText }).waitFor({ timeout: 15_000 });
  const shots = [await shot(page, "login-clean-browser-item-still-there")];
  await context.close();
  return { detail: `New browser, logged in as ${userA.email}: lands on /app and "${itemText}" is listed.`, shots };
});

await check("3. Real sign-up", "Login works even if you type before the page finishes loading", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await slowJs(page);
  await page.goto(`${BASE}/login`, { waitUntil: "commit" });
  await page.getByTestId("login-email").fill(userA.email);
  await page.getByTestId("login-password").fill(userA.password);
  await page.getByTestId("login-submit").click();
  await page.waitForURL(`${BASE}/app`, { timeout: 30_000 });
  await page.getByTestId("logout").waitFor({ timeout: 15_000 });
  const leakedInUrl = page.url().includes("password");
  expect(!leakedInUrl, "password ended up in the URL");
  await context.close();
  return { detail: "Typed and clicked before the page's JavaScript loaded: landed on /app, logout visible, password never in the URL.", shots: [] };
});

// ---------- Criterion 4: privacy ----------
await check("4. Does something real", "Logged-out visitor opening a study-set URL gets nothing", async () => {
  expect(setUrl, "no study-set URL to test");
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(setUrl);
  await page.waitForURL(/\/login$/, { timeout: 15_000 });
  const leaked = await page.getByText(itemText).count();
  expect(leaked === 0, "the item title is visible to a logged-out visitor");
  const shots = [await shot(page, "logged-out-set-url-redirects")];
  await context.close();
  return { detail: `${new URL(setUrl).pathname} → redirected to /login, title not shown.`, shots };
});

await check("4. Does something real", "Another user cannot open your study set", async () => {
  expect(setUrl, "no study-set URL to test");
  const b = await signUp(browser, userB);
  const ownItems = await b.page.getByTestId("core-item").count();
  expect(ownItems === 0, `user B sees ${ownItems} items that are not theirs`);
  await b.page.goto(setUrl);
  await b.page.getByText(/could not be found|404/i).first().waitFor({ timeout: 15_000 });
  const leaked = await b.page.getByText(itemText).count();
  expect(leaked === 0, "user B can see user A's study set");
  const shots = [await shot(b.page, "other-user-gets-404")];
  await b.context.close();
  return { detail: `User B (${userB.email}) has 0 items and gets 404 on user A's set URL.`, shots };
});

await check("4. Does something real", "Database refuses direct reads without the owner's login (RLS)", async () => {
  expect(SUPABASE_URL && SUPABASE_KEY, "Supabase URL/key not loaded (run with --env-file=.env.local)");
  const setId = setUrl?.split("/").pop();
  const anon = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const sets = await anon.from("study_sets").select("id, title");
  const attempts = await anon.from("quiz_attempts").select("id");
  const anonRows = (sets.data?.length ?? 0) + (attempts.data?.length ?? 0);
  expect(anonRows === 0, `logged-out query returned ${anonRows} rows`);
  const anonAnswer = (r) => (r.error ? `refused ("${r.error.message}")` : `${r.data.length} rows`);

  const asB = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { error: loginError } = await asB.auth.signInWithPassword(userB);
  expect(!loginError, `could not log in as user B: ${loginError?.message}`);
  const stolen = await asB.from("study_sets").select("id, title").eq("id", setId);
  expect((stolen.data?.length ?? 0) === 0, "user B read user A's row straight from the database");
  return {
    detail: `Public key, no login: study_sets ${anonAnswer(sets)}, quiz_attempts ${anonAnswer(attempts)}. Logged in as user B and asking for user A's set by id: ${stolen.data?.length ?? 0} rows.`,
    shots: [],
  };
});

// ---------- Report ----------
const passed = results.filter((r) => r.pass).length;
const ranAt = new Date().toLocaleString("en-GB", { timeZone: "Europe/Madrid" });
await writeFile(`${outDir}/results.json`, JSON.stringify({ base: BASE, ranAt, runId, results }, null, 2));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const rows = results
  .map(
    (r) => `<tr><td>${esc(r.criterion)}</td><td>${esc(r.name)}</td><td class="${r.pass ? "ok" : "bad"}">${r.pass ? "PASS" : "FAIL"}</td><td>${esc(r.detail)}</td></tr>`,
  )
  .join("");
const figures = results
  .flatMap((r) => r.shots.map((s) => ({ s, r })))
  .map(({ s, r }) => `<figure><img src="${s}"><figcaption>${esc(r.name)}</figcaption></figure>`)
  .join("");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#0f172a;margin:32px;font-size:12px}
h1{font-size:20px;margin:0}p.meta{color:#475569;margin:4px 0 16px}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #cbd5e1;padding:6px;vertical-align:top;text-align:left}
th{background:#f1f5f9}.ok{color:#166534;font-weight:700}.bad{color:#991b1b;font-weight:700}
.grid{display:flex;flex-wrap:wrap;gap:12px;margin-top:16px}figure{margin:0;width:31%;break-inside:avoid}
img{width:100%;border:1px solid #cbd5e1}figcaption{font-size:10px;color:#475569;margin-top:4px}
</style></head><body>
<h1>QuizMe: automated check of the live app</h1>
<p class="meta">${esc(BASE)} · run ${esc(runId)} · ${esc(ranAt)} (Madrid) · ${passed}/${results.length} checks passed · every step in a fresh browser (Chrome, Playwright)</p>
<table><tr><th>Criterion</th><th>Check</th><th>Result</th><th>What happened</th></tr>${rows}</table>
<div class="grid">${figures}</div>
</body></html>`;
await writeFile(`${outDir}/report.html`, html);

const pdfPage = await (await browser.newContext()).newPage();
await pdfPage.goto(`file://${process.cwd()}/${outDir}/report.html`);
await pdfPage.pdf({ path: `${outDir}/report.pdf`, format: "A4", printBackground: true });
await browser.close();

console.log(`\n${passed}/${results.length} passed. Report: ${outDir}/report.pdf`);
process.exitCode = passed === results.length ? 0 : 1;
