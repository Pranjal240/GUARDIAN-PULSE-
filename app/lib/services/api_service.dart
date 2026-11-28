import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import '../core/app_constants.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — API Service
/// All Cloudflare Worker HTTP calls
/// ══════════════════════════════════════════════════
class ApiService {
  static const String _baseUrl = kCloudflareWorkerUrl;

  /// Cached session token — set after sign-in from a context-having caller
  static String? _cachedToken;

  /// Set the cached session token (call this from a screen with context)
  static void setCachedToken(String? token) {
    _cachedToken = token;
  }

  static Future<String> _getToken() async {
    if (_cachedToken == null || _cachedToken!.isEmpty) {
      throw Exception('Not authenticated. Please sign in again.');
    }
    return _cachedToken!;
  }

  static Map<String, String> _authHeaders(String token) => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      };

  // ─── Chat ──────────────────────────────────────────
  static Future<Map<String, dynamic>> sendChatMessage(
    String userId,
    String message, {
    List<Map<String, dynamic>> history = const [],
    String? mediaUrl,
  }) async {
    final token = await _getToken();
    final res = await http.post(
      Uri.parse('$_baseUrl/chat'),
      headers: _authHeaders(token),
      body: jsonEncode({
        'userId': userId,
        'message': message,
        'history': history,
        if (mediaUrl != null) 'mediaUrl': mediaUrl,
      }),
    );
    if (res.statusCode != 200) throw Exception('Chat failed: ${res.body}');
    return jsonDecode(res.body);
  }

  // ─── Alerts ────────────────────────────────────────
  static Future<void> resolveAlert(String alertId) async {
    final token = await _getToken();
    final res = await http.post(
      Uri.parse('$_baseUrl/resolve-alert'),
      headers: _authHeaders(token),
      body: jsonEncode({'alertId': alertId}),
    );
    if (res.statusCode != 200) {
      throw Exception('Resolve failed: ${res.body}');
    }
  }

  static Future<void> updateAlertLocation(
      String alertId, double lat, double lng) async {
    final token = await _getToken();
    await http.post(
      Uri.parse('$_baseUrl/update-alert-location'),
      headers: _authHeaders(token),
      body: jsonEncode({'alertId': alertId, 'lat': lat, 'lng': lng}),
    );
  }

  static Future<void> escalateAlert(String alertId) async {
    final token = await _getToken();
    await http.post(
      Uri.parse('$_baseUrl/alert-escalate'),
      headers: _authHeaders(token),
      body: jsonEncode({'alertId': alertId}),
    );
  }

  static Future<void> testAlert() async {
    final token = await _getToken();
    await http.post(
      Uri.parse('$_baseUrl/test-alert'),
      headers: _authHeaders(token),
    );
  }

  // ─── Support ───────────────────────────────────────
  static Future<void> requestSupport() async {
    final token = await _getToken();
    final res = await http.post(
      Uri.parse('$_baseUrl/support-request'),
      headers: _authHeaders(token),
    );
    if (res.statusCode != 200) {
      throw Exception('Support request failed: ${res.body}');
    }
  }

  // ─── Media Upload (R2) ─────────────────────────────
  static Future<Map<String, dynamic>> uploadMedia(
    XFile file, {
    String type = 'chat',
  }) async {
    final token = await _getToken();
    final request = http.MultipartRequest(
      'POST',
      Uri.parse('$_baseUrl/upload-media'),
    );
    request.headers['Authorization'] = 'Bearer $token';
    request.fields['type'] = type;
    request.files
        .add(await http.MultipartFile.fromPath('file', file.path));

    final streamedRes = await request.send();
    final res = await http.Response.fromStream(streamedRes);
    if (res.statusCode != 200) {
      throw Exception('Upload failed: ${res.body}');
    }
    return jsonDecode(res.body);
  }

  // ─── FCM Token ─────────────────────────────────────
  static Future<void> saveFcmToken(String fcmToken) async {
    final token = await _getToken();
    await http.post(
      Uri.parse('$_baseUrl/save-fcm-token'),
      headers: _authHeaders(token),
      body: jsonEncode({'fcmToken': fcmToken}),
    );
  }
}
