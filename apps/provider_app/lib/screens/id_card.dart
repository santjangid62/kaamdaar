/// Provider ID Card & unique QR — a dedicated section inside the Provider app.
library;

import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'dart:async';

import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';

class IdCardTab extends StatefulWidget {
  const IdCardTab({super.key});

  @override
  State<IdCardTab> createState() => _IdCardTabState();
}

class _IdCardTabState extends State<IdCardTab> {
  ProviderItem? _me;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final user = await Api.restoreSession();
      if (user == null) {
        if (mounted) setState(() { _loading = false; _error = 'Please log in again.'; });
        return;
      }
      final me = await Api.me(user.phone);
      if (!mounted) return;
      setState(() {
        _me = me;
        _loading = false;
        _error = me == null ? 'Provider profile not found.' : null;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = e.toString();
        });
      }
    }
  }

  String get _idCardNumber {
    final suffix = (_me?.id ?? '').replaceAll(RegExp(r'[^A-Za-z0-9]'), '');
    final tail = suffix.length > 6 ? suffix.substring(suffix.length - 6) : suffix;
    return 'KMD-PRO-${tail.toUpperCase()}';
  }

  @override
  Widget build(BuildContext context) {
    final p = _me;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 110),
          children: [
            Row(
              children: [
                IconBox(icon: Icons.badge_rounded, color: PColors.blue, size: 46, iconSize: 22, radius: 14, tint: 0.12),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('ID Card & Unique QR', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w500, color: PColors.text)),
                    Text('Scan karke koi bhi aapki verification dekh sakta hai', style: TextStyle(fontSize: 11.5, color: PColors.muted)),
                  ]),
                ),
                IconButton(onPressed: _load, icon: const Icon(Icons.refresh)),
              ],
            ),
            const SizedBox(height: 14),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 48),
                child: Center(child: CircularProgressIndicator(color: PColors.green)),
              )
            else if (_error != null)
              CardBox(child: Text(_error!, style: TextStyle(color: PColors.red)))
            else if (p != null) ...[
              if (p.qrCode.isEmpty)
                CardBox(
                  borderColor: PColors.amber.withValues(alpha: .6),
                  child: Text(
                    'Aapka unique QR abhi generate nahi hua. Kaamdaar Admin apna QR generate karke ID card de sakta hai.',
                    style: TextStyle(fontSize: 12.5, color: PColors.muted),
                  ),
                )
              else
                CardBox(
                  padding: const EdgeInsets.all(0),
                  child: Column(children: [
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 18),
                      decoration: const BoxDecoration(
                        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
                        gradient: LinearGradient(
                          colors: [Color(0xFF071B30), Color(0xFF0E2E52), Color(0xFF12406F)],
                          begin: Alignment.centerLeft,
                          end: Alignment.centerRight,
                        ),
                      ),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          const Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('KAAMDAAR', style: TextStyle(fontSize: 10, letterSpacing: 3, color: Color(0xFF6B9BD1))),
                              Text('PROFESSIONAL ID CARD', style: TextStyle(fontSize: 13, fontWeight: FontWeight.normal, color: Colors.white)),
                            ]),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(999),
                              color: const Color(0x2EFBBF24),
                              border: Border.all(color: const Color(0x99FBBF24)),
                            ),
                            child: const Text('Verified Pro', style: TextStyle(fontSize: 9, color: Color(0xFFFCD34D))),
                          ),
                        ]),
                        const SizedBox(height: 16),
                        Row(children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(16),
                            child: p.profilePhoto.isNotEmpty
                                ? Image.network(Api.assetUrl(p.profilePhoto), width: 74, height: 74, fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) => _photoFallback(p.name))
                                : _photoFallback(p.name),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(p.name, style: const TextStyle(fontSize: 18.5, color: Colors.white, fontWeight: FontWeight.w500, height: 1.2), maxLines: 2, softWrap: true, overflow: TextOverflow.ellipsis),
                              const SizedBox(height: 4),
                              Text(_idCardNumber, style: const TextStyle(fontSize: 10.5, letterSpacing: 1.1, color: Color(0xFFFDE68A), fontFamily: 'monospace')),
                              const SizedBox(height: 8),
                              Wrap(spacing: 6, runSpacing: 6, children: [
                                _badge(p.verified ? 'ID Verified' : 'ID Pending', p.verified ? const Color(0xFF34D399) : Colors.white70),
                                _badge(p.policeVerified ? 'Police Verified' : 'Police Pending', p.policeVerified ? const Color(0xFF7DD3FC) : Colors.white70),
                              ]),
                            ]),
                          ),
                        ]),
                      ]),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              _info('Services', p.services.isEmpty ? '—' : p.services.join(', ')),
                              const SizedBox(height: 8),
                              _info('Service Areas', p.city.isEmpty ? '—' : p.city),
                              const SizedBox(height: 8),
                              _info('Mobile', p.phone.isEmpty ? '—' : p.phone),
                              const SizedBox(height: 8),
                              _info('Email', p.email.isEmpty ? '—' : p.email),
                              const SizedBox(height: 8),
                              _info('Emergency Contact', p.emergencyContact.isEmpty ? '—' : p.emergencyContact),
                            ]),
                          ),
                          const SizedBox(width: 10),
                          Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: PColors.cardAlt,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: PColors.border),
                            ),
                            child: Column(children: [
                              Image.network(
                                '${Api.baseUrl}/api/providers/qr/${Uri.encodeComponent(p.qrCode)}',
                                width: 88,
                                height: 88,
                                fit: BoxFit.contain,
                                errorBuilder: (_, __, ___) => const SizedBox(
                                  width: 88, height: 88,
                                  child: Center(child: Icon(Icons.qr_code_2, size: 52, color: PColors.muted)),
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text('SCAN TO VERIFY', style: TextStyle(fontSize: 7.5, letterSpacing: 1, color: PColors.muted)),
                            ]),
                          ),
                        ]),
                        const SizedBox(height: 12),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                          decoration: BoxDecoration(
                            color: const Color(0xFF071B30),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Row(children: [
                            const Expanded(child: Text('Official Kaamdaar Professional', style: TextStyle(fontSize: 9, color: Colors.white70))),
                            Text(p.qrCode, style: const TextStyle(fontSize: 9, color: Color(0xFFFCD34D), fontFamily: 'monospace')),
                          ]),
                        ),
                      ]),
                    ),
                  ]),
                ),
              const SizedBox(height: 12),
              Text('Is QR ko scan karke public verification page par naam, mobile, email, Verified aur Police Verified status dikhta hai. Admin zarurat padne par QR regenerate kar sakta hai.',
                  style: TextStyle(fontSize: 11.5, color: PColors.muted)),
            ],
          ],
        ),
      ),
    );
  }

  Widget _photoFallback(String name) => Container(
        width: 74, height: 74,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: const Color(0x26FFFFFF),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFF6B9BD1), width: 2),
        ),
        child: Text(name.isEmpty ? 'P' : name[0].toUpperCase(), style: const TextStyle(fontSize: 26, color: Color(0xFFFCD34D))),
      );

  Widget _badge(String label, Color color) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
        decoration: BoxDecoration(color: color.withValues(alpha: .18), borderRadius: BorderRadius.circular(999)),
        child: Text(label, style: TextStyle(fontSize: 9.5, color: color)),
      );

  Widget _info(String label, String value) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label.toUpperCase(), style: TextStyle(fontSize: 8.5, letterSpacing: .8, color: PColors.muted)),
        const SizedBox(height: 1),
        Text(value, style: TextStyle(fontSize: 12, color: PColors.text)),
      ]);
}
