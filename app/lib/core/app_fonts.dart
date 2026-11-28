import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'app_colors.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — App Fonts
/// Inter for body, Poppins for headings, JetBrains Mono for numbers
/// ══════════════════════════════════════════════════
class AppFonts {
  AppFonts._();

  // ── Body / UI Text (Inter) ──────────────────────
  static TextStyle body({
    double size = 14,
    Color color = AppColors.textPrimary,
    FontWeight weight = FontWeight.normal,
  }) =>
      GoogleFonts.inter(fontSize: size, color: color, fontWeight: weight);

  static TextStyle bodySmall({Color? color}) => GoogleFonts.inter(
        fontSize: 12,
        color: color ?? AppColors.textSecond,
      );

  static TextStyle bodyMuted() => GoogleFonts.inter(
        fontSize: 12,
        color: AppColors.textMuted,
      );

  // ── Heading (Poppins) ───────────────────────────
  static TextStyle heading({
    double size = 18,
    Color color = AppColors.textPrimary,
    FontWeight weight = FontWeight.w600,
  }) =>
      GoogleFonts.poppins(fontSize: size, color: color, fontWeight: weight);

  static TextStyle headingLarge() => GoogleFonts.poppins(
        fontSize: 26,
        fontWeight: FontWeight.bold,
        color: AppColors.textPrimary,
      );

  static TextStyle headingScreen() => GoogleFonts.poppins(
        fontSize: 20,
        fontWeight: FontWeight.bold,
        color: AppColors.textPrimary,
      );

  static TextStyle sectionTitle() => GoogleFonts.poppins(
        fontSize: 16,
        fontWeight: FontWeight.w600,
        color: AppColors.textPrimary,
      );

  // ── BPM / Numeric (JetBrains Mono) ──────────────
  static TextStyle mono({
    double size = 32,
    Color color = AppColors.textPrimary,
    FontWeight weight = FontWeight.bold,
  }) =>
      GoogleFonts.jetBrainsMono(
        fontSize: size,
        color: color,
        fontWeight: weight,
        letterSpacing: -0.5,
        height: 1.0,
      );

  static TextStyle bpmHero({Color? color}) => GoogleFonts.jetBrainsMono(
        fontSize: 42,
        fontWeight: FontWeight.bold,
        color: color ?? AppColors.textPrimary,
        height: 1.0,
      );

  static TextStyle bpmCard({Color? color}) => GoogleFonts.jetBrainsMono(
        fontSize: 28,
        fontWeight: FontWeight.w500,
        color: color ?? AppColors.textPrimary,
        height: 1.0,
      );

  // ── Label Styles ────────────────────────────────
  static TextStyle label({Color? color}) => GoogleFonts.inter(
        fontSize: 11,
        fontWeight: FontWeight.w500,
        color: color ?? AppColors.textMuted,
        letterSpacing: 0.5,
      );

  static TextStyle chip() => GoogleFonts.inter(
        fontSize: 12,
        fontWeight: FontWeight.w500,
        color: AppColors.accentBeige,
      );

  // ── Button Text ─────────────────────────────────
  static TextStyle button({Color? color}) => GoogleFonts.poppins(
        fontSize: 15,
        fontWeight: FontWeight.w600,
        color: color ?? AppColors.bgPrimary,
      );
}
