"""ECHONET Lite 模型屋：Flask 伺服器。

執行：python app.py    手機開 http://<這台電腦的 IP>:5000

環境變數（都可省略）
  HOUSE_PORT      網頁埠，預設 5000
  HOUSE_NODE_IP   直接指定 ESP32 的 IP（路由器擋多播時使用）
  HOUSE_TV_FPS    電視螢幕每秒最多幾張，預設 20；想再減輕 ESP32 負荷可以調低
  HOUSE_BROWSER   指定電視視窗要用的瀏覽器路徑，預設自動尋找 Chrome 或 Edge
  HOUSE_IFACE     電腦有多張網卡時，指定要用哪個 IP 收發多播
"""
import json
import mimetypes
import os
import socket
import threading
import time

from flask import Flask, Response, jsonify, request, send_from_directory

from echonet import Controller
from engine import Engine, Rejected
from tv import Tv, TvError

HERE = os.path.dirname(os.path.abspath(__file__))
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("text/javascript", ".js")     # 部分 Windows 電腦會把 .js 當成純文字，瀏覽器就不執行
app = Flask(__name__, static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024

changed = threading.Condition()
version = 0


def bump():
    """狀態變了：通知所有開著的網頁，也叫醒 ECHONET 寫入執行緒。"""
    global version
    with changed:
        version += 1
        changed.notify_all()
    controller.wake.set()


def fixed_ip(env, file):
    """環境變數優先；其次是 esp32_config.bat 寫入的固定 IP。都沒有就用多播自動尋找。"""
    ip = os.environ.get(env, "").strip()
    path = os.path.join(HERE, file)
    if not ip and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            ip = f.read().strip()
    return ip or None


PORT = int(os.environ.get("HOUSE_PORT", 5000))
engine = Engine(os.path.join(HERE, "settings.json"))
tv = Tv(PORT)
controller = Controller(engine, bind_ip=os.environ.get("HOUSE_BIND", "0.0.0.0"),
                        iface=os.environ.get("HOUSE_IFACE", "0.0.0.0"),
                        node_ip=fixed_ip("HOUSE_NODE_IP", "node_ip.txt"), on_link=bump,
                        tv=tv, tv_ip=fixed_ip("HOUSE_TV_IP", "tv_ip.txt"))


def tv_changed():
    controller.sync_tv()
    bump()


engine.on_change = bump
tv.on_change = tv_changed


def state():
    return {**engine.snapshot(), "online": controller.online, "tv": tv.brief()}


def body():
    data = request.get_json()       # 只收 application/json，其他網站的表單送不進來
    if not isinstance(data, dict):
        raise Rejected("格式不正確")
    return data


@app.errorhandler(Rejected)
@app.errorhandler(TvError)
def rejected(e):
    return jsonify(error=str(e)), 400


@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/api/state")
def get_state():
    return jsonify(state())


@app.get("/api/stream")
def stream():
    def events():
        seen = None
        while True:
            with changed:
                if version == seen:
                    changed.wait(15)
                now, seen = version, version
            yield f"id: {now}\ndata: {json.dumps(state())}\n\n"
    return Response(events(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/mode")
def post_mode():
    engine.set_mode(body().get("mode"))
    return jsonify(state())


@app.post("/api/light/<key>")
def post_light(key):
    engine.set_light(key, body())
    return jsonify(state())


@app.post("/api/ac")
def post_ac():
    engine.set_ac(body())
    return jsonify(state())


@app.post("/api/preset/<mode>")
def post_preset(mode):
    engine.set_preset(mode, body())
    return jsonify(state())


@app.post("/api/preset/<mode>/reset")
def reset_preset(mode):
    body()
    engine.reset_preset(mode)
    return jsonify(state())


@app.post("/api/rules")
def post_rules():
    engine.set_rules(body())
    return jsonify(state())


@app.post("/api/vehicle")
def post_vehicle():
    """網頁上的「模擬車輛在車庫」。實際鏡頭走 ECHONET Lite 通過感測器，不經過這裡。"""
    engine.set_vehicle(body().get("present"))
    return jsonify(state())


# ---------- 電視 ----------
def sse(events):
    return Response(events, mimetype="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/tv")
def tv_page():
    """?main=1 是伺服器自己開的電視視窗；其他人開 /tv 看到的是同一個畫面的轉播。"""
    return send_from_directory(app.static_folder, "tv.html" if request.args.get("main") else "tv_view.html")


@app.post("/api/tv")
def post_tv():
    tv.control(body())
    return jsonify(tv.snapshot())


@app.get("/api/tv/stream")
def tv_stream():
    """給遙控器：電視目前的狀態。"""
    def events():
        seen = None
        while True:
            with tv.cond:
                tv.cond.wait_for(lambda: tv.version != seen, 15)
                seen = tv.version
            yield f"data: {json.dumps(tv.snapshot())}\n\n"
    return sse(events())


@app.get("/api/tv/commands")
def tv_commands():
    """給電視視窗：遙控器送來的指令。"""
    def events():
        first = tv.hello()
        seen = first["id"]
        yield f"data: {json.dumps(first)}\n\n"
        while True:
            with tv.cond:
                tv.cond.wait_for(lambda: tv.cmd_id != seen, 15)
                todo = [c for c in tv.commands if c["id"] > seen]
                seen = tv.cmd_id
            yield "".join(f"data: {json.dumps(c)}\n\n" for c in todo) or ": \n\n"
    return sse(events())


@app.post("/api/tv/report")
def tv_report():
    if request.remote_addr != "127.0.0.1":
        raise Rejected("只有電視視窗可以回報")
    tv.report(body())
    return jsonify(ok=True)


@app.get("/api/tv/frame")
def tv_frame():
    """電視畫面。after 是手上那張的編號，有新的才回傳。"""
    frame, fid = tv.wait_frame(request.args.get("after", -1, type=int)) if tv.on else (None, -1)
    if frame is None:
        return Response(status=204)
    return Response(frame, mimetype="image/jpeg", headers={"X-Frame": str(fid), "Cache-Control": "no-store"})


@app.get("/api/tv/search")
def tv_search():
    return jsonify(tv.search(request.args.get("q", "")))


@app.get("/api/tv/weather")
def tv_weather():
    return jsonify(tv.weather(request.args.get("city", "")))


def ticker():
    while True:
        time.sleep(0.5)
        try:
            engine.tick()
        except Exception as e:
            print(f"[引擎] {e!r}")


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.0.2.1", 9))     # 不會真的送出封包，只是查出口網卡
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


if __name__ == "__main__":
    try:
        controller.start()
    except OSError as e:
        raise SystemExit(f"\n  UDP 3610 已被使用。請先關掉另一個模型屋視窗或其他 ECHONET Lite 工具，再重新啟動。\n  （{e}）\n")
    tv.start()
    threading.Thread(target=ticker, daemon=True).start()
    print(f"\n  手機開這個網址：http://{lan_ip()}:{PORT}\n")
    app.run(host="0.0.0.0", port=PORT, threaded=True, debug=False)
