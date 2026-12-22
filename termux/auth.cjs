const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
function atomic(p, s) {
  fs.writeFileSync(p + ".tmp", s, { mode: 0o600 });
  fs.renameSync(p + ".tmp", p);
}
const AUTH = "https://auth.openai.com/api/accounts/",
  API = "https://api.openai.com/v1";
async function json(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: options.signal || AbortSignal.timeout(45000),
    redirect: "error",
  });
  if (!response.ok) {
    let code = "";
    try {
      const e = await response.json();
      code = typeof e.error === "string" ? e.error : e.error?.code || "";
    } catch {}
    const error = Error(
      `연결 오류 HTTP ${response.status}${/^[a-z_]{1,60}$/.test(code) ? " · " + code : ""}`,
    );
    error.status = response.status;
    error.code = code;
    throw error;
  }
  return response.json();
}
function tokenRecord(old, t, client, host) {
  if (
    !t.access_token ||
    !t.refresh_token ||
    t.token_type?.toLowerCase() !== "bearer" ||
    !Number.isFinite(t.expires_in) ||
    t.expires_in <= 0 ||
    t.expires_in > 31536000
  )
    throw Error("로그인 응답 형식을 확인하지 못했어요.");
  const scope = t.scope || old?.scope || "";
  if (!scope.split(" ").includes("chatgpt.tokens.use.direct"))
    throw Error("ChatGPT 플랜 사용 권한이 필요해요.");
  return {
    ...old,
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: Date.now() + t.expires_in * 1000,
    scope,
    client_id: client,
    host,
    ...(!old ? { id_token: t.id_token } : {}),
  };
}
async function verifyId(jwt, audience, nonce, keys) {
  const parts = String(jwt).split(".");
  if (parts.length !== 3) throw Error("ID 토큰 형식 오류");
  const h = JSON.parse(Buffer.from(parts[0], "base64url")),
    p = JSON.parse(Buffer.from(parts[1], "base64url"));
  if (h.alg !== "RS256") throw Error("ID 서명 알고리즘 오류");
  keys ??= (await json("https://auth.openai.com/.well-known/jwks.json")).keys;
  const jwk = keys.find((k) => k.kid === h.kid && k.kty === "RSA");
  if (
    !jwk ||
    !crypto.verify(
      "RSA-SHA256",
      Buffer.from(parts[0] + "." + parts[1]),
      crypto.createPublicKey({ key: jwk, format: "jwk" }),
      Buffer.from(parts[2], "base64url"),
    )
  )
    throw Error("ID 서명 확인 실패");
  if (
    p.iss !== "https://auth.openai.com" ||
    !(Array.isArray(p.aud) ? p.aud : [p.aud]).includes(audience) ||
    p.nonce !== nonce ||
    !Number.isFinite(p.exp) ||
    p.exp <= Date.now() / 1000 ||
    typeof p.sub !== "string" ||
    !p.sub
  )
    throw Error("ID 신원 확인 실패");
  return p;
}
class Auth {
  constructor(dir, openBrowser, onStatus) {
    this.meta = path.join(dir, "host.json");

    this.openBrowser = openBrowser;
    this.onStatus = onStatus;
    this.registration = fs.existsSync(this.meta)
      ? JSON.parse(fs.readFileSync(this.meta, "utf8"))
      : { host: "urn:uuid:" + crypto.randomUUID() };
    atomic(this.meta, JSON.stringify(this.registration));
    this.session = null;
  }
  save(value) {
    this.session = value;
  }
  cancel() {
    this.cancelLogin?.();
  }
  logout() {
    this.cancel();
    this.session = null;

    this.registration.client = null;
    atomic(this.meta, JSON.stringify(this.registration));
  }
  async login() {
    if (this.cancelLogin)
      throw Error("브라우저에서 진행 중인 로그인을 마쳐 주세요.");
    const state = crypto.randomBytes(32).toString("base64url"),
      nonce = crypto.randomBytes(32).toString("base64url"),
      verifier = crypto.randomBytes(32).toString("base64url"),
      pending = this.registration.client;
    let server, timer;
    try {
      const callback = await new Promise((resolve, reject) => {
        let settled = false;
        const stop = (error, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          server.close();
          this.cancelLogin = null;
          error ? reject(error) : resolve(value);
        };
        server = http.createServer((req, res) => {
          const u = new URL(req.url, "http://127.0.0.1");
          if (
            req.method !== "GET" ||
            u.pathname !== "/auth/callback" ||
            u.searchParams.get("state") !== state
          ) {
            res.writeHead(400);
            res.end("Invalid callback");
            return;
          }
          res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'",
          });
          res.end(
            '<meta charset="utf-8"><title>Routine</title><h2>인증 결과를 받았어요.</h2><p>이 탭을 닫고 Routine 앱으로 돌아가 주세요.</p>',
          );
          stop(null, u);
        });
        server.on("error", reject);
        server.listen(0, "127.0.0.1", () => {
          this.redirect = `http://127.0.0.1:${server.address().port}/auth/callback`;
          const query = new URLSearchParams({
            client_id: pending || "dynamic_agent_client",
            ext_agent_host_id: this.registration.host,
            response_type: "code",
            redirect_uri: this.redirect,
            scope:
              "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
            resource: API,
            state,
            nonce,
            code_challenge_method: "S256",
            code_challenge: crypto
              .createHash("sha256")
              .update(verifier)
              .digest("base64url"),
          });
          if (!pending) query.set("agent_name_hint", "Routine");
          this.onStatus("브라우저에서 ChatGPT 로그인을 완료해 주세요.");
          this.openBrowser(AUTH + "authorize?" + query).catch((e) => stop(e));
        });
        timer = setTimeout(
          () => stop(Error("로그인 대기 시간이 끝났어요.")),
          600000,
        );
        this.cancelLogin = () => stop(Error("로그인을 취소했어요."));
      });
      if (callback.searchParams.has("error"))
        throw Error("로그인이 승인되지 않았어요.");
      const client = callback.searchParams.get("client_id") || pending,
        code = callback.searchParams.get("code");
      if (
        !code ||
        !client ||
        client === "dynamic_agent_client" ||
        (pending && pending !== client)
      )
        throw Error("로그인 등록 결과 오류");
      const t = await json(AUTH + "oauth/token", {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: client,
          code,
          code_verifier: verifier,
          redirect_uri: this.redirect,
          resource: API,
        }),
      });
      const id = await verifyId(t.id_token, client, nonce);
      if (this.session && this.session.subject !== id.sub)
        throw Error("다른 계정으로 바꾸려면 먼저 로그아웃해 주세요.");
      this.save({
        ...tokenRecord(null, t, client, this.registration.host),
        subject: id.sub,
        email: id.email || "",
      });
      this.registration.client = client;
      atomic(this.meta, JSON.stringify(this.registration));
      return true;
    } finally {
      clearTimeout(timer);
      server?.close();
      this.cancelLogin = null;
    }
  }
  async access(force = false) {
    if (!this.session) throw Error("먼저 ChatGPT에 연결해 주세요.");
    if (!force && this.session.expires_at > Date.now() + 60000)
      return this.session.access_token;
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      try {
        const t = await json(AUTH + "oauth/token", {
          method: "POST",
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: this.session.client_id,
            refresh_token: this.session.refresh_token,
            resource: API,
          }),
        });
        const next = tokenRecord(
          this.session,
          t,
          this.session.client_id,
          this.registration.host,
        );
        this.session = next;
        this.save(next);
        return next.access_token;
      } catch (e) {
        if (
          [
            "invalid_grant",
            "invalid_refresh_token",
            "refresh_token_reused",
            "refresh_token_expired",
            "refresh_token_invalidated",
          ].includes(e.code)
        ) {
          this.session = null;
        }
        throw e;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }
  async models() {
    let t = await this.access();
    try {
      return await json(API + "/models", {
        headers: { Authorization: "Bearer " + t },
      });
    } catch (e) {
      if (e.status !== 401) throw e;
      t = await this.access(true);
      return json(API + "/models", {
        headers: { Authorization: "Bearer " + t },
      });
    }
  }
}
module.exports = { Auth, verifyId, tokenRecord, API, json };
