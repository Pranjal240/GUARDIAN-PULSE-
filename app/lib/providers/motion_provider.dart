import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Motion Providers
/// ══════════════════════════════════════════════════

/// Motion data stream
final motionDataProvider =
    StreamProvider.family<List<Map<String, dynamic>>, String>(
  (ref, userId) => DatabaseService.instance.watchMotionData(userId),
);

/// Latest motion reading
final latestMotionProvider =
    Provider.family<Map<String, dynamic>?, String>((ref, userId) {
  final data = ref.watch(motionDataProvider(userId));
  return data.when(
    data: (list) => list.isNotEmpty ? list.last : null,
    loading: () => null,
    error: (_, __) => null,
  );
});

/// Tremor detected flag
final tremorDetectedProvider =
    Provider.family<bool, String>((ref, userId) {
  final motion = ref.watch(latestMotionProvider(userId));
  return motion?['tremorDetected'] == true;
});

/// Tremor frequency in Hz
final tremorFrequencyProvider =
    Provider.family<double, String>((ref, userId) {
  final motion = ref.watch(latestMotionProvider(userId));
  return ((motion?['tremorFrequency'] as num?) ?? 0).toDouble();
});
