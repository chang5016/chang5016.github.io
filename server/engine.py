"""情境引擎：只管「現在應該是什麼狀態」，不碰網路。

規則依《ECHONET Lite 模型屋情境設計 v3》。所有時間都由外部傳入，方便測試。
"""
import copy
import json
import math
import os
import re
import threading
import time

MODES = ("normal", "movie", "sleep", "away")
RGB = ("entry", "living", "dining")             # 一樓：WS2812B 燈條，可調色溫與顏色
LIGHTS = RGB + ("washitsu", "bedroom", "garage")
KELVIN = (2200, 6500)
AC_MODES = ("auto", "cool", "heat", "dry", "fan")

SETTLE_SEC = 5  # 剛切換情境的前幾秒，PIR 可能還停在上一次觸發，先不採計

# 燈的設定值：0 = 關、1~100 = 固定亮度。一般模式另外可以交給感測器：
#   "motion" HW-416 偵測到人就亮　"dark" 光敏電阻判定天暗就亮　"both" 天暗而且有人才亮
#   "scene"  依情境：平常關著；觀影結束後開和室燈、起床後開房間燈，直到 HW-416 偵測到人
TRIGGERS = ("motion", "dark", "both")
AUTO = TRIGGERS + ("scene",)
DEFAULT_PRESETS = {
    "normal": {"lights": {"entry": "motion", "living": "motion", "dining": "motion", "washitsu": "scene", "bedroom": "scene", "garage": 0},
               "ac": {"on": True, "mode": "cool", "temp": 25, "fan": "auto"}},
    # 觀影與睡眠在設計上只亮二樓燈條（目前還沒接），其他電燈全關
    "movie":  {"lights": dict.fromkeys(LIGHTS, 0), "ac": {"on": True, "mode": "cool", "temp": 25, "fan": "auto"}},
    "sleep":  {"lights": dict.fromkeys(LIGHTS, 0), "ac": {"on": True, "mode": "cool", "temp": 26, "fan": 1}},
    "away":   {"lights": dict.fromkeys(LIGHTS, 0), "ac": {"on": False, "mode": "dry", "temp": 25, "fan": "auto"}},
}
DEFAULT_RULES = {
    "pir_hold": 20,        # 沒人多久後關燈（秒）
    # 以下兩項是設計文件以外的加值功能，預設關閉
    "auto_idle": False,    # 一般模式久沒人 → 天亮時離家、天暗時睡眠
    "auto_wake": False,    # 睡眠時光敏電阻由暗變亮 → 一般
    "idle_after": 180,     # 多久沒人算「久沒人」（秒）
    "humid_on": 70,        # 離家時濕度高於此值開始除濕
    "humid_off": 60,       # 低於此值停止
    "leave_after": 30,     # 車輛離開多久後自動切到離家（秒）
}
RULE_LIMITS = {"idle_after": (10, 3600), "pir_hold": (5, 600), "humid_on": (40, 95), "humid_off": (30, 90), "leave_after": (5, 900)}


def white(kelvin):
    """色溫 → RGB（Tanner Helland 近似式，6500K 以下）。"""
    t = kelvin / 100
    g = 99.4708025861 * math.log(t) - 161.1195681661
    b = 138.5177312231 * math.log(t - 10) - 305.0447927307
    return 255, *(int(round(min(255, max(0, v)))) for v in (g, b))


def rgb_of(light):
    """燈條目前要顯示的顏色：有選顏色就用顏色，否則用色溫。"""
    c = light["color"]
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) if c else white(light["kelvin"])


class Rejected(ValueError):
    """使用者的要求不符合規則，訊息會直接顯示在畫面上。"""


def _int(v, lo, hi, name):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi:
        raise Rejected(f"{name}需介於 {lo} 到 {hi}")
    return int(round(v))


def _bool(v, name):
    if not isinstance(v, bool):
        raise Rejected(f"{name}格式不正確")
    return v


def _clean_ac(patch):
    if not isinstance(patch, dict):
        raise Rejected("空調設定格式不正確")
    out = {}
    if "on" in patch:
        out["on"] = _bool(patch["on"], "空調開關")
    if "temp" in patch:
        out["temp"] = _int(patch["temp"], 16, 30, "溫度")
    if "mode" in patch:
        if patch["mode"] not in AC_MODES:
            raise Rejected("沒有這個空調模式")
        out["mode"] = patch["mode"]
    if "fan" in patch:
        out["fan"] = "auto" if patch["fan"] == "auto" else _int(patch["fan"], 1, 8, "風量")
    return out


class Engine:
    def __init__(self, path=None, now=None, on_change=None):
        self.lock = threading.RLock()
        self.path = path
        self.on_change = on_change or (lambda: None)
        self.presets = copy.deepcopy(DEFAULT_PRESETS)
        self.rules = dict(DEFAULT_RULES)
        self.colors = {k: {"kelvin": 3500, "color": None} for k in RGB}
        self.dirty = False           # 顏色改過、還沒存檔
        self._load()
        now = time.time() if now is None else now
        self.mode = "normal"
        self.mode_since = now
        self.lights = {k: {"on": False, "level": 100, **(self.colors[k] if k in RGB else {})} for k in LIGHTS}
        self.ac = dict(self.presets["normal"]["ac"])
        self.sensors = {"motion": None, "dark": None, "temp": None, "humid": None}
        self.vehicle = True          # 開機預設一般模式，視為車在車庫
        self.left_at = None          # 車輛離開的時間，觸發過就清掉
        self.last_active = now       # 客餐廳最後一次有人的時間
        self.present = False         # HW-416 判定目前有沒有人（含延遲關燈的時間）
        self.auto_level = {k: 100 for k in LIGHTS}      # 感測器開燈時的亮度，不受其他情境的亮度影響
        self.want = {}               # 感測器上一次的判斷；只在判斷改變時動燈，所以手動調整不會被蓋掉
        self.auto_entered = False    # 目前情境是自動切換進來的
        self.idle_away = False       # 因為久沒人而自動離家（不是車輛離開或手動）
        self.was_dark = False        # 睡眠期間曾經天暗，之後變亮才算天亮
        self.until_motion = None     # 等 PIR 偵測到人才關的燈
        self.dehumid = False
        self._apply("normal", now)

    # ---------- 設定存檔 ----------
    def _load(self):
        if not self.path or not os.path.exists(self.path):
            return
        try:
            with open(self.path, encoding="utf-8") as f:
                saved = json.load(f)
            self._to_v3(saved)
            self._to_v4(saved)
            for m in MODES:
                p = saved.get("presets", {}).get(m, {})
                self.presets[m]["lights"].update(self._clean_lights(m, p.get("lights", {})))
                self.presets[m]["ac"].update(_clean_ac(p.get("ac", {})))
            self.rules.update(self._clean_rules({k: v for k, v in saved.get("rules", {}).items() if k in DEFAULT_RULES}))
            for k in RGB:
                self.colors[k].update(self._clean_color(saved.get("colors", {}).get(k, {})))
        except (OSError, ValueError, AttributeError) as e:
            print(f"[設定] {self.path} 讀取失敗，改用預設值：{e}")
            self.presets = copy.deepcopy(DEFAULT_PRESETS)
            self.rules = dict(DEFAULT_RULES)

    @staticmethod
    def _to_v3(saved):
        """第 3 版起預設完全照設計文件。舊檔裡「當時的預設值」拿掉改用新預設，使用者自己改過的保留。"""
        if saved.get("version", 1) >= 3:
            return
        was = {("normal", "living"): ("auto",), ("normal", "washitsu"): ("auto", "both"), ("normal", "bedroom"): ("auto", "both"),
               ("normal", "garage"): ("dark",), ("movie", "washitsu"): (40,), ("sleep", "bedroom"): (20,)}
        for (m, k), old in was.items():
            lights = saved.get("presets", {}).get(m, {}).get("lights", {})
            if lights.get(k) in old:
                del lights[k]
        for k in ("auto_home", "auto_idle", "auto_wake"):
            saved.get("rules", {}).pop(k, None)

    @staticmethod
    def _to_v4(saved):
        """第 4 版：客餐廳電燈拆成客廳、餐廳、玄關；移除回家模式。"""
        if saved.get("version", 1) >= 4:
            return
        for p in saved.get("presets", {}).values():
            lights = p.get("lights", {})
            if "living" in lights:
                lights["entry"] = lights["dining"] = lights["living"]

    def _save(self):
        if not self.path:
            return
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"version": 4, "presets": self.presets, "rules": self.rules, "colors": self.colors}, f, ensure_ascii=False, indent=2)
        os.replace(tmp, self.path)

    # ---------- 驗證 ----------
    @staticmethod
    def _clean_lights(mode, patch):
        if not isinstance(patch, dict):
            raise Rejected("燈光設定格式不正確")
        out = {}
        for k, v in patch.items():
            if k not in LIGHTS:
                raise Rejected("沒有這盞燈")
            if v in AUTO:
                if mode != "normal" or (v == "scene" and k not in ("washitsu", "bedroom")):
                    raise Rejected("這盞燈在此情境不能這樣設定")
                out[k] = v
            else:
                out[k] = _int(v, 0, 100, "亮度")
        return out

    @staticmethod
    def _clean_color(patch):
        out = {}
        if "kelvin" in patch:
            out.update(kelvin=_int(patch["kelvin"], *KELVIN, "色溫"), color=None)
        if patch.get("color") is not None:
            if not isinstance(patch["color"], str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", patch["color"]):
                raise Rejected("顏色格式不正確")
            out["color"] = patch["color"].lower()
        return out

    def _clean_rules(self, patch):
        if not isinstance(patch, dict):
            raise Rejected("規則格式不正確")
        out = {}
        for k, v in patch.items():
            if k in ("auto_idle", "auto_wake"):
                out[k] = _bool(v, "自動切換")
            elif k in RULE_LIMITS:
                out[k] = _int(v, *RULE_LIMITS[k], "數值")
            else:
                raise Rejected("沒有這個規則")
        merged = {**self.rules, **out}
        if merged["humid_off"] >= merged["humid_on"]:
            raise Rejected("停止除濕的濕度要低於開始除濕的濕度")
        return out

    # ---------- 情境 ----------
    def set_mode(self, mode, now=None):
        now = time.time() if now is None else now
        with self.lock:
            if mode not in MODES:
                raise Rejected("沒有這個情境")
            if mode == self.mode:
                return
            self._switch(mode, now)
        self.on_change()

    def _switch(self, mode, now, auto=False, follow=True):
        prev, self.mode, self.mode_since = self.mode, mode, now
        self.until_motion = None
        self.dehumid = self.idle_away = False
        self.auto_entered = auto
        self.was_dark = self.sensors["dark"] is True
        self._apply(mode, now)
        if mode == "normal" and follow:
            light = {"movie": "washitsu", "sleep": "bedroom"}.get(prev)
            if light and self.presets["normal"]["lights"][light] in AUTO:
                self._light(light, True)
                self.until_motion = light
        if mode == "away":
            self.left_at = None

    def _light(self, key, on, level=None):
        self.lights[key]["on"] = on
        if level:
            self.lights[key]["level"] = level

    def _apply(self, mode, now):
        self.present = False
        self.want = {}
        for k, v in self.presets[mode]["lights"].items():
            self._set_target(k, v)
        self.ac = dict(self.presets[mode]["ac"])
        self.last_active = now

    def _set_target(self, key, value):
        if value in TRIGGERS:
            self.want[key] = self._wanted(value)
            self._light(key, self.want[key], self.auto_level[key])
        elif value == "scene":
            self.want.pop(key, None)
            self._light(key, False, self.auto_level[key])
        else:
            self.want.pop(key, None)
            self._light(key, value > 0, value)

    def _wanted(self, trigger):
        dark = self.sensors["dark"] is True
        return {"motion": self.present, "dark": dark, "both": self.present and dark}[trigger]

    # ---------- 使用者手動調整 ----------
    def set_light(self, key, patch, now=None):
        now = time.time() if now is None else now
        with self.lock:
            if key not in LIGHTS:
                raise Rejected("沒有這盞燈")
            if not isinstance(patch, dict):
                raise Rejected("燈光設定格式不正確")
            on = _bool(patch["on"], "電燈開關") if "on" in patch else None
            level = _int(patch["level"], 1, 100, "亮度") if "level" in patch else None
            color = self._clean_color(patch)
            if color:
                if key not in RGB:
                    raise Rejected("這盞燈不能調整顏色")
                self.lights[key].update(color)
                self.colors[key].update(color)
                self.dirty = True
            if level is not None:
                self.lights[key]["level"] = level
                if self.mode == "normal" and self.presets["normal"]["lights"][key] in AUTO:
                    self.auto_level[key] = level
            if on is not None:
                self.lights[key]["on"] = on
                if self.until_motion == key:
                    self.until_motion = None    # 使用者接手，不再自動關
                self.last_active = now
        self.on_change()

    def set_ac(self, patch):
        with self.lock:
            self.ac.update(_clean_ac(patch))
        self.on_change()

    def set_preset(self, mode, patch, now=None):
        """改情境的預設值；如果正在這個情境，立刻套用改到的部分。"""
        now = time.time() if now is None else now
        with self.lock:
            if mode not in MODES:
                raise Rejected("沒有這個情境")
            if not isinstance(patch, dict):
                raise Rejected("情境設定格式不正確")
            lights = self._clean_lights(mode, patch.get("lights", {}))
            ac = _clean_ac(patch.get("ac", {}))
            self.presets[mode]["lights"].update(lights)
            self.presets[mode]["ac"].update(ac)
            if mode == self.mode:
                for k, v in lights.items():
                    if self.until_motion == k:
                        self.until_motion = None
                    self._set_target(k, v)
                self.ac.update(ac)
            self._save()
        self.on_change()

    def reset_preset(self, mode, now=None):
        if mode not in MODES:
            raise Rejected("沒有這個情境")
        self.set_preset(mode, copy.deepcopy(DEFAULT_PRESETS[mode]), now)

    def set_rules(self, patch):
        with self.lock:
            self.rules.update(self._clean_rules(patch))
            self._save()
        self.on_change()

    # ---------- 感測輸入 ----------
    def set_sensors(self, now=None, **values):
        now = time.time() if now is None else now
        with self.lock:
            if all(self.sensors[k] == v for k, v in values.items()):
                return
            if self.sensors["motion"] and values.get("motion") is False:
                self.last_active = now      # 從人離開的那一刻起算
            self.sensors.update(values)
            self.tick(now, notify=False)
        self.on_change()

    def set_vehicle(self, present, now=None):
        """車輛是否在車庫（網頁上的模擬按鈕）。"""
        now = time.time() if now is None else now
        with self.lock:
            present = _bool(present, "車輛狀態")
            if present == self.vehicle:
                return
            self.vehicle = present
            self.left_at = None if present else now
        self.on_change()

    # ---------- 自動化 ----------
    def tick(self, now=None, notify=True):
        now = time.time() if now is None else now
        with self.lock:
            before = json.dumps(self._core(), sort_keys=True)
            self._automate(now)
            if self.dirty:                    # 拖曳調色時不要每一格都寫檔
                self.dirty = False
                self._save()
            changed = before != json.dumps(self._core(), sort_keys=True)
        if changed and notify:
            self.on_change()

    def _automate(self, now):
        motion, dark = self.sensors["motion"] is True, self.sensors["dark"]
        settled = now - self.mode_since >= SETTLE_SEC
        if motion or self.sensors["motion"] is None:     # 感測器離線時不能當成沒人
            self.last_active = now
        empty_for = now - self.last_active

        # 車輛離開且持續一段時間 → 離家
        if self.left_at is not None and self.mode != "away" and now - self.left_at >= self.rules["leave_after"]:
            self._switch("away", now, auto=True)
            return

        # HW-416 與光敏電阻切換情境
        if self.mode == "away":
            if self.idle_away and motion and settled:                 # 只有久沒人自動離家才會自動恢復
                self._switch("normal", now, auto=True)
        elif self.mode == "sleep":
            if self.auto_entered and motion and settled:              # 自動睡眠後又有人活動
                self._switch("normal", now, auto=True, follow=False)
            elif dark is True:
                self.was_dark = True
            elif dark is False and self.was_dark and self.rules["auto_wake"]:
                self._switch("normal", now, auto=True)
        elif self.mode == "normal":
            if self.rules["auto_idle"] and dark is not None and empty_for >= self.rules["idle_after"]:
                self._switch("sleep" if dark else "away", now, auto=True)
                self.idle_away = self.mode == "away"

        if self.mode == "normal":
            self._auto_lights(motion, now)

        # 離家時依濕度除濕（兩個門檻之間維持現狀，避免反覆開關）
        h = self.sensors["humid"]
        if self.mode == "away" and h is not None:
            if h > self.rules["humid_on"] and not self.dehumid:
                self.dehumid = True
                self.ac.update(on=True, mode="dry")
            elif h < self.rules["humid_off"] and self.dehumid:
                self.dehumid = False
                self.ac["on"] = False

    def _auto_lights(self, motion, now):
        if motion:
            self.present = True
        elif now - self.last_active >= self.rules["pir_hold"]:
            self.present = False
        targets = self.presets["normal"]["lights"]
        if self.until_motion and motion and now - self.mode_since >= SETTLE_SEC:
            k, self.until_motion = self.until_motion, None
            self._light(k, False)
            if targets[k] in TRIGGERS:
                self.want[k] = self._wanted(targets[k])      # 這次先關著，下次判斷改變才再亮
        for k, t in targets.items():
            if t not in TRIGGERS or k == self.until_motion:
                continue
            want = self._wanted(t)
            if want != self.want.get(k):
                self.want[k] = want
                self._light(k, want)

    # ---------- 輸出 ----------
    def _core(self):
        return {"mode": self.mode, "lights": self.lights, "ac": self.ac, "dehumid": self.dehumid,
                "follow": self.until_motion}

    def snapshot(self):
        with self.lock:
            return copy.deepcopy({**self._core(), "sensors": self.sensors, "vehicle": self.vehicle,
                                  "presets": self.presets, "rules": self.rules})
