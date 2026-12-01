import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Device-local language preference shared by the app's screens.
class KaamdaarLanguage {
  KaamdaarLanguage._();
  static const _key = 'kaamdaar.app.language';
  static final ValueNotifier<String> language = ValueNotifier<String>('en');

  static Future<String> load() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_key) ?? '';
    final normalized = saved == 'hi' ? 'hinglish' : saved;
    language.value = normalized;
    if (saved == 'hi') await prefs.setString(_key, 'hinglish');
    return normalized;
  }

  static Future<void> save(String value) async {
    final normalized = const {'en', 'hinglish', 'hi'}.contains(value) ? value : 'en';
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, normalized);
    language.value = normalized;
  }

  static const Map<String, String> _hindiLabels = {
    'Home': 'होम', 'Bookings': 'बुकिंग', 'Profile': 'प्रोफ़ाइल',
    'Jobs': 'काम', 'Cancelled': 'रद्द बुकिंग', 'Wallet': 'वॉलेट',
    'Choose your language': 'अपनी भाषा चुनें', 'Continue': 'आगे बढ़ें',
    'Language / Bhasha': 'भाषा', 'Notifications': 'सूचनाएँ',
    'Search': 'खोजें', 'View all': 'सभी देखें', 'Refresh': 'रीफ्रेश करें',
    'My Jobs': 'मेरे काम', 'New Service Requests': 'नए सर्विस अनुरोध',
    'Ongoing Job': 'चल रहा काम', 'You are Online': 'आप ऑनलाइन हैं',
    'You are Offline': 'आप ऑफलाइन हैं', 'Today': 'आज',
    'Earnings': 'कमाई', 'Rating': 'रेटिंग', 'reviews': 'रिव्यू',
    'Balance': 'बैलेंस', 'Accept': 'स्वीकार करें', 'Decline': 'मना करें',
    'No jobs here yet': 'अभी कोई काम नहीं है', 'My Wallet': 'मेरा वॉलेट',
    'Total Balance': 'कुल बैलेंस', 'Recent Transactions': 'हाल के लेन-देन',
    'Help & Support': 'मदद और सहायता', 'Payment Methods': 'भुगतान के तरीके',
  };

  static String text(String english, String hinglish, [String? hindi]) =>
      language.value == 'hi' ? (hindi ?? _hindiLabels[english] ?? hinglish) : language.value == 'hinglish' ? hinglish : english;
}

/// Shown after successful OTP on first sign-in; later changes are available
/// from Profile. The next screen is passed by the authenticated flow.
class LanguageSelectionScreen extends StatefulWidget {
  final Widget next;
  const LanguageSelectionScreen({super.key, required this.next});

  @override
  State<LanguageSelectionScreen> createState() => _LanguageSelectionScreenState();
}

class _LanguageSelectionScreenState extends State<LanguageSelectionScreen> {
  String _selected = 'en';
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    KaamdaarLanguage.load().then((value) {
      if (mounted && value.isNotEmpty) setState(() => _selected = value);
    });
  }

  Future<void> _continue() async {
    setState(() => _saving = true);
    await KaamdaarLanguage.save(_selected);
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => widget.next),
      (_) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    const navy = Color(0xFF071A31);
    const accent = Color(0xFFFFC857);
    return Scaffold(
      backgroundColor: navy,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              const Icon(Icons.translate_rounded, color: accent, size: 54),
              const SizedBox(height: 22),
              const Text('Choose your language',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white, fontSize: 25, fontWeight: FontWeight.w900)),
              const SizedBox(height: 8),
              Text('Apni app language select karein',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white.withOpacity(.68), fontSize: 14)),
              const SizedBox(height: 30),
              _choice('en', 'English', 'Continue in English'),
              const SizedBox(height: 12),
              _choice('hinglish', 'Hinglish', 'Hindi bol-chaal + English terms'),
              const SizedBox(height: 12),
              _choice('hi', 'हिन्दी (Hindi)', 'पूरी ऐप हिन्दी में'),
              const Spacer(),
              SizedBox(
                height: 54,
                child: FilledButton(
                  onPressed: _saving ? null : _continue,
                  style: FilledButton.styleFrom(
                    backgroundColor: accent,
                    foregroundColor: navy,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  child: _saving
                    ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text('Continue', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _choice(String value, String title, String subtitle) {
    final selected = _selected == value;
    return InkWell(
      onTap: () => setState(() => _selected = value),
      borderRadius: BorderRadius.circular(18),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFF0E9F6E).withOpacity(.24) : Colors.white.withOpacity(.07),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: selected ? const Color(0xFFFFC857) : Colors.white24, width: selected ? 2 : 1),
        ),
        child: Row(children: [
          Icon(value == 'en' ? Icons.language : value == 'hi' ? Icons.translate_rounded : Icons.chat_bubble_outline,
            color: selected ? const Color(0xFFFFC857) : Colors.white70, size: 28),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w900)),
            const SizedBox(height: 3),
            Text(subtitle, style: TextStyle(color: Colors.white.withOpacity(.65), fontSize: 12)),
          ])),
          Icon(selected ? Icons.radio_button_checked : Icons.radio_button_off,
            color: selected ? const Color(0xFFFFC857) : Colors.white54),
        ]),
      ),
    );
  }
}
