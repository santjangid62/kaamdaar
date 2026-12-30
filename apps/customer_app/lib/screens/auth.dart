/// Splash → Onboarding → Login → OTP (mirrors the web flow).
library;
import 'dart:ui';
import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'package:flutter/services.dart';

import '../core/api.dart';
import '../core/app_language.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'home.dart';
import 'setup.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _decide();
  }

  Future<void> _decide() async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    if (!mounted) return;

    // Render the splash immediately; session restoration is best-effort and
    // must never hold the app on its launch screen or prevent login.
    Widget next = const LoginScreen();
    try {
      final user = await Api.restoreSession().timeout(
        const Duration(seconds: 5),
        onTimeout: () => null,
      );
      if (user != null) {
        // Already logged in: go straight to the home screen.
        next = user.firstName.trim().isEmpty
            ? ProfileSetupScreen(user: user)
            : const HomeScreen(homeTab: 0);
      } else {
        // Language preference comes before login. On first launch show the
        // language choice first, then the login screen.
        var savedLanguage = '';
        try {
          savedLanguage = await KaamdaarLanguage.load().timeout(
            const Duration(seconds: 2),
            onTimeout: () => '',
          );
        } catch (_) {}
        next = savedLanguage.isEmpty
            ? const LanguageSelectionScreen(next: LoginScreen())
            : const LoginScreen();
      }
    } catch (error, stackTrace) {
      debugPrint('Customer startup session restore failed: $error');
      debugPrintStack(stackTrace: stackTrace);
    }

    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(builder: (_) => next),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0B2240),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Image.asset(
              'assets/kaamdaar-logo-white.png',
              width: 300,
              height: 150,
              fit: BoxFit.contain,
              filterQuality: FilterQuality.high,
              errorBuilder: (_, __, ___) => const Text(
                'KAAMDAAR',
                style: TextStyle(color: Colors.white, fontSize: 38, letterSpacing: 2.2, fontWeight: FontWeight.w500),
              ),
            ),
            const SizedBox(height: 18),
            const Text('HAR KAAM TURANT',
                style: TextStyle(color: Color(0xFF8FB3E0), fontSize: 14, letterSpacing: 2, fontWeight: FontWeight.w500)),
            const SizedBox(height: 24),
            const SizedBox(
              width: 26,
              height: 26,
              child: CircularProgressIndicator(
                  strokeWidth: 2, color: Color(0xFFFF7A00)),
            ),
            const Spacer(),
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 0, 20, 22),
              child: Column(
                children: [
                  Text('© Unique IT Solutions. All rights reserved.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white60, fontSize: 10)),
                  SizedBox(height: 5),
                  Text('Made with Love & Care by Unique IT Solutions',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w500)),
                  Text('A Unit of Unique Computers, The Best One',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white54, fontSize: 9)),
                  SizedBox(height: 4),
                  Text('Terms & Privacy',
                      style: TextStyle(color: Color(0xFF8FB3E0), fontSize: 9, fontWeight: FontWeight.w500)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _OnboardSlide {
  final IconData icon;
  final String title;
  final String subtitle;
  final List<String> chips;
  final List<Color> gradient;
  final List<IconData> floatingIcons;

  const _OnboardSlide({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.chips,
    required this.gradient,
    required this.floatingIcons,
  });
}

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final _page = PageController();
  int _index = 0;

  static const _slides = <_OnboardSlide>[
    _OnboardSlide(
      icon: Icons.home_repair_service_rounded,
      title: 'Har Kaam, Ek Tap Par',
      subtitle: 'Plumbing, AC repair, cleaning, electrical aur 50+ services. Verified professionals aapke ghar tak.',
      chips: ['50+ Services', 'Verified Pros'],
      gradient: [Color(0xFFFF7D00), Color(0xFFFFB347)],
      floatingIcons: [Icons.ac_unit_rounded, Icons.plumbing_rounded, Icons.cleaning_services_rounded, Icons.bolt_rounded],
    ),
    _OnboardSlide(
      icon: Icons.graphic_eq_rounded,
      title: 'Boliye, Kaam Ho Jayega',
      subtitle: 'Voice se service dhoondhein aur live map par apne professional ko track karein.',
      chips: ['Voice Search', 'Live Tracking'],
      gradient: [Color(0xFF0B2240), Color(0xFF176B65)],
      floatingIcons: [Icons.mic_rounded, Icons.map_rounded, Icons.timer_rounded, Icons.search_rounded],
    ),
    _OnboardSlide(
      icon: Icons.verified_user_rounded,
      title: 'Safe, Fast, Verified',
      subtitle: 'OTP-verified start aur completion, UPI ya cash payment aur 3 din tak complaint support.',
      chips: ['OTP Verified', 'UPI & Cash'],
      gradient: [Color(0xFF045B3A), Color(0xFF0E9F6E)],
      floatingIcons: [Icons.verified_rounded, Icons.qr_code_2_rounded, Icons.support_agent_rounded, Icons.shield_rounded],
    ),
  ];

  Future<void> _done() async {
    await Api.setOnboarded();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const LoginScreen()));
  }

  Widget _hero(_OnboardSlide slide, int i) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 22),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: slide.gradient,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(34),
        boxShadow: [
          BoxShadow(
            color: slide.gradient.first.withOpacity(.32),
            blurRadius: 26,
            offset: const Offset(0, 14),
          ),
        ],
      ),
      child: Stack(children: [
        Positioned(
          top: -36, right: -30,
          child: Container(width: 150, height: 150,
            decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withOpacity(.10))),
        ),
        Positioned(
          bottom: -46, left: -30,
          child: Container(width: 170, height: 170,
            decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withOpacity(.08))),
        ),
        Center(
          child: IconBox(
            icon: slide.icon,
            color: Colors.white,
            size: 156,
            iconSize: 78,
            radius: 78,
            backgroundColor: Colors.white.withOpacity(.18),
          ),
        ),
        for (var k = 0; k < slide.floatingIcons.length; k++)
          Align(
            alignment: [Alignment(-.86, -.72), Alignment(.84, -.5), Alignment(-.78, .62), Alignment(.82, .7)][k],
            child: IconBox(
              icon: slide.floatingIcons[k],
              color: slide.gradient.first,
              size: 48,
              iconSize: 23,
              radius: 15,
              backgroundColor: Colors.white.withOpacity(.94),
            ),
          ),
        Positioned(
          top: 16, left: 18,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(color: Colors.white.withOpacity(.2), borderRadius: BorderRadius.circular(999)),
            child: Text('${i + 1} / ${_slides.length}',
              style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w500)),
          ),
        ),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final slide = _slides[_index];
    return Scaffold(
      backgroundColor: KColors.bg,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 10, 12, 6),
              child: Row(children: [
                Container(
                  width: 40, height: 40, padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(colors: [KColors.navy, Color(0xFF1B4179)]),
                    borderRadius: BorderRadius.circular(12),
                    boxShadow: [BoxShadow(color: KColors.navy.withOpacity(.25), blurRadius: 8, offset: const Offset(0, 3))],
                  ),
                  child: Image.asset('assets/kaamdaar-logo-white.png', fit: BoxFit.contain,
                    errorBuilder: (_, __, ___) => const Icon(Icons.home_repair_service, color: Colors.white, size: 22)),
                ),
                const SizedBox(width: 10),
                Text('KAAMDAAR', style: TextStyle(color: KColors.text, fontSize: 15, fontWeight: FontWeight.w500, letterSpacing: 1.2)),
                const Spacer(),
                TextButton(
                  onPressed: _done,
                  child: Text('Skip', style: TextStyle(color: KColors.muted, fontWeight: FontWeight.w500)),
                ),
              ]),
            ),
            Expanded(
              flex: 6,
              child: PageView.builder(
                controller: _page,
                itemCount: _slides.length,
                onPageChanged: (i) => setState(() => _index = i),
                itemBuilder: (_, i) => _hero(_slides[i], i),
              ),
            ),
            Expanded(
              flex: 4,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(26, 22, 26, 0),
                child: Column(
                  children: [
                    Text(slide.title,
                        textAlign: TextAlign.center,
                        style: TextStyle(color: KColors.text, fontSize: 25, height: 1.15, fontWeight: FontWeight.w500)),
                    const SizedBox(height: 10),
                    Text(slide.subtitle,
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 13.5, height: 1.45, color: KColors.muted)),
                    const SizedBox(height: 14),
                    Wrap(
                      alignment: WrapAlignment.center,
                      spacing: 8, runSpacing: 8,
                      children: slide.chips.map((chip) => Container(
                        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                        decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: KColors.border)),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Icon(Icons.star_rounded, size: 14, color: KColors.flame),
                          const SizedBox(width: 4),
                          Text(chip, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: KColors.text)),
                        ]),
                      )).toList(),
                    ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 22),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(
                      _slides.length,
                      (i) => AnimatedContainer(
                        duration: const Duration(milliseconds: 250),
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        width: i == _index ? 26 : 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: i == _index ? KColors.flame : KColors.border,
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: PrimaryBtn(
                      label: _index == _slides.length - 1 ? 'Get Started' : 'Next',
                      icon: _index == _slides.length - 1 ? Icons.check_circle_outline : Icons.arrow_forward_rounded,
                      onPressed: () {
                        if (_index == _slides.length - 1) {
                          _done();
                        } else {
                          _page.nextPage(
                              duration: const Duration(milliseconds: 320),
                              curve: Curves.easeOutCubic);
                        }
                      },
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  String? _error;
  bool _busy = false;
  SessionUser? _existingUser;

  @override
  void initState() {
    super.initState();
    _checkExistingSession();
  }

  Future<void> _checkExistingSession() async {
    try {
      final user = await Api.restoreSession();
      if (!mounted || user == null) return;
      setState(() => _existingUser = user);
    } catch (_) {}
  }

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _openLanguage() async {
    await Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => const LanguageSelectionScreen(next: LoginScreen())));
  }

  /// Same number on a second phone: no OTP is sent. Show a clear popup.
  Future<void> _showAlreadyLoggedIn(String message) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        icon: Icon(Icons.devices_other_rounded, color: KColors.flame, size: 34),
        title: const Text('Already logged in'),
        content: Text(message),
        actions: [
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK')),
        ],
      ),
    );
  }

  Future<void> _sendOtp() async {
    final digits = _phone.text.replaceAll(RegExp(r'\\D'), '');
    if (!Api.isValidIndianMobile(digits)) {
      setState(() => _error = 'Enter a valid 10-digit Indian mobile number');
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final devCode = await Api.sendOtp('+91$digits');
      if (!mounted) return;
      Navigator.of(context).push(MaterialPageRoute(
          builder: (_) => OtpScreen(phone: '+91$digits', devCode: devCode)));
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.status == 409) {
        await _showAlreadyLoggedIn(e.message);
      } else {
        setState(() => _error = e.message);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    const ink = Color(0xFF14283F);
    final muted = KColors.muted;
    const orange = Color(0xFFFF7A00);
    return Scaffold(
      backgroundColor: KColors.bg,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(22, 22, 22, 28),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Container(width: 52, height: 52, padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(color: ink, borderRadius: BorderRadius.circular(16)),
                child: Image.asset('assets/kaamdaar-logo-white.png', fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) => const Icon(Icons.home_repair_service, color: Colors.white))),
              const SizedBox(width: 12),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('KAAMDAAR', style: TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.w500, letterSpacing: 1.5)),
                Text('CUSTOMER APP', style: TextStyle(color: orange, fontSize: 10, fontWeight: FontWeight.w500, letterSpacing: 2)),
              ]),
              const Spacer(),
              IconButton(
                tooltip: 'Choose language',
                onPressed: _openLanguage,
                icon: Icon(Icons.translate_rounded, color: KColors.text),
              ),
              Container(padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                decoration: BoxDecoration(color: const Color(0xFF243D31), borderRadius: BorderRadius.circular(30)),
                child: const Row(children: [Icon(Icons.verified_user, color: Color(0xFF4ADE80), size: 14), SizedBox(width: 5), Text('SAFE', style: TextStyle(color: Color(0xFF4ADE80), fontSize: 10, fontWeight: FontWeight.w500))])),
            ]),
            const SizedBox(height: 30),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(colors: [Color(0xFF102A43), Color(0xFF176B65)], begin: Alignment.topLeft, end: Alignment.bottomRight),
                borderRadius: BorderRadius.circular(24),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(padding: const EdgeInsets.all(11), decoration: BoxDecoration(color: KColors.card.withOpacity(.12), borderRadius: BorderRadius.circular(14)),
                  child: const Icon(Icons.home_repair_service_rounded, color: Colors.white, size: 27)),
                const SizedBox(height: 18),
                const Text('Your home,\nyour comfort.', style: TextStyle(color: Colors.white, fontSize: 27, height: 1.12, fontWeight: FontWeight.w500)),
                const SizedBox(height: 8),
                Text('Trusted local professionals, whenever you need them.', style: TextStyle(color: Colors.white.withOpacity(.78), fontSize: 13, height: 1.45)),
              ]),
            ),
            if (_existingUser != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: KColors.green.withOpacity(.12), borderRadius: BorderRadius.circular(14), border: Border.all(color: KColors.green.withOpacity(.35))),
                child: Row(children: [
                  Icon(Icons.verified_user, color: KColors.green, size: 22),
                  const SizedBox(width: 10),
                  Expanded(child: Text('You are already logged in as ${_existingUser!.name}. Tap to continue.', style: TextStyle(color: KColors.text, fontSize: 13))),
                  TextButton(
                    onPressed: () => Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const HomeScreen(homeTab: 0))),
                    child: Text('Continue', style: TextStyle(color: KColors.flame, fontWeight: FontWeight.w500)),
                  ),
                  TextButton(
                    onPressed: () async {
                      await Api.clearSession();
                      if (!mounted) return;
                      setState(() => _existingUser = null);
                    },
                    child: Text('Use a different number', style: TextStyle(color: KColors.muted, fontWeight: FontWeight.w500)),
                  ),
                ]),
              ),
            ],
            const SizedBox(height: 28),
            Text('Welcome to Kaamdaar', style: TextStyle(color: KColors.text, fontSize: 23, fontWeight: FontWeight.w500)),
            const SizedBox(height: 6),
            Text('Enter your mobile number to continue securely.', style: TextStyle(color: muted, fontSize: 13)),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.circular(22), border: Border.all(color: KColors.border), boxShadow: const [BoxShadow(color: Color(0x0D14283F), blurRadius: 24, offset: Offset(0, 10))]),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('MOBILE NUMBER', style: TextStyle(color: KColors.muted, fontSize: 10, letterSpacing: 1.4, fontWeight: FontWeight.w500)),
                const SizedBox(height: 10),
                TextField(
                  controller: _phone, keyboardType: TextInputType.phone,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                  onChanged: (value) {
                    setState(() => _error = null);
                    // Hide the keyboard as soon as the 10-digit number is complete.
                    if (value.length == 10) {
                      FocusManager.instance.primaryFocus?.unfocus();
                      SystemChannels.textInput.invokeMethod('TextInput.hide');
                    }
                  },
                  style: TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.w500, letterSpacing: 1),
                  decoration: InputDecoration(
                    prefixIcon: Padding(
                      padding: const EdgeInsets.only(left: 12, right: 4),
                      child: IconBox(icon: Icons.phone_rounded, color: KColors.flame, size: 34, iconSize: 18, radius: 9),
                    ),
                    prefixIconConstraints: const BoxConstraints(minWidth: 52, minHeight: 40),
                    prefixText: '+91  ', hintText: '98765 43210',
                    prefixStyle: TextStyle(color: muted, fontWeight: FontWeight.w500),
                    filled: true, fillColor: KColors.bg,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 15, vertical: 17),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: KColors.border)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: orange, width: 1.5)),
                  ),
                ),
                if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: const TextStyle(color: Color(0xFFF87171), fontSize: 12))),
                const SizedBox(height: 18),
                SizedBox(height: 54, child: ElevatedButton(
                  onPressed: _busy ? null : _sendOtp,
                  style: ElevatedButton.styleFrom(backgroundColor: orange, foregroundColor: Colors.white, disabledBackgroundColor: const Color(0xFFFFC28F), elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15))),
                  child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Get OTP', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500)),
                )),
                const SizedBox(height: 14),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  const Icon(Icons.lock_outline, color: Color(0xFF8794A5), size: 14), const SizedBox(width: 6),
                  Flexible(child: Text('Your number is protected with secure OTP verification.', textAlign: TextAlign.center, style: TextStyle(color: muted, fontSize: 10.5))),
                ]),
              ]),
            ),
            const SizedBox(height: 24),
            Text('By continuing, you agree to our Terms & Privacy Policy.', textAlign: TextAlign.center, style: TextStyle(color: muted, fontSize: 11)),
            const SizedBox(height: 8),
            Text('© Unique IT Solutions  •  Kaamdaar', textAlign: TextAlign.center, style: TextStyle(color: KColors.muted, fontSize: 10)),
          ]),
        ),
      ),
    );
  }
}

class _CustomerGlow extends StatelessWidget {
  final Color color;
  const _CustomerGlow({required this.color});
  @override
  Widget build(BuildContext context) => Container(
    width: 270, height: 270,
    decoration: BoxDecoration(shape: BoxShape.circle,
      boxShadow: [BoxShadow(color: color, blurRadius: 95, spreadRadius: 28)]),
  );
}

class OtpScreen extends StatefulWidget {
  final String phone;
  final String devCode;
  const OtpScreen({super.key, required this.phone, this.devCode = ''});

  @override
  State<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends State<OtpScreen> {
  final _otp = TextEditingController();
  final _otpFocus = FocusNode();
  String? _error;
  bool _busy = false;

  @override
  void dispose() { _otp.dispose(); _otpFocus.dispose(); super.dispose(); }

  Future<void> _verify() async {
    final code = _otp.text.replaceAll(RegExp(r'\D'), '');
    if (code.length != 6) { setState(() => _error = 'Enter the 6-digit OTP sent to your mobile'); return; }
    // Close the keyboard immediately when verification starts.
    FocusManager.instance.primaryFocus?.unfocus();
    await SystemChannels.textInput.invokeMethod('TextInput.hide');
    if (!mounted) return;
    setState(() { _busy = true; _error = null; });
    try {
      // Load the saved language in parallel with OTP verification.
      final languageFuture = KaamdaarLanguage.load();
      final result = await Api.verifyOtp(widget.phone, code);
      if (!mounted) return;
      final Widget destination = (result.isNew || result.user.firstName.trim().isEmpty)
          ? ProfileSetupScreen(user: result.user) : const HomeScreen(homeTab: 0);
      String prefsLanguage = '';
      try { prefsLanguage = await languageFuture; } catch (_) {}
      final Widget next = prefsLanguage.isEmpty
          ? LanguageSelectionScreen(next: destination)
          : destination;
      FocusManager.instance.primaryFocus?.unfocus();
      await SystemChannels.textInput.invokeMethod('TextInput.hide');
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(MaterialPageRoute(builder: (_) => next), (_) => false);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally { if (mounted) setState(() => _busy = false); }
  }

  @override
  Widget build(BuildContext context) {
    const ink = Color(0xFF14283F);
    final muted = KColors.muted;
    const orange = Color(0xFFFF7A00);
    return Scaffold(
      backgroundColor: KColors.bg,
      body: SafeArea(child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(22, 24, 22, 28),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            IconButton(onPressed: () => Navigator.of(context).pop(), icon: Icon(Icons.arrow_back, color: KColors.text)),
            const SizedBox(width: 4),
            Text('Verify mobile number', style: TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.w500)),
          ]),
          const SizedBox(height: 28),
          Container(padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF102A43), Color(0xFF176B65)]), borderRadius: BorderRadius.circular(24)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(.14),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(Icons.mark_email_read_outlined, color: Color(0xFF8FB3E0), size: 28),
              ),
              SizedBox(height: 18),
              Text('Almost there!', style: TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w500)),
              SizedBox(height: 6),
              Text('A one-time password has been sent to your phone. Enter it below to access your account.', style: TextStyle(color: Colors.white70, fontSize: 13, height: 1.5)),
            ]),
          ),
          const SizedBox(height: 26),
          Text('Code sent to +91 ${widget.phone.replaceAll('+91', '')}', style: TextStyle(color: muted, fontSize: 13)),
          const SizedBox(height: 18),
          Container(padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.circular(22), border: Border.all(color: KColors.border), boxShadow: const [BoxShadow(color: Color(0x0D14283F), blurRadius: 24, offset: Offset(0, 10))]),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('ENTER 6-DIGIT OTP', style: TextStyle(color: KColors.muted, fontSize: 10, letterSpacing: 1.4, fontWeight: FontWeight.w500)),
              const SizedBox(height: 12),
              TextField(controller: _otp, focusNode: _otpFocus, keyboardType: TextInputType.number, textAlign: TextAlign.center, maxLength: 6, autofocus: true,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                onChanged: (value) { setState(() => _error = null); if (value.length == 6 && !_busy) _verify(); },
                style: TextStyle(color: KColors.text, fontSize: 27, fontWeight: FontWeight.w500, letterSpacing: 13),
                decoration: InputDecoration(
                  prefixIcon: Padding(
                    padding: const EdgeInsets.only(left: 12, right: 4),
                    child: IconBox(icon: Icons.lock_outline_rounded, color: KColors.flame, size: 34, iconSize: 18, radius: 9),
                  ),
                  prefixIconConstraints: const BoxConstraints(minWidth: 52, minHeight: 40),
                  counterText: '', hintText: '• • • • • •', hintStyle: const TextStyle(color: Color(0xFFB5BFCA), letterSpacing: 7),
                  filled: true, fillColor: KColors.bg, contentPadding: const EdgeInsets.symmetric(vertical: 21),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: BorderSide.none),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: BorderSide(color: KColors.border)),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: orange, width: 1.5)))),
              if (widget.devCode.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text('Demo OTP: ${widget.devCode}', textAlign: TextAlign.center, style: TextStyle(color: KColors.green, fontSize: 12, fontWeight: FontWeight.w500))),
              if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFF87171), fontSize: 12))),
              const SizedBox(height: 18),
              SizedBox(height: 54, child: ElevatedButton(onPressed: _busy ? null : _verify,
                style: ElevatedButton.styleFrom(backgroundColor: orange, foregroundColor: Colors.white, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15))),
                child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Verify & Continue', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500)))),
              TextButton(onPressed: _busy ? null : () => Navigator.of(context).pop(), child: Text('Change mobile number', style: TextStyle(color: KColors.flame, fontWeight: FontWeight.w500))),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(Icons.shield_outlined, color: muted, size: 14), const SizedBox(width: 6), Text('Secure OTP authentication', style: TextStyle(color: muted, fontSize: 10.5))]),
            ]),
          ),
          const SizedBox(height: 22),
          Text('© Unique IT Solutions  •  Kaamdaar', textAlign: TextAlign.center, style: TextStyle(color: KColors.muted, fontSize: 10)),
        ]),
      )),
    );
  }
}
/// Entry point after location permission: restore the secure session without
/// showing the legacy splash/onboarding flow.
class LandingScreen extends StatefulWidget {
  const LandingScreen({super.key});
  @override
  State<LandingScreen> createState() => _LandingScreenState();
}

class _LandingScreenState extends State<LandingScreen> {
  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final user = await Api.restoreSession();
    Widget next;
    if (user != null) {
      next = user.firstName.trim().isEmpty
          ? ProfileSetupScreen(user: user)
          : const HomeScreen(homeTab: 0);
    } else {
      var seenOnboarding = false;
      try { seenOnboarding = await Api.onboarded; } catch (_) {}
      next = seenOnboarding ? const LoginScreen() : const OnboardingScreen();
    }
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => next),
    );
  }

  @override
  Widget build(BuildContext context) => const Scaffold(
    body: Center(child: CircularProgressIndicator(color: Color(0xFFFF7A00))),
  );
}
