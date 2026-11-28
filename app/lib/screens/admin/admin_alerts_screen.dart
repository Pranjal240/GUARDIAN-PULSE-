import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../providers/alerts_provider.dart';
import '../../services/api_service.dart';
import 'package:timeago/timeago.dart' as timeago;

class AdminAlertsScreen extends ConsumerWidget {
  const AdminAlertsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final alertsAsync = ref.watch(allActiveAlertsProvider);

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(
        title: const Text('Active Alerts'),
        automaticallyImplyLeading: false,
      ),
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
                      size: 56, color: AppColors.okGreen),
                  const SizedBox(height: 16),
                  Text('No active alerts',
                      style: AppFonts.heading(
                          size: 18, color: AppColors.textSecond)),
                  const SizedBox(height: 4),
                  Text('All patients are safe',
                      style: AppFonts.body(color: AppColors.textMuted)),
                ],
              ),
            );
          }

          return ListView.builder(
            padding: const EdgeInsets.all(kPad),
            itemCount: alerts.length,
            itemBuilder: (_, i) {
              final alert = alerts[i];
              return _AdminAlertCard(alert: alert);
            },
          );
        },
      ),
    );
  }
}

class _AdminAlertCard extends StatelessWidget {
  final Map<String, dynamic> alert;
  const _AdminAlertCard({required this.alert});

  @override
  Widget build(BuildContext context) {
    final alertId = alert['_id'] as String? ?? '';
    final alertType = alert['alertType'] as String? ?? 'Unknown';
    final userId = alert['userId'] as String? ?? '';
    final status = alert['status'] as String? ?? 'pending';
    final ts = alert['createdAt'] as int?;
    final color = AppColors.alertTypeColor(alertType);
    final location = alert['location'] as Map<String, dynamic>?;

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withValues(alpha: 0.5)),
        boxShadow: [
          BoxShadow(color: color.withValues(alpha: 0.15), blurRadius: 12),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(_alertIcon(alertType),
                    color: color, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${alertType.toUpperCase()} ALERT',
                      style: AppFonts.body(
                        size: 14,
                        weight: FontWeight.bold,
                        color: color,
                      ),
                    ),
                    Text(
                      'Patient: $userId',
                      style: AppFonts.bodySmall(),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                    horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(50),
                ),
                child: Text(
                  status.toUpperCase(),
                  style: AppFonts.label(color: color),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          if (ts != null)
            Text(
              'Triggered: ${timeago.format(DateTime.fromMillisecondsSinceEpoch(ts))}',
              style: AppFonts.bodySmall(),
            ),

          if (location != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                'Location: ${location['lat']?.toStringAsFixed(4)}, ${location['lng']?.toStringAsFixed(4)}',
                style: AppFonts.bodySmall(color: AppColors.infoBlue),
              ),
            ),

          const SizedBox(height: 12),

          // Action buttons
          Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  onPressed: () async {
                    try {
                      await ApiService.resolveAlert(alertId);
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text('Alert resolved'),
                            backgroundColor: AppColors.okGreen,
                          ),
                        );
                      }
                    } catch (e) {
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text('Failed: $e'),
                            backgroundColor: AppColors.alertRed,
                          ),
                        );
                      }
                    }
                  },
                  icon: const Icon(Icons.check_circle, size: 18),
                  label: const Text('Resolve'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.okGreen,
                    foregroundColor: Colors.white,
                    minimumSize: const Size(0, 40),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () async {
                    try {
                      await ApiService.escalateAlert(alertId);
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text('Alert escalated'),
                            backgroundColor: AppColors.warnAmber,
                          ),
                        );
                      }
                    } catch (_) {}
                  },
                  icon: const Icon(Icons.arrow_upward, size: 18),
                  label: const Text('Escalate'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.warnAmber,
                    side: const BorderSide(color: AppColors.warnAmber),
                    minimumSize: const Size(0, 40),
                  ),
                ),
              ),
            ],
          ),
        ],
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
