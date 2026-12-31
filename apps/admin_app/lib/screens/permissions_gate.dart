import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/theme.dart';

/// First-run gate shown before login. Asks for location, notifications and
/// microphone access, then opens the app.
class PermissionsGate extends StatefulWidget {
  final Widget child;
  const PermissionsGate({super.key, required this.child});

  @override
  State<PermissionsGate> createState() => _PermissionsGateState();
}

class _PermissionsGateState extends State<PermissionsGate> {
  static const _askedKey = 'kaamdaar.admin.permissions-asked';
  bool _ready = false;
  bool _busy = false;
  bool _location = false;
  bool _notif = false;
  bool _mic = false;

  @override
  void initState() {
    super.initState();
    _check();
  }

  Future<void> _check() async {
    final prefs = await SharedPreferences.getInstance();
    if (prefs.getBool(_askedKey) == true) {
      if (mounted) setState(() => _ready = true);
      return;
    }
    final loc = await Permission.locationWhenInUse.status;
    final notif = await Permission.notification.status;
    final mic = await Permission.microphone.status;
    if (!mounted) return;
    setState(() {
      _location = loc.isGranted;
      _notif = notif.isGranted;
      _mic = mic.isGranted;
    });
  }

  Future<void> _allow() async {
    if (_busy) return;
    setState(() => _busy = true);
    final results = await [
      Permission.locationWhenInUse,
      Permission.notification,
      Permission.microphone,
    ].request();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_askedKey, true);
    if (!mounted) return;
    setState(() {
      _location = results[Permission.locationWhenInUse]?.isGranted ?? _location;
      _notif = results[Permission.notification]?.isGranted ?? _notif;
      _mic = results[Permission.microphone]?.isGranted ?? _mic;
      _busy = false;
      _ready = true;
    });
  }

  Future<void> _skip() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_askedKey, true);
    if (mounted) setState(() => _ready = true);
  }

  @override
  Widget build(BuildContext context) {
    if (_ready) return widget.child;
    return Scaffold(
      backgroundColor: KColors.navy,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                children: [
                  Container(
                    width: 84,
                    height: 84,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: .12),
                      borderRadius: BorderRadius.circular(26),
                    ),
                    child: const Icon(Icons.shield_outlined, color: Colors.white, size: 42),
                  ),
                  const SizedBox(height: 20),
                  const Text('Allow permissions to continue',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 8),
                  const Text(
                    'We need location, notifications and microphone access for live locations, booking alerts and voice support.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.white70, fontSize: 13, height: 1.5),
                  ),
                  const SizedBox(height: 22),
                  _row(Icons.location_on_outlined, 'Location', 'Show live provider and booking locations', _location),
                  const SizedBox(height: 10),
                  _row(Icons.notifications_outlined, 'Notifications', 'Send booking and payment updates', _notif),
                  const SizedBox(height: 10),
                  _row(Icons.mic_none_rounded, 'Microphone', 'Support voice commands', _mic),
                  const SizedBox(height: 24),
                  SizedBox(
                    width: double.infinity,
                    height: 52,
                    child: ElevatedButton(
                      onPressed: _busy ? null : _allow,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: KColors.navy,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        elevation: 0,
                      ),
                      child: _busy
                          ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: KColors.navy))
                          : const Text('Allow permissions', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                    ),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: TextButton(
                      onPressed: _busy ? null : _skip,
                      child: const Text('Continue without', style: TextStyle(color: Colors.white70)),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _row(IconData icon, String title, String subtitle, bool granted) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: .08),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: Colors.white.withValues(alpha: .14)),
      ),
      child: Row(
        children: [
          Icon(icon, color: Colors.white, size: 22),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(subtitle, style: const TextStyle(color: Colors.white60, fontSize: 11)),
              ],
            ),
          ),
          Icon(
            granted ? Icons.check_circle_rounded : Icons.radio_button_unchecked,
            color: granted ? const Color(0xFF4ADE80) : Colors.white30,
            size: 20,
          ),
        ],
      ),
    );
  }
}
