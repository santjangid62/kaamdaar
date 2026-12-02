/// Splash → Onboarding → Login → OTP (mirrors the web flow).
library;
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/api.dart';
import '../core/app_language.dart';
import '../core/theme.dart';
import 'home.dart';
import 'setup.dart';
import 'tracking.dart';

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
    await Future.delayed(const Duration(milliseconds: 1500));
    if (!mounted) return;
    // Onboarding is intentionally skipped: first-time users go directly to login.
    dynamic user;
    try {
      user = await Api.restoreSession();
    } catch (_) {
      // A local secure-storage read failure must not strand the customer app.
      user = null;
    }
    if (!mounted) return;
    // Returning customers go straight to booking; an account created but never
    // completed (empty name) is sent back to the profile step, like the web.
    Widget next = user == null
        ? const LoginScreen()
        : (user.firstName.trim().isEmpty
            ? ProfileSetupScreen(user: user)
            : const HomeScreen(homeTab: 0));
    if (user != null && user.firstName.trim().isNotEmpty) {
      // Restore the exact live booking screen after Android kills the process
      // while the customer is viewing tracking.
      try {
        final prefs = await SharedPreferences.getInstance();
        final ids = prefs.getStringList('kaamdaar_active_tracking_bookings') ?? <String>[];
        final legacy = prefs.getString('kaamdaar_active_tracking_booking');
        final candidates = <String>[...ids.reversed, if (legacy != null && !ids.contains(legacy)) legacy];
        for (final id in candidates) {
          final booking = await Api.booking(user.id, id);
          if (booking != null && booking.isLive) {
            next = TrackScreen(bookingId: id);
            break;
          }
          ids.remove(id);
        }
        await prefs.setStringList('kaamdaar_active_tracking_bookings', ids);
        if (ids.isEmpty) await prefs.remove('kaamdaar_active_tracking_booking');
      } catch (_) {
        // Session recovery must still fall back to Home if offline.
      }
    }
    Navigator.of(context)
        .pushReplacement(MaterialPageRoute(builder: (_) => next));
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
                style: TextStyle(color: Colors.white, fontSize: 38, letterSpacing: 2.2, fontWeight: FontWeight.w900),
              ),
            ),
            const SizedBox(height: 18),
            const Text('HAR KAAM TURANT',
                style: TextStyle(color: Color(0xFFFFC857), fontSize: 14, letterSpacing: 2, fontWeight: FontWeight.w800)),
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
                      style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w700)),
                  Text('A Unit of Unique Computers, The Best One',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white54, fontSize: 9)),
                  SizedBox(height: 4),
                  Text('Terms & Privacy',
                      style: TextStyle(color: Color(0xFFFFC857), fontSize: 9, fontWeight: FontWeight.w700)),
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
                                fontSize: 24, fontWeight: FontWeight.w800)),
                        const SizedBox(height: 12),
                        Text(sub,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                                fontSize: 15, height: 1.5, color: Colors.black54)),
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
                        : Colors.black12,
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
    return Scaffold(
      backgroundColor: const Color(0xFF071A31),
      body: Stack(children: [
        Positioned(top: -105, right: -95, child: _CustomerGlow(color: const Color(0xFF0E9F6E).withOpacity(.28))),
        Positioned(bottom: 15, left: -105, child: _CustomerGlow(color: const Color(0xFFFF7A00).withOpacity(.20))),
        SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(22, 25, 22, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Container(
                  width: 54, height: 54, padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(.10),
                    borderRadius: BorderRadius.circular(17),
                    border: Border.all(color: Colors.white.withOpacity(.18)),
                  ),
                  child: Image.asset('assets/kaamdaar-logo-white.png', fit: BoxFit.contain,
                    errorBuilder: (_, __, ___) => const Icon(Icons.home_repair_service, color: Color(0xFFFF7A00), size: 32)),
                ),
                const SizedBox(width: 12),
                const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('KAAMDAAR', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900, letterSpacing: 1.8)),
                  Text('CUSTOMER APP', style: TextStyle(color: Color(0xFFFFC857), fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 1.8)),
                ]),
              ]),
              const SizedBox(height: 42),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFF0E9F6E).withOpacity(.15),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: const Color(0xFF69D5B0).withOpacity(.24)),
                ),
                child: const Row(children: [
                  Icon(Icons.home_repair_service_rounded, color: Color(0xFFFFC857), size: 27),
                  SizedBox(width: 11),
                  Expanded(child: Text('Har Kaam Turant.\nTrusted help at your doorstep.',
                    style: TextStyle(color: Colors.white, fontSize: 21, height: 1.2, fontWeight: FontWeight.w900))),
                ]),
              ),
              const SizedBox(height: 12),
              Text('Book trusted professionals for cleaning, repairs and everyday home services.',
                style: TextStyle(color: Colors.white.withOpacity(.65), fontSize: 13, height: 1.5)),
              const SizedBox(height: 25),
              ClipRRect(
                borderRadius: BorderRadius.circular(26),
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(.10),
                      borderRadius: BorderRadius.circular(26),
                      border: Border.all(color: Colors.white.withOpacity(.20)),
                    ),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Text(KaamdaarLanguage.text('Customer login', 'Customer login karein'), style: TextStyle(color: Colors.white, fontSize: 23, fontWeight: FontWeight.w900)),
                      const SizedBox(height: 6),
                      Text('Login or create your account using your mobile number.',
                        style: TextStyle(color: Colors.white.withOpacity(.65), fontSize: 12.5)),
                      const SizedBox(height: 20),
                      Text(KaamdaarLanguage.text('MOBILE NUMBER', 'MOBILE NUMBER'), style: TextStyle(color: Color(0xFFFFC857), fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 1.2)),
                      const SizedBox(height: 9),
                      Container(
                        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(15)),
                        child: TextField(
                          controller: _phone,
                          keyboardType: TextInputType.phone,
                          inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                          onChanged: (_) => setState(() => _error = null),
                          style: const TextStyle(color: Color(0xFF0B2240), fontSize: 17, fontWeight: FontWeight.w800, letterSpacing: 1.1),
                          decoration: const InputDecoration(
                            prefixText: '+91  ', hintText: '98765 43210',
                            border: InputBorder.none, filled: false,
                            contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 17),
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(KaamdaarLanguage.text('Enter your 10-digit Indian mobile number.', 'Enter your 10-digit Indian mobile number.', 'अपना 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।'),
                        style: TextStyle(color: Colors.white.withOpacity(.48), fontSize: 10.5)),
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        Text(_error!, textAlign: TextAlign.center,
                          style: const TextStyle(color: Color(0xFFFF9B9B), fontSize: 12)),
                      ],
                      const SizedBox(height: 18),
                      PrimaryBtn(label: KaamdaarLanguage.text('Continue with OTP', 'OTP ke saath continue karein'), busy: _busy,
                        onPressed: _busy ? null : _sendOtp),
                      const SizedBox(height: 14),
                      Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Icon(Icons.shield_outlined, color: Colors.white.withOpacity(.48), size: 14),
                        const SizedBox(width: 6),
                        Text(KaamdaarLanguage.text('Secure OTP authentication', 'Secure OTP authentication', 'सुरक्षित OTP सत्यापन'),
                          style: TextStyle(color: Colors.white.withOpacity(.48), fontSize: 10.5)),
                      ]),
                    ]),
                  ),
                ),
              ),
              const SizedBox(height: 24),
              Text(KaamdaarLanguage.text('By continuing you agree to our Terms & Privacy Policy.', 'By continuing you agree to our Terms & Privacy Policy.', 'आगे बढ़ने पर आप हमारी शर्तों और गोपनीयता नीति से सहमत होते हैं।'),
                textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withOpacity(.45), fontSize: 11)),
              const SizedBox(height: 8),
              Text('© Unique IT Solutions • Kaamdaar',
                textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withOpacity(.32), fontSize: 10)),
            ]),
          ),
        ),
      ]),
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
      final result = await Api.verifyOtp(widget.phone, code);
      if (!mounted) return;
      final Widget destination = (result.isNew || result.user.firstName.trim().isEmpty)
          ? ProfileSetupScreen(user: result.user) : const HomeScreen(homeTab: 0);
      final prefsLanguage = await KaamdaarLanguage.load();
      final Widget next = prefsLanguage.isEmpty
          ? LanguageSelectionScreen(next: destination)
          : destination;
      Navigator.of(context).pushAndRemoveUntil(MaterialPageRoute(builder: (_) => next), (_) => false);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally { if (mounted) setState(() => _busy = false); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: const Color(0xFF071A31),
    body: Stack(children: [
      Positioned(top: -100, right: -90, child: _CustomerGlow(color: const Color(0xFF0E9F6E).withOpacity(.30))),
      Positioned(bottom: 30, left: -100, child: _CustomerGlow(color: const Color(0xFFFF7A00).withOpacity(.20))),
      SafeArea(child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(22, 25, 22, 24),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Container(width: 54, height: 54, padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(color: Colors.white.withOpacity(.10), borderRadius: BorderRadius.circular(17),
                border: Border.all(color: Colors.white.withOpacity(.18))),
              child: Image.asset('assets/kaamdaar-logo-white.png', fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => const Icon(Icons.home_repair_service, color: Color(0xFFFF7A00), size: 32))),
            const SizedBox(width: 12),
            const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('KAAMDAAR', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900, letterSpacing: 1.8)),
              Text('CUSTOMER APP', style: TextStyle(color: Color(0xFFFFC857), fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 1.8)),
            ]),
          ]),
          const SizedBox(height: 42),
          Container(padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: const Color(0xFF0E9F6E).withOpacity(.15), borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFF69D5B0).withOpacity(.24))),
            child: const Row(children: [
              Icon(Icons.verified_user_outlined, color: Color(0xFFFFC857), size: 27), SizedBox(width: 11),
              Expanded(child: Text('One more step.\nVerify your mobile securely.',
                style: TextStyle(color: Colors.white, fontSize: 21, height: 1.2, fontWeight: FontWeight.w900))),
            ])),
          const SizedBox(height: 12),
          Text('Enter the 6-digit code sent to +91 ${widget.phone.replaceAll('+91', '')}.',
            style: TextStyle(color: Colors.white.withOpacity(.65), fontSize: 13, height: 1.5)),
          const SizedBox(height: 25),
          ClipRRect(borderRadius: BorderRadius.circular(26),
            child: BackdropFilter(filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
              child: Container(padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
                decoration: BoxDecoration(color: Colors.white.withOpacity(.10), borderRadius: BorderRadius.circular(26),
                  border: Border.all(color: Colors.white.withOpacity(.20))),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text(KaamdaarLanguage.text('Verify your number', 'Mobile number verify karein'), style: TextStyle(color: Colors.white, fontSize: 23, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 6),
                  Text('Your OTP is valid for this sign-in session.', style: TextStyle(color: Colors.white.withOpacity(.65), fontSize: 12.5)),
                  const SizedBox(height: 20),
                  const Text('6-DIGIT OTP', style: TextStyle(color: Color(0xFFFFC857), fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 1.2)),
                  const SizedBox(height: 9),
                  TextField(controller: _otp, focusNode: _otpFocus, keyboardType: TextInputType.number,
                    textAlign: TextAlign.center, maxLength: 6, autofocus: true,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                    onChanged: (value) { setState(() => _error = null); if (value.length == 6 && !_busy) _verify(); },
                    style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w900, letterSpacing: 12),
                    decoration: InputDecoration(counterText: '', hintText: '••••••',
                      hintStyle: TextStyle(color: Colors.white.withOpacity(.25)),
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: BorderSide(color: Colors.white.withOpacity(.25))),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: Color(0xFF69D5B0), width: 1.5)),
                      filled: false)),
                  if (widget.devCode.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12),
                    child: Text('Demo OTP: ${widget.devCode}', textAlign: TextAlign.center,
                      style: const TextStyle(color: Color(0xFFFFD38A), fontSize: 12, fontWeight: FontWeight.w700))),
                  if (_error != null) Padding(padding: const EdgeInsets.only(top: 12),
                    child: Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFFF9B9B), fontSize: 12))),
                  const SizedBox(height: 16),
                  PrimaryBtn(label: KaamdaarLanguage.text('Verify & Continue', 'Verify karke aage badhein'), busy: _busy, onPressed: _verify),
                  TextButton(onPressed: _busy ? null : () => Navigator.of(context).pop(),
                    child: const Text('Change mobile number', style: TextStyle(color: Color(0xFFFFD38A)))),
                  Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(Icons.shield_outlined, color: Colors.white.withOpacity(.48), size: 14), const SizedBox(width: 6),
                    Text(KaamdaarLanguage.text('Secure OTP authentication', 'Secure OTP authentication', 'सुरक्षित OTP सत्यापन'), style: TextStyle(color: Colors.white.withOpacity(.48), fontSize: 10.5)),
                  ]),
                ]),
              ),
            ),
          ),
          const SizedBox(height: 24),
          Text(KaamdaarLanguage.text('By continuing you agree to our Terms & Privacy Policy.', 'By continuing you agree to our Terms & Privacy Policy.', 'आगे बढ़ने पर आप हमारी शर्तों और गोपनीयता नीति से सहमत होते हैं।'), textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white.withOpacity(.45), fontSize: 11)),
        ]),
      )),
    ]),
  );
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
