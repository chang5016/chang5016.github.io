// 立體模型屋。只負責畫面：每一格由 app.js 給目標狀態，這裡做平滑過渡。
import * as T from "three";

// 燈光分區（世界座標）；l = app.js 裡 LIGHTS 的順序：玄關、客廳、餐廳、和室、房間、車庫
// up = 在二樓，看一樓時會跟著樓板一起移開；strip = 用燈條，沒有燈泡
const ZONES = [
  { l: 1, p: [-2.3, 2.1, -0.5], strip: 1 },
  { l: 2, p: [2.6, 2.1, -0.5], strip: 1 },
  { l: 3, p: [-2.2, 4.02, 0.55], up: 1, paper: 1 },
  { l: 4, p: [0.35, 4.0, -0.55], up: 1 },
  { l: 5, p: [2.75, 1.3, 1.85] },
  { l: 0, p: [0.2, 2.05, -1.1], strip: 1 },
];
const tmp3 = new T.Vector3();
const WARM = new T.Color("#ffc67a");

export function createHouse(canvas, calm) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  let ratio = Math.min(devicePixelRatio || 1, 2);
  gl.setPixelRatio(ratio);
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFSoftShadowMap;
  gl.shadowMap.autoUpdate = false;

  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(24, 1, 1, 200);
  const hemi = new T.HemisphereLight("#ffffff", "#8a8f98", 1.6);
  const sun = new T.DirectionalLight("#ffffff", 2.4);
  sun.position.set(-7, 11, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -9, right: 7, top: 8, bottom: -7, near: 1, far: 35 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun);
  const house = new T.Group();
  scene.add(house);

  // ── 材質：每個房間有自己的一盞燈，直接算在材質裡，不會漏光到隔壁 ──
  const lamps = ZONES.map(({ p }) => ({
    uPos: { value: new T.Vector3(...p) },
    uCol: { value: new T.Color(0, 0, 0) },
  }));
  const plain = (c, o) => new T.MeshLambertMaterial({ color: c, ...o });
  function lit(color, room, opt) {
    const m = plain(color, opt);
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, lamps[room]);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=mat3(modelMatrix)*objectNormal;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uPos; uniform vec3 uCol; varying vec3 vWP; varying vec3 vWN;")
        .replace("#include <emissivemap_fragment>", `
          vec3 toL=uPos-vWP; float dl=length(toL);
          float nl=max(dot(normalize(vWN),toL/dl),0.)*.8+.2;
          totalEmissiveRadiance+=diffuseColor.rgb*(1.-exp(-uCol*nl*2.1/(1.+dl*dl*.42)))*1.25;
          diffuseColor.rgb*=.78;`);
    };
    return m;
  }

  // ── 照著實體模型屋排的格局（單位約 1 = 模型 4 公分）──
  // 一樓：左 客廳＋緣廊、中 樓梯與石板庭院、右 玻璃餐廳，車庫在餐廳前方（原本是泳池）
  // 二樓：左 和室、中 房間、右 月洞門與露台
  const box = (w, h, d, mat, x, y, z, parent = house) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cyl = (r, h, mat, x, y, z, parent = house, r2 = r) => {
    const m = new T.Mesh(new T.CylinderGeometry(r, r2, h, 28), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const ball = (r, mat, x, y, z, sy = 1) => {
    const m = new T.Mesh(new T.SphereGeometry(r, 24, 16), mat);
    m.position.set(x, y, z);
    m.scale.y = sy;
    m.castShadow = m.receiveShadow = true;
    house.add(m);
    return m;
  };
  const slab = (x0, x1, z0, z1, y, h, mat, parent) => box(x1 - x0, h, z1 - z0, mat, (x0 + x1) / 2, y - h / 2, (z0 + z1) / 2, parent);
  // 直櫺格柵：沿 x 或 z 方向排列
  const grille = (axis, a, b, fixed, y0, y1, n, mat, rails = 3) => {
    const at = (p, y, w, h) => (axis === "x" ? box(w, h, 0.05, mat, p, y, fixed) : box(0.05, h, w, mat, fixed, y, p));
    for (let i = 0; i <= n; i++) at(a + ((b - a) * i) / n, (y0 + y1) / 2, 0.045, y1 - y0);
    for (let i = 0; i < rails; i++) at((a + b) / 2, y0 + ((y1 - y0) * i) / (rails - 1), b - a, 0.05);
  };
  const mats = (z, wall, floor) => ({ wall: lit(wall, z), floor: lit(floor, z), wood: lit("#96623c", z), dark: lit("#43302a", z), white: lit("#f1ebe0", z), taupe: lit("#bfae97", z), cream: lit("#d8c8ae", z), green: lit("#4e7d3e", z), pot: lit("#7c4a30", z) });
  const A = mats(0, "#e6dac6", "#b98a5e"), D = mats(1, "#eadfce", "#e4ded4"), J = mats(2, "#93674a", "#8a5c3d"), B = mats(3, "#ecc983", "#8f6141"), G = mats(4, "#e9e8e4", "#b9bbba"), E = mats(5, "#eee6d8", "#f4f1eb");

  const soft = document.createElement("canvas");
  soft.width = soft.height = 128;
  const g2 = soft.getContext("2d"), gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, `rgba(255,255,255,${(1 - i / 10) ** 2})`);
  g2.fillStyle = gr;
  g2.fillRect(0, 0, 128, 128);
  const softTex = new T.CanvasTexture(soft);
  const shade = new T.Mesh(new T.PlaneGeometry(14.5, 11), new T.MeshBasicMaterial({ map: softTex, color: "#000", transparent: true, opacity: 0.45, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.set(0, -0.4, 0.7);
  house.add(shade);

  // 底座
  const grass = plain("#5b7f45"), edge = plain("#3f5a35");
  slab(-4.25, 4.25, -2.6, 3.15, -0.02, 0.2, edge);
  slab(-4.2, 4.2, -2.55, 3.1, 0.02, 0.06, grass);
  const roofs = new T.Group();              // 進到房間時，屋頂會浮起來
  house.add(roofs);
  const roofMat = plain("#40302c"), roofLine = plain("#2b201e"), beam = plain("#ece6da");

  // 石板庭院
  slab(-1.0, 1.35, -2.4, 2.75, 0.12, 0.12, plain("#a79d8f"));
  const stone = [lit("#ddd6c9", 5), lit("#cfc6b6", 5), lit("#e6e0d5", 5)];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) {
    const s = cyl(0.22 + ((i * 7 + j * 3) % 4) * 0.012, 0.03, stone[(i * 2 + j) % 3], -0.8 + i * 0.47 + (j % 2 ? 0.1 : -0.06), 0.135, 0.28 + j * 0.46 + (i % 2) * 0.12);
    s.geometry = new T.CylinderGeometry(0.25, 0.25, 0.03, 5 + ((i + j) % 3));
    s.rotation.y = i * 1.3 + j * 2.1;
  }
  const bush = (x, z, y = 0.12, k = 1, mat = A.green) => {
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, m = new T.Mesh(new T.ConeGeometry(0.035 * k, 0.42 * k, 5), mat);
      m.position.set(x + Math.cos(a) * 0.09 * k, y + 0.17 * k, z + Math.sin(a) * 0.09 * k);
      m.rotation.set(Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75);
      m.castShadow = true;
      house.add(m);
    }
  };
  [[-0.35, 0.42, 1.0], [0.05, 2.86, 1.5]].forEach(([x, z, w]) => {
    box(w, 0.2, 0.3, E.pot, x, 0.23, z);
    for (let i = 0; i < w / 0.3; i++) bush(x - w / 2 + 0.17 + i * 0.3, z, 0.3, 0.8, E.green);
  });

  // 客廳與緣廊
  slab(-3.5, -1.0, -2.3, 1.45, 0.42, 0.4, A.floor);
  box(2.5, 1.95, 0.07, A.wall, -2.25, 1.38, -2.28);
  box(0.07, 1.95, 3.7, A.wall, -3.47, 1.38, -0.43);
  slab(-3.6, -1.0, 1.45, 2.25, 0.36, 0.07, A.wood);
  for (let i = 0; i < 6; i++) box(2.6, 0.012, 0.012, A.dark, -2.3, 0.367, 1.55 + i * 0.13);
  [-3.5, -2.3, -1.1].forEach(x => box(0.09, 0.32, 0.09, A.dark, x, 0.16, 2.15));
  grille("x", -3.45, -2.85, 1.42, 0.42, 2.3, 4, A.taupe, 4);
  grille("x", -1.65, -1.03, 1.42, 0.42, 2.3, 4, A.taupe, 4);
  box(1.3, 0.24, 0.62, A.cream, -2.55, 0.62, -0.45); box(1.3, 0.42, 0.17, A.cream, -2.55, 0.86, -0.78);
  box(0.42, 0.3, 0.12, lit("#b46a4a", 0), -2.85, 0.9, -0.62).rotation.x = -0.25;
  cyl(0.3, 0.05, A.wood, -1.75, 0.72, 0.25); cyl(0.04, 0.3, A.dark, -1.75, 0.57, 0.25);
  const fan = cyl(0.34, 0.03, lit("#7d3a2c", 0), -2.5, 1.65, -2.22); fan.rotation.x = Math.PI / 2;
  bush(-1.5, -1.2, 0.45, 1.5);
  [[-2.75, 1.82], [-2.55, 1.84], [-2.05, 1.9], [-1.85, 1.92]].forEach(([x, z]) => ball(0.075, A.white, x, 0.39, z, 0.5).scale.z = 1.7);
  const step = ball(0.6, plain("#6f7678"), -2.5, 0.04, 2.62, 0.16); step.scale.z = 0.34;
  for (let i = 0; i < 6; i++) box(0.07, 1.15 + (i % 2) * 0.18, 0.05, A.dark, -4.05, 0.6, 0.5 + i * 0.28);
  [0.45, 0.9].forEach(y => box(0.05, 0.05, 1.6, A.dark, -4.05, y, 1.2));
  for (let i = 0; i < 9; i++) ball(0.14 + (i % 3) * 0.02, A.green, -3.86 + Math.sin(i * 2) * 0.07, 0.2 + i * 0.13, 0.75 + Math.cos(i * 1.7) * 0.2);
  const paper = lit("#ffe2ae", 0);
  [[-3.42, 2.05, 0.36], [-0.92, 2.5, 0.12]].forEach(([x, z, y]) => {
    box(0.15, 0.42, 0.15, paper, x, y + 0.25, z);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => box(0.025, 0.52, 0.025, A.dark, x + a * 0.085, y + 0.26, z + b * 0.085));
  });

  // 玄關：紅磚門階、白色地板、樓梯與矮櫃
  slab(-1.0, 1.35, -2.3, 0.05, 0.3, 0.2, E.floor);
  for (let i = 0; i < 9; i++) box(0.235, 0.12, 0.26, lit(["#a9694b", "#9c5d42", "#b47556"][i % 3], 5), -0.87 + i * 0.26, 0.2, 0.18);
  [[-0.1, -0.7, 0.5], [0.8, -1.2, -0.3], [0.5, -0.4, 0.9]].forEach(([x, z, r]) => (box(0.9, 0.004, 0.012, E.cream, x, 0.302, z).rotation.y = r));
  box(2.35, 2.05, 0.07, E.wall, 0.17, 1.32, -2.28);
  for (let i = 0; i < 6; i++) box(0.75, 0.09, 0.3, E.wood, -0.6, 0.42 + i * 0.3, -0.5 - i * 0.28);
  box(0.62, 1.5, 0.4, E.white, 0.72, 1.05, -2.0);
  [0.75, 1.2].forEach(y => box(0.56, 0.02, 0.01, E.taupe, 0.72, y, -1.79));

  // 餐廳下方的基座（原本水池的位置）
  slab(1.4, 3.85, -2.3, 1.2, 0.38, 0.36, plain("#cdc3b2"));

  // 餐廳：玻璃盒子
  slab(1.4, 3.85, -2.3, 1.2, 0.52, 0.14, D.white);
  slab(1.45, 3.8, -2.25, 1.15, 0.53, 0.02, D.floor);
  box(2.45, 1.8, 0.07, D.wall, 2.62, 1.42, -2.28);
  box(2.0, 0.55, 0.42, D.white, 2.6, 0.8, -1.95); box(2.06, 0.05, 0.48, D.wood, 2.6, 1.1, -1.94);
  [1.95, 2.6, 3.25].forEach((x, i) => cyl(0.17, 0.2, lit(["#d9b27a", "#e3c08a", "#cfa66d"][i], 1), x, 1.23, -1.95, house, 0.13));
  box(2.0, 0.05, 0.28, D.wood, 2.6, 1.85, -2.1);
  box(1.35, 0.07, 0.62, D.wood, 2.65, 1.06, 0.1);
  [[-0.58, -0.22], [0.58, -0.22], [-0.58, 0.22], [0.58, 0.22]].forEach(([x, z]) => box(0.06, 0.5, 0.06, D.wood, 2.65 + x, 0.78, 0.1 + z));
  box(1.05, 0.06, 0.24, D.wood, 2.65, 0.8, 0.72); [-0.42, 0.42].forEach(x => box(0.05, 0.26, 0.2, D.wood, 2.65 + x, 0.66, 0.72));
  [[1.72, 1], [3.55, -1]].forEach(([x, s]) => { box(0.36, 0.06, 0.38, D.dark, x, 0.83, 0.1); box(0.05, 0.42, 0.38, D.dark, x - s * 0.17, 1.06, 0.1); [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]].forEach(([a, b]) => box(0.035, 0.3, 0.035, D.dark, x + a, 0.67, 0.1 + b)); });
  ball(0.11, D.white, 2.75, 1.17, 0.1, 0.85); cyl(0.04, 0.16, D.cream, 2.4, 1.17, 0.05); ball(0.1, D.green, 2.4, 1.33, 0.05);
  [[1.44, 1.17], [3.81, 1.17], [2.95, 1.17], [3.81, -0.6]].forEach(([x, z]) => box(0.06, 1.85, 0.06, D.dark, x, 1.44, z));
  const glass = new T.MeshBasicMaterial({ color: "#dff1ff", transparent: true, opacity: 0.09, depthWrite: false });
  const pane = (w, h, x, y, z, ry) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), glass); m.position.set(x, y, z); m.rotation.y = ry; house.add(m); };
  pane(2.35, 1.8, 2.62, 1.44, 1.18, 0); pane(3.4, 1.8, 3.83, 1.44, -0.55, Math.PI / 2);

  // 二樓樓板與棚架（以下到屋頂之前都屬於二樓，最後一起收進 upper）
  const firstUpper = house.children.length;
  const F2 = 2.52;
  slab(-3.65, -0.9, -2.35, 1.6, F2 - 0.02, 0.13, beam); slab(-3.6, -0.92, -1.35, 1.55, F2, 0.03, J.floor);
  slab(-0.9, 1.45, -2.35, 0.3, F2 - 0.02, 0.13, beam); slab(-0.92, 1.45, -2.3, 0.26, F2, 0.03, B.floor);
  slab(1.45, 3.98, -2.35, 1.3, F2 - 0.02, 0.13, beam); slab(1.47, 3.94, -2.3, 1.26, F2, 0.03, lit("#6d4631", 3));
  for (let i = 0; i < 7; i++) box(0.055, 0.07, 1.15, beam, -0.72 + i * 0.33, F2 - 0.06, 0.88);
  for (let i = 0; i < 4; i++) box(2.3, 0.05, 0.055, beam, 0.27, F2 - 0.02, 0.45 + i * 0.3);

  // 和室：矮桌、和室椅、燈籠、電視、左側直櫺
  box(2.7, 1.75, 0.07, J.wall, -2.26, F2 + 0.87, -1.36);
  grille("z", -1.3, 1.5, -3.56, F2, F2 + 1.72, 11, J.taupe, 5);
  [[-0.95, 1.5], [-3.56, 1.5], [-0.95, 0.1]].forEach(([x, z]) => box(0.09, 1.75, 0.09, J.taupe, x, F2 + 0.87, z));
  box(1.25, 0.06, 0.55, J.wood, -2.45, F2 + 0.34, 0.45); [-0.5, 0.5].forEach(x => box(0.07, 0.3, 0.45, J.wood, -2.45 + x, F2 + 0.17, 0.45));
  [-2.75, -2.45, -2.15].forEach((x, i) => cyl(0.05, 0.06, i === 1 ? J.white : J.dark, x, F2 + 0.4, 0.42)); cyl(0.09, 0.14, J.dark, -2.95, F2 + 0.44, 0.45);
  [[-2.2, -0.12, 0], [-1.45, 0.65, 1.2]].forEach(([x, z, r]) => { const c = new T.Group(); box(0.46, 0.09, 0.46, J.cream, 0, 0.06, 0, c); const bk = box(0.46, 0.42, 0.05, J.wood, 0, 0.28, -0.24, c); bk.rotation.x = -0.18; c.position.set(x, F2, z); c.rotation.y = -r; house.add(c); });
  const tv = new T.MeshBasicMaterial({ color: "#10161a" }), tvTex = new T.CanvasTexture(Object.assign(document.createElement("canvas"), { width: 480, height: 264 }));
  tvTex.colorSpace = T.SRGBColorSpace;
  box(1.4, 0.8, 0.05, J.dark, -2.35, F2 + 1.05, -1.3);
  { const s = new T.Mesh(new T.PlaneGeometry(1.32, 0.72), tv); s.position.set(-2.35, F2 + 1.05, -1.27); house.add(s); }

  // 房間：暖黃牆、床、冷氣、格窗、月洞門
  box(2.35, 1.95, 0.07, B.wall, 0.27, F2 + 0.97, -2.28);
  box(0.06, 1.75, 0.95, B.wall, -0.92, F2 + 0.87, -1.82);
  grille("x", -0.84, -0.4, -2.2, F2 + 0.3, F2 + 1.6, 3, B.cream, 5);
  box(1.5, 0.2, 1.75, B.wood, 0.55, F2 + 0.14, -1.2); box(1.4, 0.22, 1.65, B.white, 0.55, F2 + 0.32, -1.18);
  box(1.48, 0.1, 1.1, lit("#d9a594", 3), 0.55, F2 + 0.45, -0.86); box(1.5, 0.05, 0.4, B.white, 0.55, F2 + 0.52, -1.2);
  box(1.6, 0.8, 0.08, B.wood, 0.55, F2 + 0.45, -2.17);
  [[0.22, "#c9703a"], [0.86, "#d98a4c"]].forEach(([x, c]) => { box(0.55, 0.36, 0.16, lit(c, 3), x, F2 + 0.62, -1.93).rotation.x = -0.35; });
  bush(-0.5, -1.95, F2 + 0.05, 1.1, B.green);
  box(1.05, 0.28, 0.24, B.white, 0.1, F2 + 1.62, -2.13); box(0.9, 0.03, 0.03, B.dark, 0.1, F2 + 1.51, -2.0);
  { const s = new T.Shape([[-1.28, 0], [1.28, 0], [1.28, 1.85], [-1.28, 1.85]].map(p => new T.Vector2(...p)));
    const c = new T.Path(); c.absarc(0.25, 0.86, 0.78, 0, Math.PI * 2, true); s.holes.push(c);
    const m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false, curveSegments: 48 }), B.white);
    m.rotation.y = -Math.PI / 2; m.position.set(1.52, F2, -1.02); m.castShadow = m.receiveShadow = true; house.add(m); }
  box(0.14, 0.42, 0.14, lit("#ffe2ae", 3), 1.42, F2 + 1.2, 0.42); [-0.23, 0.23].forEach(y => box(0.19, 0.03, 0.19, B.dark, 1.42, F2 + 1.2 + y, 0.42));

  // 露台：蕨類、圓椅、邊桌、石燈籠
  grille("z", -2.2, 1.2, 3.92, F2, F2 + 1.7, 16, beam, 2);
  for (let i = 0; i < 5; i++) {
    const x = 1.95 + i * 0.42, z = -1.95 + (i % 2) * 0.12;
    for (let j = 0; j < 9; j++) {
      const a = j * 0.7, l = new T.Mesh(new T.SphereGeometry(0.42, 10, 6), B.green);
      l.scale.set(0.13, 0.05, 1); l.position.set(x + Math.sin(a) * 0.3, F2 + 0.5 + (j % 3) * 0.13, z + Math.cos(a) * 0.22);
      l.rotation.set(-0.35, a, 0, "YXZ"); l.castShadow = true; house.add(l);
    }
    cyl(0.12, 0.4, B.dark, x, F2 + 0.2, z);
  }
  cyl(0.38, 0.22, B.white, 3.0, F2 + 0.2, -0.65, house, 0.3); ball(0.32, B.white, 3.12, F2 + 0.5, -0.88, 0.95).scale.z = 0.42;
  cyl(0.22, 0.03, B.dark, 2.15, F2 + 0.42, -0.7); [0, 2.1, 4.2].forEach(a => cyl(0.014, 0.42, B.dark, 2.15 + Math.cos(a) * 0.17, F2 + 0.2, -0.7 + Math.sin(a) * 0.17));
  for (let i = 0; i < 16; i++) ball(0.07 + (i % 3) * 0.025, i % 4 ? B.white : B.taupe, 1.75 + (i * 0.137) % 2.0, F2 + 0.04, 0.72 + ((i * 0.31) % 0.42), 0.6);
  bush(1.85, 0.5, F2 + 0.02, 0.9, B.green);
  { const L = plain("#aaa294"); box(0.24, 0.08, 0.24, L, 3.45, F2 + 0.1, 0.8); box(0.18, 0.2, 0.18, lit("#ffe2ae", 3), 3.45, F2 + 0.24, 0.8);
    const c = new T.Mesh(new T.ConeGeometry(0.24, 0.17, 4), L); c.position.set(3.45, F2 + 0.42, 0.8); c.rotation.y = Math.PI / 4; c.castShadow = true; house.add(c); }

  // 屋頂：和室的低屋頂、上方長屋頂、露台白框
  { const low = new T.Group(); box(3.0, 0.1, 1.95, roofMat, 0, 0, 0, low);
    [-1.42, -0.95, 0.95, 1.42].forEach(x => box(0.05, 0.05, 1.95, roofLine, x, 0.07, 0, low));
    [-0.9, -0.45, 0.45, 0.9].forEach(z => box(3.0, 0.05, 0.05, roofLine, 0, 0.07, z, low));
    [[-0.4, -0.2], [0.35, 0.2], [0.35, -0.25], [-0.4, 0.25]].forEach(([x, z]) => box(0.52, 0.025, 0.28, plain("#c9d3d6"), x, 0.06, z, low));
    low.position.set(-2.27, F2 + 1.86, 0.72); low.rotation.x = 0.13; roofs.add(low);
    box(2.9, 0.42, 0.07, plain("#54433d"), -2.2, F2 + 2.14, -0.24, roofs);
    const up = new T.Group(); box(6.1, 0.1, 2.3, roofMat, 0, 0, 0, up); [-1.1, 1.1].forEach(z => box(6.15, 0.09, 0.07, roofLine, 0, 0.05, z, up));
    up.position.set(-0.6, F2 + 2.2, -1.3); up.rotation.z = -0.075; roofs.add(up);
    box(2.55, 0.09, 0.09, beam, 2.72, F2 + 1.78, 1.25, roofs); box(0.1, 0.09, 3.5, beam, 3.92, F2 + 1.78, -0.5, roofs); box(0.09, 0.09, 1.0, beam, 1.52, F2 + 1.82, 0.78, roofs);
    [-0.75, 0.05].forEach((z, i) => box(2.4, 0.05, 0.05, beam, 2.72, F2 + 1.78, z, roofs)); }
  box(0.09, 1.78, 0.09, beam, 1.52, F2 + 0.89, 1.22);

  const upper = new T.Group();
  house.children.slice(firstUpper).forEach(o => upper.add(o));
  upper.add(roofs);
  house.add(upper);

  // 車庫：直接使用 hotwheels_garage-1.stl（精簡網格，單位 0.01 mm），放在原本泳池的位置
  // 轉 90 度：磚牆靠餐廳、鐵捲門在右側。要換位置改 at，要轉方向改 rotation.y
  const garage = new T.Group(), GS = 2.75 / 100;
  garage.position.set(1.4, 0.02, 1.36);
  house.add(garage);
  fetch("garage.bin").then(q => { if (!q.ok) throw new Error(q.status); return q.arrayBuffer(); }).then(buf => {
    const [nv, nf] = new Uint32Array(buf, 0, 2), q = new Uint16Array(buf, 8, nv * 3), f = new Uint16Array(buf, 8 + nv * 6, nf * 3);
    const out = new Float32Array(nf * 9);
    f.forEach((vi, i) => {                 // STL (x 寬, y 長, z 高) → 場景 (y, z, x)，等於轉 90 度，不會左右顛倒
      out[i * 3] = q[vi * 3 + 1] / 100 * GS; out[i * 3 + 1] = q[vi * 3 + 2] / 100 * GS; out[i * 3 + 2] = q[vi * 3] / 100 * GS;
    });
    const geo = new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(out, 3));
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, lit("#cfcac1", 4));
    m.castShadow = m.receiveShadow = true;
    garage.add(m);
    gl.shadowMap.needsUpdate = true;
  }).catch(e => console.warn("車庫模型載入失敗", e));
  const car = new T.Group(), carIn = new T.Group();
  { const body = lit("#e9b93a", 4), win = lit("#25323a", 4), tyre = lit("#1d2326", 4);
    box(1.15, 0.36, 1.95, body, 0, 0.38, 0, carIn); box(0.98, 0.34, 1.05, win, 0, 0.7, -0.1, carIn); box(0.9, 0.05, 0.9, body, 0, 0.89, -0.1, carIn);
    [[-0.5, 0.62], [0.5, 0.62], [-0.5, -0.62], [0.5, -0.62]].forEach(([x, z]) => { const w = cyl(0.2, 0.16, tyre, x, 0.2, z, carIn); w.rotation.z = Math.PI / 2; });
    const head = new T.MeshBasicMaterial({ color: "#fff6d8" });
    [-0.38, 0.38].forEach(x => box(0.22, 0.09, 0.03, head, x, 0.42, 0.98, carIn));
    carIn.rotation.y = -Math.PI / 2;       // 車頭朝庭院
    carIn.scale.setScalar(0.8);
    car.add(carIn);
    house.add(car);
    box(0.17, 0.72, 0.13, G.white, 3.78, 0.5, 1.68); box(0.1, 0.14, 0.02, lit("#39a07a", 4), 3.78, 0.72, 1.755); }

  // 燈具本體與光暈
  const bulbs = ZONES.map(({ p, l, up, paper: lantern, strip }, i) => {
    const home = up ? upper : house, mat = new T.MeshBasicMaterial({ color: "#fff" });
    if (!strip) {
      const b = lantern ? new T.Mesh(new T.CylinderGeometry(0.2, 0.11, 0.2, 4), mat) : new T.Mesh(new T.SphereGeometry(0.12, 24, 16), mat);
      b.position.set(...p);
      home.add(b);
      if (up) cyl(0.012, 0.22, [A, D, J, B][i].dark, p[0], p[1] + 0.2, p[2], home);
      else box(0.03, 0.03, 0.34, G.dark, p[0], p[1] + 0.1, p[2] - 0.15);          // 車庫沒有屋頂，燈裝在牆上
    }
    const g = new T.Sprite(new T.SpriteMaterial({ map: softTex, color: WARM, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
    g.position.set(p[0], p[1], strip ? -1.9 : p[2]);
    g.scale.set(strip ? 3.4 : 2.6, strip ? 1.5 : 2.6, 1);
    home.add(g);
    return { mat, halo: g.material, light: l, up, y: p[1], strip };
  });
  // WS2812B：一顆一顆的燈珠，數量和實體相同
  [[0, 60, [[-3.4, 1.2], [-3.4, -2.2], [-1.05, -2.2]]], [1, 60, [[1.5, -2.2], [3.76, -2.2], [3.76, 1.1]]], [5, 20, [[-0.95, -2.2], [1.3, -2.2]]]].forEach(([z, n, path]) => {
    const legs = path.slice(1).map((q, i) => ({ a: path[i], b: q, len: Math.hypot(q[0] - path[i][0], q[1] - path[i][1]) })), total = legs.reduce((t, l) => t + l.len, 0);
    legs.forEach(({ a, b, len }) => { const m = box(len, 0.05, 0.02, beam, (a[0] + b[0]) / 2, 2.27, (a[1] + b[1]) / 2); m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]); m.castShadow = false; });
    const leds = new T.InstancedMesh(new T.BoxGeometry(0.036, 0.036, 0.036), bulbs[z].mat, n), at = new T.Matrix4();
    for (let i = 0; i < n; i++) {
      let d = ((i + 0.5) / n) * total, l = 0;
      while (d > legs[l].len) d -= legs[l++].len;
      const { a, b, len } = legs[l], t = d / len;
      leds.setMatrixAt(i, at.makeTranslation(a[0] + (b[0] - a[0]) * t + (l === 0 && legs.length > 1 && z === 0 ? 0.015 : 0), 2.265, a[1] + (b[1] - a[1]) * t + 0.015));
    }
    house.add(leds);
  });

  // ── 天體：太陽 / 夕陽 / 銀幕 / 月亮 / 細環，同一個形狀變化 ──
  const skyU = { uSize: { value: new T.Vector2(1, 1) }, uR: { value: 1 }, uRing: { value: 0 }, uBite: { value: 0 }, uCol: { value: new T.Color("#fff") } };
  const sky = new T.Mesh(new T.PlaneGeometry(16, 16), new T.ShaderMaterial({
    uniforms: skyU, transparent: true, depthWrite: false,
    vertexShader: "varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec2 p;uniform vec2 uSize;uniform float uR,uRing,uBite;uniform vec3 uCol;
      void main(){vec2 q=abs(p)-uSize+uR;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-uR;
      float e=fwidth(d)+.001;float fill=1.-smoothstep(-e,e,d);float ring=1.-smoothstep(.05-e,.05+e,abs(d+.06));
      float bite=smoothstep(-e,e,length(p-vec2(uSize.x*.55,uSize.y*.35))-uSize.x*.86);
      float halo=exp(-max(d,0.)*1.1)*.22*step(0.,d);
      float a=mix(fill,ring,uRing)*mix(1.,bite,uBite)+halo*(1.-uRing);
      gl_FragColor=vec4(uCol,a);}` }));
  sky.renderOrder = -2;
  scene.add(sky);

  // 星星
  const starPos = new Float32Array(270);
  for (let i = 0; i < 90; i++) { const a = (i * 0.618034) % 1, b = (i * 0.754877) % 1; starPos.set([(a - 0.5) * 34, b * 30 - 6, -14], i * 3); }
  const starGeo = new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(starPos, 3));
  const stars = new T.Points(starGeo, new T.PointsMaterial({ map: softTex, color: "#fff", size: 0.32, transparent: true, opacity: 0, depthWrite: false }));
  stars.renderOrder = -3;
  scene.add(stars);

  // ── 冷氣氣流 ──
  const windU = { uT: { value: 0 }, uA: { value: 0 }, uCol: { value: new T.Color("#bfeaff") } };
  const windMat = new T.ShaderMaterial({ uniforms: windU, transparent: true, depthWrite: false, side: T.DoubleSide,
    vertexShader: "attribute float seed;varying vec2 u;varying float s;void main(){u=uv;s=seed;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec2 u;varying float s;uniform float uT,uA;uniform vec3 uCol;void main(){float x=fract(u.x*.9-uT+s);float a=smoothstep(0.,.45,x)*smoothstep(.62,.5,x);a*=smoothstep(0.,.08,u.x)*smoothstep(1.,.6,u.x);gl_FragColor=vec4(uCol,a*uA);}" });
  for (let i = 0; i < 9; i++) {
    const k = i / 8 - 0.5, x = 0.1 + k * 0.84, y = F2;
    const c = new T.CatmullRomCurve3([[x, y + 1.5, -1.98], [x + k * 0.3, y + 1.34, -1.45], [x + k * 0.8, y + 1.0, -0.75], [x + k * 1.4, y + 0.78, 0.1]].map(p => new T.Vector3(...p)));
    const geo = new T.TubeGeometry(c, 40, 0.014, 6);
    geo.setAttribute("seed", new T.BufferAttribute(new Float32Array(geo.attributes.position.count).fill((i * 0.37) % 1), 1));
    upper.add(new T.Mesh(geo, windMat));
  }

  // PIR 感測到人時的漣漪
  const ripples = [0, 1].map(i => {
    const m = new T.Mesh(new T.RingGeometry(0.92, 1, 48), new T.MeshBasicMaterial({ color: "#ff6a3d", transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set([-1.9, 2.6][i], [0.45, 0.56][i], 0.55);
    house.add(m);
    return m;
  });

  // ── 每格更新 ──
  const cur = { x: 0, y: 2.6, z: 0, wide: 10.4, yaw: 0, pitch: 0.12, open: 0, upper: 0, day: 1, lift: 0.1, lights: [0, 0, 0, 0, 0, 0], cols: Array.from({ length: 6 }, () => new T.Color(WARM)), tv: 0, car: 1, wind: 0, bump: 0,
    sky: { x: 0, y: 0, w: 1, h: 1, r: 1, ring: 0, bite: 0, a: 1, col: [1, 1, 1] }, stars: 0 };
  let W = 0, H = 0, slow = 0, shadowKey = "";
  const tmp = new T.Color(), tvCol = new T.Color();

  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    gl.setSize(W, H, false);
  }
  addEventListener("resize", resize);
  resize();

  const spot = new T.Vector3();
  return {
    /* 模型上的一點 → 畫面座標（CSS px） */
    project([x, y, z]) { spot.set(x, y, z).project(cam); return [(spot.x + 1) / 2 * W, (1 - spot.y) / 2 * H]; },
    /* 真正的電視畫面貼到模型的電視上 */
    screen(img) {
      if (!img === !!tv.map) { tv.map = img ? tvTex : null; tv.needsUpdate = true; }
      if (!img) return;
      const c = tvTex.image, g = c.getContext("2d"), w = (c.height * 4) / 3;
      g.fillStyle = "#000";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, (c.width - w) / 2, 0, w, c.height);
      tvTex.needsUpdate = true;
    },
    bump() { if (!calm) cur.bump = 1; },
    frame(now, dt, to) {
      if (!W || !H) return;
      const k = calm ? 1 : 1 - Math.exp(-dt * to.speed), k2 = calm ? 1 : 1 - Math.exp(-dt * 5);
      for (const n of ["x", "y", "z", "wide", "yaw", "pitch", "open", "upper", "day", "lift", "stars"]) cur[n] += (to[n] - cur[n]) * k;
      for (const n of ["tv", "car", "wind"]) cur[n] += (to[n] - cur[n]) * k2 * 0.55;
      for (const n in to.sky) if (n !== "col") cur.sky[n] += (to.sky[n] - cur.sky[n]) * k;
      to.sky.col.forEach((v, i) => (cur.sky.col[i] += (v - cur.sky.col[i]) * k));
      to.lights.forEach((v, i) => (cur.lights[i] += (v - cur.lights[i]) * k));
      to.cols.forEach((c, i) => cur.cols[i].lerp(tmp.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, T.SRGBColorSpace), k));
      cur.bump *= Math.exp(-dt * 6);

      // 燈
      tvCol.setHSL(calm ? 0.58 : 0.55 + Math.sin(now * 0.7) * 0.12 + Math.sin(now * 2.3) * 0.05, 0.6, 0.5 + (calm ? 0 : Math.sin(now * 5.1) * Math.sin(now * 3.3) * 0.12));
      const rise = cur.upper * 7;                          // 看一樓時，二樓往上移開
      upper.position.y = rise;
      upper.visible = cur.upper < 0.97;
      bulbs.forEach(({ mat, halo, light, up, y, strip }, i) => {
        const v = cur.lights[light], e = Math.pow(Math.max(v, 0), 1.4), col = cur.cols[light];
        lamps[i].uPos.value.y = y + (up ? rise : 0);
        const c = lamps[i].uCol.value.copy(col).multiplyScalar(e * (strip ? 1.35 : 2.3));
        if (light === 3) c.add(tmp.copy(tvCol).multiplyScalar(cur.tv * 1.1));
        mat.color.set("#9a9690").multiplyScalar(0.35 + cur.day * 0.65).lerp(tmp.set("#ffffff").lerp(col, 0.75), Math.min(1, v * 3));
        halo.color.copy(col);
        halo.opacity = e * (0.7 - cur.day * 0.35) * (strip ? 0.55 : 1);
      });
      if (tv.map) tv.color.set("#fff"); else tv.color.set("#10161a").lerp(tvCol, cur.tv);
      hemi.intensity = 0.75 + cur.day * 1.15;
      sun.intensity = 0.25 + cur.day * 2.2;
      sun.color.set(to.sunCol);
      hemi.color.set(to.air);
      hemi.groundColor.set(to.air).multiplyScalar(0.45);

      // 車、屋頂
      // 像把玩具車放進車庫：從上方降落
      const gone = 1 - cur.car;
      car.position.set(2.62, 0.13 + gone * 4.2, 2.2);
      car.rotation.y = gone * 0.9;
      car.scale.setScalar(Math.min(1, cur.car * 3));
      car.visible = cur.car > 0.03;
      roofs.position.y = cur.open * 1.15;

      // 風
      windU.uT.value += dt * (0.35 + to.fan * 0.11);
      windU.uA.value = cur.wind * 0.85;
      windU.uCol.value.set(to.windCol);
      ripples.forEach((m, i) => {
        const p = calm ? 0.5 : (now * 0.55 + i * 0.5) % 1;
        m.scale.setScalar(0.2 + p * 1.05);
        m.material.opacity = to.motion ? (1 - p) * 0.75 : 0;
      });

      // 鏡頭：依可視寬度算距離，橫向螢幕把房子移到右側
      const asp = W / H, wideUi = asp > 1, fov = Math.tan((cam.fov * Math.PI) / 360);
      const fitW = cur.wide / (2 * fov * (wideUi ? asp * 0.56 : asp)), fitH = (cur.wide * 0.72) / (2 * fov * (wideUi ? 0.9 : 0.62));
      const dist = Math.max(fitW, fitH);
      const sway = calm ? 0 : Math.sin(now * 0.45) * 0.022;
      const yaw = cur.yaw + sway, cx = cur.x, cy = cur.y;
      cam.position.set(cx + Math.sin(yaw) * Math.cos(cur.pitch) * dist, cy + Math.sin(cur.pitch) * dist, cur.z + Math.cos(yaw) * Math.cos(cur.pitch) * dist);
      cam.lookAt(cx, cy, cur.z);
      cam.aspect = asp;
      cam.near = Math.max(1, dist - 14);
      cam.far = dist + 40;
      cam.setViewOffset(W, H, wideUi ? -W * 0.2 : 0, (wideUi ? 0.02 : cur.lift) * H, W, H);

      // 天體永遠正對鏡頭
      const s = cur.sky, back = 9;
      const dir = tmp3.set(0, 0, -1).applyQuaternion(cam.quaternion);
      sky.position.copy(cam.position).addScaledVector(dir, dist + back);
      sky.quaternion.copy(cam.quaternion);
      const scale = (dist + back) / dist * (cur.wide / 10.4);
      sky.scale.setScalar(scale);
      sky.position.addScaledVector(tmp3.set(1, 0, 0).applyQuaternion(cam.quaternion), s.x * scale).addScaledVector(tmp3.set(0, 1, 0).applyQuaternion(cam.quaternion), s.y * scale);
      const pulse = 1 + cur.bump * 0.16;
      skyU.uSize.value.set(s.w * pulse, s.h * pulse);
      skyU.uR.value = Math.min(s.r, s.w, s.h) * pulse;
      skyU.uRing.value = s.ring; skyU.uBite.value = s.bite;
      skyU.uCol.value.setRGB(...s.col);
      sky.visible = s.a > 0.02;
      stars.material.opacity = cur.stars * (calm ? 0.8 : 0.72 + Math.sin(now * 1.3) * 0.15);
      stars.visible = cur.stars > 0.02;

      house.scale.set(1 + cur.bump * 0.025, 1 - cur.bump * 0.04, 1 + cur.bump * 0.025);

      const key = [cur.open, cur.car, cur.upper].map(v => v.toFixed(3)).join();
      if (key !== shadowKey) { shadowKey = key; gl.shadowMap.needsUpdate = true; }
      gl.render(scene, cam);

      // 手機太慢就降低解析度
      if (dt > 0.03) slow++; else if (slow) slow -= 0.5;
      if (slow > 45 && ratio > 1) { ratio = Math.max(1, ratio - 0.5); gl.setPixelRatio(ratio); resize(); slow = 0; }
    },
  };
}
