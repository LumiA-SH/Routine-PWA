import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Moon,
  Sun,
  MessageCircle,
  NotebookPen,
  Settings2,
  UsersRound,
  Check,
  Plus,
  ArrowUp,
  ImagePlus,
  Gift,
  BookHeart,
  Cloud,
  Trash2,
  RotateCw,
  Pencil,
  X,
  ChevronRight,
  Download,
  Search,
  Heart,
  Sparkles,
  CloudCheck,
  ArrowLeft,
} from "lucide-react";
import * as C from "./core";
import {
  openDB,
  commit,
  read,
  pack,
  unpack,
  download,
  mirror,
  hash,
} from "./storage";
import * as D from "./drive";
import { sync, pull } from "./cloud";
import { api, local, dataUrl, converse, memo, cast, requestBody } from "./ai";
import "./style.css";
const id = () => crypto.randomUUID(),
  { room, day, progress } = C;
const pref = "routine:" + location.pathname + ":";
const fmt = (n) =>
  new Date(n).toLocaleString("ko-KR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
function Rich({ text = "" }) {
  return text
    .split(/(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g)
    .map((x, i) =>
      i % 2 ? (
        x.startsWith("***") ? (
          <b key={i}>
            <em>{x.slice(3, -3)}</em>
          </b>
        ) : x.startsWith("**") ? (
          <b key={i}>{x.slice(2, -2)}</b>
        ) : (
          <em key={i}>{x.slice(1, -1)}</em>
        )
      ) : (
        x
      ),
    );
}
function Photo({ bytes, name, alt = "" }) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!bytes) return;
    const u = URL.createObjectURL(
      new Blob([bytes], {
        type: "image/" + name.split(".").pop().replace("jpg", "jpeg"),
      }),
    );
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [bytes, name]);
  return bytes && url ? <img src={url} alt={alt} /> : null;
}
async function pic(file) {
  if (!file?.size) return;
  if (
    file.size > 20 * 1024 ** 2 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw Error("20MB 이내 JPG, PNG, WebP 사진을 선택하세요.");
  const bytes = new Uint8Array(await file.arrayBuffer()),
    name = (await hash(bytes)) + "." + file.type.slice(6);
  return { name, bytes };
}
const icon = (label, I, fn, other = {}) => (
  <button
    type="button"
    className="icon"
    title={label}
    aria-label={label}
    onClick={fn}
    {...other}
  >
    <I size={20} />
  </button>
);
function Field({ label, ...props }) {
  return (
    <label>
      {label}
      {props.rows ? <textarea {...props} /> : <input {...props} />}
    </label>
  );
}
function App({ initial }) {
  const [v, setV] = useState(initial),
    ref = useRef(initial),
    [page, go] = useState("대화"),
    [sheet, open] = useState(""),
    [editing, edit] = useState(null),
    [notice, setNotice] = useState(""),
    [dark, theme] = useState(localStorage.getItem(pref + "dark") === "1"),
    [msg, type] = useState(""),
    [partial, stream] = useState(""),
    [busy, setBusy] = useState(false),
    running = useRef(false),
    [photo, attach] = useState(),
    [q, search] = useState(""),
    [auth, setAuth] = useState({}),
    [model, setModel] = useState(localStorage.getItem(pref + "model") || ""),
    [client, setClient] = useState(localStorage.getItem(pref + "client") || ""),
    [cloud, cloudState] = useState(""),
    [conflict, choose] = useState(),
    [online, setOnline] = useState(navigator.onLine),
    [today, setDay] = useState(day()),
    [mirrorState, mirrored] = useState(""),
    [auto, automatic] = useState(localStorage.getItem(pref + "auto") === "1"),
    [manual, paste] = useState(""),
    [install, setInstall] = useState(),
    timer = useRef(),
    dialog = useRef(),
    loginPoll = useRef(),
    queue = useRef(Promise.resolve());
  const { s, files } = v,
    c = s.characters.find((x) => x.id === s.selected),
    k = room(s),
    list = s.history[k] || [],
    last = list.at(-1),
    latest = list.findLast((x) => x.role === "assistant"),
    portrait =
      c?.expressions.find((x) => x.id === latest?.expression)?.image ||
      c?.portrait,
    mem = s.memories?.[k] || [],
    available = auth.connected && model,
    done = s.routines.filter((r) => progress(s, r).count >= r.target).length;
  function tell(m) {
    setNotice(String(m));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 4500);
  }
  async function run(fn) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      tell(e.message || "작업을 마치지 못했어요.");
    } finally {
      running.current = false;
      setBusy(false);
      stream("");
    }
  }
  const act = (fn) => () => run(fn);
  async function save(next, restore = false) {
    const before = ref.current;
    const updated = await commit(before, next, restore);
    ref.current = updated;
    setV(updated);
    return updated;
  }
  async function change(fn, assets = []) {
    const now = ref.current,
      d = structuredClone(now.s);
    fn(d);
    const blobs = { ...now.files };
    for (const p of assets) if (p) blobs["assets/" + p.name] = p.bytes;
    return save({
      ...now,
      s: d,
      files: blobs,
      dirty: true,
      operation: id(),
      updated: Date.now(),
    });
  }
  const close = () => {
    open("");
    edit(null);
    search("");
    paste("");
  };
  const show = (title, row = null) => {
    edit(row);
    open(title);
  };
  const form = (fn) => (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      await fn(data);
      close();
    });
  };
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem(pref + "dark", dark ? "1" : "0");
  }, [dark]);
  useEffect(() => {
    if (sheet) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    } else dialog.current?.close();
  }, [sheet]);
  useEffect(() => {
    type("");
    attach(null);
  }, [k]);
  useEffect(() => {
    if (!v.rev) return;
    const t = setTimeout(() => {
      queue.current = queue.current
        .then(() => mirror(v))
        .then((ok) => mirrored(ok ? "기기 ZIP 저장됨" : "브라우저 DB 저장됨"))
        .catch(() => mirrored("DB 저장됨 · ZIP 내보내기 권장"));
    }, 800);
    return () => clearTimeout(t);
  }, [v.rev]);
  async function authCheck() {
    if (!local) return;
    try {
      const a = await api("status");
      setAuth(a);
      if (a.models.length) {
        setModel((x) => (a.models.includes(x) ? x : a.models[0]));
        clearInterval(loginPoll.current);
      }
    } catch (e) {
      setAuth({ status: e.message });
    }
  }
  useEffect(() => {
    authCheck();
    const online = () => {
        setDay(day());
        setOnline(navigator.onLine);
        if (!document.hidden) authCheck();
      },
      ready = (e) => {
        e.preventDefault();
        setInstall(e);
      };
    const events = ["online", "offline", "focus"];
    events.forEach((t) => window.addEventListener(t, online));
    window.addEventListener("beforeinstallprompt", ready);
    let i;
    function midnight() {
      clearTimeout(i);
      setDay(day());
      const next = new Date();
      next.setHours(24, 0, 0, 100);
      i = setTimeout(midnight, Math.max(100, next.getTime() - Date.now()));
    }
    midnight();
    window.addEventListener("pageshow", midnight);
    document.addEventListener("visibilitychange", midnight);
    return () => {
      clearTimeout(i);
      window.removeEventListener("pageshow", midnight);
      document.removeEventListener("visibilitychange", midnight);
      clearInterval(loginPoll.current);
      events.forEach((t) => window.removeEventListener(t, online));
      window.removeEventListener("beforeinstallprompt", ready);
    };
  }, []);
  useEffect(() => {
    if (page === "설정" && online)
      D.prepare().catch(() => cloudState("Google 로그인 준비 실패"));
  }, [page, online]);
  async function backup(choice) {
    const current = ref.current;
    if (!D.connected()) throw Error("Google Drive에 다시 연결하세요.");
    const user = await D.account();
    if (current.owner && current.owner !== user.permissionId)
      throw Error("처음 연결한 Google 계정으로 다시 연결하세요.");
    const r = await sync(current, choice);
    if (r.conflict) {
      choose(r.conflict);
      cloudState("서로 다른 변경이 있어요. 직접 선택하세요.");
      go("설정");
      return;
    }
    if (
      r.recovery ||
      r.next.parents.join() !== current.parents.join() ||
      current.dirty ||
      !current.owner
    )
      await save({ ...r.next, owner: user.permissionId }, r.recovery);
    choose(null);
    cloudState("동기화 완료 · " + fmt(Date.now()));
  }
  useEffect(() => {
    if (!auto || !online || conflict) return;
    const tick = () => {
      if (!document.hidden && !running.current && D.connected() && !sheet)
        run(() => backup().catch((e) => cloudState(e.message)));
    };
    const timer = v.dirty ? setTimeout(tick, 2500) : undefined;
    window.addEventListener("online", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);

      window.removeEventListener("online", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [auto, online, conflict, v.operation, sheet]);
  async function connect() {
    localStorage.setItem(pref + "client", client.trim());
    await D.connect(client.trim());
    try {
      await backup();
    } catch (e) {
      D.disconnect();
      throw e;
    }
  }
  async function restore(data) {
    if (!confirm("현재 내용을 복구용으로 보관하고 선택한 자료로 교체할까요?"))
      return;
    await save(
      {
        ...ref.current,
        ...data,
        dirty: true,
        operation: id(),
        updated: Date.now(),
      },
      true,
    );
    tell("복원했습니다.");
    go("대화");
  }
  async function generate(retry = false) {
    let current = ref.current;
    if (!retry) {
      const text = msg.trim();
      if (!text) return;
      current = await change(
        (d) => {
          (d.history[k] ??= []).push({
            role: "user",
            at: Date.now(),
            content: text,
            files: photo ? [{ image: photo.name }] : [],
          });
        },
        [photo],
      );
      type("");
      attach(null);
    }
    if (!available) {
      show("ChatGPT로 이어서 대화");
      return;
    }
    const response = await converse(current, model, stream);
    const n = await change((d) => {
      d.history[k].push(response);
      C.consume(d, c.id);
    });
    if (C.pending(n.s, k)) {
      try {
        const apply = await memo(n.s, model);
        await change(apply);
      } catch {
        tell("대화는 저장됐어요. 기억 화면에서 다시 정리하세요.");
      }
    }
  }
  async function buy(kind, payload) {
    if (!available) throw Error("휴대폰 로컬판에서 ChatGPT를 연결하세요.");
    let quote;
    if (kind === "custom") {
      quote = C.object(
        (
          await api("chat", {
            model,
            instructions: C.quote(cast(s)),
            input: [{ role: "user", content: payload }],
          })
        ).raw,
      );
      if (quote.accepted !== true)
        throw Error(quote.reason || "부탁을 할 수 없어요.");
      if (!confirm(quote.summary + " · " + quote.price + " P를 사용할까요?"))
        return;
    }
    let p;
    await change((d) => {
      p = C.reserve(d, c.id, kind, payload, quote);
    });
    try {
      const r = await api("chat", {
        model,
        instructions: C.reward(cast(s), p, s.effects[c.id] || {}),
        input: [{ role: "user", content: "확인한 부탁을 수행해 주세요." }],
      });
      const match = /^\s*\[\[reward:(ok|decline)\]\]/.exec(r.raw);
      if (!match) throw Error("부탁 응답 형식 오류");
      const f = C.frame(r.raw.slice(match[0].length), c);
      if (!f.text) throw Error("빈 응답");
      await change((d) => {
        if (match[1] === "ok") C.finish(d, p.id, f.text);
        else C.refund(d, p.id, "거절");
        (d.history[k] ??= []).push({
          role: "assistant",
          at: Date.now(),
          content: f.text,
          expression: f.expression,
        });
      });
      go("대화");
    } catch (e) {
      await change((d) => C.refund(d, p.id, "연결 오류"));
      throw e;
    }
  }
  async function report(r, offer) {
    await change((d) => {
      if (offer && r.revision !== offer.revision)
        throw Error("수정된 루틴을 확인하세요.");
      const p = C.report(
        d,
        r.id,
        offer?.count ?? progress(s, r).count,
        offer?.quantity || 1,
        offer?.date || today,
      );
      if (offer) delete d.history[k].at(-1).offer;
      tell("기록 완료" + (p.reward ? " · +" + p.reward + " P" : ""));
    });
  }
  const cta = (
    <button className="primary" onClick={() => show("캐릭터 설정")}>
      <Plus />
      캐릭터 만들기
    </button>
  );
  const proposed = s.routines.find((x) => x.id === last?.offer?.id);
  const pages = [
    ["대화", MessageCircle],
    ["루틴", NotebookPen],
    ["캐릭터", UsersRound],
    ["기억", BookHeart],
    ["설정", Settings2],
  ];
  const status = online
    ? available
      ? "ChatGPT 연결됨"
      : local
        ? "로컬 모드"
        : "Pages 모드"
    : "오프라인";
  return (
    <div className="app" aria-busy={busy}>
      <header>
        <div className="brand">
          <img src="./icon.svg" width="34" alt="" />
          Routine
        </div>
        <button className="balance" onClick={() => show("포인트 내역")}>
          <Sparkles size={15} />
          {s.wallet} P
        </button>
        {icon(dark ? "라이트 모드" : "다크 모드", dark ? Sun : Moon, () =>
          theme(!dark),
        )}
        {icon("백업과 연결", v.dirty ? Cloud : CloudCheck, () => go("설정"))}
      </header>
      {page === "대화" ? (
        <main className="stage">
          <div className="sky">
            <div className="orbit" />
            {portrait ? (
              <Photo
                name={portrait}
                bytes={files["assets/" + portrait]}
                alt={c.name}
              />
            ) : (
              <div className="art">
                <img src="./icon.svg" alt="" />
                <h2>{c?.name || "누구와 하루를 보낼까요?"}</h2>
                {!c && cta}
              </div>
            )}
          </div>
          <div className="toolbar">
            <button onClick={() => go("캐릭터")}>
              {c?.name || "캐릭터 선택"}
              <ChevronRight size={15} />
            </button>
            <button onClick={() => show("나눈 이야기")}>
              <MessageCircle size={16} />
              나눈 이야기
            </button>
          </div>
          <div className="bottom">
            <div className="speech">
              <div className="line">
                <strong>{c?.name || "Routine"}</strong>
                <small>{busy ? "처리 중…" : status}</small>
              </div>
              <div className="words">
                <Rich
                  text={
                    partial ||
                    (last?.role === "user"
                      ? "나 · " + last.content
                      : latest?.content) ||
                    (c
                      ? "오늘은 어떤 이야기를 나눠 볼까요?"
                      : "새 캐릭터를 만들거나 설정에서 이전 Routine 백업을 불러오세요.")
                  }
                />
              </div>
              {last?.role === "user" && !busy && (
                <button className="small" onClick={act(() => generate(true))}>
                  {available ? "답변 다시 받기" : "ChatGPT로 이어서 대화"}
                </button>
              )}
              {proposed && (
                <button onClick={act(() => report(proposed, last.offer))}>
                  {proposed.name} · {last.offer.quantity}회 확인
                </button>
              )}
            </div>
            {photo && (
              <button onClick={() => attach(null)}>
                사진 첨부됨 <X size={15} />
              </button>
            )}
            <form
              className="compose"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => generate());
              }}
            >
              <label className="icon" aria-label="사진 첨부">
                <ImagePlus />
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    e.target.value = "";
                    run(async () => attach(await pic(file)));
                  }}
                />
              </label>
              <textarea
                rows="1"
                maxLength="12000"
                aria-label="메시지"
                value={msg}
                onChange={(e) => type(e.target.value)}
                placeholder={
                  c
                    ? "하고 싶은 이야기를 적어 주세요"
                    : "먼저 캐릭터를 선택하세요"
                }
                disabled={!c || busy}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    e.ctrlKey &&
                    !e.nativeEvent.isComposing
                  )
                    e.currentTarget.form.requestSubmit();
                }}
              />
              <button
                className="primary icon"
                disabled={!c || busy || !msg.trim()}
                aria-label="보내기"
              >
                <ArrowUp />
              </button>
            </form>
            <div className="line">
              <button onClick={() => show("부탁하기")} disabled={!c}>
                <Heart size={16} /> 부탁하기
              </button>
              <button onClick={() => go("루틴")}>
                오늘의 루틴 {done}/{s.routines.length}
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="scroll" key={page}>
          <p className="eyebrow">
            {fmt(Date.now())} · {status}
          </p>
          <h1>
            {page === "루틴"
              ? "오늘의 루틴"
              : page === "기억"
                ? "장기 기억"
                : page}
          </h1>
          {page === "캐릭터" && (
            <>
              {cta}
              <button onClick={() => show("세계관과 내 배역")}>
                {s.scene?.world?.split("\n")[0] || "세계관"} ·{" "}
                {s.scene?.role?.split("\n")[0] || "내 배역"}
                <ChevronRight />
              </button>
              {s.characters.map((x) => (
                <section key={x.id} className="line">
                  <button
                    className="select"
                    onClick={act(async () => {
                      await change((d) => (d.selected = x.id));
                      go("대화");
                    })}
                  >
                    <Photo
                      name={x.portrait}
                      bytes={files["assets/" + x.portrait]}
                    />
                    {x.name}
                    {x.id === s.selected && <Check size={16} />}
                  </button>
                  {icon("편집 " + x.name, Pencil, () => show("캐릭터 설정", x))}
                </section>
              ))}
            </>
          )}
          {page === "루틴" && (
            <>
              <section>
                <div className="line">
                  <strong>
                    {done} / {s.routines.length} 완료
                  </strong>
                  <button onClick={() => show("루틴 설정")}>
                    <Plus size={17} />새 루틴
                  </button>
                </div>
                <progress value={done} max={s.routines.length || 1} />
              </section>
              {s.routines.map((r) => {
                const n = progress(s, r).count;
                return (
                  <section key={r.id}>
                    <div className="line">
                      <strong>{r.name}</strong>
                      {icon("편집 " + r.name, Pencil, () =>
                        show("루틴 설정", r),
                      )}
                    </div>
                    <p>{r.description}</p>
                    <div className="line">
                      <small>
                        {n}/{r.target}회 · {r.reward} P{" "}
                        {["due", "window"].includes(r.schedule) &&
                          " · " + clock(r.end) + "까지"}
                      </small>
                      <button
                        className="primary"
                        disabled={n >= r.target}
                        onClick={act(() => report(r))}
                      >
                        <Check size={15} />
                        {n >= r.target
                          ? "완료"
                          : r.method === "review"
                            ? "직접 보고"
                            : "1회 기록"}
                      </button>
                    </div>
                  </section>
                );
              })}
            </>
          )}
          {page === "기억" &&
            (!c ? (
              cta
            ) : (
              <>
                <section>
                  <strong>
                    {c.name} · {s.scene?.world?.split("\n")[0] || "기본 세계관"}
                  </strong>
                  <p>
                    {mem.length}개 기억 ·{" "}
                    {mem
                      .reduce((n, x) => n + x.text.length, 0)
                      .toLocaleString()}{" "}
                    / 90,000자
                  </p>
                  <div className="row">
                    <button onClick={() => show("기억 추가")}>＋ 기억</button>
                    {[false, true].map((merge) => (
                      <button
                        key={String(merge)}
                        disabled={!available}
                        onClick={act(async () => {
                          await change(await memo(s, model, merge));
                          tell("정리했습니다.");
                        })}
                      >
                        {merge ? "폴더 통합" : "AI 갱신"}
                      </button>
                    ))}
                  </div>
                </section>
                {Array.from(new Set(mem.map((x) => x.folder))).map((folder) => (
                  <section key={folder}>
                    <h3>{folder}</h3>
                    {mem
                      .filter((x) => x.folder === folder)
                      .map((x) => (
                        <div key={x.id}>
                          <div className="line">
                            <small>
                              {x.date} · {x.type}
                            </small>
                            {icon(
                              "기억 삭제",
                              Trash2,
                              act(async () => {
                                if (confirm("기억을 삭제할까요?"))
                                  await change(
                                    (d) =>
                                      (d.memories[k] = d.memories[k].filter(
                                        (y) => y.id !== x.id,
                                      )),
                                  );
                              }),
                            )}
                          </div>
                          <p>{x.text}</p>
                        </div>
                      ))}
                  </section>
                ))}
              </>
            ))}

          {page === "설정" && (
            <>
              <section>
                <h3>ChatGPT 연결</h3>
                {local ? (
                  <>
                    <p>
                      {auth.status ||
                        "휴대폰의 Termux를 실행한 상태에서 연결하세요."}
                    </p>
                    <button
                      onClick={act(async () => {
                        if (auth.connected) {
                          await api("logout");
                          setAuth({});
                          return;
                        }
                        const w = window.open("about:blank", "_blank");
                        try {
                          const { url } = await api("login");
                          if (!w)
                            throw Error("팝업을 허용하고 다시 시도하세요.");
                          w.opener = null;
                          w.location.replace(url);
                          clearInterval(loginPoll.current);
                          loginPoll.current = setTimeout(authCheck, 5000);
                        } catch (e) {
                          w?.close();
                          throw e;
                        }
                      })}
                    >
                      {auth.connected ? "연결 해제" : "ChatGPT 계정으로 로그인"}
                    </button>
                    {auth.connected && (
                      <>
                        <label>
                          대화 모델
                          <select
                            value={model}
                            onChange={(e) => {
                              setModel(e.target.value);
                              localStorage.setItem(
                                pref + "model",
                                e.target.value,
                              );
                            }}
                          >
                            {auth.models?.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                        </label>
                        <button
                          onClick={act(async () => {
                            await api("models");
                            await authCheck();
                          })}
                        >
                          모델 새로고침
                        </button>
                      </>
                    )}
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={!!s.settings.web}
                        onChange={act(() =>
                          change((d) => (d.settings.web = !d.settings.web)),
                        )}
                      />
                      대화에서 인터넷 검색 허용
                    </label>
                    <p>
                      대화할 때 캐릭터, 세계관, 최근 대화, 기억과 첨부가
                      OpenAI에 전달됩니다. 기억 정리와 부탁도 계정 사용량에
                      포함됩니다.
                    </p>
                  </>
                ) : (
                  <p>
                    Pages에서는 대화 요청을 복사하고 답변을 붙여넣을 수 있어요.
                    직접 로그인하려면 이 휴대폰의 Termux에서 Routine을 시작하고
                    표시된 주소를 여세요.
                  </p>
                )}
              </section>
              <section>
                <h3>기기 저장소</h3>
                <p>
                  {mirrorState || "이 브라우저에 자동 저장"} ·{" "}
                  {v.updated ? fmt(v.updated) : "새 보관함"}
                </p>
                <div className="row">
                  <button
                    onClick={act(() =>
                      download(pack(v), "Routine-" + day() + ".zip"),
                    )}
                  >
                    <Download size={17} />
                    ZIP 저장
                  </button>
                  <label className="file">
                    ZIP 복원
                    <input
                      hidden
                      type="file"
                      accept=".zip"
                      onChange={(e) => {
                        const f = e.target.files[0];
                        e.target.value = "";
                        if (f)
                          run(async () =>
                            restore(
                              await unpack(
                                new Uint8Array(await f.arrayBuffer()),
                              ),
                            ),
                          );
                      }}
                    />
                  </label>
                  <button
                    onClick={act(async () => {
                      const before = await read("previous");
                      if (!before) throw Error("이전 사본이 없습니다.");
                      await restore({ s: before.s, files: before.files });
                    })}
                  >
                    직전 자료 복구
                  </button>
                </div>
                <p>
                  PC 대화판 백업 ZIP과 호환됩니다. 기기 저장소를 삭제하기 전에
                  백업하세요. Pages와 휴대폰 로컬판 저장소는 별도입니다.
                </p>
              </section>
              <section>
                <h3>Google Drive 백업</h3>
                <p>
                  {v.dirty ? "기기에 미전송 변경 있음" : "기기 저장됨"} ·{" "}
                  {v.synced ? fmt(v.synced) : "첫 연결 전"}
                </p>
                <Field
                  label="웹 OAuth 클라이언트 ID"
                  value={client}
                  placeholder="…apps.googleusercontent.com"
                  onChange={(e) => setClient(e.target.value)}
                />
                <small>JavaScript 원본 · {location.origin}</small>
                <div className="row">
                  {D.connected() ? (
                    <>
                      <button onClick={act(() => backup())}>
                        <RotateCw size={16} />
                        지금 동기화
                      </button>
                      <button
                        onClick={() => {
                          D.disconnect();
                          cloudState("연결 해제됨");
                        }}
                      >
                        연결 해제
                      </button>
                    </>
                  ) : (
                    <button
                      className="primary"
                      disabled={!client || !online}
                      onClick={act(connect)}
                    >
                      Google 연결 및 동기화
                    </button>
                  )}
                </div>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={auto}
                    onChange={(e) => {
                      automatic(e.target.checked);
                      localStorage.setItem(
                        pref + "auto",
                        e.target.checked ? "1" : "0",
                      );
                    }}
                  />
                  변경·화면 복귀·재연결 시 자동 동기화
                </label>
                <p>
                  {cloud ||
                    "내 Drive에 대화와 이미지가 포함된 비공개 ZIP 사본을 만듭니다. 변경 이력은 이전 백업을 덮어쓰지 않습니다."}
                </p>
                {conflict && (
                  <div className="warn">
                    <h3>충돌 해결</h3>
                    <p>
                      각 파일을 먼저 보관한 뒤 사용할 사본을 선택하세요. 자동
                      병합하지 않습니다.
                    </p>
                    <button onClick={act(() => backup({ ids: conflict }))}>
                      이 기기 사본 사용
                    </button>
                    {conflict.map((x, i) => (
                      <div className="row" key={x}>
                        <button
                          onClick={act(async () =>
                            download(
                              pack(await pull(x)),
                              "Drive-" + i + ".zip",
                            ),
                          )}
                        >
                          사본 {i + 1} 받기
                        </button>
                        <button
                          onClick={act(() => backup({ ids: conflict, id: x }))}
                        >
                          사본 {i + 1} 사용
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section>
                <h3>홈 화면에 설치</h3>
                {install ? (
                  <button
                    onClick={() => {
                      install.prompt();
                      setInstall(null);
                    }}
                  >
                    설치하기
                  </button>
                ) : (
                  <p>
                    Chrome 메뉴에서 홈 화면에 추가 또는 앱 설치를 선택하세요.
                  </p>
                )}
                <small>Routine Mobile 0.1.0</small>
              </section>
            </>
          )}
        </main>
      )}
      <nav>
        {pages.map(([p, I]) => (
          <button
            key={p}
            aria-current={page === p ? "page" : undefined}
            onClick={() => go(p)}
          >
            <I size={21} />
            {p}
          </button>
        ))}
      </nav>
      <dialog ref={dialog} onCancel={close}>
        <div className="line">
          <h2>{sheet}</h2>
          {icon("닫기", X, close)}
        </div>
        {sheet === "캐릭터 설정" && (
          <form
            onSubmit={form(async (a) => {
              const file = await pic(a.portrait),
                profile = a.md?.size ? await a.md.text() : a.profile;
              if (!a.name.trim() || !profile.trim() || profile.length > 30000)
                throw Error(
                  "이름과 설정을 확인하세요. 설정은 최대 3만 자입니다.",
                );
              await change(
                (d) => {
                  const row = editing
                    ? d.characters.find((x) => x.id === editing.id)
                    : { id: id(), expressions: [], portrait: "" };
                  Object.assign(row, {
                    name: a.name.trim(),
                    profile,
                    address: a.address,
                    relationship: a.relationship,
                  });
                  if (file) row.portrait = file.name;
                  if (!editing) d.characters.push(row);
                  d.selected = row.id;
                },
                [file],
              );
              go("대화");
            })}
          >
            <Field
              label="이름"
              name="name"
              required
              maxLength={80}
              defaultValue={editing?.name}
            />
            <Field
              label="성격과 말투"
              name="profile"
              rows={6}
              defaultValue={editing?.profile}
            />
            <Field
              label="설정 파일로 대체 · MD 또는 TXT"
              type="file"
              name="md"
              accept=".md,.txt"
            />
            <Field
              label="나를 부르는 호칭"
              name="address"
              defaultValue={editing?.address}
            />
            <Field
              label="관계"
              name="relationship"
              defaultValue={editing?.relationship}
            />
            <Field
              label="기본 이미지"
              type="file"
              name="portrait"
              accept="image/jpeg,image/png,image/webp"
            />
            <button className="primary">저장하고 대화하기</button>
            {editing && (
              <button
                type="button"
                onClick={act(async () => {
                  if (confirm("캐릭터와 해당 대화, 기억을 삭제할까요?")) {
                    await change((d) => {
                      d.characters = d.characters.filter(
                        (x) => x.id !== editing.id,
                      );
                      if (d.selected === editing.id)
                        d.selected = d.characters[0]?.id || "";
                      for (const t of [
                        d.history,
                        d.memories,
                        d.cursor,
                        d.bonds,
                      ])
                        for (const j of Object.keys(t || {}))
                          if (
                            j === editing.id ||
                            j.startsWith('["' + editing.id + '",')
                          )
                            delete t[j];
                    });
                    close();
                  }
                })}
              >
                캐릭터 삭제
              </button>
            )}
          </form>
        )}
        {sheet === "세계관과 내 배역" && (
          <Scene s={s} form={form} change={change} />
        )}
        {sheet === "루틴 설정" && (
          <form
            onSubmit={form(async (a) => {
              if (!a.name.trim()) throw Error("이름을 입력하세요.");
              await change((d) => {
                let r = editing
                  ? d.routines.find((x) => x.id === editing.id)
                  : {
                      id: id(),
                      method: "report",
                      start: 0,
                      difficulty: "보통",
                    };
                Object.assign(r, {
                  revision: id(),
                  name: a.name.trim(),
                  description: a.description,
                  target: +a.target,
                  reward: +a.reward,
                  schedule: a.end ? "due" : "day",
                  end: a.end
                    ? +a.end.slice(0, 2) * 60 + +a.end.slice(-2)
                    : 1440,
                });
                if (!editing) d.routines.push(r);
              });
            })}
          >
            <Field
              label="루틴 이름"
              name="name"
              defaultValue={editing?.name}
              maxLength={80}
              required
            />
            <Field
              label="내용"
              name="description"
              defaultValue={editing?.description}
            />
            <Field
              label="목표 횟수"
              name="target"
              type="number"
              min={1}
              max={999}
              required
              defaultValue={editing?.target || 1}
            />
            <Field
              label="보상 포인트"
              name="reward"
              type="number"
              min={0}
              max={10000}
              required
              defaultValue={editing?.reward ?? 20}
            />
            <Field
              label="마감 · 비우면 자정"
              name="end"
              type="time"
              defaultValue={editing?.end < 1440 ? clock(editing.end) : ""}
            />
            <button className="primary">루틴 저장</button>
            {editing && (
              <button
                type="button"
                onClick={act(async () => {
                  if (confirm("이 루틴을 삭제할까요?")) {
                    await change(
                      (d) =>
                        (d.routines = d.routines.filter(
                          (x) => x.id !== editing.id,
                        )),
                    );
                    close();
                  }
                })}
              >
                삭제
              </button>
            )}
          </form>
        )}
        {sheet === "기억 추가" && (
          <form onSubmit={form((a) => change((d) => C.append(d, k, [a])))}>
            <Field
              label="폴더"
              name="folder"
              maxLength={100}
              defaultValue={today}
            />
            <label>
              분류
              <select name="type">
                <option>기억</option>
                <option>관계</option>
                <option>설정</option>
              </select>
            </label>
            <Field label="기억할 내용" required rows={5} name="text" />
            <button className="primary">기억 저장</button>
          </form>
        )}
        {sheet === "나눈 이야기" && (
          <>
            <Field
              label="대화 검색"
              type="search"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <button
              onClick={() =>
                download(
                  list
                    .map(
                      (m) =>
                        "## " +
                        (m.role === "user" ? "나" : c?.name) +
                        " · " +
                        fmt(m.at) +
                        "\n\n" +
                        m.content,
                    )
                    .join("\n\n"),
                  "Routine.md",
                )
              }
            >
              MD 저장
            </button>
            {list.map(
              (m, i) =>
                m.content.includes(q) && (
                  <article key={i} className={m.role}>
                    <div className="line">
                      <small>
                        {m.role === "user" ? "나" : c?.name} · {fmt(m.at)}
                      </small>
                      {icon(
                        "메시지 삭제",
                        Trash2,
                        act(async () => {
                          if (confirm("메시지를 지울까요?"))
                            await change((d) => {
                              d.history[k].splice(i, 1);
                              if (d.cursor?.[k] > i) d.cursor[k]--;
                            });
                        }),
                      )}
                    </div>
                    <Rich text={m.content} />
                    {m.files?.map(
                      (x, n) =>
                        x.image && (
                          <Photo
                            key={n}
                            name={x.image}
                            bytes={files["assets/" + x.image]}
                          />
                        ),
                    )}
                    {m.sources?.map(
                      (x) =>
                        /^https:\/\//.test(x.url) && (
                          <a
                            key={x.url}
                            target="_blank"
                            rel="noreferrer"
                            href={x.url}
                          >
                            {x.title}
                          </a>
                        ),
                    )}
                  </article>
                ),
            )}
            {!list.length && <p>아직 대화가 없어요.</p>}
          </>
        )}
        {sheet === "포인트 내역" && (
          <>
            <h2>{s.wallet} P</h2>
            {s.ledger
              .slice()
              .reverse()
              .map((x, i) => (
                <p key={i}>
                  {fmt(x.at)} · {x.name} {x.amount} P
                </p>
              ))}
          </>
        )}
        {sheet === "부탁하기" && (
          <>
            <p>현재 {s.wallet} P · 실행에 실패하거나 거절되면 환불됩니다.</p>
            <Field
              label="애칭 또는 직접 부탁할 내용"
              value={manual}
              onChange={(e) => paste(e.target.value)}
            />
            {Object.entries({
              pamper: "어리광",
              nya: "냥 말투",
              letter: "편지 받기",
              nickname: "애칭",
              custom: "직접 부탁",
            }).map(([kind, label]) => (
              <button
                key={kind}
                disabled={!available || busy}
                onClick={act(async () => {
                  await buy(kind, manual);
                  close();
                })}
              >
                {label} · {C.prices[kind] ?? "가격 제안"} P
              </button>
            ))}
            {!available && <p>로컬판 ChatGPT 연결이 필요합니다.</p>}
            <h3>편지함</h3>
            {s.letters
              .filter((x) => x.character === c?.id)
              .map((x) => (
                <p key={x.id}>{x.text}</p>
              ))}
          </>
        )}
        {sheet === "ChatGPT로 이어서 대화" && c && (
          <>
            <p>
              기기에는 메시지가 저장됐어요. 자동 답변은 로컬판에서 계정을
              연결하세요. 수동으로 이어갈 때는 캐릭터 설정, 기억과 최근 대화를
              포함한 요청을 복사하세요. 사진은 별도로 첨부해야 합니다.
            </p>
            <button
              onClick={act(async () => {
                const { instructions, input } = requestBody(s);
                await navigator.clipboard.writeText(
                  instructions + "\n" + JSON.stringify(input),
                );
                tell("요청을 복사했어요.");
              })}
            >
              대화 요청 복사
            </button>
            <a href="https://chatgpt.com/" target="_blank" rel="noreferrer">
              ChatGPT 열기 ↗
            </a>
            <Field
              label="받은 답변"
              rows={5}
              value={manual}
              onChange={(e) => paste(e.target.value)}
            />
            <button
              className="primary"
              disabled={!manual.trim()}
              onClick={act(async () => {
                const f = C.frame(manual, c),
                  r = requestBody(s).catalog.find(
                    (x) => x.id === f.proposal?.id,
                  );
                if (!f.text.trim()) throw Error("답변 내용을 확인하세요.");
                await change((d) =>
                  d.history[k].push({
                    role: "assistant",
                    at: Date.now(),
                    content: f.text,
                    expression: f.expression,
                    offer: r
                      ? {
                          id: r.routine_id,
                          date: today,
                          count: r.expected,
                          quantity: f.proposal.quantity,
                          revision: r.revision,
                        }
                      : null,
                  }),
                );
                close();
              })}
            >
              답변 저장
            </button>
          </>
        )}
        {notice && <div className="notice">{notice}</div>}
      </dialog>
      {notice && !sheet && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
    </div>
  );
}
function clock(n) {
  return [Math.floor(n / 60), n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
function Scene({ s, form, change }) {
  const [ids, set] = useState({
    world: s.scene?.worldId || "",
    role: s.scene?.roleId || "",
  });
  return (
    <form
      onSubmit={form((a) =>
        change((d) => {
          const t = (d.scene ??= {});
          for (const k of ["world", "role"]) {
            const rows = (d[k + "s"] ??= []);
            let x = rows.find((r) => r.id === ids[k]);
            if (ids[k] === "new") {
              x = { id: id(), label: a[k], text: a[k + "Text"] };
              rows.push(x);
            }
            t[k + "Id"] = x?.id || "";
            t[k] = x ? [x.label, x.text].join("\n") : "";
          }
          t.shared = !!a.shared;
          t.place = a.place;
          t.time = a.time;
        }),
      )}
    >
      {["world", "role"].map((k) => (
        <div key={k}>
          <label>
            {k === "world" ? "세계관" : "내 배역"}
            <select
              value={ids[k]}
              onChange={(e) => set({ ...ids, [k]: e.target.value })}
            >
              <option value="">기본</option>
              {s[k + "s"]?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
              <option value="new">＋ 새로 만들기</option>
            </select>
          </label>
          {ids[k] === "new" && (
            <>
              <Field label="이름" name={k} required />
              <Field label="설정" name={k + "Text"} rows={3} />
            </>
          )}
        </div>
      ))}
      <Field label="장소" name="place" defaultValue={s.scene?.place} />
      <Field label="시각" name="time" defaultValue={s.scene?.time} />
      <label className="check">
        <input name="shared" defaultChecked={s.scene?.shared} type="checkbox" />
        같은 배역에서 세계관 간 기록 공유
      </label>
      <button className="primary">이야기 이어가기</button>
    </form>
  );
}
const root = createRoot(document.querySelector("#root"));
openDB()
  .then((initial) => root.render(<App initial={initial} />))
  .catch(() =>
    root.render(
      <p>
        저장 공간을 열지 못했어요. 브라우저의 사이트 저장 권한을 확인하세요.
      </p>,
    ),
  );
