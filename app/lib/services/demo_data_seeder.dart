import 'dart:async';
import 'dart:math';
import 'package:firebase_database/firebase_database.dart';
import 'database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Demo Data Seeder (Dart Port)
/// Mirrors website/src/lib/demo-data-seeder.ts precisely
/// ══════════════════════════════════════════════════

class PatientBaseline {
  final int spO2;
  final int hrv;
  final int stress;
  final double bodyTemp;
  final int respRate;
  final int bloodPressureSys;
  final int bloodPressureDia;
  final int heartRhythm;
  final int tremorScore;
  final int seizureRisk;
  final int gaitStability;
  final int panicScore;

  PatientBaseline({
    required this.spO2,
    required this.hrv,
    required this.stress,
    required this.bodyTemp,
    required this.respRate,
    required this.bloodPressureSys,
    required this.bloodPressureDia,
    required this.heartRhythm,
    required this.tremorScore,
    required this.seizureRisk,
    required this.gaitStability,
    required this.panicScore,
  });

  Map<String, dynamic> toMap() {
    return {
      'spO2': spO2,
      'hrv': hrv,
      'stress': stress,
      'bodyTemp': bodyTemp,
      'respRate': respRate,
      'bloodPressureSys': bloodPressureSys,
      'bloodPressureDia': bloodPressureDia,
      'heartRhythm': heartRhythm,
      'tremorScore': tremorScore,
      'seizureRisk': seizureRisk,
      'gaitStability': gaitStability,
      'panicScore': panicScore,
    };
  }
}

class PatientDemoState {
  int lastBpm;
  int targetBpm;
  int targetShiftCounter;
  final PatientBaseline baselineVitals;

  PatientDemoState({
    required this.lastBpm,
    required this.targetBpm,
    required this.targetShiftCounter,
    required this.baselineVitals,
  });
}

class DemoDataSeeder {
  DemoDataSeeder._();
  static final DemoDataSeeder instance = DemoDataSeeder._();

  final Map<String, PatientDemoState> _patientStates = {};
  Timer? _seederTimer;
  String? _currentSeederUserId;
  final Random _random = Random();

  /// Deterministic hash from userId (mirrors simpleHash in TS)
  int _simpleHash(String str) {
    int hash = 0;
    for (int i = 0; i < str.length; i++) {
      int c = str.codeUnitAt(i);
      hash = ((hash << 5) - hash + c) | 0;
    }
    return hash.abs();
  }

  /// Generates a unique baseline for each patient based on their userId
  PatientBaseline generatePatientBaseline(String userId) {
    final h = _simpleHash(userId);
    return PatientBaseline(
      spO2: 96 + (h % 4), // 96-99
      hrv: 36 + ((h >> 3) % 20), // 36-55
      stress: 18 + ((h >> 6) % 22), // 18-39
      bodyTemp: double.parse((97.8 + ((h >> 9) % 12) * 0.1).toStringAsFixed(1)),
      respRate: 14 + ((h >> 12) % 5), // 14-18
      bloodPressureSys: 112 + ((h >> 15) % 16), // 112-127
      bloodPressureDia: 70 + ((h >> 18) % 12), // 70-81
      heartRhythm: 85 + ((h >> 21) % 12), // 85-96
      tremorScore: 4 + ((h >> 24) % 10), // 4-13
      seizureRisk: 3 + ((h >> 27) % 8), // 3-10
      gaitStability: 82 + ((h >> 4) % 14), // 82-95
      panicScore: 8 + ((h >> 7) % 16), // 8-23
    );
  }

  PatientDemoState _getOrCreateState(String userId) {
    if (_patientStates.containsKey(userId)) {
      return _patientStates[userId]!;
    }

    final baseline = generatePatientBaseline(userId);
    final h = _simpleHash(userId);
    final startBpm = 68 + (h % 12); // 68-79 - resting range
    
    final state = PatientDemoState(
      lastBpm: startBpm,
      targetBpm: startBpm,
      targetShiftCounter: 15 + (h % 6), // first shift after 15-20 ticks
      baselineVitals: baseline,
    );
    _patientStates[userId] = state;
    return state;
  }

  /// Starts writing simulated ECG data to Firebase for the given patient.
  void startDemoDataSeeder(String userId) {
    if (_seederTimer != null && _currentSeederUserId != userId) {
      stopDemoDataSeeder();
    }
    if (_seederTimer != null) return; // Already running for this user

    _currentSeederUserId = userId;

    // Write initial reading immediately
    _writeDemoReading(userId);

    // Then write every 3 seconds
    _seederTimer = Timer.periodic(const Duration(seconds: 3), (_) {
      _writeDemoReading(userId);
    });
  }

  Future<void> _writeDemoReading(String userId) async {
    try {
      // Check if monitoring is disabled by admin before writing
      final snap = await FirebaseDatabase.instance.ref('users/$userId/monitorDisabled').get();
      if (snap.exists && snap.value == true) {
        return; // Monitor disabled
      }
      _doWriteDemoReading(userId);
    } catch (_) {
      // Fail-open for data seeding
      _doWriteDemoReading(userId);
    }
  }

  void _doWriteDemoReading(String userId) {
    final state = _getOrCreateState(userId);

    state.targetShiftCounter--;
    if (state.targetShiftCounter <= 0) {
      // Shift target BPM by ±5
      final shift = (_random.nextDouble() - 0.5) * 10;
      final h = _simpleHash(userId);
      final baseBpm = 68 + (h % 12);
      state.targetBpm = (baseBpm + shift).clamp(60, 90).round();
      state.targetShiftCounter = 15 + _random.nextInt(6);
    }

    // Move towards target with small drift
    double delta = (state.targetBpm - state.lastBpm) * 0.15;
    // Add tiny noise (±1)
    delta += (_random.nextDouble() - 0.5) * 2;

    state.lastBpm = (state.lastBpm + delta).round().clamp(55, 100);

    final reading = {
      'userId': userId,
      'bpm': state.lastBpm,
      'voltage': double.parse((0.8 + _random.nextDouble() * 0.4).toStringAsFixed(2)),
      'timestamp': ServerValue.timestamp,
      'isAnomaly': state.lastBpm > 100 || state.lastBpm < 55,
      'motionData': {
        'accelX': double.parse((_random.nextDouble() * 0.5 - 0.25).toStringAsFixed(3)),
        'accelY': double.parse((_random.nextDouble() * 0.3 - 0.15).toStringAsFixed(3)),
        'accelZ': double.parse((9.8 + _random.nextDouble() * 0.2 - 0.1).toStringAsFixed(3)),
      },
      'rrIntervals': List.generate(5, (_) => (800 + (_random.nextDouble() - 0.5) * 100).round()),
    };

    FirebaseDatabase.instance.ref('ecg_readings').push().set(reading).catchError((_) {});
  }

  // Maintains local drifting vitals state precisely following TS PatientDashboard logic
  Map<String, num>? _currentVitals;
  Timer? _vitalsDriftTimer;

  int _drift(num val, int min, int max, {int step = 1}) {
    final delta = (_random.nextDouble() - 0.5) * 2 * step;
    return (val + delta).round().clamp(min, max);
  }

  double _driftFloat(num val, double min, double max, {double step = 0.1}) {
    final delta = (_random.nextDouble() - 0.5) * 2 * step;
    return double.parse((val + delta).clamp(min, max).toStringAsFixed(1));
  }

  /// Calculates next simulated vitals tick
  void _performVitalsDrift() {
    if (_currentVitals == null) return;
    _currentVitals = {
      'spO2': _drift(_currentVitals!['spO2']!, 94, 100),
      'hrv': _drift(_currentVitals!['hrv']!, 30, 65),
      'stress': _drift(_currentVitals!['stress']!, 10, 60),
      'bodyTemp': _driftFloat(_currentVitals!['bodyTemp']!, 97.5, 99.2),
      'respRate': _drift(_currentVitals!['respRate']!, 12, 20),
      'bloodPressureSys': _drift(_currentVitals!['bloodPressureSys']!, 105, 135),
      'bloodPressureDia': _drift(_currentVitals!['bloodPressureDia']!, 65, 88),
      'heartRhythm': _drift(_currentVitals!['heartRhythm']!, 78, 98),
      'tremorScore': _drift(_currentVitals!['tremorScore']!, 2, 25),
      'seizureRisk': _drift(_currentVitals!['seizureRisk']!, 2, 20),
      'gaitStability': _drift(_currentVitals!['gaitStability']!, 75, 98),
      'panicScore': _drift(_currentVitals!['panicScore']!, 5, 35),
    };
  }

  /// Syncs patient's `lastVitals` object with the database.
  Future<void> syncVitalsToFirebase(String userId) async {
    if (_currentVitals == null) return;
    try {
      final snap = await FirebaseDatabase.instance.ref('users/$userId/monitorDisabled').get();
      final isDisabled = snap.exists && snap.value == true;

      await FirebaseDatabase.instance.ref('users/$userId').update({
        'lastActive': ServerValue.timestamp,
      });

      if (isDisabled) {
        final zeroed = {for (var k in _currentVitals!.keys) k: 0};
        await FirebaseDatabase.instance.ref('users/$userId/lastVitals').update({
          ...zeroed,
          'updatedAt': ServerValue.timestamp,
        });
      } else {
        await FirebaseDatabase.instance.ref('users/$userId/lastVitals').update({
          ..._currentVitals!,
          'updatedAt': ServerValue.timestamp,
        });
      }
    } catch (_) {}
  }

  /// Seeds initial demo vital data so admin Patients page shows vitals immediately
  Future<void> seedDemoVitals(String userId) async {
    try {
      final baseline = generatePatientBaseline(userId);

      // Initialize drifting vitals with baseline
      if (_currentVitals == null) {
        _currentVitals = baseline.toMap().cast<String, num>();
        // Start the periodic sync + drift
        _vitalsDriftTimer?.cancel();
        _vitalsDriftTimer = Timer.periodic(const Duration(seconds: 5), (_) {
          _performVitalsDrift();
          syncVitalsToFirebase(userId);
        });
      }

      final profileData = {
        'mode': 'normal',
        'lastActive': ServerValue.timestamp,
        'emergencyContact': '112',
        'lastVitals': {
          ...baseline.toMap(),
          'updatedAt': ServerValue.timestamp,
        },
      };

      await DatabaseService.instance.updateProfile(userId, profileData);
    } catch (_) {}
  }

  void stopDemoDataSeeder() {
    _seederTimer?.cancel();
    _seederTimer = null;
    _vitalsDriftTimer?.cancel();
    _vitalsDriftTimer = null;
    _currentVitals = null;
    _currentSeederUserId = null;
  }
}
