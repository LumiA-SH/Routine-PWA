const { API } = require("./auth.cjs");
async function response(auth, body, onDelta = () => {}, onSearch = () => {}) {
  let token = await auth.access(),
    res;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180000);
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await fetch(API + "/responses", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...body, store: false, stream: true }),
        signal: controller.signal,
        redirect: "error",
      });
      if (res.status !== 401 || attempt) break;
      await res.body?.cancel();
      token = await auth.access(true);
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw Error(
        `AI 연결 오류 HTTP ${res.status}. 검색 미지원 모델이면 설정에서 검색을 꺼보세요.`,
      );
    }
    let buffer = "",
      raw = "",
      completed = null,
      searchCalls = 0;
    const decoder = new TextDecoder(),
      items = new Map(),
      annotations = [];
    const eventLine = (line) => {
      line = line.trimEnd();
      if (!line.startsWith("data: ") || line === "data: [DONE]") return;
      const event = JSON.parse(line.slice(6));
      if (event.type === "response.output_text.delta") {
        raw += event.delta || "";
        if (raw.length > 120000) throw Error("응답이 너무 길어요.");
        onDelta(raw);
      } else if (event.type === "response.completed")
        completed = event.response;
      else if (event.type?.startsWith("response.web_search_call.")) {
        if (event.type === "response.web_search_call.completed") searchCalls++;
        onSearch();
      } else if (
        ["response.output_item.added", "response.output_item.done"].includes(
          event.type,
        ) &&
        event.item
      )
        items.set(event.output_index ?? event.item.id, event.item);
      else if (
        event.type === "response.output_text.annotation.added" &&
        event.annotation
      )
        annotations.push(event.annotation);
      else if (event.type === "response.content_part.done" && event.part) {
        const key = event.output_index ?? event.item_id;
        const item = items.get(key) || { type: "message", content: [] };
        item.content ??= [];
        item.content[event.content_index || 0] = event.part;
        items.set(key, item);
      } else if (
        ["error", "response.failed", "response.incomplete"].includes(event.type)
      )
        throw Error("AI 응답이 중단됐어요. 다시 시도해 주세요.");
    };
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n")) >= 0) {
        eventLine(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) eventLine(buffer);
    if (!completed) throw Error("완료 전에 연결이 끊겼어요.");
    const output = completed.output?.length
      ? completed.output
      : [...items.values()];
    return {
      raw:
        raw ||
        output
          .filter((x) => x.type === "message")
          .flatMap((x) => x.content || [])
          .map((x) => x?.text || "")
          .join("\n") ||
        "",
      response: { ...completed, output, streamAnnotations: annotations },
      searchCalls,
    };
  } finally {
    clearTimeout(timeout);
  }
}
function object(raw) {
  return JSON.parse(
    raw
      .trim()
      .replace(/^```(?:json)?\s*/, "")
      .replace(/\s*```$/, ""),
  );
}
function frame(raw, character) {
  let text = raw.trimStart(),
    expression = "default",
    proposal = null;
  const match = text.match(/^\[\[expression:([^\]]+)\]\]\s*/);
  if (match) {
    expression = match[1];
    text = text.slice(match[0].length);
  } else if (text.startsWith("[[") && !text.includes("]]"))
    return { text: "", expression, proposal };
  if (
    expression !== "default" &&
    !character?.expressions?.some((x) => x.id === expression)
  )
    expression = "default";
  const routine = text.match(/^\[\[routine:([^\]]+)\]\]\s*/);
  if (routine) {
    if (/^r\d+:[1-9]\d{0,2}$/.test(routine[1])) {
      const [id, n] = routine[1].split(":");
      proposal = { id, quantity: Number(n) };
    }
    text = text.slice(routine[0].length);
  } else if (text.startsWith("[[routine:"))
    return { text: "", expression, proposal };
  return { text, expression, proposal };
}
function citations(response) {
  const urls = new Map(),
    annotations = [...(response?.streamAnnotations || [])];
  for (const item of response?.output || [])
    for (const c of item.content || [])
      if (c) annotations.push(...(c.annotations || []));
  for (const a of annotations)
    if (a.type === "url_citation" && safeURL(a.url))
      urls.set(a.url, {
        url: a.url,
        title: a.title || new URL(a.url).hostname,
      });
  return [...urls.values()];
}
function safeURL(value) {
  try {
    const u = new URL(value);
    return (
      ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
    );
  } catch {
    return false;
  }
}
module.exports = { response, object, frame, citations, safeURL };
