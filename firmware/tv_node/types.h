#pragma once
#include <stdint.h>
struct __attribute__((packed)) Head { char magic[2]; uint16_t x, y, w, h; uint32_t len; };   // 影像表頭，與 server/tv.py 的 HEADER 相同
struct Frame { uint16_t x, y; uint32_t len; int fd; uint8_t *data; };
struct Picture { const uint8_t *data; uint32_t len; };
extern volatile bool wifiReady;
