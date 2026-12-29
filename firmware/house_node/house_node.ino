/*
  ECHONET Lite 模型屋節點　ESP32-S3-DevKitC-1 v1.1

  Arduino IDE：開發板選 ESP32S3 Dev Module（esp32 core 3.1 以上）
  程式庫：DHT sensor library（Adafruit），會一併安裝 Adafruit Unified Sensor
          Adafruit NeoPixel

  對外提供的 ECHONET Lite 物件
    0290 01~03  一般照明（WS2812B）：玄關、餐廳、客廳（80 開關、B0 亮度、B6 點燈模式、C0 RGB）
    0291 01~03  單功能照明：和室、房間、車庫（80 開關、B0 亮度）
    0130 01     家用空調（虛擬，狀態顯示在板載 RGB LED）
    0007 01     人體感測（HW-416）
    0011 01     溫度（DHT11）
    0012 01     濕度（DHT11）
    000D 01     照度（E0，單位 lux；光敏模組只有明暗，以 config.h 的兩個代表值回報）
*/
#include <WiFi.h>
#include <WiFiUdp.h>
#include <Preferences.h>
#include <HWCDC.h>
#include <DHT.h>
#include <Adafruit_NeoPixel.h>
#include "config.h"
#include "types.h"

const IPAddress MCAST(224, 0, 23, 0);
constexpr uint16_t EL_PORT = 3610;

// 板子有兩個 USB 孔：Serial0 = 標示 UART 的孔，usbPort = 標示 USB 的孔。兩個都能設定
#if ARDUINO_USB_CDC_ON_BOOT
#define usbPort HWCDCSerial
#else
HWCDC usbPort;
#endif

WiFiUDP udp;
DHT dht(PIN_DHT, DHT11);

// ── 設備狀態 ──────────────────────────────────
Light lights[3] = {
  {PIN_LED_WASHITSU, false, 100, 0}, {PIN_LED_BEDROOM, false, 100, 0}, {PIN_LED_GARAGE, false, 100, 0},
};
Adafruit_NeoPixel strips[2] = {
  Adafruit_NeoPixel(ENTRY_LEDS, PIN_STRIP_ENTRY, NEO_GRB + NEO_KHZ800),
  Adafruit_NeoPixel(DINING_LEDS + LIVING_LEDS, PIN_STRIP_MAIN, NEO_GRB + NEO_KHZ800),
};
// 燈條上的區段：哪一條、從第幾顆開始、幾顆。順序就是 0290 的 01、02、03
Zone zones[3] = {
  {0, 0, ENTRY_LEDS, false, 100, 0x45, {255, 196, 137}, {0, 0, 0}},
  {1, 0, DINING_LEDS, false, 100, 0x45, {255, 196, 137}, {0, 0, 0}},
  {1, DINING_LEDS, LIVING_LEDS, false, 100, 0x45, {255, 196, 137}, {0, 0, 0}},
};
struct { bool on; uint8_t mode, temp, fan, eco; } ac = {false, 0x42, 25, 0x41, 0x42};
bool motion = false, dark = false, dhtOk = false;
float tempC = 0, humid = 0;

// ── ECHONET Lite 物件表 ────────────────────────
const Obj OBJS[] = {
  {0x02, 0x90, 1}, {0x02, 0x90, 2}, {0x02, 0x90, 3},
  {0x02, 0x91, 1}, {0x02, 0x91, 2}, {0x02, 0x91, 3},
  {0x01, 0x30, 1}, {0x00, 0x07, 1}, {0x00, 0x11, 1}, {0x00, 0x12, 1}, {0x00, 0x0D, 1},
};
enum { IDX_PIR = 7, IDX_TEMP, IDX_HUMI, IDX_LUX };       // 對應下面 notify 用的位置
constexpr uint8_t N_OBJ = sizeof(OBJS) / sizeof(OBJS[0]);
const uint8_t CLASSES[][2] = {{0x02, 0x90}, {0x02, 0x91}, {0x01, 0x30}, {0x00, 0x07}, {0x00, 0x11}, {0x00, 0x12}, {0x00, 0x0D}};
constexpr uint8_t N_CLASS = sizeof(CLASSES) / 2;
const Obj NODE = {0x0E, 0xF0, 1};
uint8_t places[N_OBJ] = {0};              // 81 設置場所

uint16_t cls(const Obj &o) { return (o.gc << 8) | o.cc; }
int indexOf(const Obj &o) {
  for (int i = 0; i < N_OBJ; i++) if (cls(OBJS[i]) == cls(o) && OBJS[i].in == o.in) return i;
  return -1;
}

// 屬性地圖。每張都少於 16 項，可以直接用「個數 + 清單」格式
const Maps MAPS[] = {
  {0x0EF0, "\x80\xD5", "", "\x80\x82\x83\x8A\x9D\x9E\x9F\xD3\xD4\xD6\xD7"},
  {0x0290, "\x80\x81\x88\xB0\xB6\xC0", "\x80\x81\xB0\xB6\xC0", "\x80\x81\x82\x88\x8A\x9D\x9E\x9F\xB0\xB6\xC0"},
  {0x0291, "\x80\x81\x88\xB0", "\x80\x81\xB0", "\x80\x81\x82\x88\x8A\x9D\x9E\x9F\xB0"},
  {0x0130, "\x80\x81\x88\x8F\xA0\xB0", "\x80\x81\x8F\xA0\xB0\xB3", "\x80\x81\x82\x88\x8A\x8F\x9D\x9E\x9F\xA0\xB0\xB3\xBA\xBB"},
  {0x0007, "\x80\x81\x88\xB1", "\x81", "\x80\x81\x82\x88\x8A\x9D\x9E\x9F\xB1"},
  {0x0011, "\x80\x81\x88\xE0", "\x81", "\x80\x81\x82\x88\x8A\x9D\x9E\x9F\xE0"},
  {0x0012, "\x80\x81\x88\xE0", "\x81", "\x80\x81\x82\x88\x8A\x9D\x9E\x9F\xE0"},
  {0x000D, "\x80\x81\x88\xE0", "\x81", "\x80\x81\x82\x88\x8A\x9D\x9E\x9F\xE0"},
};
const Maps *mapsOf(const Obj &o) {
  for (auto &m : MAPS) if (m.cls == cls(o)) return &m;
  return nullptr;
}

/* 讀取屬性，回傳長度；-1 = 沒有這個屬性或目前沒有值 */
int getProp(const Obj &o, uint8_t epc, uint8_t *d) {
  const uint16_t c = cls(o);
  const Maps *m = mapsOf(o);
  if (epc >= 0x9D && epc <= 0x9F) {
    const char *s = epc == 0x9D ? m->inf : epc == 0x9E ? m->set : m->get;
    d[0] = strlen(s);
    memcpy(d + 1, s, d[0]);
    return d[0] + 1;
  }
  if (epc == 0x8A) { d[0] = d[1] = d[2] = 0xFF; return 3; }   // 未註冊的實驗用廠商碼

  if (c == 0x0EF0) {
    switch (epc) {
      case 0x80: d[0] = 0x30; return 1;
      case 0x82: d[0] = 1; d[1] = 13; d[2] = 1; d[3] = 0; return 4;
      case 0x83: {
        memset(d, 0, 17);
        d[0] = 0xFE; d[1] = d[2] = d[3] = 0xFF;
        WiFi.macAddress(d + 11);
        return 17;
      }
      case 0xD3: d[0] = 0; d[1] = 0; d[2] = N_OBJ; return 3;
      case 0xD4: d[0] = 0; d[1] = N_CLASS + 1; return 2;
      case 0xD5:
      case 0xD6: d[0] = N_OBJ; memcpy(d + 1, OBJS, N_OBJ * 3); return 1 + N_OBJ * 3;
      case 0xD7: d[0] = N_CLASS; memcpy(d + 1, CLASSES, N_CLASS * 2); return 1 + N_CLASS * 2;
    }
    return -1;
  }

  const bool isDht = c == 0x0011 || c == 0x0012;
  switch (epc) {
    case 0x81: d[0] = places[indexOf(o)]; return 1;
    case 0x82: d[0] = 0; d[1] = 0; d[2] = 'P'; d[3] = 1; return 4;
    case 0x88: d[0] = isDht && !dhtOk ? 0x41 : 0x42; return 1;
    case 0x80:
      d[0] = 0x30;
      if (c == 0x0290 && !zones[o.in - 1].on) d[0] = 0x31;
      if (c == 0x0291 && !lights[o.in - 1].on) d[0] = 0x31;
      if (c == 0x0130 && !ac.on) d[0] = 0x31;
      return 1;
  }
  switch (c) {
    case 0x0290: {
      const Zone &z = zones[o.in - 1];
      if (epc == 0xB0) { d[0] = z.level; return 1; }
      if (epc == 0xB6) { d[0] = z.mode; return 1; }
      if (epc == 0xC0) { memcpy(d, z.rgb, 3); return 3; }
      break;
    }
    case 0x0291: if (epc == 0xB0) { d[0] = lights[o.in - 1].level; return 1; } break;
    case 0x0007: if (epc == 0xB1) { d[0] = motion ? 0x41 : 0x42; return 1; } break;
    case 0x000D: if (epc == 0xE0) { const uint16_t lx = dark ? LUX_DARK : LUX_BRIGHT; d[0] = lx >> 8; d[1] = lx & 0xFF; return 2; } break;
    case 0x0012: if (epc == 0xE0 && dhtOk) { d[0] = (uint8_t)lroundf(humid); return 1; } break;
    case 0x0011:
      if (epc == 0xE0 && dhtOk) { int16_t t = lroundf(tempC * 10); d[0] = t >> 8; d[1] = t & 0xFF; return 2; }
      break;
    case 0x0130:
      switch (epc) {
        case 0x8F: d[0] = ac.eco; return 1;
        case 0xA0: d[0] = ac.fan; return 1;
        case 0xB0: d[0] = ac.mode; return 1;
        case 0xB3: d[0] = ac.temp; return 1;
        case 0xBA: d[0] = dhtOk ? (uint8_t)lroundf(humid) : 0xFD; return 1;           // FD = 無法量測
        case 0xBB: d[0] = dhtOk ? (uint8_t)(int8_t)lroundf(tempC) : 0x7E; return 1;   // 7E = 無法量測
      }
  }
  return -1;
}

/* 寫入屬性；值不合法回傳 false */
bool setProp(const Obj &o, uint8_t epc, const uint8_t *d, uint8_t len) {
  const uint16_t c = cls(o);
  if (c == 0x0290 && epc == 0xC0 && len == 3) { memcpy(zones[o.in - 1].rgb, d, 3); return true; }
  if (len != 1 || c == 0x0EF0) return false;
  const uint8_t v = d[0];
  if (epc == 0x81) { places[indexOf(o)] = v; return true; }
  if (c == 0x0290) {
    Zone &z = zones[o.in - 1];
    if (epc == 0x80 && (v == 0x30 || v == 0x31)) { z.on = v == 0x30; return true; }
    if (epc == 0xB0 && v <= 100) { z.level = v; return true; }
    if (epc == 0xB6 && (v == 0x42 || v == 0x45)) { z.mode = v; return true; }     // 42 通常燈（白光）、45 彩色燈
  }
  if (c == 0x0291) {
    Light &l = lights[o.in - 1];
    if (epc == 0x80 && (v == 0x30 || v == 0x31)) { l.on = v == 0x30; return true; }
    if (epc == 0xB0 && v <= 100) { l.level = v; return true; }
  }
  if (c == 0x0130) {
    if (epc == 0x80 && (v == 0x30 || v == 0x31)) { ac.on = v == 0x30; return true; }
    if (epc == 0x8F && (v == 0x41 || v == 0x42)) { ac.eco = v; return true; }
    if (epc == 0xA0 && (v == 0x41 || (v >= 0x31 && v <= 0x38))) { ac.fan = v; return true; }
    if (epc == 0xB0 && v >= 0x41 && v <= 0x45) { ac.mode = v; return true; }
    if (epc == 0xB3 && v <= 50) { ac.temp = v; return true; }
  }
  return false;
}

// ── 封包收發 ──────────────────────────────────
uint8_t rx[512], tx[512];
uint16_t tidOut = 0;

int header(uint16_t tid, const Obj &s, const Obj &d, uint8_t esv, uint8_t opc) {
  const uint8_t h[12] = {0x10, 0x81, (uint8_t)(tid >> 8), (uint8_t)tid, s.gc, s.cc, s.in, d.gc, d.cc, d.in, esv, opc};
  memcpy(tx, h, 12);
  return 12;
}
void send(IPAddress ip, int len) {
  udp.beginPacket(ip, EL_PORT);
  udp.write(tx, len);
  udp.endPacket();
}
void notify(const Obj &o, uint8_t epc) {
  int n = header(++tidOut, o, NODE, 0x73, 1);
  int len = getProp(o, epc, tx + n + 2);
  if (len < 0) return;
  tx[n] = epc;
  tx[n + 1] = len;
  send(MCAST, n + 2 + len);
}

/* 處理一組屬性，把結果接在 tx 後面。i = rx 讀到哪、n = tx 寫到哪 */
bool doProps(const Obj &me, bool isSet, uint8_t opc, int &i, int &n, uint8_t *changed, uint8_t &nChanged) {
  const Maps *m = mapsOf(me);
  bool ok = true;
  for (int k = 0; k < opc; k++) {
    const uint8_t epc = rx[i], pdc = rx[i + 1];
    if (n + 2 + max((int)pdc, 40) > (int)sizeof(tx)) return false;    // 回應放不下
    tx[n] = epc;
    tx[n + 1] = 0;
    if (isSet) {
      uint8_t before[40], after[40];
      int bl = getProp(me, epc, before);
      if (epc && strchr(m->set, epc) && setProp(me, epc, rx + i + 2, pdc)) {
        int al = getProp(me, epc, after);
        if (al == bl && memcmp(before, after, al) && strchr(m->inf, epc) && nChanged < 16) changed[nChanged++] = epc;
      } else {
        ok = false;                                      // 不接受的值原樣送回
        tx[n + 1] = pdc;
        memcpy(tx + n + 2, rx + i + 2, pdc);
      }
    } else {
      int len = epc && strchr(m->get, epc) ? getProp(me, epc, tx + n + 2) : -1;
      if (len < 0) ok = false; else tx[n + 1] = len;
    }
    n += 2 + tx[n + 1];
    i += 2 + pdc;
  }
  return ok;
}

void answer(IPAddress from, uint16_t tid, const Obj &src, const Obj &me, uint8_t esv, uint8_t opc) {
  uint8_t changed[16], nChanged = 0;
  int n = header(tid, me, src, 0, opc), i = 12;
  bool ok = doProps(me, esv != 0x62 && esv != 0x63, opc, i, n, changed, nChanged);
  if (esv == 0x6E) {                                     // SetGet：後面還有一組要讀的屬性
    const uint8_t opcGet = rx[i++];
    if (n < (int)sizeof(tx)) tx[n++] = opcGet;
    ok = doProps(me, false, opcGet, i, n, changed, nChanged) && ok;
  }
  switch (esv) {
    case 0x60: tx[10] = 0x50; break;                     // SetI 成功時不回應
    case 0x61: tx[10] = ok ? 0x71 : 0x51; break;
    case 0x62: tx[10] = ok ? 0x72 : 0x52; break;
    case 0x63: tx[10] = ok ? 0x73 : 0x53; break;
    case 0x6E: tx[10] = ok ? 0x7E : 0x5E; break;
  }
  if (!(esv == 0x60 && ok)) send(esv == 0x63 && ok ? MCAST : from, n);
  for (int k = 0; k < nChanged; k++) notify(me, changed[k]);
}

/* 從 i 開始略過 opc 個屬性；長度不完整回傳 -1 */
int skipProps(int i, uint8_t opc, int len) {
  for (int k = 0; k < opc; k++) {
    if (i + 2 > len || i + 2 + rx[i + 1] > len) return -1;
    i += 2 + rx[i + 1];
  }
  return i;
}

void receive() {
  int size;
  while ((size = udp.parsePacket()) > 0) {
    const IPAddress from = udp.remoteIP();
    const int len = udp.read(rx, sizeof(rx));
    if (size > (int)sizeof(rx) || len < 14 || rx[0] != 0x10 || rx[1] != 0x81) continue;
    const uint8_t esv = rx[10], opc = rx[11];
    if (!((esv >= 0x60 && esv <= 0x63) || esv == 0x6E) || !opc) continue;

    const int end = skipProps(12, opc, len);             // 先確認長度完整
    if (end < 0) continue;
    if (esv == 0x6E && (end >= len || skipProps(end + 1, rx[end], len) < 0)) continue;

    const uint16_t tid = (rx[2] << 8) | rx[3];
    const Obj src = {rx[4], rx[5], rx[6]}, dst = {rx[7], rx[8], rx[9]};
    if (cls(dst) == cls(NODE)) {
      if (dst.in <= 1) answer(from, tid, src, NODE, esv, opc);
    } else {
      for (auto &o : OBJS)                               // 實例 0 = 同類別全部
        if (cls(o) == cls(dst) && (dst.in == 0 || dst.in == o.in)) answer(from, tid, src, o, esv, opc);
    }
  }
}

// ── 燈光與感測 ────────────────────────────────
void updateLights() {
  static uint32_t last = 0;
  if (millis() - last < 10) return;
  last = millis();
  for (auto &l : lights) {
    const float target = l.on ? l.level : 0;
    if (l.shown == target) continue;
    l.shown += (target - l.shown) * 0.06f;               // 漸亮漸暗，約半秒
    if (fabsf(target - l.shown) < 0.3f) l.shown = target;
    const float x = l.shown / 100;
    ledcWrite(l.pin, (uint32_t)lroundf(powf(x, 2.2f) * 4095));   // 人眼感受接近線性
  }
}

/* WS2812B：每區漸變到目標顏色，並限制總電流，避免電源過載 */
void updateStrips() {
  static uint32_t last = 0;
  static bool first = true;
  if (millis() - last < 20) return;
  last = millis();
  bool moved = first;
  first = false;
  for (auto &z : zones) {
    static const uint8_t WHITE[3] = {255, 214, 170};     // 通常燈：約 4000K
    const uint8_t *c = z.mode == 0x45 ? z.rgb : WHITE;
    for (int k = 0; k < 3; k++) {
      const float target = z.on ? c[k] / 255.0f * z.level / 100 : 0;
      if (z.shown[k] == target) continue;
      moved = true;
      z.shown[k] += (target - z.shown[k]) * 0.12f;
      if (fabsf(target - z.shown[k]) < 0.004f) z.shown[k] = target;
    }
  }
  if (!moved) return;

  static const float BALANCE[3] = {1.0f, 0.72f, 0.85f};  // WS2812B 的綠、藍比紅亮，修正後白光才不會偏青
  float out[3][3], mA = 0;
  for (int i = 0; i < 3; i++) {
    float sum = 0;
    for (int k = 0; k < 3; k++) sum += out[i][k] = powf(zones[i].shown[k], 1.8f) * 255 * BALANCE[k];
    mA += zones[i].count * (1 + sum / 255 * 20);         // 每顆待機約 1mA，每色全亮約 20mA
  }
  const float idle = ENTRY_LEDS + DINING_LEDS + LIVING_LEDS;
  const float scale = mA > STRIP_MAX_MA ? max(0.0f, (STRIP_MAX_MA - idle) / (mA - idle)) : 1;
  for (int i = 0; i < 3; i++) {
    const Zone &z = zones[i];
    uint8_t v[3];
    for (int k = 0; k < 3; k++) v[k] = lroundf(out[i][k] * scale);
    strips[z.strip].fill(Adafruit_NeoPixel::Color(v[0], v[1], v[2]), z.first, z.count);
  }
  for (auto &st : strips) st.show();
}

void updateAcLed() {
  static uint32_t shown = 1;
  uint32_t c = 0;
  if (ac.on) switch (ac.mode) {
    case 0x43: c = 0x180600; break;     // 暖氣 橘
    case 0x44: c = 0x001410; break;     // 除濕 青
    case 0x45: c = 0x0C0C0C; break;     // 送風 白
    case 0x41: c = 0x001804; break;     // 自動 綠
    default:   c = 0x000818; break;     // 冷氣 藍
  }
  if (c == shown) return;
  shown = c;
  rgbLedWrite(PIN_RGB, c >> 16, (c >> 8) & 0xFF, c & 0xFF);
}

void readSensors() {
  const uint32_t now = millis();

  const bool m = now > PIR_WARMUP_MS && digitalRead(PIN_PIR) == HIGH;
  if (m != motion) { motion = m; notify(OBJS[IDX_PIR], 0xB1); }

  static uint32_t ldrSince = 0;
  const bool d = digitalRead(PIN_LDR) == LDR_DARK_LEVEL;
  if (d == dark) ldrSince = now;
  else if (now - ldrSince > 800) { dark = d; notify(OBJS[IDX_LUX], 0xE0); }   // 臨界亮度會抖動，穩定才採計

  static uint32_t dhtAt = 0;
  static uint8_t fails = 0;
  if (now - dhtAt > 3000) {
    dhtAt = now;
    const float h = dht.readHumidity(), t = dht.readTemperature();
    if (!isnan(h) && !isnan(t)) {
      const bool back = !dhtOk, tNew = back || t != tempC, hNew = back || h != humid;
      humid = h; tempC = t; dhtOk = true; fails = 0;
      if (back) { notify(OBJS[IDX_TEMP], 0x88); notify(OBJS[IDX_HUMI], 0x88); }
      if (tNew) notify(OBJS[IDX_TEMP], 0xE0);                   // 規格要求數值變化時主動通知
      if (hNew) notify(OBJS[IDX_HUMI], 0xE0);
    } else if (dhtOk && ++fails >= 5) { dhtOk = false; notify(OBJS[IDX_TEMP], 0x88); notify(OBJS[IDX_HUMI], 0x88); say("DHT11 讀不到，請檢查 GPIO16 接線"); }
  }
}

// ── 網路 ──────────────────────────────────────
// WiFi 設定存在晶片的 NVS，斷電與重新上傳程式都會保留
Preferences prefs;
String wifiSsid, wifiPass;
IPAddress fixedIp;                                       // 0.0.0.0 = 由路由器自動分配
bool linkUp = false;
uint32_t retryAt = 0;

void say(const String &s) {                              // 兩個 USB 孔都會收到
  Serial0.println(s);
  usbPort.println(s);
}

void connectWifi() {
  retryAt = millis();
  if (!wifiSsid.length()) return;
  WiFi.disconnect();
  if (fixedIp == IPAddress(0, 0, 0, 0)) {
    WiFi.config(IPAddress(0, 0, 0, 0), IPAddress(0, 0, 0, 0), IPAddress(0, 0, 0, 0));
  } else {
    const IPAddress gw(fixedIp[0], fixedIp[1], fixedIp[2], 1);
    WiFi.config(fixedIp, gw, IPAddress(255, 255, 255, 0), gw);
  }
  WiFi.begin(wifiSsid.c_str(), wifiPass.c_str());
}

void keepWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!linkUp) {
      linkUp = true;
      say("已連線，IP：" + WiFi.localIP().toString());
      udp.stop();
      udp.beginMulticast(MCAST, EL_PORT);
      notify(NODE, 0xD5);                                // 開機通知：我有哪些物件
    }
  } else {
    if (linkUp) { linkUp = false; retryAt = millis(); say("WiFi 中斷，重新連線中"); }
    if (millis() - retryAt > 10000) connectWifi();
  }
}

// ── USB 設定指令（給 esp32_config.bat 使用）──────
//   INFO                      → HOUSE 1 <狀態碼> <IP>
//   SET <ssid> <密碼> <IP>     → OK 或 ERR；ssid 與密碼用十六進位（空白與中文才不會出錯），「-」= 留空
bool unhex(const String &h, String &out, unsigned maxLen) {
  out = "";
  if (h == "-") return true;
  if (h.length() % 2 || h.length() / 2 > maxLen) return false;
  for (unsigned i = 0; i < h.length(); i += 2) {
    if (!isxdigit((uint8_t)h[i]) || !isxdigit((uint8_t)h[i + 1])) return false;
    const char c = strtol(h.substring(i, i + 2).c_str(), nullptr, 16);
    if (!c) return false;
    out += c;
  }
  return true;
}

void command(const String &line, Stream &io) {
  if (line == "INFO") {
    io.println("HOUSE 1 " + String((int)WiFi.status()) + " " + WiFi.localIP().toString());
    return;
  }
  if (!line.startsWith("SET ")) return;
  const int a = line.indexOf(' ', 4), b = line.indexOf(' ', a + 1);
  String ssid, pass;
  IPAddress ip(0, 0, 0, 0);
  const String ipText = b > 0 ? line.substring(b + 1) : "";
  if (a < 0 || b < 0 || !unhex(line.substring(4, a), ssid, 32) || !unhex(line.substring(a + 1, b), pass, 63) ||
      !ssid.length() || (ipText != "-" && !ip.fromString(ipText))) {
    io.println("ERR");
    return;
  }
  wifiSsid = ssid; wifiPass = pass; fixedIp = ip;
  prefs.putString("ssid", wifiSsid);
  prefs.putString("pass", wifiPass);
  prefs.putString("ip", ipText);
  io.println("OK");
  linkUp = false;
  connectWifi();
}

void readUsb(Stream &io, String &buf) {
  while (io.available()) {
    const char c = io.read();
    if (c == '\n') { buf.trim(); command(buf, io); buf = ""; }
    else if (buf.length() < 300) buf += c;
  }
}

void setup() {
  Serial0.begin(115200);
  usbPort.begin(115200);
  usbPort.setTxTimeoutMs(0);                         // 沒插這個孔時不要卡住
  for (auto &l : lights) { ledcAttach(l.pin, 5000, 12); ledcWrite(l.pin, 0); }
  for (auto &st : strips) { st.begin(); st.clear(); st.show(); }
  pinMode(PIN_PIR, INPUT_PULLDOWN);
  pinMode(PIN_LDR, INPUT);
  dht.begin();
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);                                  // 省電模式會漏掉多播封包
  prefs.begin("house");
  wifiSsid = prefs.getString("ssid", "");
  wifiPass = prefs.getString("pass", "");
  fixedIp.fromString(prefs.getString("ip", "0.0.0.0"));
  if (!wifiSsid.length()) say("尚未設定 WiFi，請執行 esp32_config.bat");
  connectWifi();
}

void loop() {
  static String fromUart, fromUsb;
  readUsb(Serial0, fromUart);
  readUsb(usbPort, fromUsb);
  keepWifi();
  if (WiFi.status() == WL_CONNECTED) receive();
  readSensors();
  updateLights();
  updateStrips();
  updateAcLed();
  delay(2);
}
