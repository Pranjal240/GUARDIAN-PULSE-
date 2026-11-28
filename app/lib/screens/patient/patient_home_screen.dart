import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_animate/flutter_animate.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../providers/ecg_provider.dart';
import '../../providers/user_profile_provider.dart';
import '../../providers/mock_vitals_provider.dart';
import '../../services/database_service.dart';
import '../../widgets/ecg_chart.dart';
import '../../components/sos_camera.dart';

class PatientHomeScreen extends ConsumerStatefulWidget {
  final String userId;
  const PatientHomeScreen({super.key, required this.userId});

  @override
  ConsumerState<PatientHomeScreen> createState() => _PatientHomeScreenState();
}

class _PatientHomeScreenState extends ConsumerState<PatientHomeScreen> {
  String? _expandedVital;
  bool _sosActive = false;

  @override
  Widget build(BuildContext context) {
    final bpm = ref.watch(latestBpmProvider(widget.userId));
    final name = ref.watch(userNameProvider(widget.userId));
    final piConnected = ref.watch(isPiConnectedProvider(widget.userId));
    final bpmStatus = ref.watch(bpmStatusProvider(widget.userId));
    final vitals = ref.watch(extendedVitalsProvider(widget.userId));
    
    final ecgReadings = ref.watch(ecgReadingsProvider(widget.userId));
    final bpmHistory = ecgReadings.when(
      data: (list) => list.map((e) => ((e['bpm'] as num?) ?? 0).toDouble()).toList(),
      loading: () => <double>[],
      error: (_, __) => <double>[],
    );

    final monitorDisabled = !piConnected;

    // Zero out if offline
    final currentBpm = monitorDisabled ? 0 : bpm;
    final spO2 = monitorDisabled ? 0 : vitals.spO2;
    final hrv = monitorDisabled ? 0 : vitals.hrv;
    final stress = monitorDisabled ? 0 : vitals.stress;
    final bodyTemp = monitorDisabled ? 0.0 : vitals.bodyTemp;
    final respRate = monitorDisabled ? 0 : vitals.respRate;
    final bpSys = monitorDisabled ? 0 : vitals.bloodPressureSys;
    final bpDia = monitorDisabled ? 0 : vitals.bloodPressureDia;
    final hrRhythm = monitorDisabled ? 0 : vitals.heartRhythm;
    final tremorActive = monitorDisabled ? 0 : vitals.tremorScore;

    const Color warningOrange = Color(0xFFD4943A);

    // Colors matching website status
    final sColor = monitorDisabled
        ? AppColors.alertRed
        : bpmStatus == BpmStatus.critical
            ? AppColors.alertRed
            : bpmStatus == BpmStatus.warning
                ? warningOrange
                : AppColors.okGreen;

    final statusLabel = monitorDisabled
        ? "Disabled"
        : bpmStatus == BpmStatus.critical
            ? "Critical"
            : bpmStatus == BpmStatus.warning
                ? "Elevated"
                : "Normal";

    return Scaffold(
      backgroundColor: const Color(0xFF0C1210), // Website Background
      body: SafeArea(
        child: RefreshIndicator(
          color: AppColors.accentBeige,
          backgroundColor: const Color(0xFF141E18),
          onRefresh: () async {
            ref.invalidate(ecgReadingsProvider(widget.userId));
          },
          child: Stack(
            children: [
              CustomScrollView(
                slivers: [
              // Offline Banner
              if (monitorDisabled)
                SliverToBoxAdapter(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        colors: [Color(0xFF2D1515), Color(0xFF1C1210), Color(0xFF2D1515)],
                      ),
                      border: Border(
                        bottom: BorderSide(color: Color(0x4DE05252), width: 1),
                      ),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: AppColors.alertRed.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(Icons.power_off, color: AppColors.alertRed, size: 20),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "Medical Kit Not Working Properly",
                                style: AppFonts.heading(color: AppColors.alertRed, size: 14, weight: FontWeight.bold),
                              ),
                              Text(
                                "Your Guardian Pulse medical kit is currently experiencing issues. ECG and vitals data are temporarily unavailable.",
                                style: AppFonts.body(size: 10, color: AppColors.textMuted),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ).animate().slideY(begin: -1, end: 0, duration: 400.ms, curve: Curves.easeOut),
                ),

              // Header Row (Greeting + Actions)
              SliverPadding(
                padding: const EdgeInsets.all(kPad),
                sliver: SliverToBoxAdapter(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Text(
                                    'Hello, ',
                                    style: AppFonts.heading(color: const Color(0xFFF0E6D3), size: 24, weight: FontWeight.bold),
                                  ),
                                  Text(
                                    name.split(' ').first,
                                    style: AppFonts.heading(color: AppColors.accentBeige, size: 24, weight: FontWeight.bold),
                                  ),
                                  const Text(' 👋', style: TextStyle(fontSize: 24)),
                                ],
                              ).animate().fade().slideY(begin: 0.2),
                              const SizedBox(height: 4),
                              Text(
                                "Your health vitals are being continuously monitored.",
                                style: AppFonts.body(size: 12, color: AppColors.textMuted),
                              ).animate().fade(delay: 100.ms),
                            ],
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      // Action Row
                      Row(
                        children: [
                          Expanded(
                            child: ElevatedButton.icon(
                              onPressed: () async {
                                final scaffoldMessenger = ScaffoldMessenger.of(context);
                                await DatabaseService.instance.requestSupport(widget.userId);
                                if (mounted) {
                                  scaffoldMessenger.showSnackBar(
                                    const SnackBar(content: Text('Support requested!')),
                                  );
                                }
                              },
                              icon: const Icon(Icons.support_agent, size: 16, color: AppColors.accentBeige),
                              label: Text('Support', style: AppFonts.label(color: AppColors.accentBeige)),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF1C2B1E),
                                side: BorderSide(color: AppColors.accentBeige.withValues(alpha: 0.2)),
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            ),
                          ).animate().scale(delay: 150.ms),
                          const SizedBox(width: 12),
                          Expanded(
                            child: ElevatedButton.icon(
                              onPressed: () async {
                                final scaffoldMessenger = ScaffoldMessenger.of(context);
                                await DatabaseService.instance.requestEmergencySOS(widget.userId);
                                if (mounted) {
                                  setState(() => _sosActive = true);
                                  scaffoldMessenger.showSnackBar(
                                    const SnackBar(
                                      content: Text('Emergency SOS Triggered!', style: TextStyle(color: Colors.white)),
                                      backgroundColor: AppColors.alertRed,
                                    ),
                                  );
                                }
                              },
                              icon: const Icon(Icons.phone_in_talk, size: 16, color: Colors.white),
                              label: Text('Emergency SOS', style: AppFonts.label(color: Colors.white)),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: AppColors.alertRed,
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            ),
                          ).animate().scale(delay: 200.ms),
                        ],
                      ),
                    ],
                  ),
                ),
              ),

              // Hero BPM Card
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: kPad),
                sliver: SliverToBoxAdapter(
                  child: Container(
                    height: 260,
                    decoration: BoxDecoration(
                      color: const Color(0xFF141E18),
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: AppColors.accentBeige.withValues(alpha: 0.1)),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Stack(
                      children: [
                        // Background Blur Glow
                        Center(
                          child: Container(
                            width: 180,
                            height: 180,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              boxShadow: [
                                BoxShadow(
                                  color: sColor.withValues(alpha: 0.2),
                                  blurRadius: 80,
                                  spreadRadius: 20,
                                ),
                              ],
                            ),
                          ),
                        ),
                        // Critical status ping
                        if (bpmStatus == BpmStatus.critical && !monitorDisabled)
                          Center(
                            child: Container(
                              width: 150,
                              height: 150,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                border: Border.all(color: sColor, width: 2),
                              ),
                            ).animate(onPlay: (c) => c.repeat()).scale(begin: const Offset(1, 1), end: const Offset(1.3, 1.3), duration: 1500.ms).fadeOut(),
                          ),
                        // Content
                        Center(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.favorite, color: sColor, size: 32)
                                  .animate(onPlay: (c) => c.repeat())
                                  .scale(begin: const Offset(1, 1), end: const Offset(1.1, 1.1), duration: 800.ms, curve: Curves.easeInOut)
                                  .then()
                                  .scale(begin: const Offset(1.1, 1.1), end: const Offset(1, 1), duration: 400.ms),
                              const SizedBox(height: 8),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.baseline,
                                textBaseline: TextBaseline.alphabetic,
                                children: [
                                  Text(
                                    monitorDisabled ? "..." : currentBpm.toString(),
                                    style: AppFonts.mono(size: 64, color: sColor).copyWith(fontWeight: FontWeight.w900, letterSpacing: -2),
                                  ),
                                  const SizedBox(width: 8),
                                  Text("BPM", style: AppFonts.heading(color: const Color(0xFF9BA897), size: 18, weight: FontWeight.bold)),
                                ],
                              ),
                              const SizedBox(height: 12),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                                decoration: BoxDecoration(
                                  color: sColor.withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(color: sColor.withValues(alpha: 0.5)),
                                ),
                                child: Text(
                                  statusLabel.toUpperCase(),
                                  style: AppFonts.mono(color: sColor, size: 10).copyWith(letterSpacing: 2, fontWeight: FontWeight.bold),
                                ),
                              ),
                            ],
                          ),
                        ),
                        // ECG Wave Bottom Overlay
                        Positioned(
                          bottom: 0,
                          left: 0,
                          right: 0,
                          height: 60,
                          child: IgnorePointer(
                            child: Opacity(
                              opacity: 0.3,
                              child: EcgChart(
                                data: bpmHistory.isEmpty ? [72, 75, 71, 78, 72] : bpmHistory,
                                height: 60,
                                lineColor: sColor,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ).animate().fade(delay: 150.ms).slideY(begin: 0.1, end: 0),
                ),
              ),

              // Vitals Grid
              SliverPadding(
                padding: const EdgeInsets.all(kPad),
                sliver: SliverGrid(
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    childAspectRatio: 1.1, // Matches website ~ square cards
                    crossAxisSpacing: 12,
                    mainAxisSpacing: 12,
                  ),
                  delegate: SliverChildListDelegate([
                    _buildVitalCard(
                      label: "Blood O₂",
                      value: monitorDisabled ? "0%" : "$spO2%",
                      icon: Icons.water_drop,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : spO2 > 95 ? AppColors.okGreen : warningOrange,
                      sub: "saturation",
                      detail: spO2 > 95 ? "Healthy oxygen saturation" : "Slightly low — take deep breaths",
                      expanded: _expandedVital == "Blood O₂",
                    ),
                    _buildVitalCard(
                      label: "Stress",
                      value: monitorDisabled ? "N/A" : stress < 30 ? "Low" : stress < 55 ? "Moderate" : "High",
                      icon: Icons.psychology,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : stress < 30 ? AppColors.okGreen : stress < 55 ? warningOrange : AppColors.alertRed,
                      sub: "$stress/100",
                      detail: stress < 30 ? "Great job staying calm!" : "Try breathing exercises.",
                      expanded: _expandedVital == "Stress",
                    ),
                    _buildVitalCard(
                      label: "HRV",
                      value: monitorDisabled ? "0ms" : "${hrv}ms",
                      icon: Icons.health_and_safety,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : const Color(0xFF5B9BD5),
                      sub: "variability",
                      detail: "Heart Rate Variability — higher is better for recovery",
                      expanded: _expandedVital == "HRV",
                    ),
                    _buildVitalCard(
                      label: "Body Temp",
                      value: monitorDisabled ? "0°F" : "${bodyTemp.toStringAsFixed(1)}°F",
                      icon: Icons.thermostat,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : bodyTemp > 99 ? AppColors.alertRed : AppColors.accentBeige,
                      sub: "temperature",
                      detail: bodyTemp > 99 ? "Slightly elevated — monitor closely" : "Normal body temperature",
                      expanded: _expandedVital == "Body Temp",
                    ),
                    _buildVitalCard(
                      label: "Resp Rate",
                      value: monitorDisabled ? "0" : "$respRate",
                      icon: Icons.air,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : AppColors.okGreen,
                      sub: "br/min",
                      detail: "Normal respiratory range is 12-20 breaths/min",
                      expanded: _expandedVital == "Resp Rate",
                    ),
                    _buildVitalCard(
                      label: "Blood Pressure",
                      value: monitorDisabled ? "0/0" : "$bpSys/$bpDia",
                      icon: Icons.favorite_border,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : bpSys > 130 ? AppColors.alertRed : AppColors.accentBeige,
                      sub: "mmHg",
                      detail: bpSys <= 120 ? "Optimal blood pressure" : "Slightly elevated",
                      expanded: _expandedVital == "Blood Pressure",
                    ),
                    _buildVitalCard(
                      label: "Heart Rhythm",
                      value: monitorDisabled ? "0%" : "$hrRhythm%",
                      icon: Icons.waves,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : hrRhythm > 85 ? AppColors.okGreen : warningOrange,
                      sub: "regularity",
                      detail: hrRhythm > 85 ? "Normal sinus rhythm detected" : "Minor irregularity — under observation",
                      expanded: _expandedVital == "Heart Rhythm",
                    ),
                    _buildVitalCard(
                      label: "Tremor Index",
                      value: monitorDisabled ? "0" : "$tremorActive",
                      icon: Icons.vibration,
                      color: monitorDisabled ? const Color(0xFF6B7F67) : tremorActive < 15 ? AppColors.okGreen : AppColors.alertRed,
                      sub: "/100",
                      detail: tremorActive < 15 ? "Minimal tremor activity" : "Elevated tremor detected — alerting care team",
                      expanded: _expandedVital == "Tremor Index",
                    ),
                  ]),
                ),
              ),

              // Live ECG Telemetry
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(kPad, 0, kPad, 40),
                sliver: SliverToBoxAdapter(
                  child: Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: const Color(0xFF141E18),
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: AppColors.accentBeige.withValues(alpha: 0.1)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF5B9BD5).withValues(alpha: 0.12),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: const Icon(Icons.show_chart, color: Color(0xFF5B9BD5), size: 20),
                                ),
                                const SizedBox(width: 12),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('Live ECG Telemetry', style: AppFonts.heading(color: const Color(0xFFF0E6D3), weight: FontWeight.w600, size: 14)),
                                    Text('REAL-TIME HEART MONITORING', style: AppFonts.body(size: 9, color: AppColors.textMuted).copyWith(letterSpacing: 1)),
                                  ],
                                ),
                              ],
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                              decoration: BoxDecoration(
                                color: const Color(0xFF1C2B1E),
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(color: monitorDisabled ? AppColors.alertRed.withValues(alpha: 0.3) : AppColors.okGreen.withValues(alpha: 0.3)),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    width: 8, height: 8,
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      color: monitorDisabled ? AppColors.alertRed : AppColors.okGreen,
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Text(
                                    monitorDisabled ? "FLATLINE" : "LIVE",
                                    style: AppFonts.mono(size: 10, color: monitorDisabled ? AppColors.alertRed : AppColors.okGreen)
                                        .copyWith(fontWeight: FontWeight.bold),
                                  )
                                ],
                              ),
                            )
                          ],
                        ),
                        const SizedBox(height: 20),
                        EcgChart(data: bpmHistory, height: 120, interactive: true, showGrid: true),
                      ],
                    ),
                  ).animate().fade(delay: 300.ms).slideY(begin: 0.1, end: 0),
                ),
              ),
            ],
          ),
          if (_sosActive)
            Positioned.fill(
              child: SOSCamera(
                userId: widget.userId,
                isActive: true,
                onClose: () => setState(() => _sosActive = false),
              ),
            ),
          ],
        ),
        ),
      ),
    );
  }

  Widget _buildVitalCard({
    required String label,
    required String value,
    required IconData icon,
    required Color color,
    required String sub,
    required String detail,
    required bool expanded,
  }) {
    return GestureDetector(
      onTap: () {
        setState(() {
          _expandedVital = expanded ? null : label;
        });
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
        padding: const EdgeInsets.all(12), // Reduced padding for smaller grids
        decoration: BoxDecoration(
          color: const Color(0xFF141E18),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: expanded
                ? AppColors.accentBeige.withValues(alpha: 0.35)
                : AppColors.accentBeige.withValues(alpha: 0.08),
          ),
          boxShadow: expanded
              ? [BoxShadow(color: AppColors.accentBeige.withValues(alpha: 0.08), blurRadius: 20)]
              : null,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: expanded ? MainAxisAlignment.start : MainAxisAlignment.center,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(icon, color: color, size: 16),
                ),
                Icon(
                  expanded ? Icons.keyboard_arrow_up : Icons.keyboard_arrow_down,
                  color: expanded ? AppColors.accentBeige : Colors.transparent,
                  size: 16,
                )
              ],
            ),
            const SizedBox(height: 8),
            Text(value, style: AppFonts.mono(size: 20, color: const Color(0xFFF0E6D3)).copyWith(fontWeight: FontWeight.bold, height: 1)),
            if (sub.isNotEmpty && !expanded) Text(sub, style: AppFonts.body(size: 9, color: AppColors.textMuted).copyWith(fontWeight: FontWeight.w500)),
            const SizedBox(height: 6),
            Text(label.toUpperCase(), style: AppFonts.body(size: 9, color: const Color(0xFF9BA897)).copyWith(letterSpacing: 1, fontWeight: FontWeight.w600)),
            if (expanded) ...[
              const SizedBox(height: 6),
              const Divider(color: Color(0x1AD4B896), height: 1),
              const SizedBox(height: 6),
              Expanded(
                child: SingleChildScrollView(
                   physics: const NeverScrollableScrollPhysics(),
                   child: Text(detail, style: AppFonts.heading(color: const Color(0xFFC0B8A9), size: 10, weight: FontWeight.normal)),
                )
              ),
            ]
          ],
        ),
      ),
    ).animate().scale(delay: 200.ms);
  }
}
