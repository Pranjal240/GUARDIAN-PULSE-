import 'package:flutter/material.dart';
import '../../core/app_colors.dart';
import '../../services/alert_service.dart';
import '../../services/demo_data_seeder.dart';
import 'patient_home_screen.dart';
import 'ecg_detail_screen.dart';
import 'chat_screen.dart';
import 'settings_screen.dart';

/// Patient shell with IndexedStack + bottom nav (4 tabs)
class PatientShell extends StatefulWidget {
  final String userId;
  const PatientShell({super.key, required this.userId});

  @override
  State<PatientShell> createState() => _PatientShellState();
}

class _PatientShellState extends State<PatientShell> {
  int _currentIndex = 0;

  @override
  void initState() {
    super.initState();
    // Start alert listener and demo data seeder
    WidgetsBinding.instance.addPostFrameCallback((_) {
      AlertService.instance.startListening(widget.userId, context);
      DemoDataSeeder.instance.seedDemoVitals(widget.userId);
      DemoDataSeeder.instance.startDemoDataSeeder(widget.userId);
    });
  }

  @override
  void dispose() {
    AlertService.instance.stopListening();
    DemoDataSeeder.instance.stopDemoDataSeeder();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(
        index: _currentIndex,
        children: [
          PatientHomeScreen(userId: widget.userId),
          EcgDetailScreen(userId: widget.userId),
          ChatScreen(userId: widget.userId),
          SettingsScreen(userId: widget.userId),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: AppColors.bgNav,
          border: Border(
            top: BorderSide(
                color: AppColors.oliveMid.withValues(alpha: 0.3)),
          ),
        ),
        child: BottomNavigationBar(
          currentIndex: _currentIndex,
          onTap: (i) => setState(() => _currentIndex = i),
          items: [
            _buildNavItem(Icons.home_rounded, 'Home', 0),
            _buildNavItem(Icons.monitor_heart_rounded, 'ECG', 1),
            _buildNavItem(Icons.chat_bubble_rounded, 'Chat', 2),
            _buildNavItem(Icons.settings_rounded, 'Settings', 3),
          ],
        ),
      ),
    );
  }

  BottomNavigationBarItem _buildNavItem(
      IconData icon, String label, int index) {
    return BottomNavigationBarItem(
      icon: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_currentIndex == index)
            Container(
              width: 4,
              height: 4,
              margin: const EdgeInsets.only(bottom: 4),
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                color: AppColors.accentBeige,
              ),
            )
          else
            const SizedBox(height: 8),
          Icon(icon),
        ],
      ),
      label: label,
    );
  }
}
