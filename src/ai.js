import {
  context,
  frame,
  room,
  ordinary,
  progress,
  object,
  apply,
  day,
} from "./core.js";
export const local = location.origin === "http://127.0.0.1:4173";
if (local && /^#[0-9a-f]{64}$/.test(location.hash)) {
  sessionStorage.setItem("pair", location.hash.slice(1));
  history.replaceState(null, "", location.pathname);
}
export async function api(route, payload = {}, partial) {
  if (!local)
    throw Error("ChatGPT 연결은 휴대폰에서 Termux로 연 Routine을 사용하세요.");
  const res = await fetch("/api/" + route, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Routine": sessionStorage.getItem("pair") || "",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  if (!res.ok)
    throw Error("Termux에서 시작할 때 표시한 개인용 주소로 다시 열어 주세요.");
  const stream = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  for (;;) {
    const { value, done } = await stream.read();
    if (done) break;
    text += value;
    let i;
    while ((i = text.indexOf("\n")) !== -1) {
      const chunk = JSON.parse(text.slice(0, i));
      partial?.(chunk.partial);
      text = text.slice(i + 1);
    }
  }
  const result = JSON.parse(text);
  if (result.error) throw Error(result.error);
  return result;
}
export function dataUrl(bytes, name) {
  return new Promise((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result);
    reader.onerror = no;
    reader.readAsDataURL(
      new Blob([bytes], {
        type: "image/" + name.split(".").pop().replace("jpg", "jpeg"),
      }),
    );
  });
}
export const cast = (s) =>
  context(
    s,
    s.characters.find((x) => x.id === s.selected),
  );
export function requestBody(s) {
  const c = cast(s),
    catalog = s.routines
      .map((r, i) => ({
        ...r,
        id: "r" + i,
        routine_id: r.id,
        remaining: r.target - progress(s, r).count,
        expected: progress(s, r).count,
      }))
      .filter((x) => x.remaining > 0);
  const instructions =
    ordinary(c, catalog, s.effects[c.id] || {}, s.settings.web) +
    "\n기기 날짜 " +
    day();
  const input = (s.history[room(s)] || [])
    .slice(-40)
    .map(({ role, content }) => ({ role, content }));
  while (input.length > 1 && JSON.stringify(input).length > 60000)
    input.shift();
  return { instructions, input, catalog };
}
export async function converse(v, model, partial) {
  const { s, files } = v,
    c = cast(s),
    { input, instructions, catalog } = requestBody(s);
  const pics = s.history[room(s)].at(-1).files || [];
  if (pics.length)
    input.at(-1).content = [
      { type: "input_text", text: input.at(-1).content },
      ...(await Promise.all(
        pics.map(async (x) => ({
          type: "input_image",
          image_url: await dataUrl(files["assets/" + x.image], x.image),
        })),
      )),
    ];
  const result = await api(
    "chat",
    { model, instructions, input, web: s.settings.web },
    (x) => partial(frame(x, c).text),
  );
  const f = frame(result.raw, c),
    r = catalog.find((x) => x.id === f.proposal?.id);
  if (!f.text.trim()) throw Error("답변을 읽지 못했어요.");
  return {
    role: "assistant",
    at: Date.now(),
    content: f.text,
    expression: f.expression,
    sources: result.sources,
    offer:
      r && f.proposal.quantity <= r.remaining
        ? {
            id: r.routine_id,
            count: r.expected,
            quantity: f.proposal.quantity,
            date: day(),
            revision: r.revision,
          }
        : null,
  };
}
export async function memo(s, model, merge = false) {
  const k = room(s),
    i = s.cursor?.[k] || 0,
    chunk = (s.history[k] || []).slice(i, i + 20);
  if (!merge && !chunk.length) throw Error("정리할 새 대화가 없습니다.");
  const data = await api("chat", {
    model,
    instructions:
      '장기 기억을 정리한다. JSON 객체만 반환 {"items":[{"id":"기존 항목 ID 또는 빈 문자열","text":"추가할 새 사실만","folder":"주제","type":"관계 또는 설정 또는 기억","keywords":["구체적 핵심어"]}],"merges":[{"from":"폴더","to":"대표 폴더","keyword":"공통어"}]}. 관련 기존 기억에 새 사실을 추가하고 같은 주제의 폴더만 통합한다. ' +
      (merge ? "기존 ID에 핵심어만 부여하고 폴더를 통합한다." : ""),
    input: [
      {
        role: "user",
        content: JSON.stringify({
          기억: (s.memories?.[k] || []).slice(-300),
          대화: merge ? [] : chunk.map((x) => [x.role, x.content]),
        }),
      },
    ],
  });
  const rows = object(data.raw);
  return (state) => apply(state, k, rows, i + chunk.length, merge);
}
