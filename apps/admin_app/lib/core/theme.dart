import 'package:flutter/material.dart';

class KColors {
  static const navy = Color(0xFF1B3B6F);
  static const navySoft = Color(0xFF2B5CA8);
  static const flame = Color(0xFF2B5CA8);
  static const bg = Color(0xFFF4F6FA);
  static const card = Color(0xFFFFFFFF);
  static const cardAlt = Color(0xFFEEF3FB);
  static const border = Color(0xFFE2E8F2);
  static const text = Color(0xFF10213D);
  static const muted = Color(0xFF64748B);
  static const textDim = Color(0xFF94A3B8);
  static const green = Color(0xFF1E9E6A);
  static const red = Color(0xFFDC4545);
  static const amber = Color(0xFFC45100);
  static const orange = Color(0xFFEA7A1F);
  static const blue = Color(0xFF2B6CB0);
  static const purple = Color(0xFF7C4DDB);
  static const teal = Color(0xFF0E9F9A);
}

ThemeData kamTheme() {
  return ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(
      seedColor: KColors.navy,
      primary: KColors.navy,
      secondary: KColors.flame,
      surface: KColors.card,
      onSurface: KColors.text,
      error: KColors.red,
    ),
    scaffoldBackgroundColor: KColors.bg,
    appBarTheme: const AppBarTheme(
      backgroundColor: KColors.navy,
      foregroundColor: Colors.white,
      elevation: 0,
      centerTitle: false,
    ),
    cardColor: KColors.card,
    dividerColor: KColors.border,
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: KColors.card,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: KColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: KColors.navy, width: 1.8),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: KColors.navy,
        foregroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
  );
}

class PrimaryBtn extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool busy;
  const PrimaryBtn({super.key, required this.label, this.onPressed, this.busy = false});
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 48,
      child: ElevatedButton(
        onPressed: busy ? null : onPressed,
        child: busy
            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
            : Text(label),
      ),
    );
  }
}