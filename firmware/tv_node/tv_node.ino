/*
  模型屋電視　ESP32-S3-DevKitC-1 ＋ ST7789 2.8 吋（這是第二塊板子，和 house_node 分開燒錄）

  Arduino IDE：開發板選 ESP32S3 Dev Module（esp32 core 3.1 以上）
  程式庫：JPEGDEC（Larry Bank）

  畫面全部由伺服器產生，這塊板子只做三件事：收 JPEG、解碼、送到螢幕。
    ECHONET Lite  0602 01 電視：80 電源（關閉時背光關掉、不收畫面）
    TCP 3620      影像。每塊 = 14 bytes 表頭（"TV"、x、y、寬、高、長度）＋ JPEG，畫完回 1 byte
  核心 0 收資料、核心 1 解碼，SPI 用 DMA；畫面沒變動時完全不用解碼。
*/
#include <WiFi.h>
#include <WiFiUdp.h>
#include <Preferences.h>
#include <HWCDC.h>
#include <JPEGDEC.h>
#include <lwip/sockets.h>
#include <esp_lcd_panel_io.h>
#include <esp_lcd_panel_ops.h>
#include <esp_lcd_panel_vendor.h>
#include <driver/spi_master.h>
#include "config.h"
#include "types.h"
#include "splash.h"

#if ARDUINO_USB_CDC_ON_BOOT
#define usbPort HWCDCSerial
#else
HWCDC usbPort;
#endif

constexpr uint16_t EL_PORT = 3610, STREAM_PORT = 3620;
constexpr int LCD_W = 320, LCD_H = 240;
constexpr uint32_t MAX_JPEG = 40000;               // 與 server/tv.py 相同
const IPAddress MCAST(224, 0, 23, 0);

volatile bool wifiReady = false;                   // 已經設定過 WiFi 名稱
volatile bool power = true;                        // ECHONET Lite 的電源狀態
volatile uint32_t lastData = 0;                    // 上次收到伺服器資料的時間；0 = 沒有連線

void say(const String &s) { Serial0.println(s); usbPort.println(s); }

// ── 螢幕 ──────────────────────────────────────
esp_lcd_panel_handle_t panel;
SemaphoreHandle_t dmaFree;                         // 還有幾塊 DMA 緩衝可以用
constexpr int N_DMA = 4, DMA_PIXELS = 2560;
uint16_t *dmaBuf[N_DMA];
int dmaNext = 0;

bool IRAM_ATTR onSent(esp_lcd_panel_io_handle_t, esp_lcd_panel_io_event_data_t *, void *) {
  BaseType_t woke = pdFALSE;
  xSemaphoreGiveFromISR(dmaFree, &woke);
  return woke == pdTRUE;
}

void startLcd() {
  dmaFree = xSemaphoreCreateCounting(N_DMA, N_DMA);
  for (auto &b : dmaBuf) b = (uint16_t *)heap_caps_malloc(DMA_PIXELS * 2, MALLOC_CAP_DMA | MALLOC_CAP_INTERNAL);

  spi_bus_config_t bus = {};
  bus.sclk_io_num = PIN_SCK;
  bus.mosi_io_num = PIN_MOSI;
  bus.miso_io_num = -1;
  bus.quadwp_io_num = -1;
  bus.quadhd_io_num = -1;
  bus.max_transfer_sz = DMA_PIXELS * 2 + 16;
  ESP_ERROR_CHECK(spi_bus_initialize(SPI2_HOST, &bus, SPI_DMA_CH_AUTO));

  esp_lcd_panel_io_spi_config_t io = {};
  io.cs_gpio_num = (gpio_num_t)PIN_CS;
  io.dc_gpio_num = (gpio_num_t)PIN_DC;
  io.spi_mode = 0;
  io.pclk_hz = SPI_HZ;
  io.trans_queue_depth = N_DMA;
  io.on_color_trans_done = onSent;
  io.lcd_cmd_bits = 8;
  io.lcd_param_bits = 8;
  esp_lcd_panel_io_handle_t ioHandle;
  ESP_ERROR_CHECK(esp_lcd_new_panel_io_spi((esp_lcd_spi_bus_handle_t)SPI2_HOST, &io, &ioHandle));

  esp_lcd_panel_dev_config_t dev = {};
  dev.reset_gpio_num = (gpio_num_t)PIN_RST;
  dev.rgb_ele_order = SWAP_RB ? LCD_RGB_ELEMENT_ORDER_BGR : LCD_RGB_ELEMENT_ORDER_RGB;
  dev.bits_per_pixel = 16;
  ESP_ERROR_CHECK(esp_lcd_new_panel_st7789(ioHandle, &dev, &panel));
  esp_lcd_panel_reset(panel);
  esp_lcd_panel_init(panel);
  esp_lcd_panel_invert_color(panel, INVERT);
  esp_lcd_panel_swap_xy(panel, true);              // 橫放 320×240
  esp_lcd_panel_mirror(panel, !ROTATE_180 != MIRROR, ROTATE_180);
  esp_lcd_panel_disp_on_off(panel, true);
}

/* 送一塊像素；四塊緩衝輪流用，CPU 不用等 SPI 傳完 */
void blit(int x, int y, int w, int h, const uint16_t *px) {
  while (h > 0) {
    const int rows = min(h, DMA_PIXELS / w);
    xSemaphoreTake(dmaFree, portMAX_DELAY);
    uint16_t *b = dmaBuf[dmaNext];
    dmaNext = (dmaNext + 1) % N_DMA;
    memcpy(b, px, w * rows * 2);
    esp_lcd_panel_draw_bitmap(panel, x, y, x + w, y + rows, b);
    y += rows; h -= rows; px += w * rows;
  }
}

JPEGDEC jpeg;
int onPixels(JPEGDRAW *d) {
  if (d->x < 0 || d->y < 0 || d->x + d->iWidth > LCD_W || d->y + d->iHeight > LCD_H) return 0;
  blit(d->x, d->y, d->iWidth, d->iHeight, d->pPixels);
  return 1;
}
bool drawJpeg(const uint8_t *data, uint32_t len, int x, int y) {
  if (!jpeg.openRAM((uint8_t *)data, len, onPixels)) return false;
  jpeg.setPixelType(RGB565_BIG_ENDIAN);
  const bool ok = x + jpeg.getWidth() <= LCD_W && y + jpeg.getHeight() <= LCD_H && jpeg.decode(x, y, 0);
  jpeg.close();
  return ok;
}

// ── 影像接收（核心 0）與解碼（核心 1）──────────────
Frame frames[2];                                   // 一塊在收、一塊在解碼
QueueHandle_t emptyQ, readyQ;

bool readAll(int fd, uint8_t *p, uint32_t n) {
  while (n) {
    const int k = recv(fd, p, n, 0);
    if (k <= 0) return false;
    p += k; n -= k;
  }
  return true;
}

void receiveTask(void *) {
  int server = -1;
  for (;;) {
    if (WiFi.status() != WL_CONNECTED) { vTaskDelay(pdMS_TO_TICKS(300)); continue; }
    if (server < 0) {
      server = socket(AF_INET, SOCK_STREAM, 0);
      int yes = 1;
      setsockopt(server, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
      sockaddr_in a = {};
      a.sin_family = AF_INET;
      a.sin_port = htons(STREAM_PORT);
      a.sin_addr.s_addr = htonl(INADDR_ANY);
      if (bind(server, (sockaddr *)&a, sizeof(a)) || listen(server, 1)) {
        close(server);
        server = -1;
        vTaskDelay(pdMS_TO_TICKS(500));
        continue;
      }
    }
    const int fd = accept(server, nullptr, nullptr);
    if (fd < 0) { close(server); server = -1; continue; }
    int yes = 1;
    setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &yes, sizeof(yes));
    timeval tv = {6, 0};                           // 伺服器至少每 2 秒會送一次心跳
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    lastData = millis() | 1;

    for (;;) {
      Head h;
      if (!readAll(fd, (uint8_t *)&h, sizeof(h)) || h.magic[0] != 'T' || h.magic[1] != 'V' || h.len > MAX_JPEG) break;
      lastData = millis() | 1;
      if (!h.len) { send(fd, "K", 1, 0); continue; }
      Frame *f;
      xQueueReceive(emptyQ, &f, portMAX_DELAY);
      f->x = h.x; f->y = h.y; f->len = h.len; f->fd = fd;
      const bool ok = readAll(fd, f->data, h.len);
      xQueueSend(ok ? readyQ : emptyQ, &f, portMAX_DELAY);
      if (!ok) break;
    }
    // 等解碼那邊用完，才能關閉連線
    Frame *a, *b;
    xQueueReceive(emptyQ, &a, portMAX_DELAY);
    xQueueReceive(emptyQ, &b, portMAX_DELAY);
    close(fd);
    lastData = 0;
    xQueueSend(emptyQ, &a, 0);
    xQueueSend(emptyQ, &b, 0);
  }
}

/* 沒有伺服器畫面時，顯示目前卡在哪一步 */
void splash() {
  static int shown = -1;
  static uint32_t offline = 0;
  if (lastData) { shown = -1; offline = 0; return; }
  if (!offline) offline = millis() | 1;
  if (shown >= 0 || millis() < 1500 || millis() - offline > 3000 || offline < 3000) {
    const int want = !wifiReady ? 0 : WiFi.status() != WL_CONNECTED ? 1 : 2;
    if (want == shown) return;
    shown = want;
    drawJpeg(SPLASH[want].data, SPLASH[want].len, 0, 0);
  }
}

void drawTask(void *) {
  for (;;) {
    Frame *f;
    if (xQueueReceive(readyQ, &f, pdMS_TO_TICKS(200)) == pdTRUE) {
      if (power) drawJpeg(f->data, f->len, f->x, f->y);
      send(f->fd, "K", 1, 0);                      // 畫完才回報，伺服器再送下一張
      xQueueSend(emptyQ, &f, portMAX_DELAY);
    } else {
      splash();
    }
  }
}

// ── ECHONET Lite：電視 0602 ─────────────────────
WiFiUDP udp;
uint8_t rx[512], tx[512];
uint16_t tidOut = 0;
const uint8_t NODE[3] = {0x0E, 0xF0, 1}, TV[3] = {0x06, 0x02, 1};
uint8_t place = 0;

bool isNode(const uint8_t *o) { return o[0] == NODE[0] && o[1] == NODE[1]; }
const char *mapInf(bool n) { return n ? "\x80\xD5" : "\x80\x81\x88"; }
const char *mapSet(bool n) { return n ? "" : "\x80\x81"; }
const char *mapGet(bool n) { return n ? "\x80\x82\x83\x8A\x9D\x9E\x9F\xD3\xD4\xD6\xD7" : "\x80\x81\x82\x88\x8A\x9D\x9E\x9F\xB1\xB2\xB4"; }

int getProp(bool node, uint8_t epc, uint8_t *d) {
  if (epc >= 0x9D && epc <= 0x9F) {
    const char *s = epc == 0x9D ? mapInf(node) : epc == 0x9E ? mapSet(node) : mapGet(node);
    d[0] = strlen(s);
    memcpy(d + 1, s, d[0]);
    return d[0] + 1;
  }
  if (epc == 0x8A) { d[0] = d[1] = d[2] = 0xFF; return 3; }     // 未註冊的實驗用廠商碼
  if (node) switch (epc) {
    case 0x80: d[0] = 0x30; return 1;
    case 0x82: d[0] = 1; d[1] = 13; d[2] = 1; d[3] = 0; return 4;
    case 0x83: memset(d, 0, 17); d[0] = 0xFE; d[1] = d[2] = d[3] = 0xFF; WiFi.macAddress(d + 11); return 17;
    case 0xD3: d[0] = 0; d[1] = 0; d[2] = 1; return 3;
    case 0xD4: d[0] = 0; d[1] = 2; return 2;
    case 0xD5:
    case 0xD6: d[0] = 1; memcpy(d + 1, TV, 3); return 4;
    case 0xD7: d[0] = 1; memcpy(d + 1, TV, 2); return 3;
    default: return -1;
  }
  switch (epc) {
    case 0x80: d[0] = power ? 0x30 : 0x31; return 1;
    case 0x81: d[0] = place; return 1;
    case 0x82: d[0] = 0; d[1] = 0; d[2] = 'P'; d[3] = 1; return 4;
    case 0x88: d[0] = 0x42; return 1;
    case 0xB1: d[0] = 0x31; return 1;                           // 不接受用 ECHONET Lite 傳送文字
    case 0xB2: d[0] = d[1] = 0; return 2;
    case 0xB4: d[0] = d[1] = 0; return 2;
  }
  return -1;
}
bool setProp(bool node, uint8_t epc, const uint8_t *d, uint8_t len) {
  if (node || len != 1) return false;
  if (epc == 0x81) { place = d[0]; return true; }
  if (epc != 0x80 || (d[0] != 0x30 && d[0] != 0x31)) return false;
  power = d[0] == 0x30;
  return true;
}

int header(uint16_t tid, const uint8_t *from, const uint8_t *to, uint8_t esv, uint8_t opc) {
  tx[0] = 0x10; tx[1] = 0x81; tx[2] = tid >> 8; tx[3] = tid;
  memcpy(tx + 4, from, 3);
  memcpy(tx + 7, to, 3);
  tx[10] = esv; tx[11] = opc;
  return 12;
}
void sendTo(IPAddress ip, int len) { udp.beginPacket(ip, EL_PORT); udp.write(tx, len); udp.endPacket(); }
void notify(const uint8_t *obj, uint8_t epc) {
  int n = header(++tidOut, obj, NODE, 0x73, 1);
  const int len = getProp(isNode(obj), epc, tx + n + 2);
  if (len < 0) return;
  tx[n] = epc; tx[n + 1] = len;
  sendTo(MCAST, n + 2 + len);
}

bool doProps(bool node, bool isSet, uint8_t opc, int &i, int &n, bool &changed) {
  bool ok = true;
  for (int k = 0; k < opc; k++) {
    const uint8_t epc = rx[i], pdc = rx[i + 1];
    if (n + 2 + max((int)pdc, 40) > (int)sizeof(tx)) return false;
    tx[n] = epc; tx[n + 1] = 0;
    if (isSet) {
      const bool before = power;
      if (!epc || !strchr(mapSet(node), epc) || !setProp(node, epc, rx + i + 2, pdc)) {
        ok = false;
        tx[n + 1] = pdc;
        memcpy(tx + n + 2, rx + i + 2, pdc);
      }
      changed |= before != power;
    } else {
      const int len = epc && strchr(mapGet(node), epc) ? getProp(node, epc, tx + n + 2) : -1;
      if (len < 0) ok = false; else tx[n + 1] = len;
    }
    n += 2 + tx[n + 1];
    i += 2 + pdc;
  }
  return ok;
}
int skipProps(int i, uint8_t opc, int len) {
  for (int k = 0; k < opc; k++) {
    if (i + 2 > len || i + 2 + rx[i + 1] > len) return -1;
    i += 2 + rx[i + 1];
  }
  return i;
}

void receiveEchonet() {
  int size;
  while ((size = udp.parsePacket()) > 0) {
    const IPAddress from = udp.remoteIP();
    const int len = udp.read(rx, sizeof(rx));
    if (size > (int)sizeof(rx) || len < 14 || rx[0] != 0x10 || rx[1] != 0x81) continue;
    const uint8_t esv = rx[10], opc = rx[11];
    if (!((esv >= 0x60 && esv <= 0x63) || esv == 0x6E) || !opc) continue;
    const int end = skipProps(12, opc, len);
    if (end < 0 || (esv == 0x6E && (end >= len || skipProps(end + 1, rx[end], len) < 0))) continue;
    const bool node = isNode(rx + 7);
    if ((!node && memcmp(rx + 7, TV, 2)) || rx[9] > 1) continue;

    const uint8_t *me = node ? NODE : TV;
    uint8_t src[3];
    memcpy(src, rx + 4, 3);
    int n = header((rx[2] << 8) | rx[3], me, src, 0, opc), i = 12;
    bool changed = false, ok = doProps(node, esv != 0x62 && esv != 0x63, opc, i, n, changed);
    if (esv == 0x6E) {
      const uint8_t g = rx[i++];
      if (n < (int)sizeof(tx)) tx[n++] = g;
      ok = doProps(node, false, g, i, n, changed) && ok;
    }
    tx[10] = esv == 0x60 ? 0x50 : ok ? esv + 0x10 : esv - 0x10;
    if (!(esv == 0x60 && ok)) sendTo(esv == 0x63 && ok ? MCAST : from, n);
    if (changed) notify(TV, 0x80);
  }
}

// ── WiFi 與 USB 設定（與 house_node 相同的指令）────────
Preferences prefs;
String wifiSsid, wifiPass;
IPAddress fixedIp;
bool linkUp = false;
uint32_t retryAt = 0;

void connectWifi() {
  retryAt = millis();
  wifiReady = wifiSsid.length() > 0;
  if (!wifiReady) return;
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
      notify(NODE, 0xD5);
    }
  } else {
    if (linkUp) { linkUp = false; retryAt = millis(); say("WiFi 中斷，重新連線中"); }
    if (millis() - retryAt > 10000) connectWifi();
  }
}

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
  if (line == "INFO") { io.println("TV 1 " + String((int)WiFi.status()) + " " + WiFi.localIP().toString()); return; }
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
  ledcAttach(PIN_LED, 5000, 10);
  ledcWrite(PIN_LED, 0);
  Serial0.begin(115200);
  usbPort.begin(115200);
  usbPort.setTxTimeoutMs(0);
  startLcd();

  emptyQ = xQueueCreate(2, sizeof(Frame *));
  readyQ = xQueueCreate(2, sizeof(Frame *));
  for (auto &f : frames) {
    f.data = (uint8_t *)heap_caps_malloc(MAX_JPEG, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!f.data) say("記憶體不足");
    Frame *p = &f;
    xQueueSend(emptyQ, &p, 0);
  }
  prefs.begin("house");
  wifiSsid = prefs.getString("ssid", "");
  wifiPass = prefs.getString("pass", "");
  fixedIp.fromString(prefs.getString("ip", "0.0.0.0"));
  if (!wifiSsid.length()) say("尚未設定 WiFi，請執行 esp32_config.bat");
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  connectWifi();
  xTaskCreatePinnedToCore(drawTask, "draw", 8192, nullptr, 2, nullptr, 1);
  xTaskCreatePinnedToCore(receiveTask, "recv", 5120, nullptr, 3, nullptr, 0);
}

void loop() {
  static String fromUart, fromUsb;
  readUsb(Serial0, fromUart);
  readUsb(usbPort, fromUsb);
  keepWifi();
  if (WiFi.status() == WL_CONNECTED) receiveEchonet();
  static int light = -1;
  const int want = power ? (int)(1023L * BACKLIGHT / 100) : 0;
  if (want != light) { light = want; ledcWrite(PIN_LED, want); }
  delay(5);
}
