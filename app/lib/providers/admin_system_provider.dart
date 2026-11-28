import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/database_service.dart';
import 'patients_provider.dart';
import 'alerts_provider.dart';
import 'ecg_provider.dart';

/// Admin requests fetched from 'admin_requests' node
final pendingAdminRequestsProvider = StreamProvider<List<Map<String, dynamic>>>((ref) {
  return DatabaseService.instance.watchPendingAdminRequests();
});

final pendingAdminCountProvider = Provider<int>((ref) {
  final requestsAsync = ref.watch(pendingAdminRequestsProvider);
  return requestsAsync.when(
    data: (list) => list.length,
    loading: () => 0,
    error: (_, __) => 0,
  );
});

class SystemStats {
  final int totalPatients;
  final int activeAlerts;
  final int avgBpm;
  final int criticalToday;

  SystemStats({
    required this.totalPatients,
    required this.activeAlerts,
    required this.avgBpm,
    required this.criticalToday,
  });
}

final systemStatsProvider = Provider<SystemStats>((ref) {
  final patientsAsync = ref.watch(allPatientsProvider);
  final patientsList = patientsAsync.valueOrNull ?? [];
  final alertCount = ref.watch(activeAlertCountProvider);

  // Critical today: this needs checking all active alerts that are cardiac and created in last 24h
  // The activeAlertsProvider just gives the count right now. Let's use it as an approximation or refine it.
  final activeAlertsData = ref.watch(allActiveAlertsProvider).valueOrNull ?? [];
  final criticalToday = activeAlertsData.where((a) {
    final type = (a['type'] as String? ?? '').toLowerCase();
    final created = (a['createdAt'] as int?) ?? 0;
    return type == 'cardiac' && (DateTime.now().millisecondsSinceEpoch - created) < 86400000;
  }).length;

  int avgBpm = 72;
  final bpmValues = <int>[];
  for (final p in patientsList) {
    final pid = p['_id'] as String? ?? p['userId'] as String? ?? '';
    if (pid.isNotEmpty) {
      final bpm = ref.watch(latestBpmProvider(pid));
      if (bpm > 0) bpmValues.add(bpm);
    }
  }

  if (bpmValues.isNotEmpty) {
    avgBpm = (bpmValues.reduce((a, b) => a + b) / bpmValues.length).round();
  }

  return SystemStats(
    totalPatients: patientsList.length,
    activeAlerts: alertCount,
    avgBpm: avgBpm,
    criticalToday: criticalToday,
  );
});
