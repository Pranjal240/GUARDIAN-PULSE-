import 'package:firebase_core/firebase_core.dart' show FirebaseOptions;
import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;

/// Firebase configuration for Guardian Pulse.
/// Generated from google-services.json values.
/// Run `flutterfire configure --project=guardian-pulse-1360c` to regenerate.
class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return android;
      case TargetPlatform.iOS:
        return ios;
      default:
        return android;
    }
  }

  static const FirebaseOptions android = FirebaseOptions(
    apiKey: 'AIzaSyARkbCtewc5z3LxwP_OCtvyPU6Oh2pAP_g',
    appId: '1:1058794098347:android:73acb402f34ea13e27b1ee',
    messagingSenderId: '1058794098347',
    projectId: 'guardian-pulse-1360c',
    databaseURL: 'https://guardian-pulse-1360c-default-rtdb.asia-southeast1.firebasedatabase.app',
    storageBucket: 'guardian-pulse-1360c.firebasestorage.app',
  );

  // iOS placeholder — update after adding iOS app in Firebase console
  static const FirebaseOptions ios = FirebaseOptions(
    apiKey: 'AIzaSyARkbCtewc5z3LxwP_OCtvyPU6Oh2pAP_g',
    appId: '1:1058794098347:ios:placeholder',
    messagingSenderId: '1058794098347',
    projectId: 'guardian-pulse-1360c',
    databaseURL: 'https://guardian-pulse-1360c-default-rtdb.asia-southeast1.firebasedatabase.app',
    storageBucket: 'guardian-pulse-1360c.firebasestorage.app',
    iosBundleId: 'com.guardianpulse.app',
  );
}
