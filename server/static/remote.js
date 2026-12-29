import { tv } from "./api.js";

// 電視遙控器：上方是電視的即時畫面，可以直接在畫面上滑動（方向）與輕點（確定）
const $ = s => document.querySelector(s);
const APPS = [["home", "首頁"], ["youtube", "YouTube"], ["weather", "天氣"], ["note", "便條"]];
const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const HOME = svg('<path d="M4 11.500 12 5l8 6.500V20H4z"/>'), FILL = svg('<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>'), PLAY = svg('<path d="M8.500 6v12l9-6z" fill="currentColor"/>'), PAUSE = svg('<path d="M8.500 6v12M15.500 6v12" stroke-width="3"/>');

export function createRemote({ segment, buzz, toast, watching, onFrame }) {
  const box = $("#tv"), note = $("#tvNote"), city = $("#tvCity select"), q = $("#tvQ");
  let T = null, close = null, guess = null, noteTimer;
  const send = (type, value) => tv.send(type, value).catch(e => toast(e.message));
  const key = k => { buzz(); send("key", k); };
  const app = () => guess ?? T?.app ?? "home";
  const tabs = segment($("#tvApps"), APPS, app, v => { guess = v; send("app", v); draw(); });

  function draw() {
    if (!T) return;
    const a = app(), playing = a === "youtube" && T.yt?.view === "play";
    box.classList.toggle("off", !T.on);
    $("#tvPower").setAttribute("aria-pressed", T.on);
    $("#tvInfo").textContent = T.error || (T.on && !T.live ? "電視啟動中" : !T.board ? "螢幕未連線" : "");
    tabs.sync();
    $("#tvFind").hidden = a !== "youtube";
    note.hidden = a !== "note";
    $("#tvCity").hidden = a !== "weather";
    if (document.activeElement !== note && !noteTimer) note.value = T.note;
    if (city.length !== T.cities.length) city.replaceChildren(...T.cities.map(c => new Option(c, c)));
    city.value = T.city;
    const alt = $("#tvAlt");
    alt.innerHTML = playing ? FILL : HOME;
    alt.dataset.k = playing ? "fill" : "home";
    alt.setAttribute("aria-label", playing ? "填滿畫面" : "首頁");
    const ok = $("#pad [data-k=ok]");
    ok.innerHTML = playing ? (T.yt.playing ? PAUSE : PLAY) : "OK";
    ok.setAttribute("aria-label", playing ? (T.yt.playing ? "暫停" : "播放") : "確定");
  }
  const state = s => { if (s.app === guess || !s.live) guess = null; T = s; draw(); };

  $("#tvPower").onclick = () => { if (T) { buzz(); T.on = !T.on; draw(); send("power", T.on); } };
  box.querySelectorAll(".remote [data-k],#tvAlt").forEach(b => (b.onclick = () => key(b.dataset.k)));
  // 長按音量會連續調整
  box.querySelectorAll("[data-k^=vol]").forEach(b => {
    let t;
    b.onpointerdown = () => { t = setTimeout(() => (t = setInterval(() => key(b.dataset.k), 180)), 450); };
    b.onpointerup = b.onpointercancel = b.onpointerleave = () => { clearTimeout(t); clearInterval(t); };
  });
  $("#tvFind").onsubmit = e => { e.preventDefault(); if (q.value.trim()) { buzz(); send("search", q.value.trim()); q.blur(); } };
  note.oninput = () => { clearTimeout(noteTimer); noteTimer = setTimeout(() => { noteTimer = 0; send("note", note.value); }, 350); };       // 邊寫，電視上就跟著出現
  city.onchange = () => { buzz(); send("city", city.value); };

  // 在畫面或方向盤上滑動：滑越遠走越多格
  for (const el of [$("#tvPic"), $("#pad")]) {
    let p = null, moved = false;
    el.addEventListener("pointerdown", e => { p = [e.clientX, e.clientY]; moved = false; if (el.id === "tvPic") el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", e => {
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1], far = moved ? 62 : 34;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < far) return;
      p = [e.clientX, e.clientY];
      moved = true;
      key(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
    });
    el.addEventListener("pointerup", () => { if (p && !moved && el.id === "tvPic") key("ok"); p = null; });
    el.addEventListener("pointercancel", () => (p = null));
    el.addEventListener("click", e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }

  tv.picture($("#tvPic"), () => !document.hidden && (box.open || watching()), onFrame);
  box.addEventListener("close", () => { close?.(); close = null; });
  return {
    box,
    open() {
      buzz();
      box.style.setProperty("--pull", "0px");
      box.showModal();
      box.scrollTop = 0;
      close ??= tv.state(state);
      tabs.sync();
    },
  };
}
