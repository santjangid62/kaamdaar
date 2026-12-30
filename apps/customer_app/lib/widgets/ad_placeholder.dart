import 'package:flutter/material.dart';

/// Dummy ad slot used to mark places where real ads can run later.
class AdPlaceholder extends StatelessWidget {
  final String label;
  const AdPlaceholder({super.key, this.label = 'Advertisement'});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 10),
      height: 90,
      decoration: BoxDecoration(
        color: const Color(0xFFF3F4F6),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFD1D5DB), style: BorderStyle.solid),
      ),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.campaign_outlined, color: Color(0xFF9CA3AF)),
            const SizedBox(height: 4),
            Text(label, style: const TextStyle(color: Color(0xFF6B7280), fontSize: 12)),
          ],
        ),
      ),
    );
  }
}