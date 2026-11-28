import 'package:flutter/material.dart';
import '../core/app_colors.dart';
import '../core/app_fonts.dart';

/// Status badge (Normal/Warning/Critical/Offline)
class StatusBadge extends StatelessWidget {
  final String label;
  final Color? color;

  const StatusBadge({super.key, required this.label, this.color});

  Color get _color {
    switch (label.toLowerCase()) {
      case 'normal':
        return AppColors.okGreen;
      case 'warning':
        return AppColors.warnAmber;
      case 'critical':
        return AppColors.alertRed;
      case 'offline':
        return AppColors.textMuted;
      case 'sleep':
        return AppColors.infoBlue;
      case 'parkinson':
        return AppColors.infoPurple;
      default:
        return color ?? AppColors.accentBeige;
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
      child: Text(
        label.toUpperCase(),
        style: AppFonts.label(color: _color),
      ),
    );
  }
}

/// Mode chip (NORMAL/SLEEP/PARKINSON)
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
