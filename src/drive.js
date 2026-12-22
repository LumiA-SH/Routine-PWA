const scope = "https://www.googleapis.com/auth/drive.file";
let token = "",
  expires = 0,
  loading;
function loadIdentity() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!loading)
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        loading = null;
        script.remove();
        reject(
          new Error(
            "Google 로그인 화면을 불러오지 못했습니다. 연결을 확인해 주세요.",
          ),
        );
      };
      document.head.appendChild(script);
    });
  return loading;
}
async function prepare() {
  await loadIdentity();
}
function connect(clientId) {
  if (!clientId?.endsWith(".apps.googleusercontent.com"))
    return Promise.reject(
      new Error("웹용 OAuth 클라이언트 ID를 입력해 주세요."),
    );
  if (!window.google?.accounts?.oauth2)
    return Promise.reject(
      new Error("로그인 준비 중입니다. 잠시 후 다시 눌러 주세요."),
    );
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      callback: (r) => {
        if (
          r.error ||
          !window.google.accounts.oauth2.hasGrantedAllScopes(r, scope)
        ) {
          reject(new Error("Google Drive 접근이 승인되지 않았습니다."));
          return;
        }
        token = r.access_token;
        expires = Date.now() + Number(r.expires_in) * 1000 - 30000;
        resolve();
      },
      error_callback: () =>
        reject(
          new Error(
            "Google 로그인 창이 닫혔거나 열리지 않았습니다. 다시 연결해 주세요.",
          ),
        ),
    });
    client.requestAccessToken({ prompt: "select_account" });
  });
}
const connected = () => !!token && Date.now() < expires;
function disconnect() {
  token = "";
  expires = 0;
}
async function request(path, options = {}) {
  if (!connected()) {
    disconnect();
    throw new Error(
      "Google 연결이 만료되었습니다. 다시 연결해 주세요. 로컬 변경은 보존됩니다.",
    );
  }
  let r;
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 60000);
  try {
    r = await fetch("https://www.googleapis.com/" + path, {
      ...options,
      redirect: "error",
      headers: { ...options.headers, Authorization: "Bearer " + token },
      signal: controller.signal,
    });
  } catch {
    throw new Error(
      "네트워크 연결 실패: 로컬 변경을 보존했습니다. 재연결 후 다시 시도합니다.",
    );
  } finally {
    clearTimeout(timeout);
  }
  if (r.status === 401) {
    disconnect();
    throw new Error("Google 재인증이 필요합니다.");
  }
  if (!r.ok)
    throw new Error(
      r.status === 403
        ? "이 계정 또는 앱에 파일 접근 권한이 없습니다. 계정과 Drive 권한을 확인해 주세요."
        : "Drive 저장·조회 실패 (" + r.status + "). 로컬 변경을 유지합니다.",
    );
  return r;
}
async function account() {
  const r = await (
    await request("drive/v3/about?fields=user(permissionId,emailAddress)")
  ).json();
  if (!r.user?.permissionId) throw new Error("Google 계정 식별 실패");
  return r.user;
}
async function records() {
  const result = [];
  let page = "";
  do {
    const query = new URLSearchParams({
      q: "trashed=false and appProperties has { key='routineMobileSync' and value='1' }",
      fields: "nextPageToken,files(id,description,version,appProperties)",
      pageSize: "1000",
      ...(page ? { pageToken: page } : {}),
    });
    const r = await (await request("drive/v3/files?" + query)).json();
    for (const f of r.files || []) {
      let data;
      try {
        data = JSON.parse(f.description);
      } catch {
        throw new Error(
          "동기화 파일 메타데이터 손상. 자동 적용을 중단했습니다.",
        );
      }
      result.push({
        id: f.id,
        parents: data.parents,
        operation: f.appProperties.operation,
        version: f.version,
      });
    }
    page = r.nextPageToken || "";
  } while (page);
  return result;
}
function stable(value) {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .filter((k) => value[k] !== undefined)
        .map((k) => JSON.stringify(k) + ":" + stable(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
function heads(records) {
  const map = new Map();
  for (const r of records) {
    if (
      !r.id ||
      !Array.isArray(r.parents) ||
      r.parents.some((p) => typeof p !== "string" || p === r.id)
    )
      throw new Error("동기화 변경 이력 오류");
    if (map.has(r.id) && stable(map.get(r.id)) !== stable(r))
      throw new Error("중복 변경 기록 불일치");
    map.set(r.id, r);
  }
  const consumed = new Set();
  const visited = new Set(),
    visiting = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new Error("동기화 이력 순환 오류");
    if (visited.has(id)) return;
    const r = map.get(id);
    if (!r)
      throw new Error(
        "이전 동기화 기록에 접근할 수 없습니다. 로컬 자료를 유지합니다.",
      );
    visiting.add(id);
    for (const p of r.parents) {
      consumed.add(p);
      visit(p);
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of map.keys()) visit(id);
  return [...map.values()].filter((r) => !consumed.has(r.id));
}
export { prepare, connect, connected, disconnect, account, records, heads };
export { request };
