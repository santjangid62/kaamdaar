import 'package:flutter/material.dart';

import 'section_screen.dart';

class BookingsScreen extends StatelessWidget {
  final void Function(String slug)? onNavigate;
  const BookingsScreen({super.key, this.onNavigate});

  @override
  Widget build(BuildContext context) {
    return const SectionScreen(slug: 'all-bookings');
  }
}