import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const server = spawn(process.execPath, ["termux/server.cjs"], {
  env: {
    ...process.env,
    USERPROFILE: process.env.TEMP,
    HOME: process.env.TEMP,
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    server.on("exit", () => reject(Error("server exited")));
    server.stdout.on("data", (b) => {
      const u = String(b).match(/http:\/\/127.0.0.1:4173\/#\w+/);
      if (u) resolve(u[0]);
    });
  });
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(4000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.goto(url);
  const button = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  try {
    await button("캐릭터 만들기");
    await p.getByLabel("이름", { exact: true }).fill("윤");
    await p.getByLabel("성격과 말투").fill("다정하게");
    await button("저장하고 대화하기");
    await button("루틴");
    await button("새 루틴");
    await p.getByLabel("루틴 이름").fill("걷기");
    await button("루틴 저장");
    await button("1회 기록");
    await button("다크 모드");
    await p.waitForFunction(() => navigator.serviceWorker.controller);
    await p.context().setOffline(true);
    await p.reload(); await button("루틴");
    await p.getByText("걷기", { exact: true }).first().waitFor();
    await p.setViewportSize({ width: 320, height: 660 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log("offline OK", await p.locator("body").innerText());
  } catch (e) {
    console.log(await p.locator("body").innerText());
    throw e;
  }
} finally {
  await browser?.close();
  server.kill();
}

