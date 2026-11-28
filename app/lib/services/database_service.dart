import 'package:firebase_database/firebase_database.dart';
import 'package:firebase_core/firebase_core.dart';
import '../core/app_constants.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Database Service
/// ALL Firebase Realtime Database operations
/// ══════════════════════════════════════════════════
class DatabaseService {
  DatabaseService._();
  static final DatabaseService instance = DatabaseService._();

  late final FirebaseDatabase _db;

  void init() {
    _db = FirebaseDatabase.instanceFor(
      app: Firebase.app(),
      databaseURL: kFirebaseDbUrl,
    );
    _db.setPersistenceEnabled(true);
  }

  // ─── User Profile ─────────────────────────────────
  DatabaseReference userRef(String userId) => _db.ref('$kDbUsers/$userId');

  Stream<Map<String, dynamic>?> watchProfile(String userId) {
    return userRef(userId).onValue.map((event) {
      if (!event.snapshot.exists) return null;
      return Map<String, dynamic>.from(event.snapshot.value as Map? ?? {});
    });
  }

  Future<Map<String, dynamic>?> getProfile(String userId) async {
    final snap = await userRef(userId).get();
    if (!snap.exists) return null;
    return Map<String, dynamic>.from(snap.value as Map? ?? {});
  }

  Future<void> createProfile(String userId, Map<String, dynamic> data) async {
    await userRef(userId).set({
      ...data,
      'createdAt': ServerValue.timestamp,
      'lastActive': ServerValue.timestamp,
    });
  }

  Future<void> updateProfile(
      String userId, Map<String, dynamic> data) async {
    await userRef(userId).update({
      ...data,
      'updatedAt': ServerValue.timestamp,
    });
  }

  Future<void> updateMode(String userId, String mode) async {
    await userRef(userId).update({'mode': mode});
  }

  // ─── Admin Requests ────────────────────────────────
  DatabaseReference adminRequestRef(String userId) =>
      _db.ref('admin_requests/$userId');

  Future<Map<String, dynamic>?> getAdminRequest(String userId) async {
    final snap = await adminRequestRef(userId).get();
    if (!snap.exists) return null;
    return Map<String, dynamic>.from(snap.value as Map? ?? {});
  }

  Future<void> createAdminRequest(
      String userId, Map<String, dynamic> data) async {
    await adminRequestRef(userId).set(data);
  }

  Stream<Map<String, dynamic>?> watchAdminRequest(String userId) {
    return adminRequestRef(userId).onValue.map((event) {
      if (!event.snapshot.exists) return null;
      return Map<String, dynamic>.from(event.snapshot.value as Map? ?? {});
    });
  }

  Future<void> writeAuditLog(Map<String, dynamic> entry) async {
    final key =
        '${DateTime.now().millisecondsSinceEpoch}_${entry['performedBy']?.toString().substring(0, 8) ?? 'unknown'}';
    await _db.ref('audit_log/$key').set(entry);
  }

  Future<void> saveFcmToken(String userId, String token) async {
    await userRef(userId).update({'fcmToken': token});
  }

  // ─── ECG Readings ─────────────────────────────────
  Stream<List<Map<String, dynamic>>> watchEcgReadings(
    String userId, {
    int limit = kEcgQueryLimit,
  }) {
    return _db
        .ref(kDbEcgReadings)
        .orderByChild('userId')
        .equalTo(userId)
        .limitToLast(limit)
        .onValue
        .map((event) => _snapshotToList(event.snapshot));
  }

  Stream<Map<String, dynamic>?> watchLatestEcg(String userId) {
    return _db
        .ref(kDbEcgReadings)
        .orderByChild('userId')
        .equalTo(userId)
        .limitToLast(1)
        .onValue
        .map((event) {
      final list = _snapshotToList(event.snapshot);
      return list.isNotEmpty ? list.last : null;
    });
  }

  Future<List<Map<String, dynamic>>> getEcgHistory(
    String userId, {
    int limit = 200,
  }) async {
    final snap = await _db
        .ref(kDbEcgReadings)
        .orderByChild('userId')
        .equalTo(userId)
        .limitToLast(limit)
        .get();
    return _snapshotToList(snap);
  }

  // ─── Motion Data ──────────────────────────────────
  Stream<List<Map<String, dynamic>>> watchMotionData(
    String userId, {
    int limit = 30,
  }) {
    return _db
        .ref(kDbMotionData)
        .orderByChild('userId')
        .equalTo(userId)
        .limitToLast(limit)
        .onValue
        .map((event) => _snapshotToList(event.snapshot));
  }

  Stream<Map<String, dynamic>?> watchLatestMotion(String userId) {
    return _db
        .ref(kDbMotionData)
        .orderByChild('userId')
        .equalTo(userId)
        .limitToLast(1)
        .onValue
        .map((event) {
      final list = _snapshotToList(event.snapshot);
      return list.isNotEmpty ? list.last : null;
    });
  }

  // ─── Alerts ───────────────────────────────────────
  Stream<List<Map<String, dynamic>>> watchActiveAlerts(String userId) {
    return _db
        .ref(kDbAlerts)
        .orderByChild('userId')
        .equalTo(userId)
        .onValue
        .map((event) {
      final all = _snapshotToList(event.snapshot);
      return all.where((a) => a['status'] != 'resolved').toList();
    });
  }

  Stream<List<Map<String, dynamic>>> watchAllUserAlerts(String userId) {
    return _db
        .ref(kDbAlerts)
        .orderByChild('userId')
        .equalTo(userId)
        .onValue
        .map((event) => _snapshotToList(event.snapshot)
          ..sort((a, b) =>
              ((b['createdAt'] ?? 0) as int)
                  .compareTo((a['createdAt'] ?? 0) as int)));
  }

  Stream<List<Map<String, dynamic>>> watchAllActiveAlerts() {
    return _db.ref(kDbAlerts).onValue.map((event) {
      final all = _snapshotToList(event.snapshot);
      return all
          .where((a) =>
              a['status'] == 'pending' ||
              a['status'] == 'contact_notified')
          .toList()
        ..sort((a, b) =>
            ((b['createdAt'] ?? 0) as int)
                .compareTo((a['createdAt'] ?? 0) as int));
    });
  }

  Future<void> resolveAlert(String alertId) async {
    await _db.ref('$kDbAlerts/$alertId').update({
      'status': 'resolved',
      'resolvedAt': ServerValue.timestamp,
    });
  }

  Future<void> requestSupport(String userId) async {
    await _db.ref('$kDbUsers/$userId').update({'needsSupport': true});
    await _db.ref(kDbAlerts).push().set({
      'userId': userId,
      'type': 'support_request',
      'status': 'pending',
      'createdAt': ServerValue.timestamp,
    });
    await sendChatMessage({
      'userId': userId,
      'sender': 'patient',
      'text': '🆘 I need medical support. Please assist.',
    });
  }

  Future<void> requestEmergencySOS(String userId) async {
    await _db.ref(kDbAlerts).push().set({
      'userId': userId,
      'type': 'critical_emergency',
      'status': 'pending',
      'createdAt': ServerValue.timestamp,
    });
    await sendChatMessage({
      'userId': userId,
      'sender': 'patient',
      'text': '🚨 EMERGENCY SOS — Immediate assistance required! Patient has triggered emergency protocol.',
    });
  }

  // ─── Chat Messages (Single Consolidated Listener) ─
  Stream<List<Map<String, dynamic>>> watchChatMessages(
    String userId, {
    int limit = kChatHistoryLimit,
  }) {
    return _db
        .ref(kDbChatMessages)
        .orderByChild('userId')
        .equalTo(userId)
        .limitToLast(limit)
        .onValue
        .map((event) => _snapshotToList(event.snapshot));
  }

  Stream<List<Map<String, dynamic>>> watchAllChatMessages() {
    return _db
        .ref(kDbChatMessages)
        .orderByChild('timestamp')
        .limitToLast(500)
        .onValue
        .map((event) => _snapshotToList(event.snapshot));
  }

  Future<void> sendChatMessage(Map<String, dynamic> message) async {
    await _db.ref(kDbChatMessages).push().set({
      ...message,
      'timestamp': ServerValue.timestamp,
    });
  }

  Future<void> clearChat(String userId) async {
    final snap = await _db
        .ref(kDbChatMessages)
        .orderByChild('userId')
        .equalTo(userId)
        .get();
    if (snap.exists) {
      final updates = <String, dynamic>{};
      final data = Map<String, dynamic>.from(snap.value as Map? ?? {});
      for (final key in data.keys) {
        updates['$kDbChatMessages/$key'] = null;
      }
      if (updates.isNotEmpty) await _db.ref().update(updates);
    }
  }

  // ─── SOS Camera ───────────────────────────────────
  Stream<Map<String, dynamic>?> watchSosFrame(String userId) {
    return _db
        .ref('$kDbSosCamera/$userId/latestFrame')
        .onValue
        .map((event) {
      if (!event.snapshot.exists) return null;
      return Map<String, dynamic>.from(event.snapshot.value as Map? ?? {});
    });
  }

  Future<void> writeSosFrame(String userId, String base64Frame) async {
    await _db.ref('$kDbSosCamera/$userId/latestFrame').set({
      'data': base64Frame,
      'timestamp': ServerValue.timestamp,
    });
  }

  Future<void> clearSosFrame(String userId) async {
    await _db.ref('$kDbSosCamera/$userId').remove();
  }

  // ─── Admin Operations ─────────────────────────────
  Stream<List<Map<String, dynamic>>> watchPendingAdminRequests() {
    return _db
        .ref(kDbAdminRequests)
        .orderByChild('status')
        .equalTo('pending')
        .onValue
        .map((event) => _snapshotToList(event.snapshot));
  }
  Stream<List<Map<String, dynamic>>> watchAllPatients() {
    return _db
        .ref(kDbUsers)
        .orderByChild('role')
        .equalTo(kRolePatient)
        .onValue
        .map((event) {
      final list = _snapshotToList(event.snapshot);
      // Deduplication by email — keep highest lastActive
      final byEmail = <String, Map<String, dynamic>>{};
      for (final p in list) {
        final email = p['email'] as String? ?? '';
        if (email.isEmpty) {
          byEmail[p['_id'] ?? ''] = p;
          continue;
        }
        final existing = byEmail[email];
        if (existing == null ||
            ((p['lastActive'] ?? 0) as int) >
                ((existing['lastActive'] ?? 0) as int)) {
          byEmail[email] = p;
        }
      }
      return byEmail.values.toList()
        ..sort((a, b) =>
            ((b['lastActive'] ?? 0) as int)
                .compareTo((a['lastActive'] ?? 0) as int));
    });
  }

  Future<void> updatePatientSettings(
      String patientId, Map<String, dynamic> settings) async {
    await userRef(patientId).update(settings);
  }

  Future<void> setApproved(String patientId, bool approved) async {
    await userRef(patientId).update({'approved': approved});
  }

  // ─── Doctor Notes ─────────────────────────────────
  Future<void> saveAdminNote(String patientId, Map<String, dynamic> note) async {
    await _db
        .ref('$kDbUsers/$patientId/doctorNotes')
        .push()
        .set({...note, 'timestamp': ServerValue.timestamp});
  }

  Future<void> deleteAdminNote(String patientId, String noteId) async {
    await _db.ref('$kDbUsers/$patientId/doctorNotes/$noteId').remove();
  }

  // ─── Helpers ──────────────────────────────────────
  List<Map<String, dynamic>> _snapshotToList(DataSnapshot snapshot) {
    if (!snapshot.exists || snapshot.value == null) return [];
    final raw = Map<String, dynamic>.from(snapshot.value as Map? ?? {});
    return raw.entries.map((e) {
      final map = Map<String, dynamic>.from(e.value as Map? ?? {});
      map['_id'] = e.key;
      return map;
    }).toList()
      ..sort((a, b) {
        final ta = (a['timestamp'] ?? 0) as int;
        final tb = (b['timestamp'] ?? 0) as int;
        return ta.compareTo(tb);
      });
  }
}
