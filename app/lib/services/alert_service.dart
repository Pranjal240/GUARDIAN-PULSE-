import 'dart:async';
import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import '../core/app_colors.dart';
import '../core/app_constants.dart';
import 'api_service.dart';
import 'location_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Alert Service
/// Emergency alert dialog + escalation logic
/// ══════════════════════════════════════════════════
class AlertService {
  AlertService._();
  static final AlertService instance = AlertService._();

  final _notifications = FlutterLocalNotificationsPlugin();
  StreamSubscription? _subscription;
  bool _isShowingDialog = false;

  Future<void> init() async {
    const androidSettings =
        AndroidInitializationSettings('@mipmap/ic_launcher');
    const iosSettings = DarwinInitializationSettings();
    await _notifications.initialize(
      const InitializationSettings(
          android: androidSettings, iOS: iosSettings),
    );
  }

  void startListening(String userId, BuildContext context) {
    _subscription?.cancel();
    _subscription = FirebaseDatabase.instance
        .ref(kDbAlerts)
        .orderByChild('userId')
        .equalTo(userId)
        .onChildAdded
        .listen((event) async {
      final data =
          Map<String, dynamic>.from(event.snapshot.value as Map? ?? {});
      if (data['status'] == 'pending') {
        await _showNotification(data);
        if (context.mounted && !_isShowingDialog) {
          _showEmergencyDialog(
              context, data, event.snapshot.key ?? '');
        }
      }
    });
  }

  void stopListening() {
    _subscription?.cancel();
    _subscription = null;
  }

  Future<void> _showNotification(Map<String, dynamic> alertData) async {
    const details = NotificationDetails(
      android: AndroidNotificationDetails(
        'guardian_pulse_alerts',
        'Guardian Pulse Alerts',
        channelDescription: 'Emergency medical alerts',
        importance: Importance.max,
        priority: Priority.high,
        color: Color(0xFFE05252),
        playSound: true,
        enableVibration: true,
      ),
    );
    await _notifications.show(
      DateTime.now().millisecondsSinceEpoch ~/ 1000,
      '🚨 ${alertData['alertType'] ?? 'Medical Alert'}',
      'Guardian Pulse detected an emergency condition.',
      details,
    );
  }

  void _showEmergencyDialog(
    BuildContext context,
    Map<String, dynamic> alertData,
    String alertId,
  ) {
    _isShowingDialog = true;
    final alertType = alertData['alertType'] as String? ?? 'Medical Emergency';
    final alertColor = AppColors.alertTypeColor(alertType);

    // Start location tracking
    LocationService.instance.startTracking(alertId);

    showGeneralDialog(
      context: context,
      barrierDismissible: false,
      pageBuilder: (ctx, anim, anim2) {
        return _EmergencyAlertDialog(
          alertData: alertData,
          alertId: alertId,
          alertType: alertType,
          alertColor: alertColor,
          onDismiss: () {
            _isShowingDialog = false;
            LocationService.instance.stopTracking();
            Navigator.of(ctx).pop();
          },
        );
      },
    ).then((_) => _isShowingDialog = false);
  }
}

class _EmergencyAlertDialog extends StatefulWidget {
  final Map<String, dynamic> alertData;
  final String alertId;
  final String alertType;
  final Color alertColor;
  final VoidCallback onDismiss;

  const _EmergencyAlertDialog({
    required this.alertData,
    required this.alertId,
    required this.alertType,
    required this.alertColor,
    required this.onDismiss,
  });

  @override
  State<_EmergencyAlertDialog> createState() => _EmergencyAlertDialogState();
}

class _EmergencyAlertDialogState extends State<_EmergencyAlertDialog>
    with SingleTickerProviderStateMixin {
  late AnimationController _pulseCtrl;
  int _remainingSeconds = kAlertTimeoutSec;
  Timer? _countdownTimer;
  int _phase = 1;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    )..repeat(reverse: true);

    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      setState(() {
        _remainingSeconds--;
        if (_remainingSeconds <= 0) {
          if (_phase == 1) {
            _phase = 2;
            _remainingSeconds = kEscalationTimeoutSec;
          } else if (_phase == 2) {
            _phase = 3;
            _remainingSeconds = 0;
            t.cancel();
          }
        }
      });
    });
  }

  @override
  void dispose() {
    _pulseCtrl.dispose();
    _countdownTimer?.cancel();
    super.dispose();
  }

  String get _timeDisplay {
    final m = _remainingSeconds ~/ 60;
    final s = _remainingSeconds % 60;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  Color get _countdownColor {
    if (_remainingSeconds < 30) return AppColors.alertRed;
    if (_remainingSeconds < 60) return AppColors.warnAmber;
    return AppColors.okGreen;
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      child: Scaffold(
        backgroundColor: AppColors.bgPrimary,
        body: AnimatedBuilder(
          animation: _pulseCtrl,
          builder: (_, __) => Container(
            decoration: BoxDecoration(
              border: Border.all(
                color: widget.alertColor
                    .withValues(alpha: 0.3 + _pulseCtrl.value * 0.5),
                width: 4,
              ),
            ),
            child: SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    // Warning icon
                    Transform.scale(
                      scale: 1.0 + _pulseCtrl.value * 0.2,
                      child: Icon(
                        Icons.warning_amber_rounded,
                        size: 80,
                        color: widget.alertColor,
                      ),
                    ),
                    const SizedBox(height: 24),

                    // Title
                    Text(
                      _phase == 1
                          ? '⚠️ ${widget.alertType} Detected'
                          : _phase == 2
                              ? 'Notifying Emergency Contacts...'
                              : 'Contacting Emergency Services',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 24,
                        fontWeight: FontWeight.bold,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 16),

                    // Description
                    Text(
                      _phase == 1
                          ? 'An abnormal pattern has been detected. If you are okay, please tap the button below.'
                          : _phase == 2
                              ? 'Your emergency contacts have been notified.'
                              : 'Emergency services are being contacted.',
                      style: const TextStyle(
                        color: AppColors.textSecond,
                        fontSize: 16,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 40),

                    // Countdown
                    if (_remainingSeconds > 0) ...[
                      SizedBox(
                        width: 120,
                        height: 120,
                        child: Stack(
                          alignment: Alignment.center,
                          children: [
                            CircularProgressIndicator(
                              value: _phase == 1
                                  ? _remainingSeconds / kAlertTimeoutSec
                                  : _remainingSeconds /
                                      kEscalationTimeoutSec,
                              strokeWidth: 8,
                              backgroundColor:
                                  AppColors.oliveMid.withValues(alpha: 0.3),
                              valueColor: AlwaysStoppedAnimation(
                                  _countdownColor),
                            ),
                            Text(
                              _timeDisplay,
                              style: TextStyle(
                                color: _countdownColor,
                                fontSize: 28,
                                fontWeight: FontWeight.bold,
                                fontFamily: 'monospace',
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 40),
                    ],

                    // I'm Okay button
                    SizedBox(
                      width: double.infinity,
                      height: 60,
                      child: ElevatedButton.icon(
                        onPressed: () async {
                          try {
                            await ApiService.resolveAlert(widget.alertId);
                          } catch (_) {}
                          widget.onDismiss();
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text(
                                    '✓ Alert dismissed. Stay safe!'),
                                backgroundColor: AppColors.okGreen,
                              ),
                            );
                          }
                        },
                        icon: const Icon(Icons.check_circle, size: 28),
                        label: Text(
                          _phase == 1
                              ? "I'M OKAY ✓"
                              : "I'M OKAY — STOP ESCALATION",
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.okGreen,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
