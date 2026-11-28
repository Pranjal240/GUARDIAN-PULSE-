import 'package:flutter/material.dart';
import 'package:fl_chart/fl_chart.dart';
import '../core/app_colors.dart';

/// Reusable ECG chart widget using fl_chart
class EcgChart extends StatelessWidget {
  final List<double> data;
  final double height;
  final Color lineColor;
  final bool showGrid;
  final bool showAxes;
  final bool interactive;
  final List<int>? anomalyIndices;

  const EcgChart({
    super.key,
    required this.data,
    this.height = 150,
    this.lineColor = AppColors.accentBeige,
    this.showGrid = false,
    this.showAxes = false,
    this.interactive = false,
    this.anomalyIndices,
  });

  @override
  Widget build(BuildContext context) {
    if (data.isEmpty) {
      return SizedBox(
        height: height,
        child: const Center(
          child: Text(
            'Waiting for ECG data...',
            style: TextStyle(color: AppColors.textMuted, fontSize: 13),
          ),
        ),
      );
    }

    final spots = data.asMap().entries.map((e) {
      return FlSpot(e.key.toDouble(), e.value);
    }).toList();

    return RepaintBoundary(
      child: SizedBox(
        height: height,
        child: LineChart(
          LineChartData(
            minY: _minY,
            maxY: _maxY,
            clipData: const FlClipData.all(),
            gridData: FlGridData(
              show: showGrid,
              drawVerticalLine: false,
              horizontalInterval: 20,
              getDrawingHorizontalLine: (value) => FlLine(
                color: AppColors.oliveMid.withValues(alpha: 0.2),
                strokeWidth: 0.5,
              ),
            ),
            titlesData: FlTitlesData(show: showAxes),
            borderData: FlBorderData(show: false),
            lineTouchData: LineTouchData(
              enabled: interactive,
              touchTooltipData: LineTouchTooltipData(
                tooltipBgColor: AppColors.bgModal,
                tooltipRoundedRadius: 8,
                getTooltipItems: (spots) => spots.map((s) {
                  return LineTooltipItem(
                    '${s.y.toInt()} BPM',
                    const TextStyle(
                      color: AppColors.accentBeige,
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                    ),
                  );
                }).toList(),
              ),
            ),
            lineBarsData: [
              LineChartBarData(
                spots: spots,
                isCurved: true,
                curveSmoothness: 0.3,
                color: lineColor,
                barWidth: 2,
                isStrokeCapRound: true,
                dotData: FlDotData(
                  show: anomalyIndices != null,
                  checkToShowDot: (spot, barData) {
                    return anomalyIndices?.contains(spot.x.toInt()) ?? false;
                  },
                  getDotPainter: (spot, percent, barData, index) {
                    return FlDotCirclePainter(
                      radius: 4,
                      color: AppColors.alertRed,
                      strokeWidth: 2,
                      strokeColor: AppColors.alertRed.withValues(alpha: 0.5),
                    );
                  },
                ),
                belowBarData: BarAreaData(
                  show: true,
                  color: lineColor.withValues(alpha: 0.06),
                ),
              ),
            ],
          ),
          duration: const Duration(milliseconds: 200),
        ),
      ),
    );
  }

  double get _minY {
    if (data.isEmpty) return 40;
    final min = data.reduce((a, b) => a < b ? a : b);
    return (min - 10).clamp(0, double.infinity);
  }

  double get _maxY {
    if (data.isEmpty) return 200;
    final max = data.reduce((a, b) => a > b ? a : b);
    return max + 10;
  }
}
