import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Alerts Providers
/// ══════════════════════════════════════════════════

/// Active alerts for a specific user (not resolved)
final activeAlertsProvider =
    StreamProvider.family<List<Map<String, dynamic>>, String>(
  (ref, userId) => DatabaseService.instance.watchActiveAlerts(userId),
);

/// All alerts for a specific user (including resolved)
final allUserAlertsProvider =
    StreamProvider.family<List<Map<String, dynamic>>, String>(
  (ref, userId) => DatabaseService.instance.watchAllUserAlerts(userId),
);

/// Admin: All active alerts across all patients
final allActiveAlertsProvider =
    StreamProvider<List<Map<String, dynamic>>>(
  (ref) => DatabaseService.instance.watchAllActiveAlerts(),
);

/// Active alert count badge
final activeAlertCountProvider = Provider<int>((ref) {
  final alerts = ref.watch(allActiveAlertsProvider);
  return alerts.when(
    data: (list) => list.length,
    loading: () => 0,
    error: (_, __) => 0,
  );
});
