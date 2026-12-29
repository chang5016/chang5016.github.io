#pragma once
#include <stdint.h>
// WiFi 與 IP 用 esp32_config.bat 透過 USB 設定，不寫在這裡

// ── ST7789 2.8 吋（240×320，SPI）腳位 ────────────
constexpr int PIN_CS   = 14;
constexpr int PIN_RST  = 13;
constexpr int PIN_DC   = 12;
constexpr int PIN_MOSI = 11;   // SDI(MOSI)
constexpr int PIN_SCK  = 10;
constexpr int PIN_LED  = 9;    // 背光

constexpr uint8_t BACKLIGHT = 100;              // 亮度 1~100

// ── 畫面不對時改這裡 ───────────────────────────
constexpr bool ROTATE_180  = false;             // 上下顛倒 → true
constexpr bool MIRROR      = false;             // 文字左右相反 → true
constexpr bool INVERT      = false;             // 像底片一樣反白 → true
constexpr bool SWAP_RB     = false;             // 紅色和藍色對調 → true
constexpr uint32_t SPI_HZ  = 40000000;          // 出現雜點或花屏 → 改成 20000000
