import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Patients Provider (Admin)
/// ══════════════════════════════════════════════════

/// All patients stream (with email deduplication)
final allPatientsProvider =
    StreamProvider<List<Map<String, dynamic>>>(
  (ref) => DatabaseService.instance.watchAllPatients(),
);

/// Patient count
final patientCountProvider = Provider<int>((ref) {
  final patients = ref.watch(allPatientsProvider);
  return patients.when(
    data: (list) => list.length,
    loading: () => 0,
    error: (_, __) => 0,
  );
});

/// Patients filtered by search
final patientSearchProvider = StateProvider<String>((ref) => '');

final filteredPatientsProvider =
    Provider<List<Map<String, dynamic>>>((ref) {
  final patients = ref.watch(allPatientsProvider);
  final search = ref.watch(patientSearchProvider).toLowerCase();

  return patients.when(
    data: (list) {
      if (search.isEmpty) return list;
      return list.where((p) {
        final name = (p['name'] as String? ?? '').toLowerCase();
        final email = (p['email'] as String? ?? '').toLowerCase();
        return name.contains(search) || email.contains(search);
      }).toList();
    },
    loading: () => [],
    error: (_, __) => [],
  );
});
