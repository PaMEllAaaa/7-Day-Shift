#include <WiFi.h>
#include <esp_crt_bundle.h>
#include <mqtt_client.h>
#include <atomic>
#include <time.h>
#include "secrets.h"

// ESP32 pin numbers. Serial is for your PC. Serial1 is for the STM32.
constexpr int STM32_RX = 18;
constexpr int STM32_TX = 17;

constexpr char RTC_TOPIC[]   = "@msg/7-day-shift/rtc";
constexpr char JOY_TOPIC[]   = "@msg/7-day-shift/joystick";
constexpr char SOUND_TOPIC[] = "@msg/7-day-shift/sound";

esp_mqtt_client_handle_t mqtt = nullptr;
std::atomic<bool> netpieOnline{false};

// NETPIE calls this function when the connection or an incoming message changes.
void onMqttEvent(void *, esp_event_base_t, int32_t eventId, void *eventData) {
  auto event = static_cast<esp_mqtt_event_handle_t>(eventData);

  if (eventId == MQTT_EVENT_CONNECTED) {
    netpieOnline = true;
    esp_mqtt_client_subscribe(mqtt, SOUND_TOPIC, 0);
    Serial.println("NETPIE connected");
  } else if (eventId == MQTT_EVENT_DISCONNECTED) {
    netpieOnline = false;
    Serial.println("NETPIE disconnected");
  } else if (eventId == MQTT_EVENT_DATA) {
    // Accept one fresh, complete sound command on our sound topic.
    if (event->retain || !event->topic ||
        event->topic_len != strlen(SOUND_TOPIC) ||
        memcmp(event->topic, SOUND_TOPIC, event->topic_len) != 0 ||
        event->data_len != 1 || event->total_data_len != 1) {
      return;
    }

    char command = event->data[0];
    if (command == 'P' || command == 'F') {
      Serial1.write(command);
      Serial.printf("Sent to STM32: %c\n", command);
    }
  }
}

// STM32 sends one text line at a time, prefixed with T: or J:.
void readStm32() {
  static char line[48];
  static size_t used = 0;
  static bool overflow = false;

  while (Serial1.available()) {
    char c = Serial1.read();
    if (c == '\r') continue;

    if (c != '\n') {
      if (used < sizeof(line) - 1) line[used++] = c;
      else overflow = true;
      continue;
    }

    line[used] = '\0';
    if (!overflow && used > 2 && line[1] == ':') {
      const char *topic = nullptr;
      if (line[0] == 'T') topic = RTC_TOPIC;
      if (line[0] == 'J') topic = JOY_TOPIC;

      if (topic) {
        Serial.println(line);
        if (netpieOnline) {
          esp_mqtt_client_publish(mqtt, topic, line + 2, 0, 0, 0);
        }
      }
    }

    used = 0;
    overflow = false;
  }
}

void setup() {
  Serial.begin(115200);
  Serial1.begin(9600, SERIAL_8N1, STM32_RX, STM32_TX);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(SHIFT_WIFI_SSID, SHIFT_WIFI_PASSWORD);
  Serial.println("Connecting to Wi-Fi");

  // The ESP32 needs the current time to verify NETPIE's TLS certificate.
  configTime(0, 0, "pool.ntp.org", "time.google.com");

  esp_mqtt_client_config_t config{};
  config.broker.address.uri = "wss://mqtt.netpie.io:443/mqtt";
  config.broker.verification.crt_bundle_attach = esp_crt_bundle_attach;
  config.credentials.client_id = SHIFT_NETPIE_CLIENT_ID;
  config.credentials.username = SHIFT_NETPIE_TOKEN;
  config.credentials.authentication.password = SHIFT_NETPIE_SECRET;

  mqtt = esp_mqtt_client_init(&config);
  if (mqtt) {
    esp_mqtt_client_register_event(mqtt, MQTT_EVENT_ANY, onMqttEvent, nullptr);
  } else {
    Serial.println("Could not initialize MQTT");
  }
}

void loop() {
  static bool wifiReported = false;
  static bool mqttStarted = false;

  if (WiFi.isConnected() && !wifiReported) {
    Serial.println("Wi-Fi connected; waiting for network time");
    wifiReported = true;
  }

  if (mqtt && !mqttStarted && WiFi.isConnected() && time(nullptr) > 1700000000) {
    mqttStarted = esp_mqtt_client_start(mqtt) == ESP_OK;
  }

  readStm32();
  delay(1);
}