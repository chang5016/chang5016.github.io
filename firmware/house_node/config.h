#pragma once
// WiFi 與 IP 不寫在這裡：燒錄後用 esp32_config.bat 透過 USB 設定，隨時可改，不必重新燒錄

// ── 腳位（ESP32-S3-DevKitC-1 v1.1，燈條在右側，其他在左側）──
constexpr uint8_t PIN_LED_WASHITSU = 5;   // 和室電燈
constexpr uint8_t PIN_LED_BEDROOM  = 6;   // 房間電燈
constexpr uint8_t PIN_LED_GARAGE   = 7;   // 車庫電燈
constexpr uint8_t PIN_PIR          = 15;  // HW-416 OUT
constexpr uint8_t PIN_DHT          = 16;  // DHT11 DATA
constexpr uint8_t PIN_LDR          = 17;  // 光敏電阻模組 DO

constexpr uint8_t PIN_STRIP_ENTRY  = 39;  // 第一條 WS2812B DIN：玄關
constexpr uint8_t PIN_STRIP_MAIN   = 40;  // 第二條 WS2812B DIN：餐廳＋客廳

// ── WS2812B 顆數 ───────────────────────────────
constexpr uint16_t ENTRY_LEDS  = 20;      // 第一條：玄關
constexpr uint16_t DINING_LEDS = 60;      // 第二條：前面 60 顆是餐廳（靠近 DIN 的那端）
constexpr uint16_t LIVING_LEDS = 60;      //         後面 60 顆是客廳

// 兩條燈條合計最多用多少電流（mA），超過會自動調暗。請設成不超過 5V 電源額定的八成
// 例：5V 3A 電源用 2000，5V 5A 用 4000。140 顆白光全亮約需 8400
constexpr float STRIP_MAX_MA = 2000;

constexpr uint8_t PIN_RGB = 38;           // 板載 RGB LED（v1.1 是 38，v1.0 是 48），用來顯示空調狀態

// 多數光敏模組：暗 = HIGH、亮 = LOW。如果網頁上明暗相反，改成 LOW
constexpr uint8_t LDR_DARK_LEVEL = HIGH;
// DO 只有明暗兩種狀態，用這兩個代表值填入標準的照度屬性（lux）。這不是實際量測值
constexpr uint16_t LUX_DARK   = 10;
constexpr uint16_t LUX_BRIGHT = 500;

// PIR 上電後需要暖機，這段時間不採計
constexpr uint32_t PIR_WARMUP_MS = 45000;
