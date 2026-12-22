const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { spawn } = require("node:child_process");
const { Auth } = require("./auth.cjs"),
  ai = require("./ai.cjs");
const root = path.resolve(__dirname, "../dist"),
  home = path.join(require("node:os").homedir(), ".routine-local");
process.umask(0o077);
fs.mkdirSync(home, { recursive: true, mode: 0o700 });
const host = "127.0.0.1:4173",
  origin = "http://" + host,
  secret = crypto.randomBytes(32).toString("hex");
let pending,
  status = "",
  models = [],
  running = false;
const auth = new Auth(
  home,
  async (url) => {
    const resolve = pending;
    pending = null;
    resolve?.(url);
  },
  (msg) => (status = msg),
);
async function loadModels() {
  const list = await auth.models();
  models = (list.models || [])
    .filter((x) => x.visibility === "list")
    .map((x) => x.slug);
  if (!models.length) throw Error("사용 가능한 모델을 확인하세요.");
  status = "ChatGPT 연결됨";
}
async function api(req, res, route) {
  if (
    req.method !== "POST" ||
    req.headers.origin !== origin ||
    req.headers["x-routine"] !== secret
  )
    return res.writeHead(403).end();
  const chunks = [];
  let n = 0;
  for await (const buf of req) {
    if ((n += buf.length) > 36 * 1024 * 1024) throw Error("첨부 용량 초과");
    chunks.push(buf);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString());
  const send = (data) => res.end(JSON.stringify(data));
  if (route === "status")
    return send({ connected: !!auth.session, models, status });
  if (route === "logout") {
    auth.logout();
    models = [];
    status = "";
    return send({});
  }
  if (route === "models") {
    await loadModels();
    return send({ models });
  }
  if (route === "login") {
    if (auth.cancelLogin) throw Error("로그인 진행 중입니다.");
    const url = await new Promise((resolve, reject) => {
      pending = resolve;
      auth
        .login()
        .then(loadModels)
        .catch((e) => {
          pending = null;
          status = e.message;
          reject(e);
        });
    });
    return send({ url });
  }
  if (route === "chat") {
    if (!auth.session || !models.includes(input.model))
      throw Error("ChatGPT 연결과 모델을 확인하세요.");
    if (running) throw Error("답변을 기다려 주세요.");
    running = true;
    try {
      const { instructions, model, input: messages, web } = input;
      if (typeof instructions !== "string" || !Array.isArray(messages))
        throw Error("입력 오류");
      const out = await ai.response(
        auth,
        {
          model,
          instructions,
          input: messages,
          ...(web ? { tools: [{ type: "web_search" }] } : {}),
        },
        (raw) => res.write(JSON.stringify({ partial: raw }) + "\n"),
      );
      send({ raw: out.raw, sources: ai.citations(out.response) });
    } finally {
      running = false;
    }
    return;
  }
  res.writeHead(404).end();
}
http
  .createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store");
    try {
      if (req.headers.host !== host) return res.writeHead(403).end();
      const url = new URL(req.url, origin);
      if (url.origin !== origin) return res.writeHead(403).end();
      if (url.pathname.startsWith("/api/")) {
        res.setHeader("Content-Type", "application/json");
        return await api(req, res, url.pathname.slice(5));
      }
      if (req.method !== "GET") return res.writeHead(405).end();
      const p = path.join(
        root,
        url.pathname === "/" ? "index.html" : url.pathname,
      );
      if (
        !p.startsWith(root + path.sep) ||
        !fs.statSync(p, { throwIfNoEntry: false })?.isFile()
      )
        return res.writeHead(404).end();
      const types = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".webmanifest": "application/manifest+json",
      };
      res.setHeader(
        "Content-Type",
        types[path.extname(p)] || "application/octet-stream",
      );
      fs.createReadStream(p).pipe(res);
    } catch (e) {
      res.end(JSON.stringify({ error: String(e.message).slice(0, 240) }));
    }
  })
  .listen(4173, "127.0.0.1", () => {
    const url = origin + "/#" + secret;
    console.log(
      "Routine · 휴대폰에서 아래 주소를 여세요. 개인용 연결 주소를 공유하지 마세요.\n" +
        url,
    );
    if (process.env.PREFIX?.includes("com.termux"))
      spawn("termux-open-url", [url], { stdio: "ignore" }).on(
        "error",
        () => {},
      );
  });
