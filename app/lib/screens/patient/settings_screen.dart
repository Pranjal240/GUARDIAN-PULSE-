// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../services/auth_service.dart';
import '../../services/database_service.dart';
import '../../providers/user_profile_provider.dart';
import '../../widgets/gradient_button.dart';
import '../auth_screen.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  final String userId;
  const SettingsScreen({super.key, required this.userId});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  @override
  Widget build(BuildContext context) {
    final profileAsync = ref.watch(userProfileProvider(widget.userId));

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(
        title: const Text('Settings'),
        automaticallyImplyLeading: false,
      ),
      body: profileAsync.when(
        loading: () => const Center(
          child: CircularProgressIndicator(
            valueColor: AlwaysStoppedAnimation(AppColors.accentBeige),
          ),
        ),
        error: (e, _) => Center(
          child:
              Text('Error loading settings', style: AppFonts.body()),
        ),
        data: (profile) {
          final name = profile?['name'] as String? ?? 'Patient';
          final email = profile?['email'] as String? ?? '';
          final mode = profile?['mode'] as String? ?? kModeNormal;

          return ListView(
            padding: const EdgeInsets.all(kPad),
            children: [
              // ── Profile Card ──────────────────────
              Container(
                padding: const EdgeInsets.all(20),
                decoration: AppColors.cardBox,
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 32,
                      backgroundColor: AppColors.oliveHigh,
                      child: Text(
                        name.isNotEmpty ? name[0].toUpperCase() : '?',
                        style: AppFonts.heading(size: 24),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(name,
                              style: AppFonts.heading(size: 18)),
                          const SizedBox(height: 4),
                          Text(email,
                              style: AppFonts.bodySmall()),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 20),

              // ── Monitoring Mode ───────────────────
              Container(
                padding: const EdgeInsets.all(16),
                decoration: AppColors.cardBox,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Monitoring Mode',
                        style: AppFonts.sectionTitle()),
                    const SizedBox(height: 12),
                    ...['normal', 'sleep', 'parkinson'].map((m) {
                      return RadioListTile<String>(
                        value: m,
                        groupValue: mode,
                        onChanged: (v) async {
                          if (v != null) {
                            await DatabaseService.instance
                                .updateMode(widget.userId, v);
                          }
                        },
                        title: Text(
                          m.toUpperCase(),
                          style: AppFonts.body(
                            weight: mode == m
                                ? FontWeight.w600
                                : FontWeight.normal,
                          ),
                        ),
                        subtitle: Text(
                          _modeDescription(m),
                          style: AppFonts.bodySmall(),
                        ),
                        activeColor: AppColors.accentBeige,
                        contentPadding: EdgeInsets.zero,
                        secondary: Icon(
                          _modeIcon(m),
                          color: _modeColor(m),
                        ),
                      );
                    }),
                  ],
                ),
              ),

              const SizedBox(height: 20),

              // ── Emergency Contact Info ────────────
              Container(
                padding: const EdgeInsets.all(16),
                decoration: AppColors.cardBox,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Emergency Contacts',
                        style: AppFonts.sectionTitle()),
                    const SizedBox(height: 12),
                    _ContactRow(
                      label: 'Contact 1',
                      name: profile?['emergencyContact1Name']
                              as String? ??
                          '--',
                      phone: profile?['emergencyContact1Phone']
                              as String? ??
                          '--',
                    ),
                    if (profile?['emergencyContact2Name'] != null)
                      _ContactRow(
                        label: 'Contact 2',
                        name: profile?['emergencyContact2Name']
                                as String? ??
                            '--',
                        phone: profile?['emergencyContact2Phone']
                                as String? ??
                            '--',
                      ),
                  ],
                ),
              ),

              const SizedBox(height: 20),

              // ── About ─────────────────────────────
              Container(
                padding: const EdgeInsets.all(16),
                decoration: AppColors.cardBox,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('About', style: AppFonts.sectionTitle()),
                    const SizedBox(height: 8),
                    Text(
                      'Guardian Pulse v1.0.0',
                      style: AppFonts.body(
                          color: AppColors.textSecond),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Real-time medical monitoring system',
                      style: AppFonts.bodySmall(),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 20),

              // Logout button
              GradientButton(
                label: 'Sign Out',
                icon: Icons.logout_rounded,
                onTap: () async {
                  await AuthService.instance.signOut(context);
                  if (context.mounted) {
                    Navigator.of(context).pushAndRemoveUntil(
                      MaterialPageRoute(
                          builder: (_) => const AuthScreen()),
                      (route) => false,
                    );
                  }
                },
              ),

              const SizedBox(height: 40),
            ],
          );
        },
      ),
    );
  }

  String _modeDescription(String mode) {
    switch (mode) {
      case 'sleep':
        return 'Optimized for sleep monitoring';
      case 'parkinson':
        return 'Enhanced tremor & motion detection';
      default:
        return 'Standard cardiac monitoring';
    }
  }

  IconData _modeIcon(String mode) {
    switch (mode) {
      case 'sleep':
        return Icons.bedtime_rounded;
      case 'parkinson':
        return Icons.psychology_rounded;
      default:
        return Icons.favorite_rounded;
    }
  }

  Color _modeColor(String mode) {
    switch (mode) {
      case 'sleep':
        return AppColors.infoBlue;
      case 'parkinson':
        return AppColors.infoPurple;
      default:
        return AppColors.okGreen;
    }
  }
}

class _ContactRow extends StatelessWidget {
  final String label;
  final String name;
  final String phone;
  const _ContactRow({
    required this.label,
    required this.name,
    required this.phone,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          const Icon(Icons.person_outline,
              size: 18, color: AppColors.textMuted),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('$label: $name',
                    style: AppFonts.body(size: 13)),
                Text(phone, style: AppFonts.bodySmall()),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
