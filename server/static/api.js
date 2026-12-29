import { watch } from "./tvframes.js";

// 與 Flask 溝通：SSE 收狀態，POST 送指令。
const queue = {};       // 同一個項目只留最新的值，拖曳推桿時不會塞車

async function request(path, data) {
  let r;
  try {
    r = await fetch(path, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : { cache: "no-store" });
  } catch { throw new Error("連不到伺服器，請確認手機與電腦在同一個 WiFi"); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || "伺服器發生錯誤");
  return body;
}

export function send(path, data) {
  if (!data) return request(path);
  const q = (queue[path] ??= { busy: false, next: null, wait: [] });
  q.next = merge(q.next, data);
  return new Promise((ok, no) => { q.wait.push([ok, no]); if (!q.busy) flush(path, q); });
}
const merge = (a, b) => {
  const out = { ...a };
  for (const k in b) out[k] = b[k] && typeof b[k] === "object" ? merge(out[k], b[k]) : b[k];
  return out;
};
async function flush(path, q) {
  q.busy = true;
  while (q.next) {
    const data = q.next, wait = q.wait;
    q.next = null;
    q.wait = [];
    try { const s = await request(path, data); wait.forEach(w => w[0](s)); }
    catch (e) { wait.forEach(w => w[1](e)); }
  }
  q.busy = false;
}

// ── 電視遙控器 ──
let last = Promise.resolve();
export const tv = {
  send: (type, value) => (last = last.catch(() => {}).then(() => request("/api/tv", { type, value }))),        // 按鍵不能合併，照順序送
  state(cb) {                                              // 打開遙控器時才連線
    const es = new EventSource("/api/tv/stream");
    es.onmessage = e => cb(JSON.parse(e.data));
    return () => es.close();
  },
  picture(box, active, onFrame) {
    const img = new Image();
    img.alt = "電視目前的畫面";
    box.append(img);
    watch(url => { img.hidden = !url; if (url) { img.onload = () => onFrame(img); img.src = url; } else onFrame(null); }, active);
  },
};

export function connect(onState, onLink) {
  let es;
  const open = () => {
    es?.close();
    es = new EventSource("/api/stream");
    es.onmessage = e => { onLink("ok"); onState(JSON.parse(e.data)); };
    es.onerror = () => { onLink("server"); if (es.readyState === 2) setTimeout(open, 2000); };
  };
  open();
  addEventListener("visibilitychange", () => { if (!document.hidden && es.readyState !== 1) open(); });   // 手機解鎖後立刻重連
}
