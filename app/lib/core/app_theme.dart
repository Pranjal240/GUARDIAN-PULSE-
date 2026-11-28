import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'app_colors.dart';
import 'app_constants.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — App Theme
/// Full ThemeData matching production website exactly
/// ══════════════════════════════════════════════════
class AppTheme {
  AppTheme._();

  static ThemeData get dark => ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        scaffoldBackgroundColor: AppColors.bgPrimary,
        colorScheme: const ColorScheme.dark(
          primary: AppColors.accentBeige,
          secondary: AppColors.oliveHigh,
          surface: AppColors.bgCard,
          error: AppColors.alertRed,
        ),

        // ── Typography ──────────────────────────────
        textTheme:
            GoogleFonts.interTextTheme(ThemeData.dark().textTheme).apply(
          bodyColor: AppColors.textPrimary,
          displayColor: AppColors.textPrimary,
        ),

        // ── AppBar ──────────────────────────────────
        appBarTheme: AppBarTheme(
          backgroundColor: AppColors.bgNav,
          elevation: 0,
          scrolledUnderElevation: 0,
          centerTitle: true,
          iconTheme: const IconThemeData(color: AppColors.accentBeige),
          titleTextStyle: GoogleFonts.poppins(
            color: AppColors.textPrimary,
            fontSize: 18,
            fontWeight: FontWeight.w600,
          ),
        ),

        // ── Bottom Nav ──────────────────────────────
        bottomNavigationBarTheme: const BottomNavigationBarThemeData(
          backgroundColor: AppColors.bgNav,
          selectedItemColor: AppColors.accentBeige,
          unselectedItemColor: AppColors.textMuted,
          type: BottomNavigationBarType.fixed,
          elevation: 0,
        ),

        // ── Drawer ──────────────────────────────────
        drawerTheme: const DrawerThemeData(
          backgroundColor: AppColors.bgNav,
          elevation: 0,
        ),

        // ── Cards ───────────────────────────────────
        cardTheme: CardThemeData(
          color: AppColors.bgCard,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(kCardRadius),
            side: BorderSide(color: AppColors.accentBeige.withValues(alpha: 0.12)),
          ),
          margin: EdgeInsets.zero,
        ),

        // ── Elevated Button ─────────────────────────
        elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
            backgroundColor: AppColors.accentBeige,
            foregroundColor: AppColors.bgPrimary,
            minimumSize: const Size(double.infinity, 52),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(kBtnRadius),
            ),
            textStyle: GoogleFonts.poppins(
              fontWeight: FontWeight.w600,
              fontSize: 15,
            ),
            elevation: 0,
          ),
        ),

        // ── Outlined Button ─────────────────────────
        outlinedButtonTheme: OutlinedButtonThemeData(
          style: OutlinedButton.styleFrom(
            foregroundColor: AppColors.accentBeige,
            side: const BorderSide(color: AppColors.accentBeige, width: 1.5),
            minimumSize: const Size(double.infinity, 52),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(kBtnRadius),
            ),
          ),
        ),

        // ── Text Button ─────────────────────────────
        textButtonTheme: TextButtonThemeData(
          style: TextButton.styleFrom(
            foregroundColor: AppColors.accentBeige,
          ),
        ),

        // ── Input Fields ────────────────────────────
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: AppColors.bgInput,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(kInputRadius),
            borderSide:
                BorderSide(color: AppColors.accentBeige.withValues(alpha: 0.2)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(kInputRadius),
            borderSide:
                BorderSide(color: AppColors.accentBeige.withValues(alpha: 0.15)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(kInputRadius),
            borderSide:
                const BorderSide(color: AppColors.accentBeige, width: 1.5),
          ),
          errorBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(kInputRadius),
            borderSide: const BorderSide(color: AppColors.alertRed),
          ),
          hintStyle:
              GoogleFonts.inter(color: AppColors.textMuted, fontSize: 14),
          labelStyle: const TextStyle(color: AppColors.accentBeige),
        ),

        // ── Divider ─────────────────────────────────
        dividerColor: AppColors.oliveMid,

        // ── Switch ──────────────────────────────────
        switchTheme: SwitchThemeData(
          thumbColor: WidgetStateProperty.resolveWith((s) =>
              s.contains(WidgetState.selected)
                  ? AppColors.accentBeige
                  : AppColors.textMuted),
          trackColor: WidgetStateProperty.resolveWith((s) =>
              s.contains(WidgetState.selected)
                  ? AppColors.accentBeige.withValues(alpha: 0.4)
                  : AppColors.oliveMid),
        ),

        // ── Slider ──────────────────────────────────
        sliderTheme: const SliderThemeData(
          activeTrackColor: AppColors.accentBeige,
          thumbColor: AppColors.accentBeige,
          inactiveTrackColor: AppColors.oliveMid,
        ),

        // ── Checkbox ────────────────────────────────
        checkboxTheme: CheckboxThemeData(
          checkColor: WidgetStateProperty.all(AppColors.bgPrimary),
          fillColor: WidgetStateProperty.resolveWith((s) =>
              s.contains(WidgetState.selected)
                  ? AppColors.accentBeige
                  : Colors.transparent),
          side: const BorderSide(color: AppColors.accentBeige),
        ),

        // ── Tab Bar ─────────────────────────────────
        tabBarTheme: TabBarThemeData(
          labelColor: AppColors.accentBeige,
          unselectedLabelColor: AppColors.textMuted,
          indicatorColor: AppColors.accentBeige,
          labelStyle: GoogleFonts.poppins(
              fontWeight: FontWeight.w600, fontSize: 14),
          unselectedLabelStyle: GoogleFonts.poppins(
              fontWeight: FontWeight.w400, fontSize: 14),
        ),
      );
}
