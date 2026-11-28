import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/app_colors.dart';

/// BPM display with JetBrains Mono and color-coding
class BpmDisplay extends StatelessWidget {
  final int value;
  final double fontSize;
  final bool showLabel;

  const BpmDisplay({
    super.key,
    required this.value,
    this.fontSize = 42,
    this.showLabel = true,
  });

  Color get _color {
    if (value == 0) return AppColors.textMuted;
    if (value < 50 || value > 130) return AppColors.alertRed;
    if (value < 60 || value > 100) return AppColors.warnAmber;
    return AppColors.okGreen;
  }

  String get _statusLabel {
    if (value == 0) return 'No Data';
    if (value < 50) return 'Bradycardia';
    if (value < 60) return 'Low';
    if (value > 130) return 'Tachycardia';
    if (value > 100) return 'Elevated';
    return 'Normal';
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Text(
              value > 0 ? '$value' : '--',
              style: GoogleFonts.jetBrainsMono(
                fontSize: fontSize,
                fontWeight: FontWeight.bold,
                color: _color,
                height: 1.0,
              ),
            ),
            const SizedBox(width: 4),
            Text(
              'BPM',
              style: GoogleFonts.inter(
                fontSize: fontSize * 0.3,
                color: _color.withValues(alpha: 0.7),
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
        if (showLabel) ...[
          const SizedBox(height: 4),
          Text(
            _statusLabel,
            style: GoogleFonts.inter(
              fontSize: 12,
              color: _color.withValues(alpha: 0.8),
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ],
    );
  }
}
