import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/app_colors.dart';
import '../core/app_fonts.dart';
import 'live_dot.dart';
import 'ecg_chart.dart';

/// Mini patient card for admin dashboard grid
class PatientMiniCard extends StatelessWidget {
  final Map<String, dynamic> patient;
  final int bpm;
  final List<double> ecgData;
  final VoidCallback? onTap;

  const PatientMiniCard({
    super.key,
    required this.patient,
    this.bpm = 0,
    this.ecgData = const [],
    this.onTap,
  });

  String get _name => patient['name'] as String? ?? 'Patient';
  String get _initials {
    final parts = _name.split(' ');
    if (parts.length >= 2) {
      return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
    }
    return _name.isNotEmpty ? _name[0].toUpperCase() : '?';
  }

  String get _status {
    if (bpm == 0) return 'Offline';
    if (bpm < 50 || bpm > 130) return 'Critical';
    if (bpm < 60 || bpm > 100) return 'Warning';
    return 'Normal';
  }

  Color get _statusColor {
    switch (_status) {
      case 'Critical':
        return AppColors.alertRed;
      case 'Warning':
        return AppColors.warnAmber;
      case 'Offline':
        return AppColors.textMuted;
      default:
        return AppColors.okGreen;
    }
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: AppColors.cardBox,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  radius: 18,
                  backgroundColor: AppColors.oliveHigh,
                  child: Text(
                    _initials,
                    style: AppFonts.label(color: AppColors.accentBeige),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _name,
                        style: AppFonts.body(
                            size: 13, weight: FontWeight.w600),
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 2),
                      Row(
                        children: [
                          LiveDot(
                            color: _statusColor,
                            size: 6,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            _status,
                            style: AppFonts.label(color: _statusColor),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            // Mini ECG chart
            if (ecgData.isNotEmpty)
              EcgChart(
                data: ecgData.length > 20
                    ? ecgData.sublist(ecgData.length - 20)
                    : ecgData,
                height: 50,
                lineColor: _statusColor,
              )
            else
              SizedBox(
                height: 50,
                child: Center(
                  child: Text('No data',
                      style: AppFonts.bodyMuted()),
                ),
              ),
            const SizedBox(height: 6),
            // BPM
            Text(
              bpm > 0 ? '$bpm BPM' : '-- BPM',
              style: GoogleFonts.jetBrainsMono(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: _statusColor,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
