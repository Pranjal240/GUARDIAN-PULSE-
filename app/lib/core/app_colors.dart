import 'package:flutter/material.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — App Colors
/// Exact design tokens from production website HTML
/// ══════════════════════════════════════════════════
class AppColors {
  AppColors._();

  // ── Backgrounds ──────────────────────────────────
  static const Color bgPrimary = Color(0xFF1C2B1E);
  static const Color bgCard = Color(0xFF2A3D2E);
  static const Color bgNav = Color(0xFF223026);
  static const Color bgInput = Color(0xFF111811);
  static const Color bgModal = Color(0xFF243529);
  static const Color bgSplash = Color(0xFF141A14);

  // ── Beige Accent System ─────────────────────────
  static const Color accentBeige = Color(0xFFD4B896);
  static const Color accentHover = Color(0xFFC4A882);
  static const Color accentMuted = Color(0xFFB89A6E);

  // ── Olive System ────────────────────────────────
  static const Color oliveHigh = Color(0xFF4A6741);
  static const Color oliveMid = Color(0xFF3D5738);
  static const Color oliveBright = Color(0xFF5B7F52);

  // ── Text ────────────────────────────────────────
  static const Color textPrimary = Color(0xFFF2E8D9);
  static const Color textSecond = Color(0xFFA8B5A2);
  static const Color textMuted = Color(0xFF6B7F67);

  // ── Status Colors ───────────────────────────────
  static const Color alertRed = Color(0xFFE05252);
  static const Color warnAmber = Color(0xFFE8A838);
  static const Color okGreen = Color(0xFF5CB85C);
  static const Color infoBlue = Color(0xFF5B9BD5);
  static const Color infoPurple = Color(0xFF9B7EC8);

  // ── Alert Type Colors ───────────────────────────
  static Color alertTypeColor(String type) {
    switch (type.toLowerCase()) {
      case 'cardiac':
        return alertRed;
      case 'seizure':
        return const Color(0xFFE8833A);
      case 'panic':
        return warnAmber;
      case 'parkinson_tremor':
        return infoBlue;
      case 'ptsd':
        return infoPurple;
      default:
        return alertRed;
    }
  }

  // ── Standard Card Decoration ────────────────────
  static BoxDecoration get cardBox => BoxDecoration(
        color: bgCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: accentBeige.withValues(alpha: 0.12)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.4),
            blurRadius: 24,
            offset: const Offset(0, 4),
          ),
        ],
      );

  static BoxDecoration get cardBoxCritical => BoxDecoration(
        color: bgCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: alertRed.withValues(alpha: 0.5)),
        boxShadow: [
          BoxShadow(color: alertRed.withValues(alpha: 0.25), blurRadius: 20),
        ],
      );

  // ── Beige Gradient ──────────────────────────────
  static const LinearGradient beigeGrad = LinearGradient(
    colors: [accentBeige, accentMuted],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  static const LinearGradient oliveGrad = LinearGradient(
    colors: [oliveHigh, oliveBright],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
}
