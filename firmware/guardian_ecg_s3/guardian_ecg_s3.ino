// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Guardian Pulse / NPG-Lite — ESP32-S3 BLE Real-Time ECG Firmware
 *
 * Compatible with Upside Down Labs NPG-Lite-Cardio & Guardian Pulse Web App
 * Target: ESP32-S3 Dev Module (ESP32 Arduino core 4.0.0+)
 * Sensor: Upside Down Labs BioAmp EXG Pill on GPIO 4 (ADC1_CH3)
 * Sample Rate: 500 Hz (Hardware Timer)
 * Protocol: Bluetooth Low Energy GATT (10 samples per 70-byte notification)
 *
 * Hardware Wiring:
 *   BioAmp VCC  -> ESP32 3V3
 *   BioAmp GND  -> ESP32 GND
 *   BioAmp OUT  -> ESP32 GPIO 4 (ADC1_CH3 on ESP32-S3)
 */

#include <Arduino.h>
#include <BLE.h>

#define BLE_DEVICE_NAME "NPG-Lite-BioAmp"

// Official NPG-Lite GATT UUIDs
static const BLEUUID SERVICE_UUID("4fafc201-1fb5-459e-8fcc-c5c9c331914b");
static const BLEUUID DATA_CHAR_UUID("beb5483e-36e1-4688-b7f5-ea07361b26a8");
static const BLEUUID CONTROL_CHAR_UUID("0000ff01-0000-1000-8000-00805f9b34fb");

#define ECG_PIN 4
#define SAMPLE_RATE 500       // 500 Hz
#define TIMER_FREQ 1000000UL  // 1 MHz timer base tick
#define SAMPLES_PER_BLOCK 10  // 10 samples per notification
#define BYTES_PER_SAMPLE 7    // 1 byte counter + 3x 16-bit channels = 7 bytes
#define PACKET_LEN (SAMPLES_PER_BLOCK * BYTES_PER_SAMPLE) // 70 bytes
#define BAUD_RATE 115200

// BLE Server & Characteristics
BLECharacteristic dataCharacteristic;
BLECharacteristic controlCharacteristic;
volatile bool deviceConnected = false;
volatile bool streamingActive = false;
String incomingCommand = "";
volatile bool commandReady = false;

// Sampling buffers
uint8_t packetBuffer[PACKET_LEN];
uint8_t blockSampleCount = 0;
uint8_t sampleSeqCounter = 0;

volatile uint32_t pendingSamples = 0;
portMUX_TYPE timerMux = portMUX_INITIALIZER_UNLOCKED;
hw_timer_t *sampleTimer = NULL;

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

void startSampling() {
  if (streamingActive) return;
  blockSampleCount = 0;
  takePendingSamples();
  streamingActive = true;
  timerRestart(sampleTimer);
  timerStart(sampleTimer);
  Serial.println("[BLE] Streaming STARTED (500 Hz)");
}

void stopSampling() {
  if (!streamingActive) return;
  streamingActive = false;
  timerStop(sampleTimer);
  blockSampleCount = 0;
  takePendingSamples();
  Serial.println("[BLE] Streaming STOPPED");
}

void processCommand(String cmd) {
  cmd.trim();
  cmd.toUpperCase();
  Serial.printf("[Command] Received: %s\n", cmd.c_str());

  if (cmd == "START") {
    startSampling();
  } else if (cmd == "STOP") {
    stopSampling();
  } else if (cmd == "STATUS") {
    Serial.printf("[Status] %s\n", streamingActive ? "RUNNING" : "STOPPED");
  } else if (cmd == "WHORU") {
    Serial.println("[WHORU] NPG-Lite-BioAmp");
  }
}

void setupBLE() {
  Serial.printf("Initializing BLE as: %s\n", BLE_DEVICE_NAME);
  BTStatus initStatus = BLE.begin(BLE_DEVICE_NAME);
  if (!initStatus) {
    Serial.printf("BLE initialization FAILED: %s\n", initStatus.toString());
    while (true) delay(1000);
  }
  BLE.setMTU(247);

  BLEServer server = BLE.createServer();
  if (!server) {
    Serial.println("Server creation failed!");
    while (true) delay(1000);
  }

  server.onConnect([](BLEServer s, const BLEConnInfo &conn) {
    deviceConnected = true;
    Serial.printf("Client connected: %s (MTU %d)\n", conn.getAddress().toString().c_str(), conn.getMTU());
  });

  server.onDisconnect([](BLEServer s, const BLEConnInfo &conn, uint8_t reason) {
    deviceConnected = false;
    stopSampling();
    Serial.printf("Client disconnected (reason 0x%02X). Restarting advertising...\n", reason);
    BLE.startAdvertising();
  });

  BLEService service = server.createService(SERVICE_UUID);
  if (!service) {
    Serial.println("Service creation failed!");
    while (true) delay(1000);
  }

  // Data Characteristic: Notify + Read (70 bytes per notification)
  dataCharacteristic = service.createCharacteristic(
    DATA_CHAR_UUID,
    BLEProperty::Read | BLEProperty::Notify,
    BLEPermission::ReadOpen
  );

  // Control Characteristic: Write + WriteNR
  controlCharacteristic = service.createCharacteristic(
    CONTROL_CHAR_UUID,
    BLEProperty::Write | BLEProperty::WriteNR,
    BLEPermission::WriteOpen
  );

  controlCharacteristic.onWrite([](BLECharacteristic c, const BLEConnInfo &conn) {
    String val = c.getStringValue();
    if (val.length() > 0 && !commandReady) {
      incomingCommand = val;
      commandReady = true;
    }
  });

  BTStatus startStatus = server.start();
  if (!startStatus) {
    Serial.printf("Server start failed: %s\n", startStatus.toString());
    while (true) delay(1000);
  }

  BLEAdvertising adv = BLE.getAdvertising();
  adv.addServiceUUID(SERVICE_UUID);
  BTStatus advStatus = adv.start();
  if (!advStatus) {
    Serial.printf("Advertising start failed: %s\n", advStatus.toString());
    while (true) delay(1000);
  }

  Serial.println("BLE Advertising started. Ready for connection!");
}

void setupTimer() {
  sampleTimer = timerBegin(TIMER_FREQ);
  timerAttachInterrupt(sampleTimer, &onSampleTimer);
  timerAlarm(sampleTimer, TIMER_FREQ / SAMPLE_RATE, true, 0); // 2000 us = 500 Hz
  timerStop(sampleTimer); // Start only on START command
  Serial.printf("[Timer] 500 Hz hardware timer configured for GPIO %d\n", ECG_PIN);
}

void setup() {
  Serial.begin(BAUD_RATE);
  delay(1000);
  Serial.println("\n==================================================");
  Serial.println("  🛡️ NPG-LITE / GUARDIAN PULSE — BLE ECG STREAMER");
  Serial.println("==================================================");
  Serial.printf("Device Name: %s\n", BLE_DEVICE_NAME);
  Serial.printf("Sample Rate: %d Hz (12-bit ADC on GPIO %d)\n", SAMPLE_RATE, ECG_PIN);
  Serial.println("Zero Wi-Fi RF Noise · Pure BLE GATT Transmission");
  Serial.println("==================================================");

  analogReadResolution(12);
  analogSetAttenuation(ADC_11db); // Full 0..3.3V range

  setupTimer();
  setupBLE();
}

void takeSample() {
  uint16_t adcVal = (uint16_t)analogRead(ECG_PIN);

  size_t offset = blockSampleCount * BYTES_PER_SAMPLE;
  // Byte 0: Sample counter (0..255)
  packetBuffer[offset + 0] = sampleSeqCounter++;
  // Bytes 1-2: CH0 raw ADC (16-bit big-endian)
  packetBuffer[offset + 1] = (uint8_t)((adcVal >> 8) & 0xFF);
  packetBuffer[offset + 2] = (uint8_t)(adcVal & 0xFF);
  // Bytes 3-4: CH1 (0)
  packetBuffer[offset + 3] = 0;
  packetBuffer[offset + 4] = 0;
  // Bytes 5-6: CH2 (0)
  packetBuffer[offset + 5] = 0;
  packetBuffer[offset + 6] = 0;

  blockSampleCount++;

  // When 10 samples are accumulated (70 bytes), notify connected client
  if (blockSampleCount >= SAMPLES_PER_BLOCK) {
    if (deviceConnected && streamingActive) {
      dataCharacteristic.notify(packetBuffer, PACKET_LEN);
    }
    blockSampleCount = 0;
  }
}

void loop() {
  uint32_t due = takePendingSamples();
  if (streamingActive && due > 0) {
    for (uint32_t i = 0; i < due; i++) {
      takeSample();
    }
  }

  if (commandReady) {
    String cmd = incomingCommand;
    commandReady = false;
    processCommand(cmd);
  }

  if (Serial.available()) {
    processCommand(Serial.readStringUntil('\n'));
  }
}
