import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'package:speech_to_text/speech_to_text.dart' as stt;
import '../core/api.dart';
import '../core/app_language.dart';
import '../core/theme.dart';
import '../screens/auth.dart' show LoginScreen;
import '../screens/bookings.dart' show BookingsScreen;
import '../screens/notifications.dart' show NotificationsScreen;
import '../screens/profile.dart' show ProfileScreen, AddressesScreen, WishlistScreen;
import '../screens/service.dart' show ServiceDetailScreen;
import 'kaamdaar_mobile_booking_flow.dart';

Future<void> showKaamdaarBotSheet(BuildContext context) async {
  await showModalBottomSheet<void>(
    context: context, isScrollControlled: true, backgroundColor: Colors.transparent,
    builder: (_) => const _KaamdaarBotSheet(),
  );
}

class KaamdaarBotLauncher extends StatefulWidget {
  const KaamdaarBotLauncher({super.key});
  @override
  State<KaamdaarBotLauncher> createState() => _KaamdaarBotLauncherState();
}

class _KaamdaarBotLauncherState extends State<KaamdaarBotLauncher> {
  Offset? _position;
  bool _opened = false;

  @override
  Widget build(BuildContext context) {
    return Positioned(
      right: _position == null ? 16 : null,
      bottom: _position == null ? 92 : null,
      left: _position?.dx,
      top: _position?.dy,
      child: GestureDetector(
        onPanUpdate: (details) {
          final size = MediaQuery.sizeOf(context);
          setState(() {
            _position = Offset(
              ((_position?.dx ?? size.width - 76) + details.delta.dx).clamp(8, size.width - 68),
              ((_position?.dy ?? size.height - 150) + details.delta.dy).clamp(60, size.height - 140),
            );
          });
        },
        child: Material(
          color: KColors.navy,
          elevation: 8,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: () => _showBot(context),
            child: SizedBox(
              width: 54, height: 54,
              child: ClipOval(child: Image.asset('assets/bot-avatar.jpg', width: 54, height: 54, fit: BoxFit.cover)),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showBot(BuildContext context) async {
    if (_opened) return;
    _opened = true;
    await showModalBottomSheet<void>(
      context: context, isScrollControlled: true, backgroundColor: Colors.transparent,
      builder: (_) => const _KaamdaarBotSheet(),
    );
    _opened = false;
  }
}

class _KaamdaarBotSheet extends StatefulWidget {
  const _KaamdaarBotSheet();
  @override
  State<_KaamdaarBotSheet> createState() => _KaamdaarBotSheetState();
}

class _KaamdaarBotSheetState extends State<_KaamdaarBotSheet> {
  final _input = TextEditingController();
  final List<Map<String, String>> _messages = [];
  bool _busy = false;

  bool get _isEnglish => KaamdaarLanguage.language.value == 'en';
  String _t(String en, String hi) => _isEnglish ? en : hi;

  @override
  void initState() {
    super.initState();
    _messages.add({
      'role': 'assistant',
      'text': _t(
        'Hello! I am your Kaamdaar Bot companion. You can book a service, track bookings, open your wishlist, profile, addresses, Kaamdaar Plus and more.',
        'नमस्ते! मैं आपका Kaamdaar Bot साथी हूँ। आप सेवा बुक कर सकते हैं, बुकिंग ट्रैक कर सकते हैं, विशलिस्ट, प्रोफ़ाइल, पता और कामदार प्लस आदि खोल सकते हैं।',
      ),
    });
  }
  final stt.SpeechToText _speech = stt.SpeechToText();
  bool _speechReady = false;
  bool _listening = false;

  Future<void> _toggleSpeech() async {
    if (_listening) { await _speech.stop(); if (mounted) setState(() => _listening = false); return; }
    try {
      _speechReady = await _speech.initialize(
        onStatus: (status) { if (mounted) setState(() => _listening = status == 'listening'); },
        onError: (_) { if (mounted) setState(() => _listening = false); },
      );
      if (!_speechReady) {
        if (mounted) setState(() => _messages.add({'role': 'assistant', 'text': _t('Speech recognition is not available on this device.', 'इस डिवाइस पर speech recognition उपलब्ध नहीं है।')}));
        return;
      }
      await _speech.listen(
        localeId: _isEnglish ? 'en_US' : 'hi_IN',
        listenFor: const Duration(seconds: 12),
        pauseFor: const Duration(seconds: 3),
        onResult: (result) {
          final words = result.recognizedWords.trim();
          if (!mounted || words.isEmpty) return;
          final normalized = words.toLowerCase().replaceAll(RegExp(r'[^a-z0-9 ]'), ' ').replaceAll(RegExp(r'\s+'), ' ').trim();
          final wake = normalized.contains('hallo kaamdaar') || normalized.contains('hello kaamdaar') || normalized.contains('halo kaamdaar');
          setState(() {
            if (wake) {
              _input.clear();
              _messages.add({'role': 'assistant', 'text': _t('Yes, I am listening. Tell me which service you need.', 'जी, मैं सुन रहा हूँ। बताइए, कौन-सी सेवा चाहिए?')});
            } else {
              _input.text = words;
              _input.selection = TextSelection.collapsed(offset: _input.text.length);
            }
          });
          if (result.finalResult && _speech.isListening) _speech.stop();
        },
      );
      if (mounted) setState(() => _listening = true);
    } catch (_) {
      if (mounted) setState(() { _listening = false; _messages.add({'role': 'assistant', 'text': _t('Microphone could not start. Check permissions.', 'Microphone शुरू नहीं हो पाया। Permission जाँचें।')}); });
    }
  }

  List<List<String>> _quickActions() => _isEnglish
      ? [
          ['Book a service', 'Book a service'],
          ['My bookings', 'Track my booking'],
          ['My wishlist', 'My wishlist'],
          ['Kaamdaar Plus', 'Kaamdaar Plus'],
          ['Saved addresses', 'Saved addresses'],
          ['Profile', 'Edit my profile'],
        ]
      : [
          ['सेवा बुक करें', 'सेवा बुक करें'],
          ['मेरी बुकिंग', 'मेरी बुकिंग ट्रैक करो'],
          ['मेरी विशलिस्ट', 'मेरी विशलिस्ट'],
          ['कामदार प्लस', 'कामदार प्लस'],
          ['सेव किए पते', 'मेरे सेव किए गए पते'],
          ['प्रोफ़ाइल', 'मेरी प्रोफ़ाइल'],
        ];

  Future<void> _runQuick(String prompt) async {
    if (_busy) return;
    _input.text = prompt;
    setState(() {});
    await _send();
  }

  Future<void> _handleAction(dynamic action) async {
    if (action is! Map) return;
    final type = (action['type'] ?? '').toString();
    final nav = Navigator.of(context);
    if (type == 'service') {
      final id = (action['id'] ?? '').toString();
      if (id.isEmpty) return;
      try {
        final catalogue = await Api.catalog();
        final service = catalogue.firstWhere((s) => s.id == id);
        if (mounted) {
          Navigator.of(context).push(MaterialPageRoute(builder: (_) => ServiceDetailScreen(service: service)));
        }
      } catch (_) {}
      return;
    }
    Widget? page;
    switch (type) {
      case 'track':
      case 'bookings':
        page = const BookingsScreen();
        break;
      case 'wishlist':
        page = const WishlistScreen();
        break;
      case 'addresses':
        page = const AddressesScreen();
        break;
      case 'notifications':
        page = const NotificationsScreen();
        break;
      case 'profile':
      case 'plus':
      case 'language':
      case 'rewards':
        page = Scaffold(
          appBar: AppBar(title: Text(_t('Profile', 'प्रोफ़ाइल'))),
          body: const ProfileScreen(),
        );
        break;
      case 'login':
        page = const LoginScreen();
        break;
      case 'services':
        // Home already shows the service catalogue; just close the sheet.
        nav.pop();
        return;
    }
    if (page == null) return;
    nav.pop();
    nav.push(MaterialPageRoute(builder: (_) => page!));
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _busy) return;
    _input.clear();
    setState(() { _messages.add({'role': 'user', 'text': text}); _busy = true; });
    try {
      final data = await Api.post('/api/assistant', {
          'message': text,
          'lang': _isEnglish ? 'en' : 'hi',
          'history': _messages.take(_messages.length - 1).toList().map((m) => {
            'role': m['role'] == 'assistant' ? 'assistant' : 'user',
            'content': m['text'],
          }).toList(),
      }).timeout(const Duration(seconds: 25));
      final reply = (data['reply'] ?? '').toString();
      if (reply.isEmpty) throw Exception('Assistant unavailable');
      if (mounted) setState(() => _messages.add({'role': 'assistant', 'text': reply}));
      await _handleAction(data['action']);
    } catch (_) {
      if (mounted) setState(() => _messages.add({
        'role': 'assistant',
        'text': _t('Sorry, I cannot reach the bot service right now. Please try again shortly.', 'माफ़ कीजिए, अभी Bot से संपर्क नहीं हो पा रहा है। कृपया थोड़ी देर बाद प्रयास करें।'),
      }));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Container(
        height: MediaQuery.sizeOf(context).height * .72,
        decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
        child: Column(children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [KColors.navy, Color(0xFF1B4179)], begin: Alignment.topLeft, end: Alignment.bottomRight),
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              boxShadow: [BoxShadow(color: KColors.navy.withOpacity(.25), blurRadius: 12, offset: const Offset(0, 4))],
            ),
            child: Row(children: [
              ClipOval(child: Image.asset('assets/bot-avatar.jpg', width: 42, height: 42, fit: BoxFit.cover)),
              SizedBox(width: 10),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Kaamdaar Bot', style: TextStyle(color: Colors.white, fontWeight: FontWeight.normal)),
                Text(_t('Your service companion', 'आपका सेवा साथी'), style: TextStyle(color: Colors.white70, fontSize: 12)),
              ])),
            ]),
          ),
          Expanded(child: ListView.builder(
            padding: const EdgeInsets.all(14),
            itemCount: _messages.length,
            itemBuilder: (_, i) {
              final item = _messages[i];
              final mine = item['role'] == 'user';
              return Align(
                alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                child: Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
                  constraints: const BoxConstraints(maxWidth: 290),
                  decoration: BoxDecoration(
                    color: mine ? KColors.blue : KColors.cardAlt,
                    borderRadius: BorderRadius.circular(18),
                    boxShadow: [BoxShadow(color: Colors.black.withOpacity(.06), blurRadius: 8, offset: const Offset(0, 3))],
                  ),
                  child: Text(item['text'] ?? '', style: TextStyle(color: mine ? Colors.white : KColors.accent)),
                ),
              );
            },
          )),
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              children: _quickActions().map((item) => Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ActionChip(
                  label: Text(item[0], style: TextStyle(fontSize: 11.5, color: KColors.accent)),
                  onPressed: _busy ? null : () => _runQuick(item[1]),
                ),
              )).toList(),
            ),
          ),
          const KaamdaarMobileBookingFlow(),
          if (_busy) const Padding(padding: EdgeInsets.all(6), child: LinearProgressIndicator()),
          Padding(
            padding: EdgeInsets.fromLTRB(12, 8, 12, MediaQuery.viewInsetsOf(context).bottom + 12),
            child: Row(children: [
              Expanded(child: TextField(
                controller: _input,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _send(),
                decoration: InputDecoration(hintText: _t('Ask your question...', 'अपना सवाल लिखें...'), border: const OutlineInputBorder()),
              )),
              const SizedBox(width: 8),
              IconButton(
                tooltip: _t('Speak or say "Hello Kaamdaar"', 'बोलें या “Hallo Kaamdaar” कहें'),
                onPressed: _busy ? null : _toggleSpeech,
                icon: Icon(_listening ? Icons.mic : Icons.mic_none, color: _listening ? KColors.red : KColors.accent),
              ),
              IconButton.filled(
                onPressed: _busy ? null : _send,
                style: IconButton.styleFrom(backgroundColor: KColors.flame, foregroundColor: Colors.white),
                icon: const Icon(Icons.send_rounded),
              ),
            ]),
          ),
        ]),
      ),
    );
  }

  @override
  void dispose() { _speech.stop(); _input.dispose(); super.dispose(); }
}
