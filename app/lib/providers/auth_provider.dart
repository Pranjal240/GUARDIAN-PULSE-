import 'package:flutter_riverpod/flutter_riverpod.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Auth Providers
/// ══════════════════════════════════════════════════

/// Current user ID
final currentUserIdProvider = StateProvider<String?>((ref) => null);

/// Current user role
final currentRoleProvider = StateProvider<String?>((ref) => null);
