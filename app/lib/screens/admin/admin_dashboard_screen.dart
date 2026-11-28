import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../providers/patients_provider.dart';
import '../../providers/ecg_provider.dart';
import '../../providers/alerts_provider.dart';
import '../../providers/admin_system_provider.dart';
import '../../services/database_service.dart';
import '../../services/auth_service.dart';
import '../auth_screen.dart';
import 'package:timeago/timeago.dart' as timeago;
import 'package:fl_chart/fl_chart.dart';

class AdminDashboardScreen extends ConsumerWidget {
  const AdminDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final pendingCount = ref.watch(pendingAdminCountProvider);
    final stats = ref.watch(systemStatsProvider);
    final activeAlertsData = ref.watch(allActiveAlertsProvider).valueOrNull ?? [];
    final patientsData = ref.watch(allPatientsProvider).valueOrNull ?? [];
    
    // Website slices exactly 6 patients for the summary grid
    final patientIds = patientsData.take(6).map((p) => p['_id'] as String? ?? p['userId'] as String? ?? '').toList();

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      body: CustomScrollView(
        slivers: [
          SliverAppBar(
            title: const Text('Admin Dashboard', style: TextStyle(color: AppColors.textPrimary)),
            backgroundColor: AppColors.bgPrimary,
            floating: true,
            automaticallyImplyLeading: false,
            actions: [
              IconButton(
                icon: const Icon(Icons.logout_rounded, color: AppColors.textPrimary),
                onPressed: () async {
                  await AuthService.instance.signOut(context);
                  if (context.mounted) {
                    Navigator.of(context).pushAndRemoveUntil(
                      MaterialPageRoute(builder: (_) => const AuthScreen()),
                      (r) => false,
                    );
                  }
                },
              ),
            ],
          ),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(kPad),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // PENDING ADMIN REQUESTS BANNER
                  if (pendingCount > 0)
                    Container(
                      margin: const EdgeInsets.only(bottom: 24),
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: AppColors.bgCard,
                        borderRadius: BorderRadius.circular(16),
                        border: const Border(left: BorderSide(color: AppColors.infoBlue, width: 4)),
                      ),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: AppColors.infoBlue.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: const Icon(Icons.admin_panel_settings, color: AppColors.infoBlue),
                          ),
                          const SizedBox(width: 16),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '$pendingCount Pending Admin Request${pendingCount > 1 ? 's' : ''}',
                                  style: AppFonts.body(weight: FontWeight.w600),
                                ),
                                Text(
                                  'Review and approve new admin access requests',
                                  style: AppFonts.bodySmall(),
                                ),
                              ],
                            ),
                          ),
                          const Icon(Icons.arrow_forward_ios, size: 16, color: AppColors.infoBlue),
                        ],
                      ),
                    ),

                  // STAT CARDS ROW
                  LayoutBuilder(builder: (context, constraints) {
                    final width = constraints.maxWidth;
                    final crossAxisCount = width > 600 ? 4 : 2;
                    return GridView(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: crossAxisCount,
                        mainAxisSpacing: 12,
                        crossAxisSpacing: 12,
                        mainAxisExtent: 140, // fixed height preventing bottom overflow
                      ),
                      children: [
                        _StatCard(
                          label: 'Total Patients',
                          value: '${stats.totalPatients}',
                          icon: Icons.people_rounded,
                          subtext: 'Active accounts',
                          iconColor: AppColors.infoBlue,
                        ),
                        _StatCard(
                          label: 'Active Alerts',
                          value: '${stats.activeAlerts}',
                          icon: Icons.warning_rounded,
                          subtext: 'Requires immediate attention',
                          iconColor: stats.activeAlerts > 0 ? AppColors.alertRed : AppColors.textMuted,
                          isAlert: stats.activeAlerts > 0,
                        ),
                        _StatCard(
                          label: 'Avg System BPM',
                          value: '${stats.avgBpm}',
                          icon: Icons.favorite_rounded,
                          subtext: 'Across connected devices',
                          iconColor: AppColors.accentBeige,
                        ),
                        _StatCard(
                          label: 'Critical Today',
                          value: '${stats.criticalToday}',
                          icon: Icons.flash_on_rounded,
                          subtext: 'Resolved emergencies',
                          iconColor: stats.criticalToday > 0 ? AppColors.warnAmber : AppColors.textMuted,
                        ),
                      ],
                    );
                  }),

                  const SizedBox(height: 24),
                  
                  // QUICK ACCESS CARDS
                  LayoutBuilder(builder: (context, constraints) {
                    final width = constraints.maxWidth;
                    // Website uses grid-cols-1 on small mobile, grid-cols-2 on sm
                    final crossAxisCount = width > 800 ? 4 : (width > 600 ? 2 : 1);
                    return GridView(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: crossAxisCount,
                        mainAxisSpacing: 12,
                        crossAxisSpacing: 12,
                        mainAxisExtent: 85, // Fixed height that perfectly fits 2 text lines
                      ),
                      children: [
                        const _QuickAccessCard(
                          label: 'Support Chat',
                          desc: '0 open requests',
                          icon: Icons.chat_bubble_outline,
                          color: AppColors.accentBeige,
                        ),
                        const _QuickAccessCard(
                          label: 'Analytics Hub',
                          desc: 'Charts & metrics',
                          icon: Icons.bar_chart_rounded,
                          color: AppColors.accentBeige,
                        ),
                        const _QuickAccessCard(
                          label: 'Audit Log',
                          desc: 'Activity history',
                          icon: Icons.list_alt_rounded,
                          color: AppColors.infoBlue,
                        ),
                        _QuickAccessCard(
                          label: 'Admin Requests',
                          desc: '$pendingCount pending',
                          icon: Icons.verified_user_outlined,
                          color: pendingCount > 0 ? AppColors.alertRed : AppColors.accentBeige,
                        ),
                      ],
                    );
                  }),

                  const SizedBox(height: 32),

                  // TWO COLUMNS ON DESKTOP, STACKED ON MOBILE
                  LayoutBuilder(builder: (context, constraints) {
                    final isWide = constraints.maxWidth > 800;
                    final alertsWidget = _LiveAlertsFeed(
                      alerts: activeAlertsData,
                      patients: patientsData,
                    );
                    final patientsWidget = _PatientActivityMinis(
                      patientIds: patientIds,
                      patientsData: patientsData,
                    );

                    if (isWide) {
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(flex: 3, child: alertsWidget),
                          const SizedBox(width: 24),
                          Expanded(flex: 2, child: patientsWidget),
                        ],
                      );
                    } else {
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          alertsWidget,
                          patientsWidget,
                        ],
                      );
                    }
                  }),

                  const SizedBox(height: 32),

                  // BOTTOM ANALYTICS GRAPHS
                  LayoutBuilder(builder: (context, constraints) {
                    final isWide = constraints.maxWidth > 800;
                    if (isWide) {
                      return const Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(child: _AnalyticsBarChart()),
                          SizedBox(width: 24),
                          Expanded(child: _AnalyticsPieChart()),
                        ],
                      );
                    } else {
                      return const Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _AnalyticsBarChart(),
                          SizedBox(height: 24),
                          _AnalyticsPieChart(),
                        ],
                      );
                    }
                  }),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ─── Stat Card ──────────────────────────────────────────
class _StatCard extends StatelessWidget {
  final String label;
  final String value;
  final String subtext;
  final IconData icon;
  final Color iconColor;
  final bool isAlert;

  const _StatCard({
    required this.label,
    required this.value,
    required this.subtext,
    required this.icon,
    required this.iconColor,
    this.isAlert = false,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: AppColors.cardBox,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: iconColor.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const Spacer(),
              if (isAlert)
                Container(
                  width: 8,
                  height: 8,
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    color: AppColors.alertRed,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 12),
          Text(value, style: AppFonts.mono(size: 24, color: AppColors.textPrimary)),
          Text(label, style: AppFonts.label()),
          const SizedBox(height: 4),
          Text(subtext, style: AppFonts.bodySmall(color: AppColors.textMuted)),
        ],
      ),
    );
  }
}

// ─── Quick Access Card ──────────────────────────────────
class _QuickAccessCard extends StatelessWidget {
  final String label;
  final String desc;
  final IconData icon;
  final Color color;

  const _QuickAccessCard({
    required this.label,
    required this.desc,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: AppColors.cardBox,
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: color, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(label, style: AppFonts.body(size: 13, weight: FontWeight.w600)),
                Text(desc, style: AppFonts.bodySmall()),
              ],
            ),
          ),
          const Icon(Icons.arrow_forward_ios, size: 14, color: AppColors.textMuted),
        ],
      ),
    );
  }
}

// ─── Live Alerts Feed ───────────────────────────────────
class _LiveAlertsFeed extends StatelessWidget {
  final List<Map<String, dynamic>> alerts;
  final List<Map<String, dynamic>> patients;

  const _LiveAlertsFeed({required this.alerts, required this.patients});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text('Live Alerts', style: AppFonts.sectionTitle()),
            const SizedBox(width: 8),
            if (alerts.isNotEmpty)
              Container(
                width: 10,
                height: 10,
                decoration: const BoxDecoration(
                  shape: BoxShape.circle,
                  color: AppColors.alertRed,
                ),
              ),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                color: AppColors.bgCard,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.accentBeige.withValues(alpha: 0.2)),
              ),
              child: Text('${alerts.length}', style: AppFonts.mono(size: 12, color: AppColors.accentBeige)),
            )
          ],
        ),
        const SizedBox(height: 16),
        if (alerts.isEmpty)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 48),
            decoration: BoxDecoration(
              color: AppColors.bgCard,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.oliveMid.withValues(alpha: 0.3), style: BorderStyle.none),
            ),
            child: Center(
              child: Column(
                children: [
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: AppColors.okGreen.withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.check_circle_outline, color: AppColors.okGreen, size: 40),
                  ),
                  const SizedBox(height: 16),
                  Text('All Clear', style: AppFonts.sectionTitle()),
                  const SizedBox(height: 4),
                  Text('No active alerts right now.', style: AppFonts.bodyMuted()),
                ],
              ),
            ),
          )
        else
          ListView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: alerts.length,
            itemBuilder: (context, index) {
              final alert = alerts[index];
              final userId = alert['userId'] as String? ?? '';
              final patient = patients.cast<Map<String,dynamic>?>().firstWhere((p) => p?['userId'] == userId || p?['_id'] == userId, orElse: () => null);
              
              final type = (alert['type'] as String? ?? 'unknown').toLowerCase();
              final createdAt = alert['createdAt'] as int? ?? 0;
              final timeAgo = timeago.format(DateTime.fromMillisecondsSinceEpoch(createdAt));
              
              Color typeColor = AppColors.alertRed;
              String typeLabel = 'Emergency';
              if (type == 'cardiac') { typeColor = AppColors.alertRed; typeLabel = 'Cardiac Issue'; }
              else if (type == 'seizure') { typeColor = AppColors.warnAmber; typeLabel = 'Seizure Detected'; }
              else if (type == 'panic') { typeColor = AppColors.accentBeige; typeLabel = 'Panic Attack'; }
              else if (type == 'parkinson') { typeColor = AppColors.infoBlue; typeLabel = 'Tremor Detected'; }

              final pName = patient?['name'] ?? 'Unknown';
              final String initials = pName.toString().isNotEmpty ? pName.toString().substring(0, 1).toUpperCase() : 'U';

              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppColors.bgCard,
                  borderRadius: BorderRadius.circular(12),
                  border: Border(left: BorderSide(color: typeColor, width: 4)),
                  boxShadow: [
                    BoxShadow(color: Colors.black.withValues(alpha: 0.1), blurRadius: 10, offset: const Offset(0, 4))
                  ],
                ),
                child: Row(
                  children: [
                    CircleAvatar(
                      backgroundColor: typeColor.withValues(alpha: 0.2),
                      child: Text(initials, style: TextStyle(color: typeColor, fontWeight: FontWeight.bold)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(pName, style: AppFonts.body(weight: FontWeight.w600)),
                          Text(timeAgo, style: AppFonts.bodySmall()),
                        ],
                      ),
                    ),
                    Text(typeLabel, style: AppFonts.body(color: typeColor, weight: FontWeight.w600)),
                    const SizedBox(width: 16),
                    ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.okGreen.withValues(alpha: 0.2),
                        foregroundColor: AppColors.okGreen,
                        elevation: 0,
                      ),
                      onPressed: () async {
                        await DatabaseService.instance.resolveAlert(alert['id'] ?? '');
                      },
                      icon: const Icon(Icons.check_circle, size: 16),
                      label: const Text('Mark Safe'),
                    ),
                  ],
                ),
              );
            },
          ),
      ],
    );
  }
}

// ─── Patient Activity Minis ─────────────────────────────
class _PatientActivityMinis extends StatelessWidget {
  final List<String> patientIds;
  final List<Map<String, dynamic>> patientsData;

  const _PatientActivityMinis({required this.patientIds, required this.patientsData});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text('Patient Activity', style: AppFonts.sectionTitle()),
            const SizedBox(width: 8),
            Container(
              width: 8,
              height: 8,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                color: AppColors.okGreen,
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.5,
          ),
          itemCount: patientIds.length,
          itemBuilder: (context, index) {
            final pid = patientIds[index];
            final patient = patientsData.firstWhere((p) => (p['_id'] == pid || p['userId'] == pid), orElse: () => {});
            return _PatientMiniGraphCard(patient: patient, userId: pid);
          },
        ),
      ],
    );
  }
}

class _PatientMiniGraphCard extends ConsumerWidget {
  final Map<String, dynamic> patient;
  final String userId;

  const _PatientMiniGraphCard({required this.patient, required this.userId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final name = patient['name'] as String? ?? 'Unknown';
    final initials = name.isNotEmpty ? name.substring(0, 1).toUpperCase() : 'U';
    
    final ecgData = ref.watch(ecgReadingsProvider(userId)).valueOrNull ?? [];
    final currentBpm = ref.watch(latestBpmProvider(userId));
    
    final isOff = patient['monitorDisabled'] == true || (patient['isOffline'] == true);
    
    Color sColor = AppColors.okGreen;
    if (isOff) { sColor = AppColors.alertRed; }
    else if (currentBpm == 0) { sColor = AppColors.textMuted; }
    else if (currentBpm < 50 || currentBpm > 130) { sColor = AppColors.alertRed; }
    else if (currentBpm < 60 || currentBpm > 100) { sColor = AppColors.warnAmber; }

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.oliveMid.withValues(alpha: 0.2)),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: 0.1), blurRadius: 10, offset: const Offset(0, 2))
        ]
      ),
      child: Stack(
        children: [
          // Background Chart
          if (!isOff && ecgData.isNotEmpty)
            Positioned(
              left: -5,
              right: -5,
              bottom: -5,
              height: 60,
              child: IgnorePointer(
                child: LineChart(
                  LineChartData(
                    lineBarsData: [
                      LineChartBarData(
                        spots: ecgData.take(20).toList().asMap().entries.map((e) {
                          return FlSpot(e.key.toDouble(), (e.value['bpm'] as num?)?.toDouble() ?? 0);
                        }).toList(),
                        isCurved: true,
                        color: sColor,
                        barWidth: 2,
                        isStrokeCapRound: true,
                        dotData: const FlDotData(show: false),
                        belowBarData: BarAreaData(
                          show: true,
                          color: sColor.withValues(alpha: 0.1),
                        ),
                      ),
                    ],
                    minY: 40,
                    maxY: 160,
                    titlesData: const FlTitlesData(show: false),
                    gridData: const FlGridData(show: false),
                    borderData: FlBorderData(show: false),
                  ),
                ),
              ),
            ),
            
          if (isOff)
             Positioned(
              left: 0,
              right: 0,
              bottom: 20,
              height: 2,
              child: Container(
                color: AppColors.alertRed.withValues(alpha: 0.5),
              ),
            ),

          // Foreground Content
          Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          radius: 12,
                          backgroundColor: AppColors.accentBeige.withValues(alpha: 0.1),
                          child: Text(initials, style: const TextStyle(fontSize: 10, color: AppColors.accentBeige, fontWeight: FontWeight.bold)),
                        ),
                        const SizedBox(width: 8),
                        SizedBox(
                          width: 60,
                          child: Text(name, style: AppFonts.body(size: 13, weight: FontWeight.w600), overflow: TextOverflow.ellipsis),
                        ),
                      ],
                    ),
                    Text(
                      isOff ? 'OFF' : (currentBpm > 0 ? '$currentBpm' : '--'),
                      style: AppFonts.mono(size: 18, color: sColor, weight: FontWeight.bold),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ─── BOTTOM ANALYTICS GRAPHS ─────────────────────────────

class _AnalyticsBarChart extends StatelessWidget {
  const _AnalyticsBarChart();

  @override
  Widget build(BuildContext context) {
    // Generate simulated bar data (last 7 days)
    final now = DateTime.now();
    final List<Map<String, dynamic>> barData = List.generate(7, (i) {
      final d = now.subtract(Duration(days: 6 - i));
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      final dateStr = '${months[d.month - 1]} ${d.day.toString().padLeft(2, '0')}';
      // Pseudo-random count based on day
      final count = ((d.day * 13) % 8) + 1;
      return {'name': dateStr, 'count': count};
    });

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.oliveMid.withValues(alpha: 0.2)),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: 0.1), blurRadius: 10, offset: const Offset(0, 2))
        ]
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Alerts — Last 7 Days',
            style: TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w500, fontSize: 16),
          ),
          const SizedBox(height: 24),
          SizedBox(
            height: 240,
            child: BarChart(
              BarChartData(
                alignment: BarChartAlignment.spaceAround,
                maxY: 10,
                barTouchData: BarTouchData(
                  touchTooltipData: BarTouchTooltipData(
                    tooltipBgColor: AppColors.bgPrimary,
                    tooltipPadding: const EdgeInsets.all(8),
                    getTooltipItem: (group, groupIndex, rod, rodIndex) {
                      return BarTooltipItem(
                        '${barData[group.x.toInt()]['name']}\n',
                        const TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.bold),
                        children: [
                          TextSpan(
                            text: '${rod.toY.toInt()} Alerts',
                            style: const TextStyle(color: AppColors.accentBeige, fontFamily: 'monospace'),
                          ),
                        ],
                      );
                    },
                  ),
                ),
                titlesData: FlTitlesData(
                  show: true,
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      getTitlesWidget: (value, meta) {
                        return Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Text(
                            barData[value.toInt()]['name'],
                            style: const TextStyle(color: AppColors.textMuted, fontSize: 12),
                          ),
                        );
                      },
                      reservedSize: 28,
                    ),
                  ),
                  leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                ),
                gridData: const FlGridData(show: false),
                borderData: FlBorderData(show: false),
                barGroups: barData.asMap().entries.map((e) {
                  return BarChartGroupData(
                    x: e.key,
                    barRods: [
                      BarChartRodData(
                        toY: e.value['count'].toDouble(),
                        color: AppColors.accentBeige,
                        width: 32,
                        borderRadius: const BorderRadius.only(
                          topLeft: Radius.circular(6),
                          topRight: Radius.circular(6),
                        ),
                      )
                    ],
                  );
                }).toList(),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _AnalyticsPieChart extends StatelessWidget {
  const _AnalyticsPieChart();

  @override
  Widget build(BuildContext context) {
    final pieData = [
      {'name': 'Cardiac', 'value': 45.0, 'color': AppColors.alertRed},
      {'name': 'Seizure', 'value': 25.0, 'color': AppColors.warnAmber},
      {'name': 'Panic', 'value': 15.0, 'color': Colors.amber},
      {'name': 'Parkinson', 'value': 10.0, 'color': AppColors.infoBlue},
      {'name': 'PTSD', 'value': 5.0, 'color': Colors.purple.shade300},
    ];

    double total = pieData.fold(0.0, (sum, item) => sum + (item['value'] as double));

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.oliveMid.withValues(alpha: 0.2)),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: 0.1), blurRadius: 10, offset: const Offset(0, 2))
        ]
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Alert Breakdown',
                style: TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w500, fontSize: 16),
              ),
              IconButton( // Website Download Icon equivalent
                icon: const Icon(Icons.download_rounded, color: AppColors.textMuted, size: 20),
                onPressed: () {},
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
              ),
            ],
          ),
          const SizedBox(height: 24),
          SizedBox(
            height: 240,
            child: Row(
              children: [
                Expanded(
                  flex: 3,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      PieChart(
                        PieChartData(
                          sectionsSpace: 4,
                          centerSpaceRadius: 60,
                          pieTouchData: PieTouchData(
                            touchCallback: (FlTouchEvent event, pieTouchResponse) {},
                          ),
                          sections: pieData.map((data) {
                            return PieChartSectionData(
                              color: data['color'] as Color,
                              value: data['value'] as double,
                              title: '',
                              radius: 30, // outerRadius(90) - innerRadius(60)
                            );
                          }).toList(),
                        ),
                      ),
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            total.toInt().toString(),
                            style: AppFonts.mono(size: 24, weight: FontWeight.bold, color: AppColors.textPrimary),
                          ),
                          const Text(
                            'TOTAL',
                            style: TextStyle(fontSize: 10, color: AppColors.textMuted, letterSpacing: 1.5, fontWeight: FontWeight.bold),
                          )
                        ],
                      ),
                    ],
                  ),
                ),
                Expanded(
                  flex: 2,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: pieData.map((data) {
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Row(
                          children: [
                            Container(
                              width: 8,
                              height: 8,
                              decoration: BoxDecoration(shape: BoxShape.circle, color: data['color'] as Color),
                            ),
                            const SizedBox(width: 8),
                            Expanded(child: Text(data['name'] as String, style: const TextStyle(color: AppColors.textPrimary, fontSize: 13), overflow: TextOverflow.ellipsis)),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
