import 'package:flutter/material.dart';
import 'package:firebase_database/firebase_database.dart' show ServerValue;
import 'package:clerk_flutter/clerk_flutter.dart';
import '../core/app_constants.dart';
import 'database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Auth Service
/// Wraps Clerk auth + role detection from Firebase RTDB
/// ══════════════════════════════════════════════════
class AuthService {
  AuthService._();
  static final AuthService instance = AuthService._();

  /// Admin email — from production config
  static const String adminEmail = 'pranjalmishra2409@gmail.com';

  /// Selected role for login flow (persists across sign-in)
  /// Mirrors website's localStorage.setItem('guardian_pulse_login_role', role)
  String selectedRole = 'patient';

  /// Get current user ID from Clerk via context
  String? getUserId(BuildContext context) {
    try {
      final authState = ClerkAuth.of(context);
      return authState.user?.id;
    } catch (_) {
      return null;
    }
  }

  /// Get current user email from Clerk via context
  String? getUserEmail(BuildContext context) {
    try {
      final user = ClerkAuth.userOf(context) as dynamic;
      if (user == null) return null;

      // Try identifier
      try {
        final identifier = user.identifier?.toString() ?? '';
        if (identifier.contains('@')) return identifier;
      } catch (_) {}

      // Try primaryEmailAddress (object with emailAddress property)
      try {
        final primary = user.primaryEmailAddress;
        if (primary != null) {
          final addr = primary.emailAddress?.toString();
          if (addr != null && addr.isNotEmpty) return addr;
        }
      } catch (_) {}

      // Try emailAddresses list
      try {
        final emails = user.emailAddresses as List<dynamic>;
        if (emails.isNotEmpty) {
          final addr = emails.first.emailAddress?.toString();
          if (addr != null && addr.isNotEmpty) return addr;
        }
      } catch (_) {}

      // Try raw email property just in case
      try {
        final email = user.email?.toString();
        if (email != null && email.isNotEmpty) return email;
      } catch (_) {}

    } catch (e) {
      debugPrint('Error getting user email: $e');
    }
    return null;
  }

  /// Get current user full name from Clerk via context
  String? getUserName(BuildContext context) {
    try {
      final user = ClerkAuth.userOf(context);
      final first = (user as dynamic)?.firstName as String? ?? '';
      final last = (user as dynamic)?.lastName as String? ?? '';
      final name = '$first $last'.trim();
      return name.isNotEmpty ? name : null;
    } catch (_) {
      return null;
    }
  }

  /// Get current user avatar URL from Clerk via context
  String? getUserAvatarUrl(BuildContext context) {
    try {
      final user = ClerkAuth.userOf(context);
      return (user as dynamic)?.imageUrl as String?;
    } catch (_) {
      return null;
    }
  }

  /// Check if signed in via Clerk
  bool isSignedIn(BuildContext context) {
    try {
      final authState = ClerkAuth.of(context);
      return authState.isSignedIn;
    } catch (_) {
      return false;
    }
  }

  /// Get session token for API calls
  Future<String?> getToken(BuildContext context) async {
    try {
      final authState = ClerkAuth.of(context);
      final sessionToken = await authState.sessionToken();
      return (sessionToken as dynamic)?.jwt as String?;
    } catch (_) {
      return null;
    }
  }

  /// Sign out from Clerk
  Future<void> signOut(BuildContext context) async {
    try {
      final authState = ClerkAuth.of(context);
      await authState.signOut();
    } catch (_) {}
  }

  /// Check if the email is the admin email
  bool isAdminEmail(String email) {
    return email.toLowerCase().trim() == adminEmail.toLowerCase();
  }

  /// Check if current user is admin
  Future<bool> isAdmin(BuildContext context) async {
    final uid = getUserId(context);
    if (uid == null) return false;
    final profile = await DatabaseService.instance.getProfile(uid);
    return profile?['role'] == kRoleAdmin;
  }

  /// Get user role from Firebase
  Future<String?> getRole(BuildContext context) async {
    final uid = getUserId(context);
    if (uid == null) return null;
    final profile = await DatabaseService.instance.getProfile(uid);
    return profile?['role'] as String?;
  }

  /// Determine navigation destination after login
  /// Mirrors website's page.tsx checkRole() logic exactly
  Future<AuthDestination> getDestination(BuildContext context) async {
    final uid = getUserId(context);
    if (uid == null) return AuthDestination.auth;

    final email = getUserEmail(context) ?? '';
    final name = getUserName(context) ?? 'Unknown';
    final avatarUrl = getUserAvatarUrl(context) ?? '';
    final isSuperAdmin = isAdminEmail(email);

    final profile = await DatabaseService.instance.getProfile(uid);

    if (profile != null) {
      // ─── EXISTING USER ───
      String role = profile['role'] as String? ?? 'patient';

      // Security check: Verify admin role is legitimate (mirrors website)
      if (role == 'admin' && !isSuperAdmin) {
        final adminReq =
            await DatabaseService.instance.getAdminRequest(uid);
        if (adminReq == null || adminReq['status'] != 'approved') {
          role = 'pending_admin';
          await DatabaseService.instance.updateProfile(uid, {'role': 'pending_admin'});
        }
      }

      // Security check: Auto-promote super admin to admin role
      if (isSuperAdmin && role != 'admin') {
        role = 'admin';
        await DatabaseService.instance.updateProfile(uid, {'role': 'admin'});
      }

      // Handle returning user who selected admin on login
      if (selectedRole == 'admin' && role == 'patient') {
        if (isSuperAdmin) {
          role = 'admin';
          await DatabaseService.instance.updateProfile(uid, {'role': 'admin'});
        } else {
          final adminReq =
              await DatabaseService.instance.getAdminRequest(uid);
          if (adminReq == null) {
            // No existing request — create one
            role = 'pending_admin';
            await DatabaseService.instance.updateProfile(uid, {'role': 'pending_admin'});
            await DatabaseService.instance.createAdminRequest(uid, {
              'email': email,
              'name': name,
              'avatarUrl': avatarUrl,
              'requestedAt': ServerValue.timestamp,
              'status': 'pending',
            });
          } else if (adminReq['status'] == 'approved') {
            role = 'admin';
            await DatabaseService.instance.updateProfile(uid, {'role': 'admin'});
          } else if (adminReq['status'] == 'rejected') {
            role = 'pending_admin';
            await DatabaseService.instance.updateProfile(uid, {'role': 'pending_admin'});
            await DatabaseService.instance.createAdminRequest(uid, {
              'email': email,
              'name': name,
              'avatarUrl': avatarUrl,
              'requestedAt': ServerValue.timestamp,
              'status': 'pending',
            });
          } else if (adminReq['status'] == 'pending') {
            role = 'pending_admin';
          }
        }
      }

      // Update lastActive + name backfill
      final updates = <String, dynamic>{
        'lastActive': ServerValue.timestamp,
      };
      if ((profile['name'] == null || profile['name'] == '' || profile['name'] == 'Unknown') &&
          name.isNotEmpty && name != 'Unknown') {
        updates['name'] = name;
        updates['email'] = email;
        updates['avatarUrl'] = avatarUrl;
      }
      await DatabaseService.instance.updateProfile(uid, updates);

      // Route based on final role
      selectedRole = 'patient'; // clear after processing
      return _routeForRole(role);
    } else {
      // ─── NEW USER ───
      if (isSuperAdmin) {
        // Super admin auto-approved
        await DatabaseService.instance.createProfile(uid, {
          'name': name != 'Unknown' ? name : 'Admin',
          'firstName': '',
          'lastName': '',
          'email': email,
          'role': kRoleAdmin,
          'avatarUrl': avatarUrl,
          'createdAt': ServerValue.timestamp,
          'lastActive': ServerValue.timestamp,
        });
        selectedRole = 'patient';
        return AuthDestination.adminDashboard;
      } else if (selectedRole == 'admin') {
        // User selected admin role → pending
        await DatabaseService.instance.createProfile(uid, {
          'name': name != 'Unknown' ? name : email.split('@')[0],
          'firstName': '',
          'lastName': '',
          'email': email,
          'role': 'pending_admin',
          'avatarUrl': avatarUrl,
          'createdAt': ServerValue.timestamp,
          'lastActive': ServerValue.timestamp,
        });
        await DatabaseService.instance.createAdminRequest(uid, {
          'email': email,
          'name': name,
          'avatarUrl': avatarUrl,
          'requestedAt': ServerValue.timestamp,
          'status': 'pending',
        });
        selectedRole = 'patient';
        return AuthDestination.pendingAdmin;
      } else {
        // Default: patient — needs profile setup
        selectedRole = 'patient';
        return AuthDestination.profileSetup;
      }
    }
  }

  AuthDestination _routeForRole(String role) {
    switch (role) {
      case 'admin':
        return AuthDestination.adminDashboard;
      case 'pending_admin':
        return AuthDestination.pendingAdmin;
      default:
        return AuthDestination.patientHome;
    }
  }

  /// Ensure user profile exists in Firebase (called during role routing)
  Future<void> ensureUserProfile(BuildContext context) async {
    final uid = getUserId(context);
    if (uid == null) return;

    final email = getUserEmail(context) ?? '';
    final name = getUserName(context);

    try {
      final existing = await DatabaseService.instance.getProfile(uid);
      if (existing != null) {
        // Profile exists — update lastActive
        final updates = <String, dynamic>{
          'lastActive': ServerValue.timestamp,
        };
        if ((existing['name'] == null || existing['name'] == '') && name != null) {
          updates['name'] = name;
        }
        await DatabaseService.instance.updateProfile(uid, updates);
        return;
      }

      // No profile — if admin email, auto-create
      if (isAdminEmail(email)) {
        await DatabaseService.instance.createProfile(uid, {
          'name': name ?? 'Admin',
          'email': email,
          'role': kRoleAdmin,
          'approved': true,
          'mode': kModeNormal,
          'lastActive': ServerValue.timestamp,
        });
      }
    } catch (_) {}
  }
}

enum AuthDestination {
  auth,
  profileSetup,
  awaitingApproval,
  patientHome,
  adminDashboard,
  pendingAdmin,
}
