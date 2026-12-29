// 線上預覽版：沒有接 Flask 與 ESP32，狀態只存在這個分頁裡。規則是 server/engine.py 的簡化版。
// 在「自動」頁點「有人／天亮」可以模擬 HW-416 與光敏電阻。
const IDS = ["entry", "living", "dining", "washitsu", "bedroom", "garage"], off = () => Object.fromEntries(IDS.map(k => [k, 0]));
const PRE = () => ({
  normal: { lights: { entry: "motion", living: "motion", dining: "motion", washitsu: "scene", bedroom: "scene", garage: 0 }, ac: { on: true, mode: "cool", temp: 25, fan: "auto" } },
  movie: { lights: off(), ac: { on: true, mode: "cool", temp: 25, fan: "auto" } },
  sleep: { lights: off(), ac: { on: true, mode: "cool", temp: 26, fan: 1 } },
  away: { lights: off(), ac: { on: false, mode: "dry", temp: 25, fan: "auto" } },
});
const S = { mode: "normal", online: true, pwa: null, vehicle: true, lights: {}, ac: PRE().normal.ac, presets: PRE(), dehumid: false, tv: { on: true, board: true }, follow: null,
  sensors: { motion: true, dark: false, temp: 26, humid: 58 },
  rules: { pir_hold: 5, idle_after: 20, auto_idle: false, auto_wake: false, humid_on: 70, humid_off: 60, leave_after: 5 } };
let emit = () => {}, present = true, want = {}, active = Date.now(), since = 0, wasDark = false, auto = false, autoLevel = Object.fromEntries(IDS.map(k => [k, 100])), idleAway = false, leftAt = null;
IDS.forEach((k, i) => (S.lights[k] = { on: false, level: 100, ...(i < 3 && { kelvin: 3500, color: null }) }));
const copy = x => JSON.parse(JSON.stringify(x));
const wanted = t => ({ scene: false, motion: present, dark: S.sensors.dark, both: present && S.sensors.dark })[t];
function target(k, v) {
  if (typeof v === "string") { S.lights[k].on = want[k] = wanted(v); S.lights[k].level = autoLevel[k]; }
  else { delete want[k]; S.lights[k].on = v > 0; if (v) S.lights[k].level = v; }
}
function go(m, byAuto = false, follow = true) {
  const prev = S.mode;
  present = idleAway = false;
  Object.assign(S, { mode: m, follow: null, ac: copy(S.presets[m].ac) });
  since = active = Date.now(); auto = byAuto; wasDark = S.sensors.dark; want = {};
  if (m === "away") leftAt = null;
  for (const k in S.presets[m].lights) target(k, S.presets[m].lights[k]);
  const f = { movie: "washitsu", sleep: "bedroom" }[prev];
  if (m === "normal" && follow && f && typeof S.presets.normal.lights[f] === "string") { S.lights[f].on = true; S.follow = f; }
}
function tick() {
  const now = Date.now(), { motion, dark } = S.sensors, R = S.rules, settled = now - since > 2500, before = JSON.stringify(S);
  if (motion) active = now;
  const empty = (now - active) / 1000;
  if (leftAt && S.mode !== "away" && now - leftAt > R.leave_after * 1000) go("away", true);
  else if (S.mode === "away" && idleAway && motion && settled) go("normal", true);
  else if (S.mode === "sleep") {
    if (dark) wasDark = true;
    if (auto && motion && settled) go("normal", true, false);
    else if (!dark && wasDark && R.auto_wake) go("normal", true);
  } else if (S.mode === "normal" && R.auto_idle && empty >= R.idle_after) { go(dark ? "sleep" : "away", true); idleAway = S.mode === "away"; }
  if (S.mode === "normal") {
    if (motion) present = true; else if (empty >= R.pir_hold) present = false;
    const T = S.presets.normal.lights;
    if (S.follow && motion && settled) { const k = S.follow; S.follow = null; S.lights[k].on = false; if (typeof T[k] === "string") want[k] = wanted(T[k]); }
    for (const k in T) if (typeof T[k] === "string" && k !== S.follow && wanted(T[k]) !== want[k]) S.lights[k].on = want[k] = wanted(T[k]);
  }
  if (before !== JSON.stringify(S)) emit();
}
export async function send(path, d) {
  const [, , kind, id, act] = path.split("/");
  if (kind === "mode" && d.mode !== S.mode) {
    if (d.mode === "away" || d.mode === "sleep" || d.mode === "movie") S.sensors.motion = false;     // 預覽：人離開客餐廳
    go(d.mode);
  }
  if (kind === "sensor") { Object.assign(S.sensors, d); tick(); }
  if (kind === "light") { if (d.level && id in want) autoLevel[id] = d.level; if (d.kelvin) S.lights[id].color = null; Object.assign(S.lights[id], d); if (S.follow === id) S.follow = null; }
  if (kind === "ac") Object.assign(S.ac, d);
  if (kind === "rules") { const r = { ...S.rules, ...d }; if (r.humid_off >= r.humid_on) throw new Error("停止除濕的濕度要低於開始除濕的濕度"); S.rules = r; }
  if (kind === "preset") { const n = act ? PRE()[id] : d, p = S.presets[id]; Object.assign(p.lights, n.lights); Object.assign(p.ac, n.ac); if (id === S.mode) { for (const k in n.lights) target(k, n.lights[k]); Object.assign(S.ac, n.ac); } }
  if (kind === "vehicle") { S.vehicle = d.present; leftAt = d.present ? null : Date.now(); }
  return copy(S);
}
export function connect(onState, onLink) { emit = () => onState(copy(S)); onLink("demo"); tick(); emit(); setInterval(tick, 400); }

// 電視：預覽裡直接執行同一個 tv.html，天氣與影片清單是示範資料
const CITIES = ["基隆", "台北", "新北", "桃園", "新竹", "台中", "嘉義", "台南", "高雄", "宜蘭", "花蓮", "台東", "澎湖", "金門", "馬祖"];
const TVS = { on: true, board: true, live: true, error: "", note: "", city: "台北", cities: CITIES, app: "home" };
let tvFrame = null, tvCb = () => {};
addEventListener("message", e => {
  if (!tvFrame || e.source !== tvFrame.contentWindow || !e.data?.tv) return;
  if (e.data.tv.ready) tvFrame.contentWindow.postMessage({ type: "hello", value: { on: TVS.on, note: TVS.note, city: TVS.city } }, "*");
  else Object.assign(TVS, e.data.tv);
  tvCb({ ...TVS });
});
export const tv = {
  async send(type, value) {
    if (type === "power") { TVS.on = S.tv.on = value; emit(); }
    if (type === "note" || type === "city") TVS[type] = value;
    tvFrame?.contentWindow.postMessage({ type, value }, "*");
    tvCb({ ...TVS });
  },
  state(cb) { tvCb = cb; setTimeout(() => cb({ ...TVS })); return () => (tvCb = () => {}); },
  async picture(box) {
    const html = await (await fetch("tv.html")).text(), font = await (await fetch("exo2.woff2")).blob();
    const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(font); });
    const f = document.createElement("iframe");
    f.title = "電視畫面";
    f.tabIndex = -1;
    f.sandbox = "allow-scripts";
    f.style.cssText = "width:640px;height:480px;transform-origin:0 0";
    f.srcdoc = html.replace("exo2.woff2", () => url).replace(/<link rel="icon"[^>]*>/, "").replace("<script", "<script>self.DEMO_TV = true</" + "script><script");
    box.append(tvFrame = f);
    new ResizeObserver(() => (f.style.transform = `scale(${box.clientWidth / 640})`)).observe(box);
  },
};
