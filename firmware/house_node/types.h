#pragma once
#include <stdint.h>
// 放在獨立檔案，Arduino IDE 自動產生函式宣告時才找得到這些型別
struct Light { uint8_t pin; bool on; uint8_t level; float shown; };   // shown：漸變中的目前亮度
struct Obj { uint8_t gc, cc, in; };                                   // ECHONET 物件代碼（類別群組、類別、實例）
struct Maps { uint16_t cls; const char *inf, *set, *get; };           // 屬性地圖：通知、可寫、可讀
struct Zone {                                                         // 燈條上的一個區段
  uint8_t strip; uint16_t first, count;
  bool on; uint8_t level, mode, rgb[3];
  float shown[3];                                                     // 漸變中的目前顏色
};
