"""透過 USB 設定 ESP32 的 WiFi 與 IP。只改設定，不會動到韌體。"""
import ipaddress
import os
import sys
import time

import serial
from serial.tools import list_ports

SERVER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server")
BOARDS = {"HOUSE": ("模型屋", "node_ip.txt"), "TV": ("電視", "tv_ip.txt")}       # 韌體回報的名稱 → 是哪一塊板子
REPLY = ("HOUSE ", "TV ")
KNOWN = {0x10C4, 0x303A, 0x1A86, 0x0403}      # CP210x、Espressif 內建 USB、CH34x、FTDI
WHY = {1: "找不到這個 WiFi。請檢查名稱，並確認是 2.4 GHz。",
       4: "連線失敗，請檢查密碼。", 6: "連不上，請檢查 WiFi 名稱與密碼。"}


def fail(msg):
    print("\n✗ " + msg)
    sys.exit(1)


def pick_port():
    if len(sys.argv) > 1:
        return sys.argv[1]
    ports = list(list_ports.comports())
    ports = [p for p in ports if p.vid in KNOWN] or [p for p in ports if p.vid]
    if not ports:
        fail("找不到 ESP32。請確認 USB 線有插好，而且是可以傳資料的線；\n  裝置管理員若出現驚嘆號，請安裝 CP210x 驅動程式。")
    if len(ports) == 1:
        return ports[0].device
    for i, p in enumerate(ports, 1):
        print(f"  {i}. {p.device}  {p.description}")
    while True:
        s = input("選擇 ESP32 的編號：").strip()
        if s.isdigit() and 1 <= int(s) <= len(ports):
            return ports[int(s) - 1].device


def open_port(name):
    s = serial.Serial(baudrate=115200, timeout=0.3, write_timeout=2)
    s.port, s.dtr, s.rts = name, False, False      # 避免開啟連接埠時讓板子重新開機
    try:
        s.open()
    except serial.SerialException as e:
        fail(f"無法開啟 {name}。請先關閉 Arduino IDE 的序列埠監控視窗。\n  （{e}）")
    return s


def ask(s, line, prefixes, seconds):
    """送出一行指令，等指定開頭的回覆；其他訊息略過。"""
    end = time.time() + seconds
    while time.time() < end:
        s.write((line + "\n").encode())
        wait = time.time() + 1.5
        while time.time() < wait:
            got = s.readline().decode("utf-8", "replace").strip()
            if got.startswith(prefixes):
                return got
    return None


def hexed(t):
    return t.encode("utf-8").hex() or "-"


def ask_wifi():
    while True:
        ssid = input("WiFi 名稱：")
        if 1 <= len(ssid.encode("utf-8")) <= 32:
            break
        print("  名稱需為 1 到 32 個字元（中文字算 3 個）")
    while True:
        pw = input("WiFi 密碼（沒有密碼直接按 Enter）：")
        if not pw or 8 <= len(pw.encode("utf-8")) <= 63:
            break
        print("  WiFi 密碼至少 8 個字元")
    while True:
        ip = input("ESP32 的固定 IP（例如 192.168.1.50，直接按 Enter = 自動分配）：").strip()
        if not ip:
            return ssid, pw, None
        try:
            a = ipaddress.IPv4Address(ip)
            if a.is_private and not a.is_loopback and not a.is_link_local and int(a) & 255 not in (0, 1, 255):
                return ssid, pw, str(a)
        except ValueError:
            pass
        print("  這個 IP 不能用。前三段要和電腦相同，最後一段用 2 到 254")


def main():
    print("ESP32 WiFi / IP 設定\n")
    port = pick_port()
    s = open_port(port)
    print(f"使用 {port}")
    try:
        hello = ask(s, "INFO", REPLY, 8)
        if not hello:
            fail("ESP32 沒有回應。請先用 Arduino IDE 上傳韌體（模型屋 house_node，電視 tv_node），再執行這個檔案。")
        name, file = BOARDS[hello.split()[0]]
        ip_file = os.path.join(SERVER, file)
        print(f"這塊是「{name}」的 ESP32\n")
        ssid, pw, ip = ask_wifi()
        if ask(s, f"SET {hexed(ssid)} {hexed(pw)} {ip or '-'}", ("OK", "ERR"), 6) != "OK":
            fail("寫入失敗，請拔插 USB 後再試一次。")
        # 網站跟著使用同一個 IP；改回自動分配時就刪掉
        if ip:
            with open(ip_file, "w", encoding="utf-8") as f:
                f.write(ip)
        elif os.path.exists(ip_file):
            os.remove(ip_file)
        print("\n設定已寫入，連線中", end="", flush=True)
        code, end = 0, time.time() + 30
        time.sleep(1.5)
        while time.time() < end:
            r = (ask(s, "INFO", REPLY, 3) or "").split()
            if len(r) == 4:
                code = int(r[2])
                if code == 3 and r[3] != "0.0.0.0":
                    print(f"\n\n✓ {name}已連上 {ssid}\n  IP：{r[3]}\n\n如果網站正在執行，請關掉再重新啟動。")
                    return
            print(".", end="", flush=True)
            time.sleep(1)
        fail(WHY.get(code, "30 秒內沒有連上，請檢查 WiFi 名稱與密碼。") + "\n  設定已存進 ESP32，重新執行可以修改。")
    except serial.SerialException as e:
        fail(f"USB 連線中斷，請重新插上後再試。\n  （{e}）")
    finally:
        s.close()


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print("\n已取消")
