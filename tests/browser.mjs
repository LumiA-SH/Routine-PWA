import { preview } from "vite";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4193, strictPort: true },
  base: "/Routine-PWA/",
});
let browser;
try {
  const url = "http://127.0.0.1:4193/Routine-PWA/";
  browser = process.env.ROUTINE_WEBKIT
    ? await webkit.launch()
    : await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  p.setDefaultTimeout(4000);
  p.on("pageerror", (e) => console.error(e.message));
  const external = [];
  p.on("request", (r) => {
    if (r.url().startsWith("https:") || r.url().includes("/api/"))
      external.push(r.url());
  });
  await p.addInitScript(() => {
    let clip = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (t) => {
          clip = t;
        },
        readText: async () => clip,
      },
    });
  });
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
    await button("대화");
    await p.getByLabel("메시지", { exact: true }).fill("오늘 걷기 했어");
    await button("보내기");
    await p.getByText("ChatGPT 웹 열기 ↗").waitFor();
    assert.match(
      await p.locator("details textarea").inputValue(),
      /오늘 걷기 했어/,
    );
    await button("RoutineAI 단축어 실행");
    assert.equal(
      await p.locator('a[href^="shortcuts:"]').getAttribute("href"),
      "shortcuts://run-shortcut?name=RoutineAI",
    );
    assert.equal(
      await p.evaluate(() => navigator.clipboard.readText()),
      await p.locator("details textarea").inputValue(),
    );
    await button("답변 가져오기");
    assert.equal(await p.getByLabel("받은 답변").inputValue(), "");
    await p.reload();
    await button("답변 이어서 입력");
    await p.evaluate(
      (t) => navigator.clipboard.writeText(t),
      "[[expression:default]]\n[[routine:r0:1]]\n잘했어!",
    );
    await button("답변 가져오기");
    await button("답변 저장");
    await p.getByText("잘했어!", { exact: true }).waitFor();
    await button("걷기 · 1회 확인");
    await button("기억");
    await button("AI 갱신");
    await p.getByLabel("받은 답변").fill(
      JSON.stringify({
        items: [{ text: "산책을 좋아한다", type: "기억", folder: "일상" }],
        merges: [],
      }),
    );
    await button("결과 적용");
    await p.getByText("산책을 좋아한다").first().waitFor();
    assert.deepEqual(external, []);
    await button("루틴");

    await button("다크 모드");
    await p.waitForFunction(() => navigator.serviceWorker.controller);
    await p.context().setOffline(true);
    await p.reload();
    await button("루틴");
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
  await server.close();
}
