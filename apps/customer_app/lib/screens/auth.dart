/// Splash → Onboarding → Login → OTP (mirrors the web flow).
library;
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/api.dart';
import '../core/app_language.dart';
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
        next = user.firstName.trim().isEmpty
            ? ProfileSetupScreen(user: user)
            : const HomeScreen(homeTab: 0);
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
                style: TextStyle(color: Colors.white, fontSize: 38, letterSpacing: 2.2, fontWeight: FontWeight.normal),
              ),
            ),
            const SizedBox(height: 18),
            const Text('HAR KAAM TURANT',
                style: TextStyle(color: Color(0xFFFFC857), fontSize: 14, letterSpacing: 2, fontWeight: FontWeight.normal)),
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
                      style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.normal)),
                  Text('A Unit of Unique Computers, The Best One',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white54, fontSize: 9)),
                  SizedBox(height: 4),
                  Text('Terms & Privacy',
                      style: TextStyle(color: Color(0xFFFFC857), fontSize: 9, fontWeight: FontWeight.normal)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final _page = PageController();
  int _index = 0;

  static const _slides = [
    (Icons.cleaning_services, 'Har Kaam Turant Book Karein',
        'Plumbing, Electrical, Cleaning, AC Repair, Painting aur kai aur services'),
    (Icons.mic_none, 'Voice Se Book Karein',
        'Bas boliye, Kaamdaar samajh kar turant service dikhayega'),
    (Icons.verified_user_outlined, 'Trusted & Secure',
        'Verified Professionals\nLive Tracking • Safe Payments'),
  ];

  Future<void> _done() async {
    await Api.setOnboarded();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const LoginScreen()));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: PageView.builder(
                controller: _page,
                itemCount: _slides.length,
                onPageChanged: (i) => setState(() => _index = i),
                itemBuilder: (_, i) {
                  final (icon, title, sub) = _slides[i];
                  return Padding(
                    padding: const EdgeInsets.all(32),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(34),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFF7A00).withOpacity(0.12),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(icon, size: 84, color: const Color(0xFFFF7A00)),
                        ),
                        const SizedBox(height: 40),
                        Text(title,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                                fontSize: 24, fontWeight: FontWeight.normal)),
                        const SizedBox(height: 12),
                        Text(sub,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                                fontSize: 15, height: 1.5, color: KColors.muted)),
                      ],
                    ),
                  );
                },
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(
                _slides.length,
                (i) => AnimatedContainer(
                  duration: const Duration(milliseconds: 250),
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  width: i == _index ? 22 : 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: i == _index
                        ? const Color(0xFFFF7A00)
                        : KColors.border,
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(24),
              child: Row(
                children: [
                  TextButton(
                    onPressed: _done,
                    child: const Text('Skip', style: TextStyle(color: Colors.grey)),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: PrimaryBtn(
                      label: _index == _slides.length - 1 ? 'Get Started' : 'Next →',
                      onPressed: () {
                        if (_index == _slides.length - 1) {
                          _done();
                        } else {
                          _page.nextPage(
                              duration: const Duration(milliseconds: 300),
                              curve: Curves.easeOut);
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

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _sendOtp() async {
    final digits = _phone.text.replaceAll(RegExp(r'\\D'), '');
    if (!Api.isValidIndianMobile(digits)) {
      setState(() => _error = 'Enter a valid 10-digit Indian mobile number');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final devCode = await Api.sendOtp('+91$digits');
      if (!mounted) return;
      Navigator.of(context).push(MaterialPageRoute(
          builder: (_) => OtpScreen(phone: '+91$digits', devCode: devCode)));
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    const ink = Color(0xFF14283F);
    const muted = KColors.muted;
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
              const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('KAAMDAAR', style: TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.normal, letterSpacing: 1.5)),
                Text('CUSTOMER APP', style: TextStyle(color: orange, fontSize: 10, fontWeight: FontWeight.normal, letterSpacing: 2)),
              ]),
              const Spacer(),
              Container(padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                decoration: BoxDecoration(color: const Color(0xFF243D31), borderRadius: BorderRadius.circular(30)),
                child: const Row(children: [Icon(Icons.verified_user, color: Color(0xFF4ADE80), size: 14), SizedBox(width: 5), Text('SAFE', style: TextStyle(color: Color(0xFF4ADE80), fontSize: 10, fontWeight: FontWeight.normal))])),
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
                const Text('Your home,\nyour comfort.', style: TextStyle(color: Colors.white, fontSize: 27, height: 1.12, fontWeight: FontWeight.normal)),
                const SizedBox(height: 8),
                Text('Trusted local professionals, whenever you need them.', style: TextStyle(color: Colors.white.withOpacity(.78), fontSize: 13, height: 1.45)),
              ]),
            ),
            const SizedBox(height: 28),
            const Text('Welcome to Kaamdaar', style: TextStyle(color: KColors.text, fontSize: 23, fontWeight: FontWeight.normal)),
            const SizedBox(height: 6),
            const Text('Enter your mobile number to continue securely.', style: TextStyle(color: muted, fontSize: 13)),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.circular(22), border: Border.all(color: KColors.border), boxShadow: const [BoxShadow(color: Color(0x0D14283F), blurRadius: 24, offset: Offset(0, 10))]),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                const Text('MOBILE NUMBER', style: TextStyle(color: KColors.muted, fontSize: 10, letterSpacing: 1.4, fontWeight: FontWeight.normal)),
                const SizedBox(height: 10),
                TextField(
                  controller: _phone, keyboardType: TextInputType.phone,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                  onChanged: (_) => setState(() => _error = null),
                  style: const TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.w600, letterSpacing: 1),
                  decoration: InputDecoration(
                    prefixText: '+91  ', hintText: '98765 43210',
                    prefixStyle: const TextStyle(color: muted, fontWeight: FontWeight.normal),
                    filled: true, fillColor: KColors.bg,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 15, vertical: 17),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: KColors.border)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: orange, width: 1.5)),
                  ),
                ),
                if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: const TextStyle(color: Color(0xFFF87171), fontSize: 12))),
                const SizedBox(height: 18),
                SizedBox(height: 54, child: ElevatedButton(
                  onPressed: _busy ? null : _sendOtp,
                  style: ElevatedButton.styleFrom(backgroundColor: orange, foregroundColor: Colors.white, disabledBackgroundColor: const Color(0xFFFFC28F), elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15))),
                  child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Continue with OTP', style: TextStyle(fontSize: 15, fontWeight: FontWeight.normal)),
                )),
                const SizedBox(height: 14),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  const Icon(Icons.lock_outline, color: Color(0xFF8794A5), size: 14), const SizedBox(width: 6),
                  const Flexible(child: Text('Your number is protected with secure OTP verification.', textAlign: TextAlign.center, style: TextStyle(color: muted, fontSize: 10.5))),
                ]),
              ]),
            ),
            const SizedBox(height: 24),
            const Text('By continuing, you agree to our Terms & Privacy Policy.', textAlign: TextAlign.center, style: TextStyle(color: muted, fontSize: 11)),
            const SizedBox(height: 8),
            const Text('© Unique IT Solutions  •  Kaamdaar', textAlign: TextAlign.center, style: TextStyle(color: KColors.muted, fontSize: 10)),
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
      Navigator.of(context).pushAndRemoveUntil(MaterialPageRoute(builder: (_) => next), (_) => false);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally { if (mounted) setState(() => _busy = false); }
  }

  @override
  Widget build(BuildContext context) {
    const ink = Color(0xFF14283F);
    const muted = KColors.muted;
    const orange = Color(0xFFFF7A00);
    return Scaffold(
      backgroundColor: KColors.bg,
      body: SafeArea(child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(22, 24, 22, 28),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            IconButton(onPressed: () => Navigator.of(context).pop(), icon: const Icon(Icons.arrow_back, color: KColors.text)),
            const SizedBox(width: 4),
            const Text('Verify mobile number', style: TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.normal)),
          ]),
          const SizedBox(height: 28),
          Container(padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF102A43), Color(0xFF176B65)]), borderRadius: BorderRadius.circular(24)),
            child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.mark_email_read_outlined, color: Color(0xFFFFC857), size: 34),
              SizedBox(height: 18),
              Text('Almost there!', style: TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.normal)),
              SizedBox(height: 6),
              Text('A one-time password has been sent to your phone. Enter it below to access your account.', style: TextStyle(color: Colors.white70, fontSize: 13, height: 1.5)),
            ]),
          ),
          const SizedBox(height: 26),
          Text('Code sent to +91 ${widget.phone.replaceAll('+91', '')}', style: const TextStyle(color: muted, fontSize: 13)),
          const SizedBox(height: 18),
          Container(padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.circular(22), border: Border.all(color: KColors.border), boxShadow: const [BoxShadow(color: Color(0x0D14283F), blurRadius: 24, offset: Offset(0, 10))]),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('ENTER 6-DIGIT OTP', style: TextStyle(color: KColors.muted, fontSize: 10, letterSpacing: 1.4, fontWeight: FontWeight.normal)),
              const SizedBox(height: 12),
              TextField(controller: _otp, focusNode: _otpFocus, keyboardType: TextInputType.number, textAlign: TextAlign.center, maxLength: 6, autofocus: true,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                onChanged: (value) { setState(() => _error = null); if (value.length == 6 && !_busy) _verify(); },
                style: const TextStyle(color: KColors.text, fontSize: 27, fontWeight: FontWeight.w700, letterSpacing: 13),
                decoration: InputDecoration(counterText: '', hintText: '• • • • • •', hintStyle: const TextStyle(color: Color(0xFFB5BFCA), letterSpacing: 7),
                  filled: true, fillColor: KColors.bg, contentPadding: const EdgeInsets.symmetric(vertical: 21),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: BorderSide.none),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: KColors.border)),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: orange, width: 1.5)))),
              if (widget.devCode.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text('Demo OTP: ${widget.devCode}', textAlign: TextAlign.center, style: const TextStyle(color: KColors.green, fontSize: 12, fontWeight: FontWeight.normal))),
              if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFF87171), fontSize: 12))),
              const SizedBox(height: 18),
              SizedBox(height: 54, child: ElevatedButton(onPressed: _busy ? null : _verify,
                style: ElevatedButton.styleFrom(backgroundColor: orange, foregroundColor: Colors.white, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15))),
                child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Verify & Continue', style: TextStyle(fontSize: 15, fontWeight: FontWeight.normal)))),
              TextButton(onPressed: _busy ? null : () => Navigator.of(context).pop(), child: const Text('Change mobile number', style: TextStyle(color: KColors.flame, fontWeight: FontWeight.w600))),
              const Row(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(Icons.shield_outlined, color: muted, size: 14), SizedBox(width: 6), Text('Secure OTP authentication', style: TextStyle(color: muted, fontSize: 10.5))]),
            ]),
          ),
          const SizedBox(height: 22),
          const Text('© Unique IT Solutions  •  Kaamdaar', textAlign: TextAlign.center, style: TextStyle(color: KColors.muted, fontSize: 10)),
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
    if (!mounted) return;
    final Widget next = user == null
        ? const LoginScreen()
        : (user.firstName.trim().isEmpty
            ? ProfileSetupScreen(user: user)
            : const HomeScreen(homeTab: 0));
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => next),
    );
  }

  @override
  Widget build(BuildContext context) => const Scaffold(
    body: Center(child: CircularProgressIndicator(color: Color(0xFFFF7A00))),
  );
}
