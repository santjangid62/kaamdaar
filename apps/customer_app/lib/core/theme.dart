/// Kaamdaar brand theme — light and dark palettes with flame orange accents.
library;
import 'package:flutter/material.dart' hide Text;
import './tr_text.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

class KColors {
  static bool _dark = false;
  static bool get isDark => _dark;
  static void setDark(bool value) => _dark = value;

  // Light palette follows the reference home screen: deep blue primary on a
  // soft grey-blue canvas with white rounded cards and an orange accent.
  static Color get bg => _dark ? const Color(0xFF0B1220) : const Color(0xFFF4F6FA);
  static Color get card => _dark ? const Color(0xFF111C2E) : const Color(0xFFFFFFFF);
  static Color get cardAlt => _dark ? const Color(0xFF16263D) : const Color(0xFFEEF3FB);
  static Color get border => _dark ? const Color(0xFF24364F) : const Color(0xFFE2E8F2);
  static Color get text => _dark ? const Color(0xFFE6EEF8) : const Color(0xFF10213D);
  static Color get muted => _dark ? const Color(0xFF9FB0C4) : const Color(0xFF64748B);
  static Color get textDim => _dark ? const Color(0xFF6B7C92) : const Color(0xFF94A3B8);
  /// Foreground accent for icons and text on cards — brighter in dark mode.
  static Color get accent => _dark ? const Color(0xFF8DB7F0) : navy;

  static const navy = Color(0xFF1B3B6F);
  static const navySoft = Color(0xFF2B5CA8);
  static const flame = Color(0xFF2B5CA8);
  static const flameDark = Color(0xFF1B3B6F);
  static const amber = Color(0xFF6B9BD1);
  static Color get offwhite => _dark ? const Color(0xFF0B1220) : const Color(0xFFF4F6FA);
  static const green = Color(0xFF1E9E6A);
  static const red = Color(0xFFDC4545);
  static const blue = Color(0xFF1B3B6F);
}

/// Persists the customer app light/dark preference and notifies the app shell.
class ThemeController {
  static const _key = 'kaamdaar.theme.dark';
  static final ValueNotifier<bool> notifier = ValueNotifier<bool>(false);

  static bool get isDark => notifier.value;

  static Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final dark = prefs.getBool(_key) ?? false;
      KColors.setDark(dark);
      notifier.value = dark;
    } catch (_) {
      // Keep the default light theme if preferences cannot be read.
    }
  }

  static Future<void> setDark(bool dark) async {
    KColors.setDark(dark);
    notifier.value = dark;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_key, dark);
    } catch (_) {
      // Theme still applies for this session.
    }
  }
}

ThemeData kamTheme() {
  final base = ThemeData(
    useMaterial3: true,
    brightness: KColors.isDark ? Brightness.dark : Brightness.light,
    colorScheme: ColorScheme.fromSeed(
      seedColor: KColors.navy,
      brightness: KColors.isDark ? Brightness.dark : Brightness.light,
      primary: KColors.navy,
      onPrimary: Colors.white,
      secondary: KColors.flame,
      surface: KColors.card,
      onSurface: KColors.text,
      error: KColors.red,
    ),
    scaffoldBackgroundColor: KColors.bg,
    canvasColor: KColors.bg,
    dividerColor: KColors.border,
    hintColor: KColors.muted,
  );
  return base.copyWith(
    appBarTheme: AppBarTheme(
      backgroundColor: KColors.card,
      foregroundColor: KColors.isDark ? KColors.text : KColors.navy,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      systemOverlayStyle: KColors.isDark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
      titleTextStyle: TextStyle(
        color: KColors.text,
        fontSize: 18,
        fontWeight: FontWeight.w600,
      ),
      iconTheme: IconThemeData(color: KColors.isDark ? KColors.text : KColors.navy),
    ),
    textTheme: base.textTheme.apply(
      bodyColor: KColors.text,
      displayColor: KColors.text,
    ),
    iconTheme: IconThemeData(color: KColors.text),
    dividerTheme: DividerThemeData(color: KColors.border, thickness: 1),
    listTileTheme: ListTileThemeData(
      textColor: KColors.text,
      iconColor: KColors.text,
      subtitleTextStyle: TextStyle(color: KColors.muted, fontSize: 12.5),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: KColors.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      titleTextStyle: TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.w500),
      contentTextStyle: TextStyle(color: KColors.muted, fontSize: 13.5, height: 1.45),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: KColors.card,
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: KColors.cardAlt,
      contentTextStyle: TextStyle(color: KColors.text),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: KColors.card,
      hintStyle: TextStyle(color: KColors.muted, fontSize: 13),
      labelStyle: TextStyle(color: KColors.muted),
      prefixIconColor: KColors.muted,
      suffixIconColor: KColors.muted,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: KColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: KColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: KColors.accent, width: 1.8),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: KColors.navy,
        foregroundColor: Colors.white,
        disabledBackgroundColor: KColors.navy.withOpacity(.40),
        disabledForegroundColor: Colors.white70,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: KColors.text,
        side: BorderSide(color: KColors.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: KColors.accent),
    ),
    chipTheme: base.chipTheme.copyWith(
      backgroundColor: KColors.cardAlt,
      selectedColor: KColors.flame.withOpacity(.2),
      labelStyle: TextStyle(color: KColors.text, fontSize: 12),
      side: BorderSide(color: KColors.border),
    ),
    datePickerTheme: DatePickerThemeData(
      backgroundColor: KColors.card,
      headerBackgroundColor: KColors.navy,
      headerForegroundColor: Colors.white,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: KColors.navy),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: KColors.navy,
      foregroundColor: Colors.white,
    ),
  );
}

/// Full-width brand CTA.
class PrimaryBtn extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool busy;
  final IconData? icon;

  const PrimaryBtn({
    super.key,
    required this.label,
    this.onPressed,
    this.busy = false,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 54,
      child: ElevatedButton(
        onPressed: busy ? null : onPressed,
        style: ElevatedButton.styleFrom(
          backgroundColor: KColors.navy,
          foregroundColor: Colors.white,
          disabledBackgroundColor: KColors.navy.withOpacity(.42),
          elevation: 1,
          shadowColor: KColors.navy.withOpacity(.18),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500, letterSpacing: .1),
        ),
        child: busy
            ? const SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
              )
            : Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                if (icon != null) ...[Icon(icon, size: 18), const SizedBox(width: 8)],
                Text(label),
              ]),
      ),
    );
  }
}

/// Outlined secondary button.
class GhostBtn extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final Color? color;

  const GhostBtn({super.key, required this.label, this.onPressed, this.color});

  @override
  Widget build(BuildContext context) {
    final c = color ?? KColors.text;
    return OutlinedButton(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        foregroundColor: c,
        side: BorderSide(color: c.withOpacity(.4)),
        minimumSize: const Size.fromHeight(48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontWeight: FontWeight.w500),
      ),
      child: Text(label),
    );
  }
}

/// Dispatch status → label + colour (same vocabulary as the web app).
const kStatusLabels = <String, String>{
  'dispatched': 'Finding your Pro…',
  'accepted': 'Pro assigned',
  'scheduled': 'Scheduled',
  'enroute': 'On the way',
  'arrived': 'Arrived',
  'in_progress': 'Service started',
  'pending_confirm': 'Awaiting your confirmation',
  'completed': 'Completed',
  'cancelled': 'Cancelled',
};

Color kStatusColor(String status) {
  switch (status) {
    case 'dispatched':
      return KColors.blue;
    case 'accepted':
    case 'scheduled':
      return KColors.flame;
    case 'enroute':
    case 'arrived':
      return const Color(0xFFA78BFA);
    case 'in_progress':
      return const Color(0xFF38BDF8);
    case 'pending_confirm':
      return const Color(0xFF22D3EE);
    case 'completed':
      return KColors.green;
    default:
      return KColors.red;
  }
}

class StatusChip extends StatelessWidget {
  final String status;
  const StatusChip({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    final c = kStatusColor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: c.withOpacity(.16),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        kStatusLabels[status] ?? status,
        style: TextStyle(color: c, fontSize: 12, fontWeight: FontWeight.w500),
      ),
    );
  }
}

class CardBox extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? borderColor;

  const CardBox({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.onTap,
    this.borderColor,
  });

  @override
  Widget build(BuildContext context) {
    final card = Container(
      width: double.infinity,
      padding: padding,
      decoration: BoxDecoration(
        color: KColors.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderColor ?? KColors.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(KColors.isDark ? .32 : .10),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: DefaultTextStyle.merge(
        style: TextStyle(color: KColors.text),
        child: IconTheme.merge(
          data: IconThemeData(color: KColors.text),
          child: child,
        ),
      ),
    );
    if (onTap == null) return card;
    // InkWell needs a Material ancestor for its splash and tap feedback.
    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: card,
      ),
    );
  }
}

/// Rounded icon container used across cards, tiles and form fields.
class IconBox extends StatelessWidget {
  final IconData icon;
  final Color color;
  final double size;
  final double iconSize;
  final double radius;
  final double tint;
  final Color? backgroundColor;

  const IconBox({
    super.key,
    required this.icon,
    required this.color,
    this.size = 38,
    this.iconSize = 20,
    this.radius = 11,
    this.tint = 0.12,
    this.backgroundColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: backgroundColor ?? color.withValues(alpha: tint),
        borderRadius: BorderRadius.circular(radius),
      ),
      child: Icon(icon, color: color, size: iconSize),
    );
  }
}

String rupees(num v) => '₹${v.toStringAsFixed(0)}';
