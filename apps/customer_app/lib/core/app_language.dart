import 'package:flutter/material.dart' hide Text;
import './tr_text.dart';
import 'hinglish_strings.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Device-local language preference shared by the app's screens.
class KaamdaarLanguage {
  KaamdaarLanguage._();
  static const _key = 'kaamdaar.app.language';
  static final ValueNotifier<String> language = ValueNotifier<String>('en');

  static Future<String> load() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_key) ?? '';
    final normalized = saved == 'hi' ? 'hinglish' : const {'en', 'hinglish'}.contains(saved) ? saved : '';
    language.value = normalized.isEmpty ? 'en' : normalized;
    // Empty string means the user has not chosen a language yet.
    return normalized;
  }

  static Future<void> save(String value) async {
    final normalized = value == 'hi' ? 'hinglish' : const {'en', 'hinglish'}.contains(value) ? value : 'en';
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, normalized);
    language.value = normalized;
  }



  static String text(String english, String hinglish, [String? hindi]) =>
      language.value == 'hinglish' ? hinglish : english;

  static final Set<String> _serviceNames = <String>{};

  /// Register admin-managed service/category names so they render in Hinglish.
  static void registerServiceNames(Iterable<String> names) {
    for (final name in names) {
      final value = name.trim();
      if (value.isNotEmpty) _serviceNames.add(value);
    }
  }

  static const Map<String, String> _serviceWords = {
    'kitchen': 'Kitchen', 'bathroom': 'Bathroom', 'bedroom': 'Bedroom',
    'cleaning': 'Safai', 'deep': 'Gehri', 'full': 'Poori', 'home': 'Ghar',
    'house': 'Ghar', 'office': 'Office', 'sofa': 'Sofa', 'carpet': 'Carpet',
    'water': 'Paani', 'tank': 'Tank', 'car': 'Car', 'wash': 'Dhulai',
    'repair': 'Repair', 'repairs': 'Repair', 'installation': 'Fitting',
    'install': 'Fitting', 'service': 'Service', 'services': 'Services',
    'plumbing': 'Plumbing', 'electrical': 'Bijli', 'electric': 'Bijli',
    'painting': 'Painting', 'carpentry': 'Carpentry', 'pest': 'Pest',
    'control': 'Control', 'appliance': 'Appliance', 'machine': 'Machine',
    'washing': 'Washing', 'refrigerator': 'Fridge', 'microwave': 'Microwave',
    'geyser': 'Geyser', 'fan': 'Fan', 'cooler': 'Cooler', 'window': 'Window',
    'glass': 'Glass', 'door': 'Darwaza', 'lock': 'Lock', 'wall': 'Deewar',
    'floor': 'Floor', 'roof': 'Chhat', 'garden': 'Garden', 'terrace': 'Terrace',
    'ac': 'AC', 'tv': 'TV', 'mobile': 'Mobile', 'computer': 'Computer',
    'laptop': 'Laptop', 'printer': 'Printer', 'salon': 'Salon',
    'massage': 'Massage', 'spa': 'Spa', 'beauty': 'Beauty', 'men': 'Men',
    'women': 'Women', 'kids': 'Kids', 'elderly': 'Elderly', 'care': 'Care',
    'tutor': 'Tutor', 'tuition': 'Tuition', 'class': 'Class', 'yoga': 'Yoga',
    'fitness': 'Fitness', 'gym': 'Gym', 'packers': 'Packers', 'movers': 'Movers',
    'shifting': 'Shifting', 'driver': 'Driver', 'cook': 'Cook',
  };

  static String _hinglishServiceName(String source) {
    String translatePart(String part) {
      final words = part.split(RegExp(r'\s+'));
      var changed = false;
      final mapped = words.map((word) {
        final lower = word.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
        final hit = _serviceWords[lower];
        if (hit != null && hit != word) changed = true;
        return hit ?? word;
      }).join(' ');
      return changed ? mapped : part;
    }

    return source.split(' + ').map(translatePart).join(' + ');
  }

  static bool _looksLikeServiceName(String source) {
    if (_serviceNames.contains(source)) return true;
    final parts = source.split(' + ');
    if (parts.length > 1 && parts.every(_serviceNames.contains)) return true;
    // Only multi-word phrases qualify here. A single common word such as
    // "home" or "care" in a normal UI label must not change by accident.
    final words = source.trim().split(RegExp(r'\s+'));
    if (words.length < 2) return false;
    var known = 0;
    var changed = false;
    for (final word in words) {
      final lower = word.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
      final hit = _serviceWords[lower];
      if (hit == null) continue;
      known += 1;
      if (hit != word) changed = true;
    }
    return changed && known >= words.length * 0.6;
  }

  /// Hinglish rendering for any string shown through the Text wrapper.
  static String translate(String source) {
    if (language.value != 'hinglish' || source.isEmpty) return source;
    final direct = kHinglishStrings[source];
    if (direct != null) return direct;
    if (_looksLikeServiceName(source)) return _hinglishServiceName(source);
    return source;
  }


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
    const accent = Color(0xFF8FB3E0);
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
                style: TextStyle(color: Colors.white, fontSize: 25, fontWeight: FontWeight.normal)),
              const SizedBox(height: 8),
              Text('Apni app language select karein',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white.withOpacity(.68), fontSize: 14)),
              const SizedBox(height: 30),
              _choice('en', 'English', 'Continue in English'),
              const SizedBox(height: 12),
              _choice('hinglish', 'Hinglish', 'Hindi bol-chaal + English terms'),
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
                    : const Text('Continue', style: TextStyle(fontWeight: FontWeight.normal, fontSize: 16)),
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
          border: Border.all(color: selected ? const Color(0xFF8FB3E0) : Colors.white24, width: selected ? 2 : 1),
        ),
        child: Row(children: [
          Icon(value == 'en' ? Icons.language : Icons.chat_bubble_outline,
            color: selected ? const Color(0xFF8FB3E0) : Colors.white70, size: 28),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.normal)),
            const SizedBox(height: 3),
            Text(subtitle, style: TextStyle(color: Colors.white.withOpacity(.65), fontSize: 12)),
          ])),
          Icon(selected ? Icons.radio_button_checked : Icons.radio_button_off,
            color: selected ? const Color(0xFF8FB3E0) : Colors.white54),
        ]),
      ),
    );
  }
}
