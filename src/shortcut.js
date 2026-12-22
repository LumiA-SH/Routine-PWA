import * as C from "./core.js";
import { requestBody } from "./ai.js";
const key = "routine:" + location.pathname + ":shortcut";
export const completed = key + ":completed";
export function begin(task) {
  const id = task.label === "대화" ? crypto.randomUUID() : "manual";
  if (id !== "manual") {
    const { rev, s } = task.version;
    localStorage.setItem(
      key,
      JSON.stringify({
        id,
        rev,
        date: C.day(),
        time: Date.now(),
        room: C.room(s),
      }),
    );
  }
  return "shortcuts://run-shortcut?name=RoutineAI&input=text&text=" + id;
}
export function waiting(v) {
  const req = JSON.parse(localStorage.getItem(key) || "null");
  return req?.rev === v.rev && req.room === C.room(v.s) &&
    Date.now() - req.time < 1800000;
}
export function clearPending(rev) {
  const pending = JSON.parse(localStorage.getItem(key) || "null");
  if (pending?.rev === rev) localStorage.removeItem(key);
}
export function capture() {
  const hash = location.hash;
  if (!hash.startsWith("#ai=")) return null;
  history.replaceState(history.state, "", location.pathname + location.search);
  return hash;
}
export function parse(hash, v) {
  const m = /^#ai=([a-f0-9-]{36}|manual):([\s\S]+):end$/.exec(hash);
  if (!m || hash.length > 1500000)
    throw Error(
      "답변 주소가 잘렸어요. 원래 화면에서 답변 가져오기를 누르세요.",
    );
  if (m[1] === "manual")
    throw Error("기억과 부탁은 원래 화면에서 답변 가져오기 후 확인하세요.");
  const req = JSON.parse(localStorage.getItem(key) || "null");
  if (!req || req.id !== m[1])
    throw Error(
      "이미 처리했거나 다른 창의 요청입니다. 홈 화면에서 시작했다면 원래 앱의 답변 가져오기를 사용하세요.",
    );
  if (
    Date.now() - req.time > 30 * 60 * 1000 ||
    req.time > Date.now() ||
    req.rev !== v.rev ||
    req.room !== C.room(v.s) ||
    v.s.history[req.room]?.at(-1)?.role !== "user"
  )
    throw Error("대화가 바뀌었거나 30분이 지났어요. 답변을 직접 확인하세요.");
  let text;
  try {
    text = decodeURIComponent(m[2]).trim();
  } catch {
    throw Error("답변을 읽을 수 없어요. 클립보드에서 가져오세요.");
  }
  const { catalog, instructions } = requestBody(v.s);
  if (
    !text ||
    text.length > 120000 ||
    text.startsWith(instructions) ||
    text.includes("마지막 사용자 메시지에만 답하세요.")
  )
    throw Error("답변을 확인할 수 없어 저장하지 않았어요.");
  return {
    text: text.replace(/^\x60{3}(?:text)?\s*\n([\s\S]*)\n\x60{3}$/i, "$1"),
    catalog: req.date === C.day() ? catalog : [],
  };
}
export function appendReply(s, raw, catalog) {
  const k = C.room(s),
    c = s.characters.find((x) => x.id === s.selected);
  if (!c || s.history[k]?.at(-1)?.role !== "user")
    throw Error("답변을 기다리는 대화가 없습니다.");
  const f = C.frame(raw, c),
    r = catalog.find((x) => x.id === f.proposal?.id);
  if (!f.text.trim()) throw Error("답변을 확인하세요.");
  s.history[k].push({
    role: "assistant",
    at: Date.now(),
    content: f.text,
    expression: f.expression,
    offer:
      r && f.proposal.quantity <= r.remaining
        ? {
            id: r.routine_id,
            date: C.day(),
            count: r.expected,
            quantity: f.proposal.quantity,
            revision: r.revision,
          }
        : null,
  });
  C.consume(s, c.id);
}
