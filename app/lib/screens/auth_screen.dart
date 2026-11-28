import 'package:flutter/material.dart';
import 'package:clerk_flutter/clerk_flutter.dart';
import '../core/app_colors.dart';
import '../core/app_constants.dart';
import '../services/auth_service.dart';
import 'admin/admin_shell.dart';
import 'patient/patient_shell.dart';
import 'profile_setup_screen.dart';
import 'pending_admin_screen.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Auth Screen
/// Mirrors website sign-in page: Role selector + Clerk UI
/// ══════════════════════════════════════════════════
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  String _selectedRole = 'patient';
  bool _isRouting = false;

  void _selectRole(String role) {
    setState(() => _selectedRole = role);
    AuthService.instance.selectedRole = role;
  }

  @override
  void initState() {
    super.initState();
    // Default to patient on mount (mirrors website behavior)
    AuthService.instance.selectedRole = 'patient';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      body: ClerkAuthBuilder(
        signedInBuilder: (context, authState) {
          // User just signed in — route based on role
          if (!_isRouting) {
            _isRouting = true;
            WidgetsBinding.instance.addPostFrameCallback((_) {
              _handlePostLogin(context);
            });
          }
          return _buildLoadingScreen();
        },
        signedOutBuilder: (context, authState) {
          return _buildAuthUI(context);
        },
      ),
    );
  }

  /// Route user after successful sign-in (mirrors website page.tsx logic)
  Future<void> _handlePostLogin(BuildContext context) async {
    try {
      final uid = AuthService.instance.getUserId(context);
      final dest = await AuthService.instance.getDestination(context);
      if (!context.mounted) return;

      Widget target;
      switch (dest) {
        case AuthDestination.adminDashboard:
          target = AdminShell(userId: uid ?? '');
          break;
        case AuthDestination.patientHome:
          target = PatientShell(userId: uid ?? '');
          break;
        case AuthDestination.profileSetup:
          target = const ProfileSetupScreen();
          break;
        case AuthDestination.pendingAdmin:
          target = const PendingAdminScreen();
          break;
        case AuthDestination.awaitingApproval:
          target = const PendingAdminScreen();
          break;
        case AuthDestination.auth:
          _isRouting = false;
          setState(() {});
          return;
      }

      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => target),
        (r) => false,
      );
    } catch (e) {
      _isRouting = false;
      if (mounted) setState(() {});
    }
  }

  /// Loading screen shown while routing
  Widget _buildLoadingScreen() {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Image.asset(kLogoPath, width: 80, height: 80),
          const SizedBox(height: 24),
          const Text(
            'Setting up your dashboard...',
            style: TextStyle(
              color: AppColors.textSecond,
              fontSize: 16,
            ),
          ),
          const SizedBox(height: 16),
          const SizedBox(
            width: 32,
            height: 32,
            child: CircularProgressIndicator(
              color: AppColors.accentBeige,
              strokeWidth: 2,
            ),
          ),
        ],
      ),
    );
  }

  /// Full auth UI with role selector + Clerk sign-in
  Widget _buildAuthUI(BuildContext context) {
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
        child: Column(
          children: [
            const SizedBox(height: 24),

            // ─── Logo + Title ─────────────────────
            Image.asset(kLogoPath, width: 72, height: 72),
            const SizedBox(height: 16),
            const Text(
              'Guardian Pulse',
              style: TextStyle(
                fontFamily: 'Poppins',
                fontSize: 28,
                fontWeight: FontWeight.bold,
                color: AppColors.accentBeige,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              'Medical Monitoring Platform',
              style: TextStyle(
                color: AppColors.textSecond,
                fontSize: 14,
              ),
            ),
            const SizedBox(height: 28),

            // ─── Demo Mode Notice (matches website) ─────────
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0xFFD4943A).withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: const Color(0xFFD4943A).withValues(alpha: 0.3),
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: const Color(0xFFD4943A).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(
                      Icons.warning_amber_rounded,
                      color: Color(0xFFD4943A),
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Demo Mode Notice',
                          style: TextStyle(
                            fontFamily: 'Poppins',
                            fontWeight: FontWeight.w600,
                            color: Color(0xFFD4943A),
                            fontSize: 13,
                          ),
                        ),
                        const SizedBox(height: 4),
                        RichText(
                          text: const TextSpan(
                            style: TextStyle(
                              color: Color(0xFFC0B8A9),
                              fontSize: 12,
                              height: 1.5,
                            ),
                            children: [
                              TextSpan(text: "If you don't have the "),
                              TextSpan(
                                text: 'Guardian Pulse Medical Kit',
                                style: TextStyle(
                                  color: AppColors.accentBeige,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              TextSpan(text: ', logging in with Google will show you a '),
                              TextSpan(
                                text: 'demo preview',
                                style: TextStyle(
                                  color: AppColors.textPrimary,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              TextSpan(
                                text: ' of the original working site and app with simulated health data.',
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),

            // ─── Role Selector (matches website) ──────────
            Row(
              children: [
                Expanded(child: _buildRoleCard(
                  role: 'patient',
                  icon: '🏥',
                  title: 'Patient',
                  subtitle: 'Monitor your health',
                )),
                const SizedBox(width: 12),
                Expanded(child: _buildRoleCard(
                  role: 'admin',
                  icon: '👨‍⚕️',
                  title: 'Admin / Doctor',
                  subtitle: 'Manage patients',
                )),
              ],
            ),
            const SizedBox(height: 16),

            // ─── Admin approval notice ────────────
            AnimatedSize(
              duration: const Duration(milliseconds: 300),
              child: _selectedRole == 'admin'
                  ? Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(14),
                      margin: const EdgeInsets.only(bottom: 16),
                      decoration: BoxDecoration(
                        color: AppColors.infoBlue.withValues(alpha: 0.08),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: AppColors.infoBlue.withValues(alpha: 0.25),
                        ),
                      ),
                      child: const Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('🔒', style: TextStyle(fontSize: 18)),
                          SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Admin access requires approval',
                                  style: TextStyle(
                                    color: AppColors.infoBlue,
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                SizedBox(height: 4),
                                Text(
                                  'An existing admin must approve your request before you can access the admin dashboard.',
                                  style: TextStyle(
                                    color: AppColors.textMuted,
                                    fontSize: 11,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    )
                  : const SizedBox.shrink(),
            ),

            // ─── Clerk Sign-In Widget ──────────
            // Pre-built Clerk UI with Google Sign-In + email
            const ClerkAuthentication(),

            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  /// Role selection card (mirrors website design)
  Widget _buildRoleCard({
    required String role,
    required String icon,
    required String title,
    required String subtitle,
  }) {
    final isSelected = _selectedRole == role;
    return GestureDetector(
      onTap: () => _selectRole(role),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isSelected
              ? AppColors.accentBeige.withValues(alpha: 0.08)
              : AppColors.bgCard,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isSelected
                ? AppColors.accentBeige
                : AppColors.accentBeige.withValues(alpha: 0.12),
            width: isSelected ? 2 : 1,
          ),
          boxShadow: isSelected
              ? [
                  BoxShadow(
                    color: AppColors.accentBeige.withValues(alpha: 0.1),
                    blurRadius: 20,
                  ),
                ]
              : null,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(icon, style: const TextStyle(fontSize: 28)),
            const SizedBox(height: 10),
            Text(
              title,
              style: TextStyle(
                fontFamily: 'Poppins',
                fontWeight: FontWeight.w600,
                color: isSelected
                    ? AppColors.accentBeige
                    : AppColors.textPrimary,
                fontSize: 15,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              subtitle,
              style: const TextStyle(
                color: AppColors.textSecond,
                fontSize: 12,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
