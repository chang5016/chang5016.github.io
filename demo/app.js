import { createHouse } from "./house.js";
import { connect, send } from "./api.js";
import { createRemote } from "./remote.js";

const $ = s => document.querySelector(s);
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixC = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const css = c => `rgb(${c.map(Math.round).join(",")})`;
const buzz = () => navigator.vibrate?.(8);

// 每個情境一片天色：同一個天體，從太陽、夕陽、銀幕、月亮到一圈細環
const MODES = [
  { id: "normal", name: "一般", bg: "#7cc4ea", ink: "#0b2c3d", glow: "#fff3c4", day: 1, sun: "#fff6e6", yaw: 0.42, sky: { x: 2.1, y: 3.1, w: 1.15, h: 1.15, r: 9, ring: 0, bite: 0 }, disc: "#fffbe6" },
  { id: "movie", name: "觀影", bg: "#6b1426", ink: "#ffe4d6", glow: "#ffb9a0", day: 0.13, sun: "#ff9d8a", yaw: 0.34, sky: { x: 0, y: 1.9, w: 4.0, h: 2.35, r: 0.18, ring: 0, bite: 0 }, disc: "#e8b9a0" },
  { id: "sleep", name: "睡眠", bg: "#1a2560", ink: "#e6eaff", glow: "#f4eab8", day: 0.12, sun: "#9db4ff", yaw: 0.6, sky: { x: -1.9, y: 3.5, w: 1.15, h: 1.15, r: 9, ring: 0, bite: 1 }, disc: "#f6eec4" },
  { id: "away", name: "離家", bg: "#8fb39a", ink: "#10301f", glow: "#e6f3da", day: 0.62, sun: "#f1fff0", yaw: 0.3, sky: { x: 0, y: 1.0, w: 3.9, h: 3.9, r: 9, ring: 1, bite: 0 }, disc: "#eaf6e2" },
];
// 每盞燈 = 一個可以放大的區域。spot：樓層畫面上標籤指的位置；rgb：WS2812B，可調色溫與顏色
const LIGHTS = [
  { id: "entry", name: "玄關", area: "f1", rgb: true, spot: [0.15, 0.35, -0.2], cam: { x: 0.1, y: 0.85, z: -0.35, wide: 3.5, yaw: 0.16, pitch: 0.42 } },
  { id: "living", name: "客廳", area: "f1", rgb: true, spot: [-2.3, 0.9, 0], cam: { x: -2.2, y: 1.15, z: -0.2, wide: 3.9, yaw: 0.26, pitch: 0.4 } },
  { id: "dining", name: "餐廳", area: "f1", rgb: true, spot: [2.65, 1.2, 0.1], cam: { x: 2.6, y: 1.2, z: -0.4, wide: 3.8, yaw: 0.16, pitch: 0.42 } },
  { id: "washitsu", name: "和室", area: "f2", spot: [-2.3, 3.1, 0.5], cam: { x: -2.25, y: 3.35, z: 0, wide: 4.1, yaw: 0.28, pitch: 0.24 } },
  { id: "bedroom", name: "房間", area: "f2", spot: [0.55, 3.1, -0.9], cam: { x: 0.5, y: 3.35, z: -1, wide: 3.9, yaw: 0.1, pitch: 0.22 } },
  { id: "garage", name: "車庫", area: "garage", cam: { x: 2.75, y: 0.95, z: 1.9, wide: 4.2, yaw: 0.2, pitch: 0.36 } },
];
const AREAS = [
  { id: "f1", name: "一樓", cam: { x: 0.1, y: 0.9, z: 0.1, wide: 8.7, yaw: 0.26, pitch: 0.5 } },
  { id: "f2", name: "二樓", cam: { x: 0.1, y: 3.2, z: -0.2, wide: 8.7, yaw: 0.26, pitch: 0.34 } },
  { id: "garage", name: "車庫" },
];
AREAS.forEach(a => (a.zones = LIGHTS.filter(l => l.area === a.id)));
const AC_CAM = { x: 0.3, y: 3.6, z: -1.2, wide: 3.5, yaw: 0.16, pitch: 0.14 };

const WHITES = [["暖白", 2700], ["自然白", 4000], ["冷白", 6500]];
const COLORS = [["紅", "#ff2a1a"], ["橘", "#ff7a00"], ["黃", "#ffc400"], ["綠", "#1fd655"], ["青", "#00c8d7"], ["藍", "#1f5bff"], ["紫", "#8a3dff"], ["粉", "#ff4f9a"]];
// 與 server/engine.py 的 white() 相同
const white = k => { const t = k / 100, c = v => Math.round(clamp(v, 0, 255)); return [255, c(99.4708025861 * Math.log(t) - 161.1195681661), c(138.5177312231 * Math.log(t - 10) - 305.0447927307)]; };
const BULB = hex("#ffd9a0");
const colorOf = l => (l && "kelvin" in l ? (l.color ? hex(l.color) : white(l.kelvin)) : BULB);
const hue = h => { const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return "#" + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, "0")).join(""); };
const hueOf = c => { const [r, g, b] = hex(c), m = Math.max(r, g, b), d = m - Math.min(r, g, b); return !d ? 0 : Math.round(60 * (m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360; };

// 一般模式下，每盞燈由哪個感測器控制
const TRIGGERS = [["motion", "有人"], ["dark", "天暗"], ["both", "暗且有人"], ["fixed", "固定"]];
const SCENE = [["scene", "依情境"], ...TRIGGERS];        // 和室、房間：觀影後、起床後自動亮，直到有人
const AC_MODES = [["cool", "冷氣"], ["heat", "暖氣"], ["dry", "除濕"], ["fan", "送風"], ["auto", "自動"]];
const MODE_INDEX = Object.fromEntries(MODES.map((m, i) => [m.id, i]));
MODES.forEach(m => { m.bgC = hex(m.bg); m.inkC = hex(m.ink); m.glowC = hex(m.glow); m.discC = hex(m.disc).map(v => v / 255); });

let S = null;                    // 伺服器狀態
let linkState = "wait";          // wait | server | ok | demo
const hold = {};                 // 剛被手指調過的項目，短時間內不被伺服器舊值蓋掉
const held = k => performance.now() < (hold[k] || 0);
const touch = k => (hold[k] = performance.now() + 900);

// ── 建立畫面 ─────────────────────────────────────
const stations = $("#stations"), modesRail = $("#modes");
const slide = n => `<div class="slide"><h2 class="name" aria-label="${n}">${[...n].map(c => `<span aria-hidden="true">${c}</span>`).join("")}</h2></div>`;
// 情境排三份、停在中間那份，左右滑到哪裡都接得下去；停下來後再悄悄移回中間
const N = MODES.length;
modesRail.innerHTML = [0, 1, 2].map(() => MODES.map(m => slide(m.name)).join("")).join("");
[...modesRail.children].forEach((e, i) => { if (i < N || i >= N * 2) e.setAttribute("aria-hidden", "true"); });
const railAt = () => modesRail.scrollLeft / (modesRail.clientWidth || 1);
const jumpMode = i => (modesRail.scrollLeft = (N + i) * modesRail.clientWidth);
function goMode(i) {                                       // 走最近的方向
  const at = Math.round(railAt()), d = (((i - at) % N) + N) % N;
  toX(modesRail, at + (d > N / 2 ? d - N : d));
}
let restTimer;
modesRail.addEventListener("scroll", () => {
  clearTimeout(restTimer);
  restTimer = setTimeout(() => {
    const at = railAt(), i = Math.round(at);
    if (Math.abs(at - i) < 0.01 && (i < N || i >= N * 2)) jumpMode(i % N);
  }, 90);
}, { passive: true });
$("#pips").innerHTML = MODES.map(m => `<button type="button" aria-label="${m.name}"></button>`).join("");
$("#ruler").innerHTML = Array.from({ length: 15 }, () => "<i></i>").join("");

const toX = (rail, i) => rail.scrollTo({ left: i * rail.clientWidth, behavior: calm ? "auto" : "smooth" });
const toY = i => stations.scrollTo({ top: i * stations.clientHeight, behavior: calm ? "auto" : "smooth" });
[...$("#pips").children].forEach((b, i) => (b.onclick = () => goMode(i)));
const dock = [...document.querySelectorAll("#dock button")];
dock.forEach((b, i) => (b.onclick = () => {
  if (i && i === Math.round(pos.v)) return zoom(AREAS[i - 1], null);        // 再按一次：回到整層
  toY(i);
}));
const sheets = [...document.querySelectorAll("dialog")], anySheet = () => sheets.some(d => d.open);
document.addEventListener("keydown", e => {
  if (anySheet() || e.target.closest('[role="slider"]')) return;
  const st = Math.round(pos.v), dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (dir && !st) { e.preventDefault(); toX(modesRail, Math.round(railAt()) + dir); }
  if (dir && st) { e.preventDefault(); step(AREAS[st - 1], dir); }
  if (e.key === "Escape" && st) zoom(AREAS[st - 1], null);
  if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); toY(clamp(st + (e.key === "ArrowDown" ? 1 : -1), 0, 3)); }
});

// 推桿：整條都能拖，直向滑動仍然可以換頁
function slider(el, { label, min, max, step = 1, read, text, write, grad }) {
  el.classList.add("slider");
  if (grad) { el.classList.add("grad"); el.style.setProperty("--grad", grad); }
  el.innerHTML = `<b></b><b class="r"></b><div class="over" aria-hidden="true"><b></b><b class="r"></b></div>`;
  Object.entries({ role: "slider", tabindex: 0, "aria-valuemin": min, "aria-valuemax": max }).forEach(([k, v]) => el.setAttribute(k, v));
  let val = min, dragging = false, startX, startVal;
  const draw = v => {
    val = v;
    const name = typeof label === "function" ? label() : label, tx = text(v);
    el.style.setProperty("--v", (v - min) / (max - min));
    el.classList.toggle("zero", v === min);
    el.querySelectorAll("b").forEach((b, i) => (b.textContent = i % 2 ? tx : name));
    el.setAttribute("aria-valuenow", v);
    el.setAttribute("aria-valuetext", tx);
    el.setAttribute("aria-label", name);
  };
  const set = v => {
    v = clamp(Math.round(v / step) * step, min, max);
    if (v === val) return;
    if (v === min || v === max || max - min < 20) buzz();
    draw(v);
    write(v);
  };
  el.onpointerdown = e => { dragging = true; startX = e.clientX; startVal = val; el.setPointerCapture(e.pointerId); };
  el.onpointermove = e => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (!el.classList.contains("drag") && Math.abs(dx) < 5) return;
    el.classList.add("drag");
    set(startVal + (dx / el.clientWidth) * (max - min));
  };
  const end = e => {
    if (!dragging) return;
    if (e.type === "pointerup" && !el.classList.contains("drag")) {      // 輕點：直接跳到那個位置
      const r = el.getBoundingClientRect();
      set(min + clamp((e.clientX - r.left - 14) / (r.width - 28), 0, 1) * (max - min));
    }
    dragging = false;
    el.classList.remove("drag");
  };
  el.onpointerup = el.onpointercancel = end;
  el.onkeydown = e => {
    const big = Math.max(1, Math.round((max - min) / step / 10));
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: big, PageDown: -big }[e.key];
    if (d) { e.preventDefault(); set(val + d * step); }
    if (e.key === "Home") { e.preventDefault(); set(min); }
    if (e.key === "End") { e.preventDefault(); set(max); }
  };
  return { sync() { if (!dragging) draw(read()); } };
}

function stepper(name, { min, max, step, unit, read, write }) {
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = `<span></span><div class="step" role="group"><button type="button" aria-label="減少">−</button><output></output><button type="button" aria-label="增加">+</button></div>`;
  row.firstChild.textContent = name;
  row.querySelector(".step").setAttribute("aria-label", name);
  const [dn, up] = row.querySelectorAll("button"), out = row.querySelector("output");
  const sync = () => (out.textContent = read() + unit);
  const go = d => { const v = clamp(read() + d, min, max); if (v !== read()) { buzz(); write(v); sync(); } };
  dn.onclick = () => go(-step);
  up.onclick = () => go(step);
  return { row, sync };
}
function toggle(name, { read, write }) {
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = `<span></span><button type="button" class="sw" role="switch"></button>`;
  row.firstChild.textContent = name;
  const b = row.lastChild;
  b.setAttribute("aria-label", name);
  const sync = () => b.setAttribute("aria-checked", read());
  b.onclick = () => { buzz(); write(!read()); sync(); };
  return { row, sync };
}
function segment(el, options, read, write) {
  el.innerHTML = options.map(([, n]) => `<button type="button">${n}</button>`).join("");
  el.style.setProperty("--n", options.length);
  const bs = [...el.children];
  const sync = () => {
    const i = options.findIndex(o => o[0] === read());
    el.style.setProperty("--i", Math.max(0, i));
    bs.forEach((b, j) => b.setAttribute("aria-pressed", j === i));
  };
  bs.forEach((b, i) => (b.onclick = () => { buzz(); write(options[i][0]); sync(); }));
  return { sync };
}

// ── 情境 ─────────────────────────────────────────
const pos = { v: 0, m: 0 };
const modeAt = () => MODES[Math.round(pos.m) % N];

function post(path, data, key) {
  if (key) touch(key);
  send(path, data).then(apply, err => { toast(err.message); if (key) hold[key] = 0; send("/api/state").then(apply, render); });
}

const go = $("#go");
go.onclick = async e => {
  const m = modeAt();
  if (!S || go.dataset.s !== "ready") return;
  try {
    const next = await send("/api/mode", { mode: m.id });
    navigator.vibrate?.([10, 40, 18]);
    const r = go.getBoundingClientRect(), w = $("#wave");
    w.style.left = r.left + r.width / 2 + "px";
    w.style.top = r.top + r.height / 2 + "px";
    w.classList.remove("run");
    void w.offsetWidth;
    w.classList.add("run");
    house?.bump();
    apply(next);
  } catch (err) { toast(err.message); }
};

// ── 電燈 ─────────────────────────────────────────
function setLight(l, patch) {
  if (!S) return;
  const st = S.lights[l.id];
  if ("kelvin" in patch) st.color = null;
  Object.assign(st, patch);
  post("/api/light/" + l.id, patch, "light" + l.id);
  render();
}
const setLevel = (l, v) => setLight(l, v ? { on: true, level: v } : { on: false });
const level = l => { const st = S?.lights[l.id]; return st?.on ? st.level : 0; };
const pct = v => (v ? v + "%" : "關");

function swatches(el, zone) {
  const items = [...WHITES.map(([n, k]) => [n, { kelvin: k }, css(white(k))]), ...COLORS.map(([n, c]) => [n, { color: c }, c])];
  const bs = items.map(([n, patch, c]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.style.setProperty("--c", c);
    b.setAttribute("aria-label", n);
    b.onclick = () => { buzz(); setLight(zone(), { on: true, ...patch }); };
    return b;
  });
  el.replaceChildren(...bs);
  return () => {
    const st = S?.lights[zone().id];
    bs.forEach((b, i) => { const p = items[i][1]; b.setAttribute("aria-pressed", !!st && (p.color ? st.color === p.color : !st.color && st.kelvin === p.kelvin)); });
  };
}

// 每一層：先看整層，點區域再放大
for (const a of AREAS) {
  const sec = $(`[data-area=${a.id}]`), q = c => sec.querySelector(c);
  sec.append($("#areaTpl").content.cloneNode(true));
  a.sec = sec;
  a.sel = a.zones.length === 1 ? 0 : null;
  a.last = 0;                                              // 縮回整層時，面板淡出前仍顯示原本的區域
  const zone = () => a.zones[a.sel ?? a.last], single = a.zones.length === 1;
  q(".floor h2").textContent = a.name;
  q(".back").hidden = single;
  if (single) sec.classList.add("in");
  q(".back").onclick = () => zoom(a, null);
  const allOn = () => a.zones.some(l => S?.lights[l.id].on);
  q(".all").setAttribute("aria-label", a.name + "全部電燈");
  q(".all").onclick = () => { if (!S) return; buzz(); const on = !allOn(); a.zones.forEach(l => setLight(l, { on })); };
  a.spots = single ? [] : a.zones.map((l, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "spot";
    b.innerHTML = "<i></i>";
    b.append(l.name);
    b.onclick = () => { buzz(); zoom(a, i); };
    q(".spots").append(b);
    return b;
  });
  if (a.id === "f2") {                                     // 和室裡的電視：開啟遙控器
    const b = document.createElement("button");
    b.type = "button";
    b.className = "spot";
    b.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="4.500" width="18" height="12.500" rx="2"/><path d="M8.500 20.500h7"/></svg>電視';
    b.onclick = () => remote.open();
    q(".spots").append(b);
    a.spots.push(b);
    q(".tvBtn").onclick = () => remote.open();
  }
  const dim = slider(q(".dim"), { label: "亮度", min: 0, max: 100, read: () => level(zone()), text: pct, write: v => setLevel(zone(), v) });
  q(".power").onclick = () => { if (S) { buzz(); setLight(zone(), { on: !S.lights[zone().id].on }); } };
  const colors = a.zones[0].rgb ? swatches(q(".swatches"), zone) : () => {};
  q(".more").hidden = !a.zones[0].rgb;
  q(".more").onclick = () => lightSheet(zone());
  a.sync = () => {
    const l = zone(), st = S?.lights[l.id], c = css(colorOf(st));
    q(".zone h2").textContent = l.name;
    q(".dim").style.setProperty("--c", c);
    q(".power").setAttribute("aria-pressed", !!st?.on);
    q(".all").setAttribute("aria-pressed", allOn());
    q(".tvBtn").hidden = l.id !== "washitsu";
    a.zones.forEach((z, i) => { const b = a.spots[i]; if (!b) return; const s = S?.lights[z.id]; b.style.setProperty("--c", css(colorOf(s))); b.classList.toggle("dark", !s?.on); });
    dim.sync();
    colors();
  };
  // 放大後左右滑：換到隔壁區域
  let t0 = null;
  sec.addEventListener("touchstart", e => { t0 = e.target.closest(".deck") || e.touches.length > 1 ? null : e.touches[0]; }, { passive: true });
  sec.addEventListener("touchend", e => {
    if (!t0) return;
    const dx = e.changedTouches[0].clientX - t0.clientX, dy = e.changedTouches[0].clientY - t0.clientY;
    t0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(a, dx < 0 ? 1 : -1);
  }, { passive: true });
}
function zoom(a, i, dir = 0) {
  if (a.zones.length === 1 || a.sel === i) return;
  const from = a.sel;
  a.sel = i;
  if (i !== null) {
    a.last = i;
    const h = a.sec.querySelector(".zone h2");
    h.classList.remove("pop");
    void h.offsetWidth;
    h.style.setProperty("--from", dir < 0 ? "-30px" : "30px");
    h.classList.add("pop");
  }
  a.sec.classList.toggle("in", i !== null);
  a.sync();
}
// 左右順序照房子：客廳、玄關、餐廳
const ORDER = { f1: [1, 0, 2], f2: [0, 1], garage: [0] };
function step(a, dir) {
  if (a.sel === null) return;
  const o = ORDER[a.id], n = (o.indexOf(a.sel) + dir + o.length) % o.length;
  if (o.length > 1) { buzz(); zoom(a, o[n], dir); }
}

const TV_SPOT = [-2.35, 4.32, -1.25];
const KGRAD = `linear-gradient(90deg,${[2200, 3000, 4000, 5000, 6500].map(k => css(white(k))).join(",")})`;
const HGRAD = `linear-gradient(90deg,${[0, 60, 120, 180, 240, 300, 359].map(hue).join(",")})`;
function lightSheet(l) {
  if (!S) return;
  const st = () => S.lights[l.id], body = $("#sheetBody"), els = [];
  const block = (name, opts) => {
    const cap = document.createElement("div"), el = document.createElement("div");
    cap.className = "cap";
    cap.innerHTML = "<span></span><b></b>";
    cap.firstChild.textContent = name;
    els.push(cap, el);
    const s = slider(el, { label: name, ...opts });
    return () => { s.sync(); cap.lastChild.textContent = opts.note(); opts.look?.(el); };
  };
  const sw = document.createElement("div");
  sw.className = "swatches";
  const bright = block("亮度", { min: 0, max: 100, read: () => level(l), text: pct, note: () => pct(level(l)), write: v => setLevel(l, v), grad: "linear-gradient(90deg,#0b1218,#fff)", look: el => el.style.setProperty("--knob", css(colorOf(st()))) });
  const kelvin = block("色溫", { min: 2200, max: 6500, step: 100, read: () => st().kelvin, text: v => v + "K", note: () => (st().color ? "" : st().kelvin + "K"), write: v => setLight(l, { on: true, kelvin: v }), grad: KGRAD, look: el => { el.classList.toggle("idle", !!st().color); el.style.setProperty("--knob", css(white(st().kelvin))); } });
  const tint = block("顏色", { min: 0, max: 359, read: () => (st().color ? hueOf(st().color) : 0), text: v => v + "°", note: () => "", write: v => setLight(l, { on: true, color: hue(v) }), grad: HGRAD, look: el => { el.classList.toggle("idle", !st().color); el.style.setProperty("--knob", st().color || "#fff"); } });
  body.replaceChildren(sw, ...els);
  sheetSync = [swatches(sw, () => l), bright, kelvin, tint];
  showSheet(l.name, null, true);
}

// ── 空調 ─────────────────────────────────────────
const ruler = $("#ruler");
let rulerBusy = 0, rulerSeen = -1;
const setAc = patch => { if (!S) return; Object.assign(S.ac, patch); post("/api/ac", patch, "ac"); render(); };
const rulerTo = (t, smooth) => ruler.scrollTo({ left: (t - 16) * 24, behavior: smooth && !calm ? "smooth" : "auto" });
["pointerdown", "wheel", "touchstart"].forEach(n => ruler.addEventListener(n, () => (rulerBusy = performance.now() + 1500), { passive: true }));
ruler.addEventListener("scroll", () => {
  const i = clamp(Math.round(ruler.scrollLeft / 24), 0, 14);
  if (i === rulerSeen) return;
  rulerSeen = i;
  [...ruler.children].forEach((c, j) => c.classList.toggle("at", j === i));
  if (performance.now() < rulerBusy && S && S.ac.temp !== 16 + i) {
    rulerBusy = performance.now() + 1500;
    buzz();
    S.ac.temp = 16 + i;
    $("#acTemp").textContent = 16 + i;
    ruler.setAttribute("aria-valuenow", 16 + i);
    post("/api/ac", { temp: 16 + i }, "ac");
  }
}, { passive: true });
ruler.onkeydown = e => {
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (d && S) { e.preventDefault(); e.stopPropagation(); setAc({ temp: clamp(S.ac.temp + d, 16, 30) }); }
};
const fanText = v => (v ? String(v) : "自動"), fanRead = a => (a === "auto" || !a ? 0 : a);
const fan = slider($("#fan"), { label: "風量", min: 0, max: 8, read: () => fanRead(S?.ac.fan), text: fanText, write: v => setAc({ fan: v || "auto" }) });
const acMode = segment($("#acMode"), AC_MODES, () => S?.ac.mode, v => setAc({ mode: v }));
$("#acPower").onclick = () => { if (S) { buzz(); setAc({ on: !S.ac.on }); } };
const nudge = d => { if (S) { buzz(); setAc({ temp: clamp(S.ac.temp + d, 16, 30) }); } };
$("#acDown").onclick = () => nudge(-1);
$("#acUp").onclick = () => nudge(1);
// 右上角的溫濕度與空調：點一下，鏡頭飛到冷氣，下方出現細部調整
const acSheet = $("#ac");
$("#climate").onclick = () => { if (!S) return; buzz(); acSheet.style.setProperty("--pull", "0px"); acSheet.showModal(); rulerBusy = 0; rulerTo(S.ac.temp); render(); };
const AC_ICON = { cool: "M12 3v18M4.200 7.500l15.600 9M4.200 16.500l15.600-9", heat: "M12 21c-3.500 0-6-2.300-6-5.600 0-3.900 3.800-5.200 4.200-10.400 3.600 2 7.800 5.900 7.800 10.400 0 3.300-2.500 5.600-6 5.600z", dry: "M12 3.500c3.500 4.200 5.500 7.200 5.500 10a5.500 5.500 0 0 1-11 0c0-2.800 2-5.800 5.500-10z", fan: "M3 9h11a2.800 2.800 0 1 0-2.700-3.500M3 13h15a2.600 2.600 0 1 1-2.500 3.400", auto: "M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 4v4h-4" };

// ── 自動化 ───────────────────────────────────────
const setRule = (k, v) => { S.rules[k] = v; post("/api/rules", { [k]: v }, "rules"); };
const rule = (name, k, o) => stepper(name, { ...o, read: () => S?.rules[k] ?? o.min, write: v => setRule(k, v) });
const flag = (name, k) => toggle(name, { read: () => !!S?.rules[k], write: v => S && setRule(k, v) });
// 感測器即時狀態；線上預覽可以點一下模擬
const EYES = [
  ["motion", "有人", "沒人", '<circle cx="12" cy="6.500" r="3"/><path d="M5.500 20.500c.4-5 2.700-7.500 6.500-7.500s6.100 2.500 6.500 7.500"/>'],
  ["dark", "天暗", "天亮", '<circle cx="12" cy="12" r="4"/><path d="M12 3v1.500M12 19.500V21M3 12h1.500M19.500 12H21M5.600 5.600l1.100 1.100M17.300 17.300l1.100 1.100M5.600 18.400l1.100-1.100M17.300 6.700l1.100-1.100"/>'],
];
$("#autoBtn").onclick = () => {
  if (!S) return;
  buzz();
  const chips = document.createElement("div");
  chips.className = "chips";
  const eyes = EYES.map(([k, yes, no, icon]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = "s-" + k;
    b.innerHTML = `<svg viewBox="0 0 24 24">${icon}</svg><b></b>`;
    b.disabled = linkState !== "demo";
    b.onclick = () => { buzz(); post("/api/sensor", { [k]: !S.sensors[k] }); };
    chips.append(b);
    return () => { const v = S.sensors[k]; b.lastElementChild.textContent = v == null ? "未連線" : v ? yes : no; b.classList.toggle("lit", v === true); };
  });
  const items = [
    flag("沒人時自動離家或睡眠", "auto_idle"), flag("天亮時自動起床", "auto_wake"),
    rule("沒人後關燈", "pir_hold", { min: 5, max: 600, step: 5, unit: "秒" }),
    rule("沒人後切換情境", "idle_after", { min: 10, max: 3600, step: 10, unit: "秒" }),
    rule("車離開後切換離家", "leave_after", { min: 5, max: 900, step: 5, unit: "秒" }),
    rule("離家開始除濕", "humid_on", { min: 40, max: 95, step: 5, unit: "%" }),
    rule("離家停止除濕", "humid_off", { min: 30, max: 90, step: 5, unit: "%" }),
    toggle("模擬車輛在車庫", { read: () => !!S?.vehicle, write: v => { if (S) { S.vehicle = v; post("/api/vehicle", { present: v }, "vehicle"); } } }),
  ];
  const nodes = [chips, ...items.map(i => i.row)];
  if (canInstall()) nodes.push(Object.assign(document.createElement("button"), { type: "button", className: "wide", textContent: "放到手機主畫面", onclick: () => { sheet.close(); installer ? nativeInstall() : openHow(); } }));
  $("#sheetBody").replaceChildren(...nodes);
  sheetSync = [...eyes, ...items.map(i => i.sync)];
  showSheet("自動", null);
};

// ── 調整情境 ─────────────────────────────────────
const sheet = $("#sheet");
let sheetSync = [];
function openSheet(m) {
  if (!S) return;
  const p = () => S.presets[m.id], body = $("#sheetBody");
  body.textContent = "";
  sheetSync = [];
  const save = patch => post("/api/preset/" + m.id, patch, "preset");
  for (const l of LIGHTS) {
    const row = document.createElement("div"), el = document.createElement("div");
    row.className = "pick";
    row.append(el);
    const get = () => p().lights[l.id], byPir = () => typeof get() === "string";
    const put = v => { p().lights[l.id] = v; save({ lights: { [l.id]: v } }); sync(); };
    const s = slider(el, { label: l.name, min: 0, max: 100, read: () => (byPir() ? 0 : get()), text: v => (v ? v + "%" : "關"), write: put });
    let pick;
    if (m.id === "normal") {                               // 名稱、控制方式；選「固定」才出現亮度
      const name = document.createElement("h3"), seg = document.createElement("div");
      name.textContent = l.name;
      const list = l.id === "washitsu" || l.id === "bedroom" ? SCENE : TRIGGERS;
      seg.className = "seg four";
      seg.setAttribute("role", "group");
      seg.setAttribute("aria-label", l.name + "控制方式");
      pick = segment(seg, list, () => (byPir() ? get() : "fixed"), v => put(v === "fixed" ? 0 : v));
      body.append(name, seg);
    }
    const sync = () => { s.sync(); pick?.sync(); row.hidden = byPir(); };
    sheetSync.push(sync);
    body.append(row);
  }
  if (m.id !== "away") {
    const put = patch => { Object.assign(p().ac, patch); save({ ac: patch }); sheetSync.forEach(f => f()); };
    const power = toggle("空調", { read: () => p().ac.on, write: v => put({ on: v }) });
    power.row.className = "part";
    const box = document.createElement("div");
    const temp = stepper("溫度", { min: 16, max: 30, step: 1, unit: "°", read: () => p().ac.temp, write: v => put({ temp: v }) });
    const seg = document.createElement("div");
    seg.className = "seg";
    const sg = segment(seg, AC_MODES, () => p().ac.mode, v => put({ mode: v }));
    const pick = document.createElement("div"), f = document.createElement("div");
    pick.className = "pick";
    pick.append(f);
    const fs = slider(f, { label: "風量", min: 0, max: 8, read: () => fanRead(p().ac.fan), text: fanText, write: v => put({ fan: v || "auto" }) });
    box.append(seg, pick, temp.row);
    body.append(power.row, box);
    sheetSync.push(power.sync, temp.sync, sg.sync, fs.sync, () => { box.className = p().ac.on ? "" : "dimmed"; box.inert = !p().ac.on; });
  }
  showSheet(m.name, () => { buzz(); send(`/api/preset/${m.id}/reset`, {}).then(s => { hold.preset = 0; apply(s); }, e => toast(e.message)); });
}
function showSheet(title, reset, clear = false) {
  $("#sheetName").textContent = title;
  $("#reset").hidden = !reset;
  $("#reset").onclick = reset;
  sheet.classList.toggle("clear", clear);                  // clear：背景不變暗，看得到房子即時變化
  sheetSync.forEach(f => f());
  sheet.style.setProperty("--pull", "0px");
  sheet.showModal();
  sheet.scrollTop = 0;
}
$("#tune").onclick = () => openSheet(modeAt());
$("#close").onclick = () => sheet.close();
for (const d of sheets) {
  d.addEventListener("click", e => { const r = d.getBoundingClientRect(); if (e.target === d && (e.clientY < r.top || e.clientX > r.right || e.clientX < r.left)) d.close(); });
  const g = d.querySelector(".grab");
  if (!g) continue;
  let y0 = null, dy = 0;
  g.onpointerdown = e => { y0 = e.clientY; dy = 0; g.setPointerCapture(e.pointerId); d.classList.add("drag"); };
  g.onpointermove = e => { if (y0 !== null) d.style.setProperty("--pull", (dy = Math.max(0, e.clientY - y0)) + "px"); };
  g.onpointerup = g.onpointercancel = () => { y0 = null; d.classList.remove("drag"); if (dy > 90) d.close(); else d.style.setProperty("--pull", "0px"); };
}

// ── 狀態同步 ─────────────────────────────────────
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 2800);
}

let firstState = true;
function apply(next) {
  const old = S;
  S = next;
  if (old) {
    for (const l of LIGHTS) if (held("light" + l.id)) S.lights[l.id] = old.lights[l.id];
    for (const k of ["ac", "rules", "vehicle"]) if (held(k)) S[k] = old[k];
    if (held("preset")) S.presets = old.presets;
  }
  if (firstState) {
    firstState = false;
    jumpMode(MODE_INDEX[S.mode]);
  } else if (old && old.mode !== S.mode && !sheet.open) goMode(MODE_INDEX[S.mode]);   // 自動切換時，畫面跟著走
  render();
}

let settle;
function render() {
  const lk = $("#link");
  lk.textContent = { wait: "連線中", server: "伺服器離線", demo: "示範" }[linkState] || (S?.online ? "已連線" : "未連線");
  lk.classList.toggle("off", !(linkState === "demo" || (linkState === "ok" && S?.online)));
  if (!S) return;
  const { temp, humid } = S.sensors, ac = S.ac;
  $("#room").textContent = "";
  if (temp != null) $("#room").append(Object.assign(document.createElement("span"), { textContent: Math.round(temp) + "°" }));
  if (humid != null) $("#room").append(Object.assign(document.createElement("span"), { textContent: humid + "%" }));
  $("#acNow").innerHTML = `<svg viewBox="0 0 24 24"><path d="${AC_ICON[ac.mode] || ""}"/></svg>${ac.on ? Number(ac.temp) + "°" : "關"}`;
  $("#acNow").classList.toggle("off", !ac.on);
  $("header").classList.toggle("lost", $("#link").classList.contains("off"));
  $("#climate").setAttribute("aria-label", `${temp == null ? "" : `室溫 ${temp} 度，濕度 ${humid}%，`}空調${ac.on ? ` ${ac.temp} 度` : "關閉"}，點選調整`);
  modeUi();
  AREAS.forEach(a => a.sync());
  if (!S.tv?.on) house?.screen(null);
  acSheet.classList.toggle("off", !ac.on);
  $("#acTemp").textContent = ac.temp;
  $("#acPower").setAttribute("aria-pressed", ac.on);
  ruler.setAttribute("aria-valuenow", ac.temp);
  if (acSheet.open && performance.now() > rulerBusy && Math.round(ruler.scrollLeft / 24) !== S.ac.temp - 16) rulerTo(ac.temp, true);
  if (rulerSeen < 0 && acSheet.open) ruler.dispatchEvent(new Event("scroll"));
  fan.sync();
  acMode.sync();
  if (sheet.open) sheetSync.forEach(f => f());
  clearTimeout(settle);                                    // 保護時間過後，再以伺服器的值校正一次
  if (Object.keys(hold).some(held)) settle = setTimeout(() => send("/api/state").then(apply, () => {}), 1000);
}
function modeUi() {
  const m = modeAt();
  [...$("#pips").children].forEach((b, i) => (i === MODE_INDEX[m.id] ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  if (!S) { go.dataset.s = "no"; go.setAttribute("aria-disabled", true); go.firstChild.textContent = "等待連線"; return; }
  const s = m.id === S.mode ? "on" : "ready";
  go.dataset.s = s;
  go.setAttribute("aria-disabled", s !== "ready");
  go.firstChild.textContent = { on: "使用中", ready: "切換到" + m.name }[s];
}

// ── 捲動 → 房子、天色、文字 ───────────────────────
let house = null;
try { house = createHouse($("#house"), calm); } catch (e) { console.warn("無法顯示立體模型", e); }

const remote = createRemote({ segment, buzz, toast, watching: () => !!S?.tv?.on && lastSt === 2, onFrame: img => house?.screen(img) });
const root = document.documentElement.style, meta = $('meta[name="theme-color"]');
const lerpKey = (list, t, f) => { const i = clamp(Math.floor(t), 0, list.length - 1), j = Math.min(i + 1, list.length - 1), k = t - i; return f(list[i], list[j], k * k * (3 - 2 * k)); };
let lastMode = -1, lastSt = -1, lastBg = "", lastVeil = 0, tPrev = 0, acK = 0, fast = 0;

function spread(rail, p) {
  if (rail._p === p) return;
  rail._p = p;
  [...rail.children].forEach((s, i) => {
    const d = i - p, a = Math.abs(d);
    if (a > 1.05) return;
    const h = s.firstChild, n = h.children.length;
    h.style.opacity = 1 - Math.min(1, a * 1.25);
    [...h.children].forEach((c, j) => (c.style.transform = calm ? "" : `translateX(${(j - (n - 1) / 2) * a * 90 + d * 60}px) translateY(${a * (j % 2 ? -46 : 46)}px) rotate(${d * (j % 2 ? -14 : 14)}deg)`));
  });
}

const sensed = t => ({ scene: false, motion: !!S.sensors.motion, dark: !!S.sensors.dark, both: !!(S.sensors.motion && S.sensors.dark) })[t];
function presetView(m) {
  // 滑到其他情境時先預覽；使用中的情境顯示真實狀態
  if (S && m.id === S.mode) return { l: LIGHTS.map(l => (S.lights[l.id].on ? S.lights[l.id].level / 100 : 0)), tv: m.id === "movie" ? 1 : 0, car: S.vehicle === false || (m.id === "away" && !S.vehicle) ? 0 : 1 };
  const p = S?.presets[m.id].lights;
  return { l: LIGHTS.map(l => (!p ? 0 : typeof p[l.id] === "string" ? +sensed(p[l.id]) : p[l.id] / 100)), tv: m.id === "movie" ? 1 : 0, car: m.id === "away" ? 0 : 1 };
}
const live = () => presetView(MODES[S ? MODE_INDEX[S.mode] : 0]);

function loop(ms) {
  requestAnimationFrame(loop);
  const now = ms / 1000, dt = Math.min(0.1, now - tPrev || 0.016);
  tPrev = now;
  pos.v = clamp(stations.scrollTop / (stations.clientHeight || 1), 0, 3);
  pos.m = Math.max(0, railAt());
  spread(modesRail, pos.m);
  const mi = Math.round(pos.m) % N, st = Math.round(pos.v);
  if (mi !== lastMode) { lastMode = mi; modeUi(); }
  if (st !== lastSt) {
    if (lastSt > 0) zoom(AREAS[lastSt - 1], null);         // 離開一層就縮回整層
    lastSt = st;
    dock.forEach((b, i) => (i === st ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    const f = $(".floors").style;
    f.setProperty("--on", st ? 1 : 0);
    if (st) f.setProperty("--i", st - 1);
  }

    const A = MODES[Math.floor(pos.m) % N], B = MODES[(Math.floor(pos.m) + 1) % N], raw = pos.m - Math.floor(pos.m), k = raw * raw * (3 - 2 * raw);
  const va = presetView(A), vb = presetView(B), lv = live(), acOpen = acSheet.open;

  // 同一個情境裡，不管看整棟、樓層還是空調，底色與文字色都一樣
  acK += ((acOpen ? 1 : 0) - acK) * (calm ? 1 : 1 - Math.exp(-dt * 6));
  if (acK < 0.002) acK = 0;
  const bgC = mixC(A.bgC, B.bgC, k), bg = css(bgC);
  if (bg !== lastBg) {
    lastBg = bg;
    root.setProperty("--bg", bg);
    root.setProperty("--ink", css(mixC(A.inkC, B.inkC, k)));
    root.setProperty("--glow", css(mixC(A.glowC, B.glowC, k)));
    meta.content = bg;
  }
  const veil = Math.max(clamp(pos.v * 1.4, 0, 1), acK);
  if (veil !== lastVeil) { lastVeil = veil; $("#veil").style.opacity = veil; }

  if (!house || document.hidden) return;
  const sk = {};
  for (const n in A.sky) sk[n] = mix(A.sky[n], B.sky[n], k);
  // 依控制項佔掉的高度，把目標縮放並置中在上方剩下的空間
  const vh = innerHeight, tall = vh > innerWidth;
  const fit = (cam, units, ui) => {
    if (!tall) return { ...cam, lift: 0 };
    const room = Math.max(120, vh - 60 - ui);
    return { ...cam, wide: Math.max(cam.wide, (units * innerWidth) / room), lift: 0.5 - (60 + room / 2) / vh };
  };
  const day = mix(A.day, B.day, k), base = { open: 0, upper: 0, day }, sheetUi = sheet.open && sheet.classList.contains("clear") ? sheet.offsetHeight : remote.box.open ? remote.box.offsetHeight : 0;
  const cams = [{ ...base, ...fit({ x: 0, y: 2.3, z: 0, wide: 10.4, yaw: mix(A.yaw, B.yaw, k), pitch: 0.3 }, 7.2, 318) }];
  cams[0].wide += Math.sin(raw * Math.PI) * 1.6;
  for (const a of AREAS) {
    const z = a.sel === null ? null : a.zones[a.sel], up = a.id === "f1" ? { upper: 1, open: 1 } : { upper: 0, open: 1 };
    cams.push({ ...base, ...(z ? fit(z.cam, z.cam.wide * 0.68, sheetUi || (z.rgb ? 300 : 240)) : fit(a.cam, 5.4, 210)), ...up });
  }
  let c = lerpKey(cams, pos.v, (a, b, t) => Object.fromEntries(Object.keys(a).map(n => [n, mix(a[n], b[n], t)])));
  if (acOpen) c = { ...base, ...fit(AC_CAM, 2.6, acSheet.offsetHeight), open: 1 };
  // 跟著手指捲動時要快；點選放大或打開面板時，鏡頭慢慢飛過去
  const still = Math.abs(pos.v - st) < 0.002 && (raw < 0.002 || raw > 0.998);
  fast = still ? Math.max(0, fast - dt * 2) : 1;
  const pv = clamp(pos.v, 0, 1), nightly = m => (m.id === "sleep" ? 1 : 0);
  house.frame(now, dt, {
    ...c,
    speed: mix(4.5, 9, clamp(fast, 0, 1)),
    lights: LIGHTS.map((_, i) => mix(mix(va.l[i], vb.l[i], k), lv.l[i], Math.max(pv, acK))),
    cols: LIGHTS.map(l => colorOf(S?.lights[l.id])),
    tv: S?.tv?.on ? 1 : mix(mix(va.tv, vb.tv, k), lv.tv, pv),
    car: (pv < 0.5 ? (k < 0.5 ? va : vb) : lv).car,
    wind: S?.ac.on ? acK : 0,
    fan: S ? (S.ac.fan === "auto" ? 3 : S.ac.fan) : 3,
    windCol: S?.ac.mode === "heat" ? "#ffd0a0" : "#d8f4ff",
    motion: S?.sensors.motion === true && st === 1,
    sky: { ...sk, a: 1, col: mixC(A.discC, B.discC, k) },
    air: css(mixC(mixC([255, 255, 255], bgC, 0.55), [255, 255, 255], c.day)),
    sunCol: css(mixC(hex(A.sun), hex(B.sun), k)),
    stars: mix(nightly(A), nightly(B), k),
  });

  // 樓層上的區域標籤跟著房子走
  const a = AREAS[st - 1];
  if (a?.spots.length && a.sel === null) {
    a.sec.querySelector(".spots").style.opacity = clamp(1 - Math.abs(pos.v - st) * 5, 0, 1) * (1 - acK);
    a.spots.forEach((b, i) => { const [x, y] = house.project(a.zones[i]?.spot || TV_SPOT); b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; });
  }
}

// ── 安裝 PWA ─────────────────────────────────────
const standalone = matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const android = /Android/.test(navigator.userAgent);
let installer = null;
const how = $("#how"), howGo = $("#howGo");
const canInstall = () => !standalone && linkState !== "demo" && !!(installer || ios || android);
const showInstall = () => {
  howGo.textContent = installer ? "安裝" : "知道了";
  $("#howSteps").hidden = !!installer;
};
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installer = e; showInstall(); });
addEventListener("appinstalled", () => { installer = null; how.close(); });
if ("serviceWorker" in navigator && isSecureContext && !window.DEMO) navigator.serviceWorker.register("/sw.js").catch(e => console.warn("Service Worker 無法註冊", e));

const steps = ios ? ["點 Safari 的「分享」按鈕", "選「加入主畫面」"] : ["點 Chrome 右上角的「⋮」", "選「加到主畫面」"];
$("#howSteps").replaceChildren(...steps.map(t => Object.assign(document.createElement("li"), { textContent: t })));
const openHow = () => { showInstall(); if (!how.open) how.showModal(); };
async function nativeInstall() {
  const p = installer;
  installer = null;
  p.prompt();
  await p.userChoice;
  how.close();
  showInstall();
}
howGo.onclick = () => (installer ? nativeInstall() : how.close());

let vw = innerWidth;
addEventListener("resize", () => {        // 轉向後停在原本的那一頁
  if (vw === innerWidth) return;
  vw = innerWidth;
  jumpMode(lastMode);
  stations.scrollTop = lastSt * stations.clientHeight;
});

render();
connect(s => apply(s), st => { linkState = st; render(); });
requestAnimationFrame(loop);
