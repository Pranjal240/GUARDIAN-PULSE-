import 'package:flutter_riverpod/flutter_riverpod.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Extended Vitals Data Source
/// ══════════════════════════════════════════════════
/// This provides local fallback generation of advanced 
/// vitals that the website's `demo-data-seeder` simulates.

class ExtendedVitals {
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

  ExtendedVitals({
    this.spO2 = 98,
    this.hrv = 42,
    this.stress = 24,
    this.bodyTemp = 98.4,
    this.respRate = 16,
    this.bloodPressureSys = 118,
    this.bloodPressureDia = 76,
    this.heartRhythm = 92,
    this.tremorScore = 8,
    this.seizureRisk = 5,
    this.gaitStability = 88,
    this.panicScore = 12,
  });
}

// Generate deterministic seeded vitals based on user string
ExtendedVitals _generateBaseline(String userId) {
  int hash = 0;
  for (int i = 0; i < userId.length; i++) {
    hash = (hash << 5) - hash + userId.codeUnitAt(i);
    hash |= 0;
  }
  
  // Predictable pseudo-random variations based on userId char codes
  final offsetSpO2 = (hash % 4);      
  final offsetTemp = (hash % 15) / 10.0;
  final isStressed = hash % 5 == 0;
  final hasTremor = hash % 3 == 0;

  return ExtendedVitals(
    spO2: 96 + offsetSpO2.abs(),
    hrv: 30 + (hash % 30).abs(),
    stress: isStressed ? 65 : 15 + (hash % 10).abs(),
    bodyTemp: 97.8 + offsetTemp.abs(),
    respRate: 14 + (hash % 6).abs(),
    bloodPressureSys: 110 + (hash % 25).abs(),
    bloodPressureDia: 70 + (hash % 15).abs(),
    heartRhythm: 85 + (hash % 15).abs(),
    tremorScore: hasTremor ? 45 + (hash % 20).abs() : 5 + (hash % 10).abs(),
  );
}

final extendedVitalsProvider = Provider.family<ExtendedVitals, String>((ref, userId) {
  return _generateBaseline(userId);
});
