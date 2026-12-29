"""電視：伺服器上的一台「虛擬電視」。

畫面是網頁 static/tv.html，由這台電腦的 Edge 或 Chrome 開成一個電視視窗。
瀏覽器負責解碼 YouTube（官方播放器），這裡把視窗畫面擷取下來，縮成 320×240 後：
  1. 串流到 ESP32-S3 + ST7789（TCP，只送有變動的區塊，等 ESP32 畫完才送下一張）
  2. 給手機遙控器與 /tv 網頁看

電源開關走 ECHONET Lite（電視類別 0602），影像資料量太大，不適合放進 ECHONET Lite 封包，另外傳。
"""
import atexit
import base64
import io
import json
import os
import shutil
import socket
import struct
import subprocess
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PROFILE = os.path.join(HERE, "tv_profile")
SAVE = os.path.join(HERE, "tv.json")
W, H = 640, 480                 # 電視視窗；剛好是螢幕的兩倍，縮小後文字最清楚
LCD = (320, 240)
STREAM_PORT = 3620
MAX_JPEG = 40000                # ESP32 每個接收緩衝區的大小
HEADER = struct.Struct("<2sHHHHI")      # "TV", x, y, w, h, 長度
FPS = max(1, min(30, int(os.environ.get("HOUSE_TV_FPS", 20))))

CITIES = {"基隆": (25.13, 121.74), "台北": (25.05, 121.53), "新北": (25.01, 121.46), "桃園": (24.99, 121.30), "新竹": (24.80, 120.97),
          "苗栗": (24.56, 120.82), "台中": (24.15, 120.67), "彰化": (24.08, 120.54), "南投": (23.91, 120.68), "雲林": (23.71, 120.54),
          "嘉義": (23.48, 120.45), "台南": (22.99, 120.21), "高雄": (22.63, 120.30), "屏東": (22.68, 120.49), "宜蘭": (24.75, 121.75),
          "花蓮": (23.98, 121.61), "台東": (22.76, 121.14), "澎湖": (23.57, 119.58), "金門": (24.43, 118.32), "馬祖": (26.16, 119.95)}


class TvError(ValueError):
    pass


def find_browser():
    """Windows 內建的 Edge 就可以用；也支援 Chrome 與樹莓派的 Chromium。"""
    if os.environ.get("HOUSE_BROWSER"):
        return os.environ["HOUSE_BROWSER"]
    roots = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)", "LocalAppData")]
    paths = [os.path.join(r, p) for p in (r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe") for r in roots if r]
    paths += ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    for p in paths:
        if os.path.exists(p):
            return p
    for n in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge"):
        if shutil.which(n):
            return shutil.which(n)
    return None


class Tv:
    def __init__(self, port, on_change=lambda: None):
        self.port, self.on_change = port, on_change
        self.on = False
        self.note, self.city = "", "台北"
        self.public = {}                # 電視網頁回報的狀態（目前 App、播放進度…），給遙控器看
        self.board = False              # ESP32 電視板是否在線上（由 ECHONET Lite 控制端更新）
        self.board_ip = None
        self.error = ""
        self.cond = threading.Condition()
        self.version = 0
        self.commands, self.cmd_id = [], 0
        self.boot_id = None             # 開視窗期間按的遙控器，等視窗準備好再補送
        self.frame, self.frame_id = None, 0         # 最新一張 640×480 JPEG
        self.fps = 0
        self.proc = self.ws = None
        self.casting = False
        self.starting = threading.Lock()
        self.weather_cache = {}
        self._load()

    # ---------- 設定 ----------
    def _load(self):
        try:
            with open(SAVE, encoding="utf-8") as f:
                d = json.load(f)
            self.note = str(d.get("note", ""))[:300]
            self.city = d.get("city") if d.get("city") in CITIES else "台北"
        except (OSError, ValueError):
            pass

    def _save(self):
        with open(SAVE + ".tmp", "w", encoding="utf-8") as f:
            json.dump({"note": self.note, "city": self.city}, f, ensure_ascii=False)
        os.replace(SAVE + ".tmp", SAVE)

    def start(self):
        threading.Thread(target=self._board_loop, daemon=True).start()
        atexit.register(self.close)

    # ---------- 狀態與指令 ----------
    def brief(self):
        return {"on": self.on, "board": self.board}

    def snapshot(self):
        return {"on": self.on, "board": self.board, "live": self.ws is not None, "error": self.error, "note": self.note, "city": self.city,
                "cities": list(CITIES), "fps": self.fps, **{k: v for k, v in self.public.items() if k in ("app", "yt", "volume")}}

    def _changed(self, brief=False):
        with self.cond:
            self.version += 1
            self.cond.notify_all()
        if brief:
            self.on_change()

    def _command(self, kind, value=None):
        with self.cond:
            self.cmd_id += 1
            self.commands = [*self.commands[-49:], {"id": self.cmd_id, "type": kind, "value": value}]
            self.cond.notify_all()

    def hello(self):
        """電視網頁剛開啟（或重新連線）時需要的完整設定。"""
        with self.cond:
            start, self.boot_id = self.cmd_id if self.boot_id is None else self.boot_id, None
        return {"id": start, "type": "hello", "value": {"on": self.on, "note": self.note, "city": self.city}}

    def set_power(self, on):
        if not isinstance(on, bool):
            raise TvError("電源格式不正確")
        if on != self.on:
            self.on = on
            self._command("power", on)
            self._changed(brief=True)
        if on:
            self.ensure()
        self._cast(on)

    def set_board(self, online, ip=None):
        """第二塊 ESP32 上線時自動開電視。"""
        first = online and not self.board
        self.board, self.board_ip = online, ip or self.board_ip
        self._changed(brief=True)
        if first and not self.on:
            threading.Thread(target=self.set_power, args=(True,), daemon=True).start()

    def control(self, data):
        kind, value = data.get("type"), data.get("value")
        if kind == "power":
            return self.set_power(value)
        if kind == "note":
            if not isinstance(value, str) or len(value) > 300:
                raise TvError("便條最多 300 個字")
            self.note = value
            self._save()
        elif kind == "city":
            if value not in CITIES:
                raise TvError("沒有這個城市")
            self.city = value
            self._save()
        elif kind == "key":
            if value not in ("up", "down", "left", "right", "ok", "back", "home", "play", "fill", "vol+", "vol-"):
                raise TvError("沒有這個按鍵")
        elif kind == "app":
            if value not in ("home", "youtube", "weather", "note"):
                raise TvError("沒有這個 App")
        elif kind == "search":
            if not isinstance(value, str) or not value.strip() or len(value) > 300:
                raise TvError("請輸入要找的影片")
        else:
            raise TvError("沒有這個指令")
        if not self.on:
            self.set_power(True)
        self.ensure()
        self._command(kind, value)
        self._changed()

    def report(self, data):
        self.public = {k: data[k] for k in ("app", "yt", "volume") if k in data}
        self._changed()

    # ---------- 資料來源 ----------
    def weather(self, city):
        if city not in CITIES:
            raise TvError("沒有這個城市")
        at, data = self.weather_cache.get(city, (0, None))
        if data and time.time() - at < 900:
            return data
        lat, lon = CITIES[city]
        url = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&timezone=Asia%%2FTaipei&forecast_days=4"
               "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,is_day"
               "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max") % (lat, lon)
        try:
            with urllib.request.urlopen(url, timeout=10) as r:
                raw = json.load(r)
            c, d = raw["current"], raw["daily"]
            data = {"temp": round(c["temperature_2m"]), "feel": round(c["apparent_temperature"]), "humid": round(c["relative_humidity_2m"]),
                    "code": c["weather_code"], "day": bool(c["is_day"]),
                    "days": [{"date": d["time"][i], "code": d["weather_code"][i], "hi": round(d["temperature_2m_max"][i]),
                              "lo": round(d["temperature_2m_min"][i]), "rain": d["precipitation_probability_max"][i]} for i in range(len(d["time"]))]}
        except Exception as e:
            print(f"[電視] 天氣讀取失敗：{e}")
            if data:
                return data                 # 用上一次的資料
            raise TvError("天氣讀取失敗") from e
        self.weather_cache[city] = (time.time(), data)
        return data

    def search(self, query):
        """用 yt-dlp 取得搜尋清單（只拿標題與縮圖，不下載影片）。"""
        query = str(query).strip()[:100]
        if not query:
            raise TvError("請輸入要找的影片")
        try:
            from yt_dlp import YoutubeDL
            opts = {"extract_flat": True, "quiet": True, "no_warnings": True, "socket_timeout": 10}
            found = YoutubeDL(opts).extract_info(f"ytsearch12:{query}", download=False)["entries"]
        except Exception as e:
            print(f"[電視] YouTube 搜尋失敗：{str(e)[:200]}")
            raise TvError("搜尋失敗，請稍後再試") from e
        return [{"id": e["id"], "title": e.get("title") or "", "by": e.get("channel") or e.get("uploader") or "", "len": e.get("duration")}
                for e in found if e and len(e.get("id", "")) == 11]

    # ---------- 電視視窗 ----------
    def ensure(self):
        """需要時才開瀏覽器；視窗被關掉的話，按遙控器會再打開。"""
        if self.ws or not self.starting.acquire(blocking=False):
            return
        self.boot_id = self.cmd_id
        threading.Thread(target=self._browser, daemon=True).start()

    def _browser(self):
        try:
            import websocket
            exe = find_browser()
            if not exe:
                raise RuntimeError("找不到 Edge 或 Chrome")
            os.makedirs(PROFILE, exist_ok=True)
            port_file = os.path.join(PROFILE, "DevToolsActivePort")
            if os.path.exists(port_file):           # 上次直接關掉伺服器，電視視窗可能還開著：先關掉再重開
                try:
                    old = websocket.create_connection(self._find_page(port_file, 1), suppress_origin=True, timeout=5)
                    old.send(json.dumps({"id": 1, "method": "Browser.close"}))
                    time.sleep(2)
                except Exception:
                    pass
                if os.path.exists(port_file):
                    os.remove(port_file)
            args = [exe, f"--app=http://127.0.0.1:{self.port}/tv?main=1", f"--user-data-dir={PROFILE}", "--remote-debugging-port=0",
                    "--force-device-scale-factor=1",        # Windows 顯示縮放 125%、150% 時，YouTube 會被放大到只剩左上角
                    "--autoplay-policy=no-user-gesture-required", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
                    f"--window-size={W + 16},{H + 39}", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
                    "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion,Translate"]
            if os.environ.get("HOUSE_TV_HEADLESS"):
                args.append("--headless=new")
            args += os.environ.get("HOUSE_BROWSER_ARGS", "").split()
            self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            page = self._find_page(port_file)
            ws = websocket.create_connection(page, suppress_origin=True, timeout=10)
            ws.settimeout(None)
            self.ws, self.error = ws, ""
            self._cdp("Emulation.setDeviceMetricsOverride", width=W, height=H, deviceScaleFactor=1, mobile=False)
            self.casting = False
            self._cast(self.on)
            self._changed()
        except Exception as e:
            self.error = "電視視窗打不開"
            print(f"[電視] 無法開啟電視視窗：{e}")
            self._kill()
            self._changed()
            self.starting.release()
            return
        self.starting.release()
        try:
            self._receive(ws)
        except Exception:
            pass
        self.ws, self.casting = None, False
        self._kill()
        self._changed()

    def _find_page(self, port_file, wait=25):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        end = time.time() + wait
        while time.time() < end:
            time.sleep(0.25)
            try:
                with open(port_file) as f:
                    port = int(f.readline())
                with opener.open(f"http://127.0.0.1:{port}/json", timeout=2) as r:
                    for t in json.load(r):
                        if t.get("type") == "page" and "/tv?main" in t.get("url", ""):
                            return t["webSocketDebuggerUrl"]
            except (OSError, ValueError):
                continue
        raise RuntimeError("瀏覽器沒有回應")

    def _cdp(self, method, **params):
        ws = self.ws
        if ws:
            try:
                ws.send(json.dumps({"id": 1, "method": method, "params": params}))
            except Exception:
                pass

    def _cast(self, on):
        """電視關機時停止擷取，電腦與 ESP32 都不會有負擔。"""
        if self.ws and on != self.casting:
            self.casting = on
            if on:
                self._cdp("Page.startScreencast", format="jpeg", quality=88, maxWidth=W, maxHeight=H, everyNthFrame=1)       # 不能跳格，否則停下來的最後一張可能收不到
            else:
                self._cdp("Page.stopScreencast")

    def _receive(self, ws):
        while True:
            raw = ws.recv()
            if not raw:
                return
            msg = json.loads(raw)
            if msg.get("method") == "Page.screencastFrame":
                p = msg["params"]
                self._cdp("Page.screencastFrameAck", sessionId=p["sessionId"])
                data = base64.b64decode(p["data"])
                with self.cond:
                    self.frame, self.frame_id = data, self.frame_id + 1
                    self.cond.notify_all()
            elif msg.get("method") == "Inspector.targetCrashed":
                return

    def _kill(self):
        p, self.proc = self.proc, None
        if p and p.poll() is None:
            p.terminate()
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()

    def close(self):
        self._cdp("Browser.close")
        time.sleep(0.3)
        self._kill()

    def wait_frame(self, after, timeout=10):
        with self.cond:
            if self.frame_id == after or not self.frame:
                self.cond.wait_for(lambda: self.frame and self.frame_id != after, timeout)
            return (self.frame, self.frame_id) if self.frame and self.frame_id != after else (None, after)

    # ---------- 串流到 ESP32 ----------
    def _board_loop(self):
        while True:
            if not (self.board and self.board_ip):
                time.sleep(0.5)
                continue
            try:
                with socket.create_connection((self.board_ip, STREAM_PORT), timeout=4) as s:
                    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
                    s.settimeout(6)
                    self._stream(s)
            except OSError as e:
                print(f"[電視] 螢幕串流中斷，重新連線：{e}")
            except Exception as e:
                print(f"[電視] 串流錯誤：{e!r}")
            self.fps = 0
            time.sleep(1.5)

    def _stream(self, s):
        from PIL import Image
        shown, sent_id, waiting = None, -1, 0
        gap, last, count, since = 1 / FPS, 0.0, 0, time.monotonic()
        beat, final = since, None               # final：畫面停下來後，補送一張完整的，清掉動畫殘影
        while self.board:
            # 最多兩張在途：一張在畫、一張在傳。ESP32 忙不過來時這裡自然變慢，不會越積越多
            while waiting >= 2:
                waiting -= len(self._ack(s))
            frame, fid = self.wait_frame(sent_id, 2) if self.on else (None, sent_id)
            if not self.on:
                shown = None
                time.sleep(0.5)
            if frame is None and self.on and final:
                data, final = encode(final), None
                s.sendall(HEADER.pack(b"TV", 0, 0, *LCD, len(data)) + data)
                waiting += 1
                continue
            if frame is None:
                s.sendall(HEADER.pack(b"TV", 0, 0, 0, 0, 0))        # 畫面沒變：只送一個心跳
                waiting += 1
                continue
            pause = last + gap - time.monotonic()
            if pause > 0:
                time.sleep(pause)
                frame, fid = self.frame, self.frame_id              # 等待期間可能有更新的一張
            last, sent_id = time.monotonic(), fid
            img = Image.open(io.BytesIO(frame)).convert("RGB")
            img = img.reduce(2) if img.size == (W, H) else img.resize(LCD)
            box, final = changed_box(shown, img), img
            if not box:
                if last - beat > 2:
                    s.sendall(HEADER.pack(b"TV", 0, 0, 0, 0, 0))
                    waiting, beat = waiting + 1, last
                continue
            data = encode(img.crop(box))
            s.sendall(HEADER.pack(b"TV", box[0], box[1], box[2] - box[0], box[3] - box[1], len(data)) + data)
            shown, beat = img, last
            waiting += 1
            count += 1
            if last - since >= 2:
                self.fps, count, since = round(count / (last - since)), 0, last

    @staticmethod
    def _ack(s):
        got = s.recv(16)
        if not got:
            raise ConnectionResetError("ESP32 關閉連線")
        return got


def changed_box(old, new):
    """找出有變動的矩形，對齊 16 像素（JPEG 的區塊大小）。沒有變動回傳 None。"""
    if old is None:
        return (0, 0, *LCD)
    from PIL import ImageChops
    box = ImageChops.difference(old, new).convert("L").point([0] * 9 + [255] * 247).getbbox()
    return box and (box[0] & ~15, box[1] & ~15, min(LCD[0], (box[2] + 15) & ~15), min(LCD[1], (box[3] + 15) & ~15))


def encode(img):
    for q in (78, 60, 42, 25):
        out = io.BytesIO()
        img.save(out, "JPEG", quality=q, subsampling=2)
        if out.tell() <= MAX_JPEG:
            break
    return out.getvalue()
