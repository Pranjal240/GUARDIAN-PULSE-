import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../providers/ecg_provider.dart';
import '../../widgets/bpm_display.dart';
import '../../widgets/ecg_chart.dart';
import '../../widgets/stress_gauge.dart';
import '../../widgets/status_badge.dart';

class EcgDetailScreen extends ConsumerWidget {
  final String userId;
  const EcgDetailScreen({super.key, required this.userId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bpm = ref.watch(latestBpmProvider(userId));
    final stress = ref.watch(stressLevelProvider(userId));
    final hrv = ref.watch(hrvProvider(userId));
    final bpmStatus = ref.watch(bpmStatusProvider(userId));
    final piConnected = ref.watch(isPiConnectedProvider(userId));

    final ecgReadings = ref.watch(ecgReadingsProvider(userId));
    final bpmHistory = ecgReadings.when(
      data: (list) =>
          list.map((e) => ((e['bpm'] as num?) ?? 0).toDouble()).toList(),
      loading: () => <double>[],
      error: (_, __) => <double>[],
    );

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(
        title: const Text('ECG Monitor'),
        automaticallyImplyLeading: false,
        actions: [
          if (piConnected)
            const Padding(
              padding: EdgeInsets.only(right: 16),
              child: StatusBadge(label: 'Live'),
            )
          else
            const Padding(
              padding: EdgeInsets.only(right: 16),
              child: StatusBadge(label: 'Offline'),
            ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(kPad),
        children: [
          // ── Large BPM Display ─────────────────────
          Container(
            padding: const EdgeInsets.all(24),
            decoration: bpmStatus == BpmStatus.critical
                ? AppColors.cardBoxCritical
                : AppColors.cardBox,
            child: Column(
              children: [
                BpmDisplay(value: bpm, fontSize: 56),
                const SizedBox(height: 8),
                StatusBadge(label: bpmStatus.name.toUpperCase()),
              ],
            ),
          ),

          const SizedBox(height: 20),

          // ── Full ECG Chart ────────────────────────
          Container(
            padding: const EdgeInsets.all(16),
            decoration: AppColors.cardBox,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('ECG Waveform', style: AppFonts.sectionTitle()),
                const SizedBox(height: 12),
                EcgChart(
                  data: bpmHistory,
                  height: 200,
                  showGrid: true,
                  interactive: true,
                  lineColor: bpmStatus == BpmStatus.critical
                      ? AppColors.alertRed
                      : AppColors.accentBeige,
                ),
              ],
            ),
          ),

          const SizedBox(height: 20),

          // ── Stress + HRV Row ──────────────────────
          Row(
            children: [
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: AppColors.cardBox,
                  child: Column(
                    children: [
                      Text('Stress Level', style: AppFonts.label()),
                      const SizedBox(height: 8),
                      StressGauge(value: stress, size: 100),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: AppColors.cardBox,
                  child: Column(
                    children: [
                      Text('HRV', style: AppFonts.label()),
                      const SizedBox(height: 8),
                      Text(
                        hrv.toStringAsFixed(0),
                        style: AppFonts.mono(size: 32),
                      ),
                      Text('ms', style: AppFonts.bodyMuted()),
                      const SizedBox(height: 4),
                      Text(
                        hrv > 50
                            ? '✓ Good variability'
                            : '⚠ Low variability',
                        style: AppFonts.bodySmall(
                          color: hrv > 50
                              ? AppColors.okGreen
                              : AppColors.warnAmber,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),

          const SizedBox(height: 20),

          // ── Stats Summary ─────────────────────────
          Container(
            padding: const EdgeInsets.all(16),
            decoration: AppColors.cardBox,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Session Statistics', style: AppFonts.sectionTitle()),
                const SizedBox(height: 12),
                _StatRow('Average BPM',
                    bpmHistory.isNotEmpty
                        ? (bpmHistory.reduce((a, b) => a + b) / bpmHistory.length).toStringAsFixed(0)
                        : '--'),
                _StatRow('Min BPM',
                    bpmHistory.isNotEmpty
                        ? bpmHistory.reduce((a, b) => a < b ? a : b).toStringAsFixed(0)
                        : '--'),
                _StatRow('Max BPM',
                    bpmHistory.isNotEmpty
                        ? bpmHistory.reduce((a, b) => a > b ? a : b).toStringAsFixed(0)
                        : '--'),
                _StatRow('Data Points', '${bpmHistory.length}'),
              ],
            ),
          ),

          const SizedBox(height: 40),
        ],
      ),
    );
  }
}

class _StatRow extends StatelessWidget {
  final String label;
  final String value;
  const _StatRow(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: AppFonts.body(color: AppColors.textSecond)),
          Text(value,
              style:
                  AppFonts.mono(size: 16, color: AppColors.textPrimary)),
        ],
      ),
    );
  }
}
