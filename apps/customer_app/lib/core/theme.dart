/// Kaamdaar brand theme — dark charcoal surfaces with flame orange accents.
library;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class KColors {
  // Web brand palette (light theme) — matches kaamdaar/src/app/globals.css
  static const bg = Color(0xFFF5FAFF);
  static const card = Color(0xFFFFFFFF);
  static const cardAlt = Color(0xFFEDF7FF);
  static const border = Color(0xFFC9D9EC);
  static const text = Color(0xFF071B30);
  static const muted = Color(0xFF5A687B);
  static const textDim = Color(0xFF94A3B8);

  static const navy = Color(0xFF001C3C);
  static const navySoft = Color(0xFF0043AD);
  static const flame = Color(0xFFFF7D00);
  static const flameDark = Color(0xFFE89A00);
  static const amber = Color(0xFFFFCD38);
  static const offwhite = Color(0xFFF5FAFF);
  static const green = Color(0xFF03A878);
  static const red = Color(0xFFDC4545);
  static const blue = Color(0xFF0050BB);
}

ThemeData kamTheme() {
  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: const ColorScheme.light(
      primary: KColors.flame,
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
    appBarTheme: const AppBarTheme(
      backgroundColor: KColors.navy,
      foregroundColor: Colors.white,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      systemOverlayStyle: SystemUiOverlayStyle.light,
      titleTextStyle: TextStyle(
        color: Colors.white,
        fontSize: 18,
        fontWeight: FontWeight.w700,
      ),
      iconTheme: IconThemeData(color: Colors.white),
    ),
    textTheme: base.textTheme.apply(
      bodyColor: KColors.text,
      displayColor: KColors.text,
    ),
    iconTheme: const IconThemeData(color: KColors.text),
    dividerTheme: const DividerThemeData(color: KColors.border, thickness: 1),
    listTileTheme: const ListTileThemeData(
      textColor: KColors.text,
      iconColor: KColors.text,
      subtitleTextStyle: TextStyle(color: KColors.muted, fontSize: 12.5),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: KColors.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      titleTextStyle: const TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.w700),
      contentTextStyle: const TextStyle(color: KColors.muted, fontSize: 13.5, height: 1.45),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: KColors.card,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: KColors.cardAlt,
      contentTextStyle: const TextStyle(color: KColors.text),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: KColors.card,
      hintStyle: const TextStyle(color: KColors.muted, fontSize: 13),
      labelStyle: const TextStyle(color: KColors.muted),
      prefixIconColor: KColors.muted,
      suffixIconColor: KColors.muted,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: KColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: KColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: KColors.flame, width: 1.8),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: KColors.flame,
        foregroundColor: Colors.white,
        disabledBackgroundColor: KColors.flame.withOpacity(.45),
        disabledForegroundColor: Colors.white70,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        textStyle: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: KColors.text,
        side: const BorderSide(color: KColors.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: KColors.flame),
    ),
    chipTheme: base.chipTheme.copyWith(
      backgroundColor: KColors.cardAlt,
      selectedColor: KColors.flame.withOpacity(.2),
      labelStyle: const TextStyle(color: KColors.text, fontSize: 12),
      side: const BorderSide(color: KColors.border),
    ),
    datePickerTheme: const DatePickerThemeData(
      backgroundColor: KColors.card,
      headerBackgroundColor: KColors.navy,
      headerForegroundColor: Colors.white,
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: KColors.flame),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: KColors.flame,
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
          backgroundColor: KColors.flame,
          foregroundColor: Colors.white,
          disabledBackgroundColor: KColors.flame.withOpacity(.48),
          elevation: 2,
          shadowColor: KColors.flame.withOpacity(.24),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, letterSpacing: .1),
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
  final Color color;

  const GhostBtn({super.key, required this.label, this.onPressed, this.color = KColors.text});

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        foregroundColor: color,
        side: BorderSide(color: color.withOpacity(.4)),
        minimumSize: const Size.fromHeight(48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontWeight: FontWeight.w700),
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
        style: TextStyle(color: c, fontSize: 12, fontWeight: FontWeight.w600),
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
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: borderColor ?? KColors.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(.18),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: DefaultTextStyle.merge(
        style: const TextStyle(color: KColors.text),
        child: IconTheme.merge(
          data: const IconThemeData(color: KColors.text),
          child: child,
        ),
      ),
    );
    if (onTap == null) return card;
    // InkWell needs a Material ancestor for its splash and tap feedback.
    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: card,
      ),
    );
  }
}

String rupees(num v) => '₹${v.toStringAsFixed(0)}';
