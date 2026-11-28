import 'dart:async';
import 'package:flutter/material.dart';
import 'package:firebase_database/firebase_database.dart';
import '../core/app_colors.dart';
import '../core/app_constants.dart';
import '../services/auth_service.dart';
import 'auth_screen.dart';
import 'admin/admin_shell.dart';
import 'patient/patient_shell.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Pending Admin Screen
/// Mirrors website /pending-admin page exactly
/// ══════════════════════════════════════════════════
class PendingAdminScreen extends StatefulWidget {
  const PendingAdminScreen({super.key});

  @override
  State<PendingAdminScreen> createState() => _PendingAdminScreenState();
}

class _PendingAdminScreenState extends State<PendingAdminScreen> {
  StreamSubscription? _subscription;
  String _status = 'pending';
  int _requestedAt = 0;
  String _elapsed = '';
  Timer? _elapsedTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _listenForApproval();
    });
  }

  void _listenForApproval() {
    final uid = AuthService.instance.getUserId(context);
    if (uid == null) return;

    // Actually use admin_requests path
    final ref = FirebaseDatabase.instance.ref('admin_requests/$uid');
    _subscription = ref.onValue.listen((event) {
      if (!event.snapshot.exists) return;
      final data = event.snapshot.value as Map?;
      if (data == null) return;

      final status = data['status'] as String? ?? 'pending';
      final requestedAt = data['requestedAt'] as int? ?? 0;

      if (mounted) {
        setState(() {
          _status = status;
          _requestedAt = requestedAt;
        });
      }

      if (status == 'approved') {
        // Redirect to admin dashboard after short delay
        Future.delayed(const Duration(seconds: 2), () {
          if (mounted) {
            Navigator.of(context).pushAndRemoveUntil(
              MaterialPageRoute(
                builder: (_) => AdminShell(userId: uid),
              ),
              (r) => false,
            );
          }
        });
      }
    });

    // Elapsed time timer
    _elapsedTimer = Timer.periodic(const Duration(seconds: 10), (_) {
      _updateElapsed();
    });
    _updateElapsed();
  }

  void _updateElapsed() {
    if (_requestedAt == 0) {
      setState(() => _elapsed = 'Just now');
      return;
    }
    final diff = DateTime.now().millisecondsSinceEpoch - _requestedAt;
    final mins = diff ~/ 60000;
    final hrs = mins ~/ 60;
    if (hrs > 0) {
      setState(() => _elapsed = '${hrs}h ${mins % 60}m ago');
    } else {
      setState(() => _elapsed = mins == 0 ? 'Just now' : '${mins}m ago');
    }
  }

  @override
  void dispose() {
    _subscription?.cancel();
    _elapsedTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                // ─── Logo ───────────────────
                Image.asset(kLogoPath, width: 80, height: 80),
                const SizedBox(height: 16),
                const Text(
                  'Guardian Pulse',
                  style: TextStyle(
                    fontFamily: 'Poppins',
                    fontWeight: FontWeight.bold,
                    fontSize: 28,
                    color: AppColors.accentBeige,
                  ),
                ),
                const Text(
                  'Medical Monitoring Platform',
                  style: TextStyle(color: AppColors.textSecond, fontSize: 14),
                ),
                const SizedBox(height: 40),

                // ─── Status Card ──────────────
                if (_status == 'pending') _buildPendingCard(),
                if (_status == 'approved') _buildApprovedCard(),
                if (_status == 'rejected') _buildRejectedCard(),

                const SizedBox(height: 32),

                // ─── Action Buttons ────────────
                _buildActionButtons(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPendingCard() {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.accentBeige.withValues(alpha: 0.12)),
      ),
      child: Column(
        children: [
          // Spinning loader
          SizedBox(
            width: 80,
            height: 80,
            child: Stack(
              alignment: Alignment.center,
              children: [
                Container(
                  width: 80,
                  height: 80,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: AppColors.infoBlue.withValues(alpha: 0.15),
                      width: 4,
                    ),
                  ),
                ),
                const SizedBox(
                  width: 80,
                  height: 80,
                  child: CircularProgressIndicator(
                    color: AppColors.infoBlue,
                    strokeWidth: 4,
                  ),
                ),
                const Icon(Icons.access_time_rounded,
                    color: AppColors.infoBlue, size: 28),
              ],
            ),
          ),
          const SizedBox(height: 24),
          const Text(
            'Admin Access Pending',
            style: TextStyle(
              fontFamily: 'Poppins',
              fontWeight: FontWeight.w600,
              fontSize: 22,
              color: AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Your request to access the admin dashboard has been submitted. An existing admin will review and approve your request.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: AppColors.textSecond,
              fontSize: 13,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 20),

          // Request details
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.black.withValues(alpha: 0.2),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              children: [
                _detailRow('Status', 'Pending Approval',
                    dotColor: AppColors.infoBlue),
                const SizedBox(height: 12),
                _detailRow('Requested', _elapsed),
                const SizedBox(height: 12),
                _detailRow(
                  'Email',
                  AuthService.instance.getUserEmail(context) ?? '',
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // Waiting animation
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Text(
                'Waiting for approval',
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
              const SizedBox(width: 8),
              ...List.generate(3, (i) => _bouncingDot(i)),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildApprovedCard() {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.accentBeige.withValues(alpha: 0.12)),
      ),
      child: Column(
        children: [
          Container(
            width: 80,
            height: 80,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: AppColors.okGreen.withValues(alpha: 0.2),
            ),
            child: const Icon(
              Icons.verified_user_rounded,
              color: AppColors.okGreen,
              size: 40,
            ),
          ),
          const SizedBox(height: 20),
          const Text(
            'Access Approved! 🎉',
            style: TextStyle(
              fontFamily: 'Poppins',
              fontWeight: FontWeight.w600,
              fontSize: 22,
              color: AppColors.okGreen,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Redirecting to admin dashboard...',
            style: TextStyle(color: AppColors.textSecond),
          ),
          const SizedBox(height: 16),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: const LinearProgressIndicator(
              color: AppColors.okGreen,
              backgroundColor: AppColors.bgNav,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRejectedCard() {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.accentBeige.withValues(alpha: 0.12)),
      ),
      child: Column(
        children: [
          Container(
            width: 80,
            height: 80,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: AppColors.alertRed.withValues(alpha: 0.1),
            ),
            child: const Text('🚫', style: TextStyle(fontSize: 40)),
          ),
          const SizedBox(height: 20),
          const Text(
            'Request Declined',
            style: TextStyle(
              fontFamily: 'Poppins',
              fontWeight: FontWeight.w600,
              fontSize: 22,
              color: AppColors.alertRed,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Your admin access request was not approved. You can continue using the platform as a patient.',
            textAlign: TextAlign.center,
            style: TextStyle(color: AppColors.textSecond, fontSize: 13),
          ),
        ],
      ),
    );
  }

  Widget _detailRow(String label, String value, {Color? dotColor}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: const TextStyle(color: AppColors.textMuted, fontSize: 13)),
        if (dotColor != null)
          Row(
            children: [
              Container(
                width: 6,
                height: 6,
                decoration: BoxDecoration(
                  color: dotColor,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 6),
              Text(value, style: const TextStyle(
                color: AppColors.accentBeige,
                fontSize: 12,
                fontWeight: FontWeight.w600,
              )),
            ],
          )
        else
          Flexible(
            child: Text(
              value,
              style: const TextStyle(color: AppColors.textPrimary, fontSize: 12),
              overflow: TextOverflow.ellipsis,
            ),
          ),
      ],
    );
  }

  Widget _bouncingDot(int index) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: 600 + index * 200),
      builder: (_, value, child) => child!,
      child: Container(
        width: 5,
        height: 5,
        margin: const EdgeInsets.only(left: 3),
        decoration: const BoxDecoration(
          color: AppColors.infoBlue,
          shape: BoxShape.circle,
        ),
      ),
    );
  }

  Widget _buildActionButtons() {
    return Column(
      children: [
        // Continue as Patient
        SizedBox(
          width: double.infinity,
          child: OutlinedButton.icon(
            onPressed: () {
              final uid = AuthService.instance.getUserId(context);
              if (uid == null) return;
              Navigator.of(context).pushAndRemoveUntil(
                MaterialPageRoute(
                  builder: (_) => PatientShell(userId: uid),
                ),
                (r) => false,
              );
            },
            icon: const Icon(Icons.medical_services_outlined,
                color: AppColors.accentBeige),
            label: const Text(
              'Continue as Patient',
              style: TextStyle(
                color: AppColors.textPrimary,
                fontWeight: FontWeight.w500,
              ),
            ),
            style: OutlinedButton.styleFrom(
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              side: BorderSide(color: AppColors.accentBeige.withValues(alpha: 0.15)),
              backgroundColor: AppColors.bgCard,
            ),
          ),
        ),
        const SizedBox(height: 12),
        // Sign Out
        TextButton.icon(
          onPressed: () async {
            await AuthService.instance.signOut(context);
            if (mounted) {
              Navigator.of(context).pushAndRemoveUntil(
                MaterialPageRoute(builder: (_) => const AuthScreen()),
                (r) => false,
              );
            }
          },
          icon: const Icon(Icons.logout_rounded, color: AppColors.textMuted, size: 18),
          label: const Text(
            'Sign Out',
            style: TextStyle(color: AppColors.textMuted),
          ),
        ),
      ],
    );
  }
}
