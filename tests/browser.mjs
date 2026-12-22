import { preview } from "vite";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const server = await preview({
  build: { outDir: process.env.ROUTINE_DIST || "dist" },
  preview: { host: "127.0.0.1", port: 4193, strictPort: true },
  base: "/Routine-PWA/",
});
let browser;
try {
  const url = "http://127.0.0.1:4193/Routine-PWA/";
  browser = process.env.ROUTINE_WEBKIT
    ? await webkit.launch()
    : await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  const context = await browser.newContext({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const p = await context.newPage();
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
    await button("캐릭터");
    for (const width of [402, 375, 320]) {
      await p.setViewportSize({ width, height: 675 });
      const [a, b] = await Promise.all(
        ["캐릭터 만들기", "세계관 · 내 배역"].map((name) =>
          p.getByRole("button", { name, exact: true }).boundingBox(),
        ),
      );
      assert.equal(a.height, b.height);
      assert.ok(a.height >= 44 && b.x + b.width <= width);
      if (width >= 375) assert.equal(a.y, b.y);
      else assert.ok(a.y === b.y || b.y >= a.y + a.height);
      const nav = await p.locator("nav").boundingBox();
      assert.ok(nav.y + nav.height <= 675 && nav.y > b.y + b.height);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await button("대화");
    await button("캐릭터 만들기");
    await p.getByLabel("이름", { exact: true }).fill("윤");
    await p.getByLabel("성격과 말투").fill("다정하게");
    await button("저장하고 대화하기");
    await button("루틴");
    await button("새 루틴");
    await p.getByLabel("루틴 이름").fill("걷기");
    await button("루틴 저장");
    await button("대화");
    await p.getByLabel("메시지", { exact: true }).focus();
    for (const height of [675, 355, 844]) {
      await p.setViewportSize({ width: 402, height });
      await p.waitForFunction(() =>
        Math.abs(document.querySelector(".app").clientHeight - visualViewport.height) < 1,
      );
      await p.evaluate(() => window.scrollBy(0, 120));
      assert.equal(await p.evaluate(() => window.scrollY), 0);
      const box = await p.locator(".compose").boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= height);
    }
    await p.getByLabel("메시지", { exact: true }).fill("오늘 걷기 했어");
    await button("보내기");
    await p.getByRole("button", { name: "RoutineAI 단축어 실행" }).waitFor();
    assert.ok(await p.getByLabel("받은 답변").isHidden());
    assert.match(
      await p.getByLabel("보낼 내용", { exact: true }).inputValue(),
      /오늘 걷기 했어/,
    );
    await button("RoutineAI 단축어 실행");
    const launch = async () =>
      new URL(
        await p.locator('a[href^="shortcuts:"]').getAttribute("href"),
      ).searchParams.get("text");
    const old = await launch();
    assert.match(old, /^[a-f0-9-]{36}$/);
    assert.equal(
      await p.evaluate(() => navigator.clipboard.readText()),
      await p.getByLabel("보낼 내용", { exact: true }).inputValue(),
    );
    await p.getByText("자동 저장이 안 됐나요? · 수동 입력").click();
    await button("답변 가져오기");
    assert.equal(await p.getByLabel("받은 답변").inputValue(), "");
    await p.reload();
    await button("답변 이어서 입력");
    await p.evaluate(
      (t) => navigator.clipboard.writeText(t),
      "[[expression:default]]\n[[routine:r0:1]]\n잘했어!",
    );
    await p.getByText("자동 저장이 안 됐나요? · 수동 입력").click();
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
    await button("대화");
    await p.getByLabel("메시지", { exact: true }).fill("다녀왔어");
    await button("보내기");
    await button("RoutineAI 단축어 실행");
    const token = await launch();
    const answer = "반가워! #한글 + & ? 90%\n두 번째 줄";
    const fragment = (id) =>
      "#ai=" +
      id +
      ":" +
      encodeURIComponent(
        "[[expression:default]]\n[[routine:none]]\n" + answer,
      ) +
      ":end";
    const back = await p.context().newPage();
    const urls = [];
    back.on("request", (r) => urls.push(r.url()));
    await back.goto(url + fragment(old));
    await back
      .getByRole("status")
      .filter({ hasText: /이미 처리했거나/ })
      .first()
      .waitFor({ timeout: 5000 });
    await back.goto(url + fragment(token));
    await back
      .getByText(/반가워!/)
      .first()
      .waitFor({ timeout: 5000 });
    assert.equal(back.url(), url);
    assert(
      !urls.some(
        (x) => x.includes("ai=") || x.includes(encodeURIComponent("반가워")),
      ),
    );
    await back.goto(url + fragment(token));
    await back
      .getByRole("status")
      .filter({ hasText: /이미 처리했거나/ })
      .first()
      .waitFor({ timeout: 5000 });
    await back.close();
    await p.bringToFront();
    await p
      .getByText(/반가워!/)
      .first()
      .waitFor();
    await button("나눈 이야기");
    assert.equal(
      await p.locator("article").filter({ hasText: "반가워!" }).count(),
      1,
    );
    await button("닫기");
    await p.getByLabel("메시지", { exact: true }).fill("마지막");
    await button("보내기");
    await button("RoutineAI 단축어 실행");
    const next = await launch();
    await p.goto(url + "#ai=" + next + ":broken");
    await p
      .getByText(/주소가 잘렸어요/)
      .first()
      .waitFor();
    await p.goto(url + fragment(next));
    await p
      .getByRole("status")
      .filter({ hasText: "단축어 답변을 저장했어요." })
      .first()
      .waitFor();
    console.log("PASS callback, replay, truncation, Unicode, multi-tab");

    await button("루틴");
    await button("대화");
    for (const auto of [false, true]) {
      await p.getByLabel("메시지", { exact: true }).fill("홈 화면");
      await button("보내기");
      await button("RoutineAI 단축어 실행");
      const id = await launch();
      const text = auto ? "자동 수신" : "직접 수신";
      await p.evaluate((t) => navigator.clipboard.writeText(t), fragment(id).replace(encodeURIComponent(answer), encodeURIComponent(text)));
      if (auto) {
        await p.evaluate(() => {
          Object.defineProperty(navigator, "standalone", { value: true });
          document.dispatchEvent(new Event("visibilitychange"));
        });
      } else await button("답변 가져와 저장");
      await p.getByText(text, { exact: true }).first().waitFor();
    }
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
