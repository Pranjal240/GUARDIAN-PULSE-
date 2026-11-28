import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:clerk_flutter/clerk_flutter.dart';

import 'firebase_options.dart';
import 'core/app_theme.dart';
import 'core/app_constants.dart';
import 'services/database_service.dart';
import 'services/alert_service.dart';
import 'screens/splash_screen.dart';

/// ═══════════════════════════════════════════════════
/// Guardian Pulse — Main Entry
/// Firebase + Clerk + Riverpod initialization
/// ═══════════════════════════════════════════════════
void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Lock to portrait
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
    DeviceOrientation.portraitDown,
  ]);

  // Status bar style
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    systemNavigationBarColor: Color(0xFF223026),
    systemNavigationBarIconBrightness: Brightness.light,
  ));

  // Firebase init
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  // Database service init
  DatabaseService.instance.init();

  // Alert service init
  await AlertService.instance.init();

  runApp(
    ProviderScope(
      child: ClerkAuth(
        config: ClerkAuthConfig(
          publishableKey: kClerkPublishableKey,
        ),
        child: const GuardianPulseApp(),
      ),
    ),
  );
}

class GuardianPulseApp extends StatelessWidget {
  const GuardianPulseApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Guardian Pulse',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.dark,
      home: const SplashScreen(),
    );
  }
}
