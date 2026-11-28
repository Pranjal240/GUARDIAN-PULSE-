import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — User Profile Provider
/// ══════════════════════════════════════════════════

/// Live user profile stream
final userProfileProvider =
    StreamProvider.family<Map<String, dynamic>?, String>(
  (ref, userId) => DatabaseService.instance.watchProfile(userId),
);

/// User's monitoring mode
final userModeProvider =
    Provider.family<String, String>((ref, userId) {
  final profile = ref.watch(userProfileProvider(userId));
  return profile.when(
    data: (data) => data?['mode'] as String? ?? 'normal',
    loading: () => 'normal',
    error: (_, __) => 'normal',
  );
});

/// User's display name
final userNameProvider =
    Provider.family<String, String>((ref, userId) {
  final profile = ref.watch(userProfileProvider(userId));
  return profile.when(
    data: (data) => data?['name'] as String? ?? 'Patient',
    loading: () => 'Loading...',
    error: (_, __) => 'Unknown',
  );
});
