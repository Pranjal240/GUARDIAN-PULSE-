// ══════════════════════════════════════════════════
// Guardian Pulse — App Constants
// URLs, keys, enums, thresholds, RTDB paths
// ══════════════════════════════════════════════════
library;

// ─── Firebase / Backend ───────────────────────────
const String kFirebaseProjectId = 'guardian-pulse-1360c';
const String kFirebaseDbUrl =
    'https://guardian-pulse-1360c-default-rtdb.asia-southeast1.firebasedatabase.app';
const String kCloudflareWorkerUrl =
    'https://guardian-pulse-api.pranjalmishra2409.workers.dev';
const String kR2PublicUrl =
    'https://pub-aa8892880b7d4eb893a3d4d288bd266a.r2.dev';
const String kClerkPublishableKey =
    'pk_test_YWxsb3dpbmctY3ViLTc1LmNsZXJrLmFjY291bnRzLmRldiQ';

// ─── Roles ────────────────────────────────────────
const String kAdminEmail = 'pranjalmishra2409@gmail.com';
const String kRoleAdmin = 'admin';
const String kRolePatient = 'patient';

// ─── RTDB Paths ───────────────────────────────────
const String kDbUsers = 'users';
const String kDbEcgReadings = 'ecg_readings';
const String kDbMotionData = 'motion_data';
const String kDbAlerts = 'alerts';
const String kDbChatMessages = 'chat_messages';
const String kDbSosCamera = 'sos_camera';
const String kDbAdminRequests = 'admin_requests';

// ─── Monitoring Modes ─────────────────────────────
const String kModeNormal = 'normal';
const String kModeSleep = 'sleep';
const String kModeParkinson = 'parkinson';

// ─── Alert Types ──────────────────────────────────
const String kAlertCardiac = 'cardiac';
const String kAlertSeizure = 'seizure';
const String kAlertPanic = 'panic';
const String kAlertParkinson = 'parkinson_tremor';
const String kAlertPtsd = 'ptsd';

// ─── Performance Limits ───────────────────────────
const int kEcgQueryLimit = 60;
const int kEcgCacheLimit = 100;
const int kChatHistoryLimit = 50;
const int kAlertTimeoutSec = 120;
const int kEscalationTimeoutSec = 480;
const int kPiOfflineThresholdMs = 30000;
const int kInactiveHours = 36;

// ─── Spacing ──────────────────────────────────────
const double kPad = 20.0;
const double kPadSm = 12.0;
const double kPadXs = 8.0;
const double kCardRadius = 16.0;
const double kBtnRadius = 12.0;
const double kInputRadius = 10.0;

// ─── Assets ───────────────────────────────────────
const String kLogoPath = 'assets/logo/LOGO.png';
