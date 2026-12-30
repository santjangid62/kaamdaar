/// Kaamdaar Provider theme — dark charcoal surfaces with flame orange accents.
library;

import 'package:flutter/material.dart' hide Text;
import './tr_text.dart';
import 'package:flutter/services.dart';

class PColors {
  // Same brand theme as the customer app (reference home screen): deep blue
  // primary on a soft grey-blue canvas, white rounded cards, orange accent.
  static const bg = Color(0xFFF4F6FA);
  static const card = Color(0xFFFFFFFF);
  static const cardAlt = Color(0xFFEEF3FB);
  static const border = Color(0xFFE2E8F2);
  static const text = Color(0xFF10213D);
  static const muted = Color(0xFF64748B);
  static const textDim = Color(0xFF94A3B8);

  static const green = Color(0xFF1E9E6A);
  static const greenDark = Color(0xFF1B3B6F);
  static const ink = Color(0xFF10213D);
  static const amber = Color(0xFF6B9BD1);
  static const red = Color(0xFFDC4545);
  static const blue = Color(0xFF1B3B6F);
  static const surface = Color(0xFFF4F6FA);
  static const flame = Color(0xFF1B3B6F);
  static const accent = Color(0xFF2B5CA8);
}

ThemeData providerTheme() {
  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: const ColorScheme.light(
      primary: PColors.flame,
      onPrimary: Colors.white,
      secondary: PColors.flame,
      surface: PColors.card,
      onSurface: PColors.text,
      error: PColors.red,
    ),
    scaffoldBackgroundColor: PColors.bg,
    canvasColor: PColors.bg,
    dividerColor: PColors.border,
    hintColor: PColors.muted,
  );
  return base.copyWith(
    appBarTheme: const AppBarTheme(
      backgroundColor: PColors.card,
      foregroundColor: PColors.blue,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      systemOverlayStyle: SystemUiOverlayStyle.dark,
      titleTextStyle: TextStyle(color: PColors.text, fontSize: 18, fontWeight: FontWeight.w600),
      iconTheme: IconThemeData(color: PColors.blue),
    ),
    textTheme: base.textTheme.apply(
      bodyColor: PColors.text,
      displayColor: PColors.text,
    ),
    iconTheme: const IconThemeData(color: PColors.text),
    dividerTheme: const DividerThemeData(color: PColors.border, thickness: 1),
    listTileTheme: const ListTileThemeData(
      textColor: PColors.text,
      iconColor: PColors.text,
      subtitleTextStyle: TextStyle(color: PColors.muted, fontSize: 12.5),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: PColors.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      titleTextStyle: const TextStyle(color: PColors.text, fontSize: 18, fontWeight: FontWeight.w500),
      contentTextStyle: const TextStyle(color: PColors.muted, fontSize: 13.5, height: 1.45),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: PColors.card,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: PColors.cardAlt,
      contentTextStyle: const TextStyle(color: PColors.text),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: PColors.card,
      hintStyle: const TextStyle(color: PColors.muted, fontSize: 13),
      labelStyle: const TextStyle(color: PColors.muted),
      prefixIconColor: PColors.muted,
      suffixIconColor: PColors.muted,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: PColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: PColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: PColors.blue, width: 1.8),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: PColors.flame,
        foregroundColor: Colors.white,
        disabledBackgroundColor: PColors.flame.withOpacity(.45),
        disabledForegroundColor: Colors.white70,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        textStyle: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: PColors.text,
        side: const BorderSide(color: PColors.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: PColors.flame),
    ),
    chipTheme: base.chipTheme.copyWith(
      backgroundColor: PColors.cardAlt,
      selectedColor: PColors.flame.withOpacity(.2),
      labelStyle: const TextStyle(color: PColors.text, fontSize: 12),
      side: const BorderSide(color: PColors.border),
    ),
    datePickerTheme: const DatePickerThemeData(
      backgroundColor: PColors.card,
      headerBackgroundColor: PColors.blue,
      headerForegroundColor: Colors.white,
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: PColors.flame),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: PColors.flame,
      foregroundColor: Colors.white,
    ),
  );
}

class PrimaryBtn extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool busy;
  final IconData? icon;
  final Color color;

  const PrimaryBtn({
    super.key,
    required this.label,
    this.onPressed,
    this.busy = false,
    this.icon,
    this.color = PColors.flame,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 52,
      child: ElevatedButton(
        onPressed: busy ? null : onPressed,
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          disabledBackgroundColor: color.withValues(alpha: .45),
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          textStyle: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w500),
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

class GhostBtn extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final Color color;
  const GhostBtn({
    super.key,
    required this.label,
    this.onPressed,
    this.color = PColors.text,
  });

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        foregroundColor: color,
        side: BorderSide(color: color.withValues(alpha: .4)),
        minimumSize: const Size.fromHeight(48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontWeight: FontWeight.w500),
      ),
      child: Text(label),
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
        color: PColors.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderColor ?? PColors.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: .10),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: DefaultTextStyle.merge(
        style: const TextStyle(color: PColors.text),
        child: IconTheme.merge(
          data: const IconThemeData(color: PColors.text),
          child: child,
        ),
      ),
    );
    if (onTap == null) return card;
    // InkWell paints its splash through Material; keep CardBox safe in every tab.
    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: card,
      ),
    );
  }
}

const jobStatusLabels = <String, String>{
  'dispatched': 'New request',
  'accepted': 'Accepted — go to customer',
  'scheduled': 'Scheduled',
  'enroute': 'On the way',
  'arrived': 'Arrived — start OTP',
  'in_progress': 'Service in progress',
  'pending_confirm': 'Waiting for customer OTP',
  'completed': 'Completed',
  'cancelled': 'Cancelled',
  'missed': 'Missed — no response',
  'rejected': 'Rejected by you',
};

Color jobStatusColor(String status) {
  switch (status) {
    case 'dispatched':
      return PColors.flame;
    case 'accepted':
    case 'scheduled':
      return PColors.blue;
    case 'enroute':
    case 'arrived':
      return const Color(0xFFA78BFA);
    case 'in_progress':
      return const Color(0xFF38BDF8);
    case 'pending_confirm':
      return const Color(0xFF22D3EE);
    case 'completed':
      return PColors.green;
    default:
      return PColors.red;
  }
}

class StatusChip extends StatelessWidget {
  final String status;
  const StatusChip({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    final c = jobStatusColor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: c.withValues(alpha: .16),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        jobStatusLabels[status] ?? status,
        style: TextStyle(color: c, fontSize: 11.5, fontWeight: FontWeight.w500),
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

/// 10% platform commission — same split the web uses.
int commissionOf(int amount) => (amount * 0.10).round();

String generateOtp() =>
    (1000 + DateTime.now().microsecondsSinceEpoch % 9000).toString();
