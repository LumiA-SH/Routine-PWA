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
export function memo(s, merge = false) {
  const k = room(s),
    i = s.cursor?.[k] || 0,
    chunk = (s.history[k] || []).slice(i, i + 20);
  if (!merge && !chunk.length) throw Error("정리할 새 대화가 없습니다.");
  const data = {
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
  };
  return {
    prompt: data.instructions + "\n" + data.input[0].content,
    applyReply: (raw) => {
      const rows = object(raw);
      return (state) => apply(state, k, rows, i + chunk.length, merge);
    },
  };
}
