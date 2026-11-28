import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../providers/ecg_provider.dart';
import '../../providers/motion_provider.dart';
import '../../providers/user_profile_provider.dart';
import '../../services/database_service.dart';
import '../../widgets/bpm_display.dart';
import '../../widgets/ecg_chart.dart';
import '../../widgets/stress_gauge.dart';
import '../../widgets/status_badge.dart';
import '../../widgets/live_dot.dart';

class AdminPatientDetailScreen extends ConsumerWidget {
  final String patientId;
  final Map<String, dynamic> patientData;

  const AdminPatientDetailScreen({
    super.key,
    required this.patientId,
    required this.patientData,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final name = ref.watch(userNameProvider(patientId));
    final mode = ref.watch(userModeProvider(patientId));
    final bpm = ref.watch(latestBpmProvider(patientId));
    final stress = ref.watch(stressLevelProvider(patientId));
    final hrv = ref.watch(hrvProvider(patientId));
    final piConnected = ref.watch(isPiConnectedProvider(patientId));
    final bpmStatus = ref.watch(bpmStatusProvider(patientId));
    final tremor = ref.watch(tremorDetectedProvider(patientId));
    final tremorFreq = ref.watch(tremorFrequencyProvider(patientId));

    final ecgReadings = ref.watch(ecgReadingsProvider(patientId));
    final bpmHistory = ecgReadings.when(
      data: (list) =>
          list.map((e) => ((e['bpm'] as num?) ?? 0).toDouble()).toList(),
      loading: () => <double>[],
      error: (_, __) => <double>[],
    );

    // SOS camera feed
    final sosStream =
        DatabaseService.instance.watchSosFrame(patientId);

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(
        title: Text(name),
        actions: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              LiveDot(
                color: piConnected
                    ? AppColors.okGreen
                    : AppColors.alertRed,
              ),
              const SizedBox(width: 6),
              Text(
                piConnected ? 'LIVE' : 'OFFLINE',
                style: AppFonts.label(
                  color: piConnected
                      ? AppColors.okGreen
                      : AppColors.alertRed,
                ),
              ),
              const SizedBox(width: 16),
            ],
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(kPad),
        children: [
          // ── Patient Info Card ──────────────────────
          Container(
            padding: const EdgeInsets.all(16),
            decoration: AppColors.cardBox,
            child: Row(
              children: [
                CircleAvatar(
                  radius: 28,
                  backgroundColor: AppColors.oliveHigh,
                  child: Text(
                    name.isNotEmpty ? name[0].toUpperCase() : '?',
                    style: AppFonts.heading(size: 22),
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
                      Text(
                        patientData['email'] as String? ?? '',
                        style: AppFonts.bodySmall(),
                      ),
                    ],
                  ),
                ),
                ModeChip(mode: mode),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // ── BPM Hero ──────────────────────────────
          Container(
            padding: const EdgeInsets.all(20),
            decoration: bpmStatus == BpmStatus.critical
                ? AppColors.cardBoxCritical
                : AppColors.cardBox,
            child: Column(
              children: [
                BpmDisplay(value: bpm, fontSize: 48),
                const SizedBox(height: 4),
                StatusBadge(label: bpmStatus.name.toUpperCase()),
                const SizedBox(height: 16),
                EcgChart(
                  data: bpmHistory,
                  height: 100,
                  showGrid: true,
                  interactive: true,
                  lineColor: bpmStatus == BpmStatus.critical
                      ? AppColors.alertRed
                      : AppColors.accentBeige,
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // ── Stress + HRV + Tremor Row ─────────────
          Row(
            children: [
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: AppColors.cardBox,
                  child: Column(
                    children: [
                      Text('Stress', style: AppFonts.label()),
                      const SizedBox(height: 4),
                      StressGauge(value: stress, size: 80),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: AppColors.cardBox,
                  child: Column(
                    children: [
                      Text('HRV', style: AppFonts.label()),
                      const SizedBox(height: 8),
                      Text(hrv.toStringAsFixed(0),
                          style: AppFonts.mono(size: 24)),
                      Text('ms', style: AppFonts.bodyMuted()),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: AppColors.cardBox,
                  child: Column(
                    children: [
                      Text('Tremor', style: AppFonts.label()),
                      const SizedBox(height: 8),
                      Icon(
                        tremor
                            ? Icons.vibration_rounded
                            : Icons.check_circle,
                        color: tremor
                            ? AppColors.warnAmber
                            : AppColors.okGreen,
                        size: 28,
                      ),
                      Text(
                        tremor ? '${tremorFreq.toStringAsFixed(1)} Hz' : 'None',
                        style: AppFonts.bodySmall(
                          color: tremor
                              ? AppColors.warnAmber
                              : AppColors.okGreen,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),

          const SizedBox(height: 16),

          // ── SOS Camera Feed ───────────────────────
          StreamBuilder<Map<String, dynamic>?>(
            stream: sosStream,
            builder: (context, snapshot) {
              if (!snapshot.hasData || snapshot.data == null) {
                return const SizedBox();
              }
              final frameData =
                  snapshot.data!['data'] as String?;
              if (frameData == null) return const SizedBox();

              return Container(
                padding: const EdgeInsets.all(16),
                decoration: AppColors.cardBoxCritical,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const LiveDot(color: AppColors.alertRed),
                        const SizedBox(width: 8),
                        Text('SOS Camera Feed',
                            style: AppFonts.sectionTitle()),
                      ],
                    ),
                    const SizedBox(height: 12),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: Image.memory(
                        base64Decode(frameData),
                        width: double.infinity,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Container(
                          height: 200,
                          color: AppColors.bgInput,
                          child: Center(
                            child: Text('Frame decode error',
                                style:
                                    AppFonts.body(color: AppColors.alertRed)),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),

          const SizedBox(height: 16),

          // ── Admin Controls ────────────────────────
          Container(
            padding: const EdgeInsets.all(16),
            decoration: AppColors.cardBox,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Admin Controls',
                    style: AppFonts.sectionTitle()),
                const SizedBox(height: 12),

                // Mode selector
                Text('Change Mode', style: AppFonts.label()),
                const SizedBox(height: 8),
                Row(
                  children: [kModeNormal, kModeSleep, kModeParkinson]
                      .map((m) => Expanded(
                            child: Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 4),
                              child: OutlinedButton(
                                onPressed: () async {
                                  await DatabaseService.instance
                                      .updateMode(patientId, m);
                                },
                                style: OutlinedButton.styleFrom(
                                  backgroundColor: mode == m
                                      ? AppColors.accentBeige.withValues(alpha: 0.15)
                                      : null,
                                  side: BorderSide(
                                    color: mode == m
                                        ? AppColors.accentBeige
                                        : AppColors.oliveMid,
                                  ),
                                ),
                                child: Text(
                                  m.toUpperCase(),
                                  style: const TextStyle(fontSize: 11),
                                ),
                              ),
                            ),
                          ))
                      .toList(),
                ),

                const SizedBox(height: 16),

                // Emergency contacts
                Text('Emergency Contacts', style: AppFonts.label()),
                const SizedBox(height: 8),
                Text(
                  'Contact 1: ${patientData['emergencyContact1Name'] ?? '--'}',
                  style: AppFonts.body(
                      size: 13, color: AppColors.textSecond),
                ),
                Text(
                  'Phone: ${patientData['emergencyContact1Phone'] ?? '--'}',
                  style: AppFonts.bodySmall(),
                ),
                if (patientData['emergencyContact2Name'] != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Contact 2: ${patientData['emergencyContact2Name']}',
                    style: AppFonts.body(
                        size: 13, color: AppColors.textSecond),
                  ),
                  Text(
                    'Phone: ${patientData['emergencyContact2Phone'] ?? '--'}',
                    style: AppFonts.bodySmall(),
                  ),
                ],
              ],
            ),
          ),

          const SizedBox(height: 40),
        ],
      ),
    );
  }
}

// re-export for patient_home usage
class ModeChip extends StatelessWidget {
  final String mode;
  const ModeChip({super.key, required this.mode});

  IconData get _icon {
    switch (mode.toLowerCase()) {
      case 'sleep':
        return Icons.bedtime_rounded;
      case 'parkinson':
        return Icons.psychology_rounded;
      default:
        return Icons.favorite_rounded;
    }
  }

  Color get _color {
    switch (mode.toLowerCase()) {
      case 'sleep':
        return AppColors.infoBlue;
      case 'parkinson':
        return AppColors.infoPurple;
      default:
        return AppColors.okGreen;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: _color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(50),
        border: Border.all(color: _color.withValues(alpha: 0.4)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(_icon, size: 14, color: _color),
          const SizedBox(width: 4),
          Text(
            mode.toUpperCase(),
            style: AppFonts.label(color: _color),
          ),
        ],
      ),
    );
  }
}
