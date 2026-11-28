import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../providers/alerts_provider.dart';
import 'package:timeago/timeago.dart' as timeago;

class AlertHistoryScreen extends ConsumerWidget {
  final String userId;
  const AlertHistoryScreen({super.key, required this.userId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final alertsAsync = ref.watch(allUserAlertsProvider(userId));

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(title: const Text('Alert History')),
      body: alertsAsync.when(
        loading: () => const Center(
          child: CircularProgressIndicator(
            valueColor: AlwaysStoppedAnimation(AppColors.accentBeige),
          ),
        ),
        error: (e, _) => Center(
          child: Text('Error: $e',
              style: AppFonts.body(color: AppColors.alertRed)),
        ),
        data: (alerts) {
          if (alerts.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.check_circle_outline,
                      size: 48, color: AppColors.okGreen),
                  const SizedBox(height: 12),
                  Text('No alerts recorded',
                      style:
                          AppFonts.body(color: AppColors.textMuted)),
                ],
              ),
            );
          }

          return ListView.builder(
            padding: const EdgeInsets.all(kPad),
            itemCount: alerts.length,
            itemBuilder: (_, i) {
              final alert = alerts[i];
              final alertType =
                  alert['alertType'] as String? ?? 'Unknown';
              final status =
                  alert['status'] as String? ?? 'unknown';
              final ts = alert['createdAt'] as int?;
              final color = AppColors.alertTypeColor(alertType);

              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppColors.bgCard,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: status == 'resolved'
                        ? AppColors.oliveMid.withValues(alpha: 0.3)
                        : color.withValues(alpha: 0.4),
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: color.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Icon(
                        _alertIcon(alertType),
                        color: color,
                        size: 20,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment:
                            CrossAxisAlignment.start,
                        children: [
                          Text(alertType.toUpperCase(),
                              style: AppFonts.body(
                                size: 13,
                                weight: FontWeight.w600,
                                color: color,
                              )),
                          if (ts != null)
                            Text(
                              timeago.format(DateTime
                                  .fromMillisecondsSinceEpoch(
                                      ts)),
                              style: AppFonts.bodyMuted(),
                            ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: status == 'resolved'
                            ? AppColors.okGreen.withValues(alpha: 0.15)
                            : AppColors.alertRed.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(50),
                      ),
                      child: Text(
                        status.toUpperCase(),
                        style: AppFonts.label(
                          color: status == 'resolved'
                              ? AppColors.okGreen
                              : AppColors.alertRed,
                        ),
                      ),
                    ),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }

  IconData _alertIcon(String type) {
    switch (type.toLowerCase()) {
      case 'cardiac':
        return Icons.favorite_rounded;
      case 'seizure':
        return Icons.flash_on_rounded;
      case 'panic':
        return Icons.warning_amber_rounded;
      case 'parkinson_tremor':
        return Icons.vibration_rounded;
      case 'ptsd':
        return Icons.psychology_rounded;
      default:
        return Icons.notification_important_rounded;
    }
  }
}
