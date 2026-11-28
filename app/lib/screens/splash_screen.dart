import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/app_colors.dart';
import '../core/app_constants.dart';
import '../services/auth_service.dart';
import 'auth_screen.dart';
import 'profile_setup_screen.dart';
import 'pending_admin_screen.dart';
import 'patient/patient_shell.dart';
import 'admin/admin_shell.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with TickerProviderStateMixin {
  late final AnimationController _ecgController;
  late final AnimationController _glowController;
  late final AnimationController _heartbeatCtrl;

  @override
  void initState() {
    super.initState();
    _ecgController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2000),
    )..forward();
    _glowController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1500),
    )..repeat(reverse: true);
    _heartbeatCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1000),
    )..repeat(reverse: true);

    Future.delayed(const Duration(milliseconds: 3200), _checkAuth);
  }

  Future<void> _checkAuth() async {
    if (!mounted) return;

    final auth = AuthService.instance;
    if (!auth.isSignedIn(context)) {
      _navigate(const AuthScreen());
      return;
    }
    
    final cachedUid = auth.getUserId(context) ?? '';
    final dest = await auth.getDestination(context);
    
    if (!mounted) return;

    switch (dest) {
      case AuthDestination.auth:
        _navigate(const AuthScreen());
      case AuthDestination.profileSetup:
        _navigate(const ProfileSetupScreen());
      case AuthDestination.awaitingApproval:
        _navigate(const PendingAdminScreen());
      case AuthDestination.pendingAdmin:
        _navigate(const PendingAdminScreen());
      case AuthDestination.patientHome:
        _navigate(PatientShell(userId: cachedUid));
      case AuthDestination.adminDashboard:
        _navigate(AdminShell(userId: cachedUid));
    }
  }

  void _navigate(Widget destination) {
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        pageBuilder: (_, __, ___) => destination,
        transitionDuration: const Duration(milliseconds: 600),
        transitionsBuilder: (_, animation, __, child) =>
            FadeTransition(opacity: animation, child: child),
      ),
    );
  }

  @override
  void dispose() {
    _ecgController.dispose();
    _glowController.dispose();
    _heartbeatCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgSplash,
      body: Stack(
        children: [
          // Ambient mesh gradients
          Positioned(
            top: -100,
            right: -100,
            child: Container(
              width: 300,
              height: 300,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(
                  colors: [
                    AppColors.bgCard.withValues(alpha: 0.4),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),
          Positioned(
            bottom: -80,
            left: -80,
            child: Container(
              width: 250,
              height: 250,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(
                  colors: [
                    AppColors.bgPrimary.withValues(alpha: 0.3),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),

          Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Logo with glow + heartbeat
                AnimatedBuilder(
                  animation: Listenable.merge([_glowController, _heartbeatCtrl]),
                  builder: (_, __) {
                    final glowOpacity = 0.15 + _glowController.value * 0.2;
                    final scale = 1.0 + _heartbeatCtrl.value * 0.04;
                    return Stack(
                      alignment: Alignment.center,
                      children: [
                        Container(
                          width: 100,
                          height: 100,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            boxShadow: [
                              BoxShadow(
                                color: AppColors.accentBeige
                                    .withValues(alpha: glowOpacity),
                                blurRadius: 40,
                                spreadRadius: 10,
                              ),
                            ],
                          ),
                        ),
                        Transform.scale(
                          scale: scale,
                          child: Image.asset(
                            kLogoPath,
                            width: 80,
                            height: 80,
                            fit: BoxFit.contain,
                            errorBuilder: (_, __, ___) => const Icon(
                              Icons.monitor_heart_rounded,
                              size: 60,
                              color: AppColors.accentBeige,
                            ),
                          ),
                        ),
                      ],
                    );
                  },
                ),

                const SizedBox(height: 32),

                // ECG line draws itself
                SizedBox(
                  width: 240,
                  height: 56,
                  child: AnimatedBuilder(
                    animation: _ecgController,
                    builder: (_, __) => CustomPaint(
                      painter: _EcgSplashPainter(
                        progress: _ecgController.value,
                        color: AppColors.accentBeige.withValues(alpha: 0.5),
                      ),
                    ),
                  ),
                ),

                const SizedBox(height: 24),

                // Live dot + Loading text
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    AnimatedBuilder(
                      animation: _glowController,
                      builder: (_, __) => Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: AppColors.accentBeige.withValues(alpha: 
                              0.4 + _glowController.value * 0.6),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Text(
                      'Loading Guardian Pulse...',
                      style: GoogleFonts.poppins(
                        color: const Color(0xFFF0E6D3),
                        fontSize: 17,
                        fontWeight: FontWeight.w500,
                        letterSpacing: 0.3,
                      ),
                    ),
                  ],
                ),

                const SizedBox(height: 20),

                // Three bouncing dots
                const _ThreeBouncingDots(),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _EcgSplashPainter extends CustomPainter {
  final double progress;
  final Color color;
  _EcgSplashPainter({required this.progress, required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2.5
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;

    canvas.save();
    canvas.clipRect(Rect.fromLTWH(0, 0, size.width * progress, size.height));

    final path = Path();
    final h = size.height / 2;
    final w = size.width;

    path.moveTo(0, h);
    path.lineTo(w * 0.15, h);
    path.quadraticBezierTo(w * 0.18, h - 6, w * 0.20, h);
    path.lineTo(w * 0.28, h);
    path.lineTo(w * 0.30, h + 4);
    path.lineTo(w * 0.33, h - size.height * 0.85);
    path.lineTo(w * 0.36, h + 6);
    path.quadraticBezierTo(w * 0.42, h - 8, w * 0.46, h);
    path.lineTo(w * 0.60, h);
    path.quadraticBezierTo(w * 0.63, h - 5, w * 0.65, h);
    path.lineTo(w * 0.73, h);
    path.lineTo(w * 0.75, h + 4);
    path.lineTo(w * 0.78, h - size.height * 0.85);
    path.lineTo(w * 0.81, h + 6);
    path.quadraticBezierTo(w * 0.87, h - 8, w * 0.91, h);
    path.lineTo(w, h);

    canvas.drawPath(path, paint);

    // Glow
    final glowPaint = Paint()
      ..color = color.withValues(alpha: 0.2)
      ..strokeWidth = 6
      ..style = PaintingStyle.stroke
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4);
    canvas.drawPath(path, glowPaint);

    canvas.restore();
  }

  @override
  bool shouldRepaint(_EcgSplashPainter old) => old.progress != progress;
}

class _ThreeBouncingDots extends StatefulWidget {
  const _ThreeBouncingDots();

  @override
  State<_ThreeBouncingDots> createState() => _ThreeBouncingDotsState();
}

class _ThreeBouncingDotsState extends State<_ThreeBouncingDots>
    with TickerProviderStateMixin {
  late List<AnimationController> _ctrls;

  @override
  void initState() {
    super.initState();
    _ctrls = List.generate(3, (i) {
      final ctrl = AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 600),
      );
      Future.delayed(Duration(milliseconds: i * 200), () {
        if (mounted) ctrl.repeat(reverse: true);
      });
      return ctrl;
    });
  }

  @override
  void dispose() {
    for (final c in _ctrls) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: _ctrls.map((ctrl) {
        return AnimatedBuilder(
          animation: ctrl,
          builder: (_, __) => Container(
            margin: const EdgeInsets.symmetric(horizontal: 3),
            width: 8,
            height: 8,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: AppColors.accentBeige
                  .withValues(alpha: 0.3 + ctrl.value * 0.7),
            ),
            transform: Matrix4.translationValues(
                0, -6 * ctrl.value, 0),
          ),
        );
      }).toList(),
    );
  }
}

// _AwaitingApprovalScreen removed — replaced by PendingAdminScreen
