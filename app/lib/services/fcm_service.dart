import 'package:firebase_messaging/firebase_messaging.dart';
import 'database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — FCM Service
/// Firebase Cloud Messaging setup + token management
/// ══════════════════════════════════════════════════
class FcmService {
  FcmService._();
  static final FcmService instance = FcmService._();

  final FirebaseMessaging _messaging = FirebaseMessaging.instance;

  /// Initialize FCM: request permissions, get token, save to Firebase
  Future<void> init(String userId) async {
    // Request permission
    final settings = await _messaging.requestPermission(
      alert: true,
      badge: true,
      sound: true,
      criticalAlert: true,
    );

    if (settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional) {
      // Get and save FCM token
      final token = await _messaging.getToken();
      if (token != null) {
        await DatabaseService.instance.saveFcmToken(userId, token);
      }

      // Listen for token refresh
      _messaging.onTokenRefresh.listen((newToken) {
        DatabaseService.instance.saveFcmToken(userId, newToken);
      });
    }
  }

  /// Setup foreground message handler
  void setupForegroundHandler(void Function(RemoteMessage) onMessage) {
    FirebaseMessaging.onMessage.listen(onMessage);
  }

  /// Setup message opened handler (user tapped notification)
  void setupMessageOpenedHandler(void Function(RemoteMessage) onOpen) {
    FirebaseMessaging.onMessageOpenedApp.listen(onOpen);
  }

  /// Check for initial message (app opened from notification)
  Future<RemoteMessage?> getInitialMessage() async {
    return _messaging.getInitialMessage();
  }
}
