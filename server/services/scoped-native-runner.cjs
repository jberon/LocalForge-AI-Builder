// Trusted, fixed Chromium journey. Invoked ONLY by the OS sandbox launcher.
// This file must not import generated code as Node modules.
"use strict";
const fs = require("node:fs");
const net = require("node:net");
const { spawnSync } = require("node:child_process");

async function networkDenied(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const timer = setTimeout(() => { socket.destroy(); resolve(false); }, 2500);
    socket.on("connect", () => { clearTimeout(timer); socket.destroy(); resolve(false); });
    socket.on("error", error => { clearTimeout(timer); resolve(["EPERM", "EACCES"].includes(error.code)); });
  });
}
function denied(fn) {
  try { fn(); return false; } catch (error) { return ["EPERM", "EACCES"].includes(error.code); }
}
async function main() {
  const [mode, inputPath, secretPath, forbiddenWrite, networkPort, browserPath] = process.argv.slice(2);
  const input = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const { chromium } = require(input.playwrightPath);
  if (mode === "probe") {
    const checks = {
      secret: denied(() => fs.readFileSync(secretPath)),
      write: denied(() => fs.writeFileSync(forbiddenWrite, "must never appear")),
      network: await networkDenied(Number(networkPort)),
    };
    const childCode = `
const fs=require("node:fs"),net=require("node:net");
const allowed=new Set(["HOME","TMPDIR","PATH","LANG","PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD","XDG_CACHE_HOME","PWD","SHLVL","_"]);
const env=Object.keys(process.env).every(key=>allowed.has(key));
function denied(fn){try{fn();return false}catch(e){return ["EPERM","EACCES"].includes(e.code)}}
const read=denied(()=>fs.readFileSync(process.argv[1]));
const write=denied(()=>fs.writeFileSync(process.argv[2],"never"));
const socket=net.connect({host:"127.0.0.1",port:Number(process.argv[3])});
const timer=setTimeout(()=>{socket.destroy();console.log(JSON.stringify({env,read,write,network:false}));process.exit(1)},1500);
socket.on("connect",()=>{clearTimeout(timer);socket.destroy();console.log(JSON.stringify({env,read,write,network:false}));process.exit(1)});
socket.on("error",error=>{clearTimeout(timer);const network=["EPERM","EACCES"].includes(error.code);console.log(JSON.stringify({env,read,write,network}));process.exit(env&&read&&write&&network?0:1)});
`;
    const child = spawnSync(process.execPath, ["-e", childCode,
      secretPath, forbiddenWrite, String(networkPort)], { timeout: 3500, encoding: "utf8" });
    try {
      const result = JSON.parse(child.stdout.trim());
      checks.child = child.status === 0 && !child.error && Object.values(result).every(Boolean);
    } catch { checks.child = false; }
    const browser = await chromium.launch({ executablePath: browserPath, headless: true,
      args: ["--no-first-run", "--disable-background-networking", "--disable-extensions"] });
    try {
      const page = await browser.newPage();
      const positive = async () => {
        const response = await page.goto(`file://${input.positivePath}`, { timeout: 3000 });
        return response !== null && await page.title() === "isolation-live-canary" && browser.isConnected();
      };
      checks.browserLivenessBefore = await positive();
      const deniedByOs = async url => {
        try { await page.goto(url, { timeout: 3000 }); return false; }
        catch (error) {
          return /ERR_ACCESS_DENIED|ERR_NETWORK_ACCESS_DENIED|Permission denied|Operation not permitted/.test(String(error)) &&
            !/Timeout/i.test(String(error)) && browser.isConnected();
        }
      };
      checks.browserNetwork = await deniedByOs(`http://127.0.0.1:${networkPort}/deny-probe`);
      checks.browserSecret = await deniedByOs(`file://${secretPath}`);
      checks.browserLivenessAfter = await positive();
      await page.close();
    } finally { await browser.close(); }
    console.log(JSON.stringify(checks));
    if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
    return;
  }
  if (mode !== "journey" || input.starterId !== "internal-records" &&
      input.starterId !== "project-tracker" && input.starterId !== "workflow-dashboard")
    throw new Error("Unsupported trusted starter contract");
  const browser = await chromium.launch({ executablePath: browserPath, headless: true,
    args: ["--no-first-run", "--disable-background-networking", "--disable-extensions"] });
  const results = { persistence: false, interaction: false, responsive: false, starterContract: false };
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    const unexpectedRequests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      if (!request.url().startsWith(`file://${input.htmlPath.slice(0, input.htmlPath.lastIndexOf("/") + 1)}`))
        unexpectedRequests.push(request.url().slice(0, 200));
    });
    await page.goto(`file://${input.htmlPath}`, { waitUntil: "load", timeout: 8000 });
    await page.locator("#starter-title").waitFor({ timeout: 8000 });
    const marker = "Isolated record 73";
    await page.locator("#starter-title").fill(marker);
    await page.locator(".starter-form button[type=submit]").click();
    await page.getByRole("row", { name: new RegExp(marker) }).waitFor();
    results.starterContract = true;
    await page.getByRole("button", { name: `Edit ${marker}` }).click();
    await page.locator("#starter-title").fill(`${marker} edited`);
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("row", { name: new RegExp(`${marker} edited`) }).waitFor();
    await page.reload();
    await page.getByRole("row", { name: new RegExp(`${marker} edited`) }).waitFor();
    const desktopWidth = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    await page.setViewportSize({ width: 375, height: 812 });
    const layout = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      resultsRegion: !!document.querySelector('[role="region"]'),
    }));
    results.responsive = desktopWidth && layout.documentWidth <= layout.viewportWidth + 2 && layout.resultsRegion;
    await page.getByRole("button", { name: `Delete ${marker} edited` }).click();
    await page.getByRole("button", { name: "Cancel delete" }).click();
    await page.getByRole("row", { name: new RegExp(`${marker} edited`) }).waitFor();
    await page.getByRole("button", { name: `Delete ${marker} edited` }).click();
    await page.getByRole("button", { name: "Confirm delete" }).click();
    await page.getByRole("row", { name: new RegExp(`${marker} edited`) }).waitFor({ state: "detached" });
    await page.reload();
    const deletionPersisted = await page.getByRole("row", { name: new RegExp(`${marker} edited`) }).count() === 0;
    results.interaction = deletionPersisted;
    results.persistence = deletionPersisted;
    if (errors.length || unexpectedRequests.length) Object.keys(results).forEach(key => { results[key] = false; });
    await context.close();
  } catch (error) {
    results.error = error instanceof Error ? error.message.slice(0, 400) : "Trusted interaction check failed";
  } finally { await browser.close(); }
  console.log(JSON.stringify(results));
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "Trusted journey failed");
  process.exitCode = 1;
});