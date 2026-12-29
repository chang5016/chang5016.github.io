"""ECHONET Lite 控制端：找到模型屋節點、讀感測器、把引擎的狀態寫到設備。

只用 Python 標準函式庫，UDP 3610，多播 224.0.23.0。
"""
import socket
import struct
import threading
import time

from engine import RGB, rgb_of

PORT = 3610
MCAST = "224.0.23.0"
NODE = (0x0E, 0xF0, 0x01)
CTRL = (0x05, 0xFF, 0x01)

# 一樓 WS2812B 用「一般照明 0290」的彩色燈模式，其他用「單功能照明 0291」
LIGHT_EOJ = {"entry": (0x02, 0x90, 1), "dining": (0x02, 0x90, 2), "living": (0x02, 0x90, 3),
             "washitsu": (0x02, 0x91, 1), "bedroom": (0x02, 0x91, 2), "garage": (0x02, 0x91, 3)}
AC_EOJ = (0x01, 0x30, 1)
PIR_EOJ = (0x00, 0x07, 1)
LUX_EOJ = (0x00, 0x0D, 1)
TEMP_EOJ = (0x00, 0x11, 1)
HUMI_EOJ = (0x00, 0x12, 1)
WANTED = set(LIGHT_EOJ.values()) | {AC_EOJ, PIR_EOJ, LUX_EOJ, TEMP_EOJ, HUMI_EOJ}

TV_EOJ = (0x06, 0x02, 1)        # 第二塊 ESP32：電視
PASS_CLASS = (0x00, 0x27)       # 通過感測器：車庫鏡頭用
PASS_IN, PASS_OUT = b"\x31", b"\x35"   # E0 的方向：31 = 進入，順時針 8 方向，35 = 正對面（離開）
DARK_LUX = 100                  # 低於這個照度視為昏暗

SETC, GET, INF_REQ = 0x61, 0x62, 0x63
SET_RES, GET_RES, INF, INFC, INFC_RES = 0x71, 0x72, 0x73, 0x74, 0x7A
GET_SNA = 0x52

AC_MODE = {"auto": 0x41, "cool": 0x42, "heat": 0x43, "dry": 0x44, "fan": 0x45}


def build(tid, seoj, deoj, esv, props):
    out = struct.pack(">BBH", 0x10, 0x81, tid) + bytes(seoj) + bytes(deoj) + bytes((esv, len(props)))
    for epc, edt in props:
        out += bytes((epc, len(edt))) + bytes(edt)
    return out


def parse(data):
    """回傳 (tid, seoj, deoj, esv, [(epc, edt)])；格式不對回傳 None。"""
    if len(data) < 12 or data[0] != 0x10 or data[1] != 0x81:
        return None
    props, i = [], 12
    for _ in range(data[11]):
        if i + 2 > len(data) or i + 2 + data[i + 1] > len(data):
            return None
        props.append((data[i], data[i + 2:i + 2 + data[i + 1]]))
        i += 2 + data[i + 1]
    return (data[2] << 8) | data[3], tuple(data[4:7]), tuple(data[7:10]), data[10], props


def desired(state):
    """引擎狀態 → 每個 ECHONET 物件應有的屬性值。"""
    out = {}
    for k, eoj in LIGHT_EOJ.items():
        s = state["lights"][k]
        out[eoj] = {0xB0: bytes((s["level"],)), 0x80: b"\x30" if s["on"] else b"\x31"}
        if k in RGB:
            out[eoj].update({0xB6: b"\x45", 0xC0: bytes(rgb_of(s))})      # B6=45 彩色燈、C0=RGB
    ac = state["ac"]
    fan = 0x41 if ac["fan"] == "auto" else 0x30 + ac["fan"]
    out[AC_EOJ] = {0xB0: bytes((AC_MODE[ac["mode"]],)), 0xB3: bytes((ac["temp"],)),
                   0xA0: bytes((fan,)), 0x80: b"\x30" if ac["on"] else b"\x31"}
    return out


class Controller:
    def __init__(self, engine, bind_ip="0.0.0.0", iface="0.0.0.0", node_ip=None, on_link=None, tv=None, tv_ip=None):
        self.engine, self.bind_ip, self.iface, self.fixed_ip = engine, bind_ip, iface, node_ip
        self.tv, self.tv_fixed = tv, tv_ip       # tv.Tv 物件；沒有電視時是 None
        self.tv_ip, self.tv_seen, self.tv_on = None, 0.0, None
        self.on_link = on_link or (lambda: None)
        self.node_ip = None
        self.last_seen = 0.0
        self.online = False
        self.reported = {}      # eoj -> {epc: edt}，設備實際狀態
        self.inflight = {}      # eoj -> (tid, 送出時間, props)
        self.tid = 0
        self.lock = threading.RLock()
        self.wake = threading.Event()
        self.sock = None

    def start(self):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.bind((self.bind_ip, PORT))
        try:
            s.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP,
                         socket.inet_aton(MCAST) + socket.inet_aton(self.iface))
            s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(self.iface))
            s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 1)
        except OSError as e:
            print(f"[ECHONET] 無法加入多播群組（{e}）；請用 HOUSE_NODE_IP 指定 ESP32 的 IP")
        self.sock = s
        for f in (self._recv_loop, self._sync_loop, self._poll_loop):
            threading.Thread(target=f, daemon=True).start()

    # ---------- 傳送 ----------
    def _send(self, ip, deoj, esv, props, tid=None, seoj=CTRL):
        with self.lock:
            if tid is None:
                self.tid = tid = self.tid % 0xFFFF + 1
        try:
            self.sock.sendto(build(tid, seoj, deoj, esv, props), (ip, PORT))
        except OSError as e:
            print(f"[ECHONET] 傳送失敗：{e}")
        return tid

    def _read_state(self, ip):
        for eoj, props in desired(self.engine.snapshot()).items():
            self._send(ip, eoj, GET, [(e, b"") for e in props])

    def _sync_loop(self):
        """設備狀態與引擎不同就寫入；每個物件同時只有一筆在途，逾時重送。"""
        while True:
            self.wake.wait(0.2)
            self.wake.clear()
            if not self.online:
                continue
            now = time.monotonic()
            for eoj, want in desired(self.engine.snapshot()).items():
                with self.lock:
                    have = self.reported.get(eoj)
                    if have is None:
                        continue
                    if eoj in self.inflight:
                        if now - self.inflight[eoj][1] < 0.6:
                            continue
                        del self.inflight[eoj]
                    diff = [(e, v) for e, v in want.items() if have.get(e) != v]
                    if diff:
                        tid = self._send(self.node_ip, eoj, SETC, diff)
                        self.inflight[eoj] = (tid, now, diff)

    def _poll_loop(self):
        while True:
            now = time.monotonic()
            if self.online and now - self.last_seen > 12:
                self.online = False
                with self.lock:
                    self.reported.clear()
                    self.inflight.clear()
                print("[ECHONET] 模型屋離線")
                self.engine.set_sensors(motion=None, dark=None, temp=None, humid=None)
                self.on_link()
            if self.online:
                ip = self.node_ip
                self._send(ip, PIR_EOJ, GET, [(0xB1, b"")])
                self._send(ip, LUX_EOJ, GET, [(0xE0, b"")])
                self._send(ip, TEMP_EOJ, GET, [(0x88, b""), (0xE0, b"")])
                self._send(ip, HUMI_EOJ, GET, [(0x88, b""), (0xE0, b"")])
                self._read_state(ip)
            else:
                self._send(self.fixed_ip or MCAST, NODE, GET, [(0xD6, b"")])
            if self.tv:
                self._poll_tv(now)
            time.sleep(4 if self.online else 2)

    # ---------- 電視（另一塊 ESP32）----------
    def _poll_tv(self, now):
        if self.tv_ip and now - self.tv_seen > 14:
            print("[ECHONET] 電視離線")
            self.tv_ip = self.tv_on = None
            self.tv.set_board(False)
        if self.tv_ip:
            self._send(self.tv_ip, TV_EOJ, GET, [(0x80, b"")])
        else:
            self._send(self.tv_fixed or MCAST, NODE, GET, [(0xD6, b""), (0x8A, b"")])

    def sync_tv(self):
        """電源狀態不一致就寫入。沒收到回應的話，下一次輪詢會再補送。"""
        if self.tv and self.tv_ip and self.tv_on is not None and self.tv_on != self.tv.on:
            self._send(self.tv_ip, TV_EOJ, SETC, [(0x80, b"\x30" if self.tv.on else b"\x31")])

    def _tv_message(self, ip, esv, values):
        self.tv_seen = time.monotonic()
        if esv in (GET_RES, INF) and values.get(0x80) in (b"\x30", b"\x31"):
            self.tv_on = values[0x80] == b"\x30"
            self.sync_tv()

    # ---------- 接收 ----------
    def _recv_loop(self):
        while True:
            try:
                data, (ip, _) = self.sock.recvfrom(1500)
                msg = parse(data)
                if msg:
                    self._handle(ip, *msg)
            except OSError as e:
                print(f"[ECHONET] 接收錯誤：{e}")
                time.sleep(0.2)
            except Exception as e:      # 壞封包不能讓接收執行緒停掉
                print(f"[ECHONET] 封包處理錯誤：{e!r}")

    def _handle(self, ip, tid, seoj, deoj, esv, props):
        if esv in (GET, INF_REQ):
            return self._answer(ip, tid, seoj, deoj, esv, props)
        if esv == INFC:
            self._send(ip, seoj, INFC_RES, [(e, b"") for e, _ in props], tid, deoj)

        # 開機廣播 (D5) 或搜尋回應 (D6)：確認是我們的模型屋，不要抓到家裡其他設備
        if seoj[:2] == NODE[:2]:
            v = {e: bytes(x) for e, x in props}
            ids = v.get(0xD6) or v.get(0xD5)
            if self.tv and ids == b"\x01" + bytes(TV_EOJ) and (not self.tv_fixed or ip == self.tv_fixed):
                if v.get(0x8A) != b"\xff\xff\xff":           # 開機廣播沒有廠商碼，再問一次，避免抓到家裡真的電視
                    self._send(ip, NODE, GET, [(0xD6, b""), (0x8A, b"")])
                elif not self.tv_ip:
                    print(f"[ECHONET] 找到電視：{ip}")
                    self.tv_ip, self.tv_seen = ip, time.monotonic()
                    self.tv.set_board(True, ip)
                    self._send(ip, TV_EOJ, GET, [(0x80, b"")])
                return
            for epc, edt in props:
                if epc in (0xD5, 0xD6) and edt:
                    found = {tuple(edt[1 + i * 3:4 + i * 3]) for i in range(edt[0])}
                    if WANTED <= found and (not self.fixed_ip or ip == self.fixed_ip):
                        self._link(ip, rebooted=epc == 0xD5)
            return
        # 車庫鏡頭是另一個節點，只聽它的狀態變化通知
        if seoj[:2] == PASS_CLASS and esv in (INF, INFC):
            for epc, edt in props:
                if epc == 0xE0 and edt in (PASS_IN, PASS_OUT):
                    self.engine.set_vehicle(edt == PASS_IN)
            return
        if self.tv_ip and ip == self.tv_ip and seoj == TV_EOJ:
            return self._tv_message(ip, esv, {e: bytes(x) for e, x in props})
        if ip != self.node_ip or not self.online:
            return
        self.last_seen = time.monotonic()

        if esv == SET_RES:
            with self.lock:
                f = self.inflight.get(seoj)
                if f and f[0] == tid:
                    self.reported.setdefault(seoj, {}).update(dict(f[2]))
                    del self.inflight[seoj]
            self.wake.set()
        elif esv in (GET_RES, GET_SNA, INF, INFC):
            values = {e: bytes(v) for e, v in props if v}
            with self.lock:
                # 寫入還沒確認前，讀到的可能是舊值，先略過
                if seoj in desired(self.engine.snapshot()) and seoj not in self.inflight:
                    self.reported.setdefault(seoj, {}).update(values)
            self._sensors(seoj, values)
            self.wake.set()

    def _link(self, ip, rebooted):
        if self.online and ip != self.node_ip:
            return
        self.last_seen = time.monotonic()
        if self.online and not rebooted:
            return
        with self.lock:
            self.reported.clear()
            self.inflight.clear()
        fresh = not self.online
        self.node_ip, self.online = ip, True
        if fresh:
            print(f"[ECHONET] 找到模型屋：{ip}")
        self._read_state(ip)
        self.on_link()

    def _sensors(self, eoj, v):
        e = self.engine
        if eoj == PIR_EOJ and 0xB1 in v:
            e.set_sensors(motion=v[0xB1] == b"\x41")
        elif eoj == LUX_EOJ and len(v.get(0xE0, b"")) == 2:
            e.set_sensors(dark=int.from_bytes(v[0xE0], "big") < DARK_LUX)
        elif eoj in (TEMP_EOJ, HUMI_EOJ):
            key = "temp" if eoj == TEMP_EOJ else "humid"
            if v.get(0x88) == b"\x41":
                e.set_sensors(**{key: None})        # DHT11 讀不到
            elif 0xE0 in v:
                raw = v[0xE0]
                e.set_sensors(**{key: struct.unpack(">h", raw)[0] / 10 if key == "temp" else raw[0]})

    def _answer(self, ip, tid, seoj, deoj, esv, props):
        """讓其他 ECHONET Lite 工具也看得到這台控制器。"""
        common = {0x80: b"\x30", 0x8A: b"\xff\xff\xff", 0x9D: b"\x00", 0x9E: b"\x00"}
        mine = {
            NODE[:2]: {**common, 0x82: b"\x01\x0d\x01\x00", 0x83: b"\xfe\xff\xff\xff" + b"house-flask01",
                       0xD3: b"\x00\x00\x01", 0xD4: b"\x00\x02", 0xD6: b"\x01" + bytes(CTRL),
                       0xD7: b"\x01" + bytes(CTRL[:2]), 0x9D: b"\x01\xd5"},
            CTRL[:2]: {**common, 0x81: b"\x00", 0x82: b"\x00\x00P\x01", 0x88: b"\x42"},
        }.get(deoj[:2])
        if mine is None or deoj[2] not in (0, 1):
            return
        epcs = sorted([*mine, 0x9F])
        mine[0x9F] = bytes((len(epcs), *epcs))
        res = [(e, mine.get(e, b"")) for e, _ in props]
        ok = all(e in mine for e, _ in props)
        good, bad = (GET_RES, GET_SNA) if esv == GET else (INF, 0x53)
        self._send(ip, seoj, good if ok else bad, res, tid, (*deoj[:2], 1))
