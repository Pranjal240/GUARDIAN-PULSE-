import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/database_service.dart';
import '../core/app_constants.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — ECG Providers
/// ══════════════════════════════════════════════════

/// Live ECG readings (last 60)
final ecgReadingsProvider =
    StreamProvider.family<List<Map<String, dynamic>>, String>(
  (ref, userId) => DatabaseService.instance
      .watchEcgReadings(userId, limit: kEcgQueryLimit),
);

/// Latest single ECG reading
final latestEcgProvider =
    Provider.family<Map<String, dynamic>?, String>((ref, userId) {
  final readings = ref.watch(ecgReadingsProvider(userId));
  return readings.when(
    data: (list) => list.isNotEmpty ? list.last : null,
    loading: () => null,
    error: (_, __) => null,
  );
});

/// Latest BPM value
final latestBpmProvider = Provider.family<int, String>((ref, userId) {
  final ecg = ref.watch(latestEcgProvider(userId));
  if (ecg == null) return 0;
  return (ecg['bpm'] as num?)?.toInt() ?? 0;
});

/// BPM status category
final bpmStatusProvider =
    Provider.family<BpmStatus, String>((ref, userId) {
  final bpm = ref.watch(latestBpmProvider(userId));
  if (bpm == 0) return BpmStatus.offline;
  if (bpm < 50) return BpmStatus.critical;
  if (bpm < 60) return BpmStatus.warning;
  if (bpm > 130) return BpmStatus.critical;
  if (bpm > 100) return BpmStatus.warning;
  return BpmStatus.normal;
});

/// Pi connection status (last data < 30s ago)
final isPiConnectedProvider =
    Provider.family<bool, String>((ref, userId) {
  final ecg = ref.watch(latestEcgProvider(userId));
  if (ecg == null) return false;
  final ts = (ecg['timestamp'] as int?) ?? 0;
  final diff = DateTime.now().millisecondsSinceEpoch - ts;
  return diff < kPiOfflineThresholdMs;
});

/// Stress level (0-100)
final stressLevelProvider =
    Provider.family<double, String>((ref, userId) {
  final ecg = ref.watch(latestEcgProvider(userId));
  return ((ecg?['stressLevel'] as num?) ?? 0).toDouble();
});

/// HRV value
final hrvProvider = Provider.family<double, String>((ref, userId) {
  final ecg = ref.watch(latestEcgProvider(userId));
  return ((ecg?['hrv'] as num?) ?? 0).toDouble();
});

enum BpmStatus { normal, warning, critical, offline }
