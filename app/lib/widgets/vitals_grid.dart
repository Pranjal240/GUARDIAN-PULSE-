import 'package:flutter/material.dart';
import '../core/app_colors.dart';
import '../core/app_fonts.dart';

/// 2x2 vitals grid for patient home
class VitalsGrid extends StatelessWidget {
  final int bpm;
  final double stress;
  final bool tremorDetected;
  final double tremorFrequency;
  final String mode;
  final VoidCallback? onBpmTap;
  final VoidCallback? onStressTap;
  final VoidCallback? onTremorTap;
  final VoidCallback? onModeTap;

  const VitalsGrid({
    super.key,
    required this.bpm,
    required this.stress,
    required this.tremorDetected,
    this.tremorFrequency = 0,
    required this.mode,
    this.onBpmTap,
    this.onStressTap,
    this.onTremorTap,
    this.onModeTap,
  });

  Color _bpmColor(int bpm) {
    if (bpm == 0) return AppColors.textMuted;
    if (bpm < 50 || bpm > 130) return AppColors.alertRed;
    if (bpm < 60 || bpm > 100) return AppColors.warnAmber;
    return AppColors.okGreen;
  }

  Color _stressColor(double s) {
    if (s < 30) return AppColors.okGreen;
    if (s < 60) return AppColors.warnAmber;
    return AppColors.alertRed;
  }

  @override
  Widget build(BuildContext context) {
    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 12,
      crossAxisSpacing: 12,
      childAspectRatio: 1.3,
      children: [
        _VitalCard(
          icon: Icons.favorite_rounded,
          iconColor: _bpmColor(bpm),
          title: 'Heart Rate',
          value: bpm > 0 ? '$bpm' : '--',
          unit: 'BPM',
          valueColor: _bpmColor(bpm),
          onTap: onBpmTap,
        ),
        _VitalCard(
          icon: Icons.psychology_rounded,
          iconColor: _stressColor(stress),
          title: 'Stress',
          value: '${stress.toInt()}',
          unit: '/100',
          valueColor: _stressColor(stress),
          onTap: onStressTap,
        ),
        _VitalCard(
          icon: Icons.vibration_rounded,
          iconColor: tremorDetected
              ? AppColors.warnAmber
              : AppColors.okGreen,
          title: 'Tremor',
          value: tremorDetected ? '${tremorFrequency.toStringAsFixed(1)} Hz' : 'None',
          unit: '',
          valueColor: tremorDetected
              ? AppColors.warnAmber
              : AppColors.okGreen,
          onTap: onTremorTap,
        ),
        _VitalCard(
          icon: _modeIcon(mode),
          iconColor: _modeColor(mode),
          title: 'Mode',
          value: mode.toUpperCase(),
          unit: '',
          valueColor: _modeColor(mode),
          onTap: onModeTap,
        ),
      ],
    );
  }

  IconData _modeIcon(String m) {
    switch (m.toLowerCase()) {
      case 'sleep':
        return Icons.bedtime_rounded;
      case 'parkinson':
        return Icons.psychology_rounded;
      default:
        return Icons.favorite_rounded;
    }
  }

  Color _modeColor(String m) {
    switch (m.toLowerCase()) {
      case 'sleep':
        return AppColors.infoBlue;
      case 'parkinson':
        return AppColors.infoPurple;
      default:
        return AppColors.okGreen;
    }
  }
}

class _VitalCard extends StatelessWidget {
  final IconData icon;
  final Color iconColor;
  final String title;
  final String value;
  final String unit;
  final Color valueColor;
  final VoidCallback? onTap;

  const _VitalCard({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.value,
    required this.unit,
    required this.valueColor,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: AppColors.cardBox,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              children: [
                Icon(icon, size: 18, color: iconColor),
                const SizedBox(width: 6),
                Text(title, style: AppFonts.label()),
              ],
            ),
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Text(
                  value,
                  style: AppFonts.mono(size: 22, color: valueColor),
                ),
                if (unit.isNotEmpty)
                  Text(
                    ' $unit',
                    style: AppFonts.bodySmall(color: valueColor.withValues(alpha: 0.7)),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
