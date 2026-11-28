import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../providers/alerts_provider.dart';
import 'admin_dashboard_screen.dart';
import 'admin_alerts_screen.dart';
import 'admin_support_chat_screen.dart';

/// Admin shell with IndexedStack + bottom nav (3 tabs)
class AdminShell extends ConsumerStatefulWidget {
  final String? userId;
  const AdminShell({super.key, this.userId});

  @override
  ConsumerState<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends ConsumerState<AdminShell> {
  int _currentIndex = 0;

  @override
  Widget build(BuildContext context) {
    final alertCount = ref.watch(activeAlertCountProvider);

    return Scaffold(
      body: IndexedStack(
        index: _currentIndex,
        children: const [
          AdminDashboardScreen(),
          AdminAlertsScreen(),
          AdminSupportChatScreen(),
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
            const BottomNavigationBarItem(
              icon: Icon(Icons.dashboard_rounded),
              label: 'Dashboard',
            ),
            BottomNavigationBarItem(
              icon: Badge(
                isLabelVisible: alertCount > 0,
                label: Text('$alertCount',
                    style: const TextStyle(fontSize: 10)),
                backgroundColor: AppColors.alertRed,
                child: const Icon(Icons.warning_rounded),
              ),
              label: 'Alerts',
            ),
            const BottomNavigationBarItem(
              icon: Icon(Icons.chat_bubble_rounded),
              label: 'Support',
            ),
          ],
        ),
      ),
    );
  }
}
