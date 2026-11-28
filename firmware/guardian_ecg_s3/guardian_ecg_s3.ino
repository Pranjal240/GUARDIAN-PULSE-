// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Guardian Pulse — ESP32-S3 Real-Time ECG Wi-Fi Streaming Firmware
 *
 * Target: ESP32-S3 Dev Module (ESP32 Arduino core 3.x / 4.x)
 * Sensor: Upside Down Labs BioAmp EXG Pill / Heart BioAmp Candy
 * Protocol: Binary WebSockets over Wi-Fi (112-byte frames at 500 Hz, 10 fps)
 * Backend: Railway Node.js Server
 * (wss://guardian-pulse-production.up.railway.app/ws/device)
 *
 * Hardware Wiring:
 *   BioAmp VCC  -> ESP32 3V3
 *   BioAmp GND  -> ESP32 GND
 *   BioAmp OUT  -> ESP32 GPIO 4 (ADC1_CH3 on ESP32-S3, safe with Wi-Fi)
 *                  (Classic ESP32 uses GPIO 34 / ADC1_CH6)
 *
 * Dependencies (install via Arduino Library Manager):
 *   - "WebSockets" by Markus Sattler (v2.4.0+)
 */

#include <Arduino.h>
#include <WebSocketsClient.h>
#include <WiFi.h>
#include <WiFiMulti.h>
#include <esp_random.h>

// ----- Pin Configuration -----
#if defined(CONFIG_IDF_TARGET_ESP32S3)
// ESP32-S3: ADC1 channels are GPIO 1..10. GPIO 4 is ADC1_CH3 (works
// concurrently with Wi-Fi)
#define ECG_PIN 4
#else
// Classic ESP32: GPIO 34 is ADC1_CH6
#define ECG_PIN 34
#endif

// ----- Sampling & Protocol Parameters -----
#define SAMPLE_RATE 500      // 500 samples per second
#define TIMER_FREQ 1000000UL // 1 MHz timer base tick
#define SAMPLES_PER_FRAME                                                      \
  50                  // 50 samples per frame -> 10 frames per second (100 ms)
#define HEADER_LEN 12 // 12-byte little endian header
#define FRAME_LEN (HEADER_LEN + SAMPLES_PER_FRAME * 2) // 112 bytes
#define RING_BUFFER_SIZE 5000 // 10-second ring buffer (10 KB SRAM)
#define BAUD_RATE 230400

// ----- Provisioning Credentials -----
// (Replace with values from `node scripts/provision-device.mjs`)
const char *DEVICE_ID = "GP-PND08PYD";
const char *DEVICE_SECRET =
    "138ccc72b95774d8aaecfae81c0217bb23258a34d661fd302eb1d607e4dbf8a3";

// ----- Wi-Fi Configuration -----
// Add your local Wi-Fi networks here:
const char *WIFI_SSID = "OnePlus";
const char *WIFI_PASS = "123456780";

// ----- Backend WebSocket Server -----
const char *WS_HOST = "guardian-pulse-production.up.railway.app";
const uint16_t WS_PORT = 443;
const char *WS_PATH = "/ws/device";

// ----- Globals -----
WebSocketsClient webSocket;
WiFiMulti wifiMulti;
hw_timer_t *sampleTimer = NULL;
portMUX_TYPE timerMux = portMUX_INITIALIZER_UNLOCKED;

// 10-second ring buffer for ADC samples
volatile uint16_t ringBuffer[RING_BUFFER_SIZE];
volatile size_t ringHead = 0;
volatile size_t ringTail = 0;
volatile uint32_t sampleCounter = 0;
volatile uint32_t overflowCount = 0;
volatile uint32_t pendingSamples = 0;
volatile bool timerRunning = false;

uint32_t bootId = 0;
uint8_t frameBuffer[FRAME_LEN];
bool isWsConnected = false;
unsigned long lastStatsPrint = 0;
uint32_t framesSent = 0;

// Hardware Timer ISR — only increments counter (analogRead inside ISR is not safe on ESP32)
void IRAM_ATTR onSampleTimer() {
  portENTER_CRITICAL_ISR(&timerMux);
  pendingSamples++;
  portEXIT_CRITICAL_ISR(&timerMux);
}

uint32_t takePendingSamples() {
  portENTER_CRITICAL(&timerMux);
  uint32_t n = pendingSamples;
  pendingSamples = 0;
  portEXIT_CRITICAL(&timerMux);
  return n;
}

// WebSocket Event Handler
void webSocketEvent(WStype_t type, uint8_t *payload, size_t length) {
  switch (type) {
  case WStype_DISCONNECTED:
    isWsConnected = false;
    Serial.println("[WSS] Disconnected from server");
    break;

  case WStype_CONNECTED:
    isWsConnected = true;
    Serial.println("[WSS] Connected to Guardian Pulse streaming endpoint!");
    break;

  case WStype_TEXT:
    Serial.printf("[WSS Message] %s\n", payload);
    break;

  case WStype_ERROR:
    Serial.printf("[WSS Error] length: %u\n", length);
    break;

  default:
    break;
  }
}

void setupTimer() {
  sampleTimer = timerBegin(TIMER_FREQ);
  timerAttachInterrupt(sampleTimer, &onSampleTimer);
  timerAlarm(sampleTimer, TIMER_FREQ / SAMPLE_RATE, true,
             0); // 2000 us = 500 Hz
  timerRunning = true;
  Serial.printf("[Timer] 500 Hz hardware timer running on pin GPIO %d\n",
                ECG_PIN);
}

void setup() {
  Serial.begin(BAUD_RATE);
  delay(1000);
  Serial.println("\n==================================================");
  Serial.println("  🛡️ GUARDIAN PULSE — ESP32-S3 ECG WI-FI STREAMER");
  Serial.println("==================================================");
  Serial.printf("Device ID:   %s\n", DEVICE_ID);
  Serial.printf("Sample Rate: %d Hz (12-bit ADC on GPIO %d)\n", SAMPLE_RATE,
                ECG_PIN);
  Serial.println("==================================================");

  // 12-bit ADC resolution (0 to 4095)
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db); // Full 0..3.3V range for BioAmp EXG output

  // Generate random 32-bit boot cycle ID
  bootId = esp_random();

  // Connect to Wi-Fi
  WiFi.mode(WIFI_STA);
  wifiMulti.addAP(WIFI_SSID, WIFI_PASS);
  Serial.print("[Wi-Fi] Connecting to Wi-Fi");
  while (wifiMulti.run() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\n[Wi-Fi] Connected! IP: %s | RSSI: %d dBm\n",
                WiFi.localIP().toString().c_str(), WiFi.RSSI());

  // Setup WebSocket Client with TLS (WSS) and authentication headers
  String customHeaders = "X-Device-Id: " + String(DEVICE_ID) + "\r\n" +
                         "Authorization: Bearer " + String(DEVICE_SECRET);

  webSocket.beginSSL(WS_HOST, WS_PORT, WS_PATH);
  webSocket.setExtraHeaders(customHeaders.c_str());
  webSocket.onEvent(webSocketEvent);
  webSocket.setReconnectInterval(2000);
  webSocket.enableHeartbeat(15000, 3000, 2);

  // Start 500 Hz ADC sampling timer
  setupTimer();
}

void loop() {
  webSocket.loop();

  // Drain pending samples counted by the hardware timer ISR
  uint32_t due = takePendingSamples();
  while (due > 0) {
    uint16_t rawAdc = (uint16_t)analogRead(ECG_PIN);

    portENTER_CRITICAL(&timerMux);
    size_t nextHead = (ringHead + 1) % RING_BUFFER_SIZE;
    if (nextHead != ringTail) {
      ringBuffer[ringHead] = rawAdc;
      ringHead = nextHead;
      sampleCounter++;
    } else {
      overflowCount++;
    }
    portEXIT_CRITICAL(&timerMux);
    due--;
  }

  // Check if we have at least 50 samples in the ring buffer to send
  size_t availableSamples = 0;
  portENTER_CRITICAL(&timerMux);
  if (ringHead >= ringTail) {
    availableSamples = ringHead - ringTail;
  } else {
    availableSamples = RING_BUFFER_SIZE - ringTail + ringHead;
  }
  portEXIT_CRITICAL(&timerMux);

  if (availableSamples >= SAMPLES_PER_FRAME && isWsConnected) {
    // 1. Pack 12-byte little-endian header
    uint32_t firstSampleIndex = 0;

    portENTER_CRITICAL(&timerMux);
    firstSampleIndex = sampleCounter - availableSamples;
    portEXIT_CRITICAL(&timerMux);

    // Version = 1, Flags = 0
    frameBuffer[0] = 1;
    frameBuffer[1] = 0;
    // sampleCount = 50 (Little Endian)
    frameBuffer[2] = (uint8_t)(SAMPLES_PER_FRAME & 0xFF);
    frameBuffer[3] = (uint8_t)((SAMPLES_PER_FRAME >> 8) & 0xFF);
    // bootId (Little Endian)
    frameBuffer[4] = (uint8_t)(bootId & 0xFF);
    frameBuffer[5] = (uint8_t)((bootId >> 8) & 0xFF);
    frameBuffer[6] = (uint8_t)((bootId >> 16) & 0xFF);
    frameBuffer[7] = (uint8_t)((bootId >> 24) & 0xFF);
    // firstSampleIndex (Little Endian)
    frameBuffer[8] = (uint8_t)(firstSampleIndex & 0xFF);
    frameBuffer[9] = (uint8_t)((firstSampleIndex >> 8) & 0xFF);
    frameBuffer[10] = (uint8_t)((firstSampleIndex >> 16) & 0xFF);
    frameBuffer[11] = (uint8_t)((firstSampleIndex >> 24) & 0xFF);

    // 2. Pack 50 samples (2 bytes each = 100 bytes)
    for (size_t i = 0; i < SAMPLES_PER_FRAME; i++) {
      uint16_t val = 0;
      portENTER_CRITICAL(&timerMux);
      val = ringBuffer[ringTail];
      ringTail = (ringTail + 1) % RING_BUFFER_SIZE;
      portEXIT_CRITICAL(&timerMux);

      frameBuffer[HEADER_LEN + i * 2] = (uint8_t)(val & 0xFF);
      frameBuffer[HEADER_LEN + i * 2 + 1] = (uint8_t)((val >> 8) & 0xFF);
    }

    // 3. Transmit binary frame over WSS
    webSocket.sendBIN(frameBuffer, FRAME_LEN);
    framesSent++;
  }

  // Periodic serial stats every 2 seconds
  unsigned long now = millis();
  if (now - lastStatsPrint >= 2000) {
    lastStatsPrint = now;
    Serial.printf("[Status] Frames Sent: %u | Total Samples: %u | Overflows: "
                  "%u | Connected: %s\n",
                  framesSent, sampleCounter, overflowCount,
                  isWsConnected ? "YES" : "NO");
  }
}
