/// Splash → Onboarding → OTP login → Registration / KYC (per the mockup).
library;

import 'dart:async';

import 'dart:ui';

import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';

import '../core/api.dart';
import '../core/app_language.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'home.dart';

/// Indian mobile: 10 digits, must start 6–9 (a +91 prefix is accepted).
String? validateIndianMobile(String? v) {
  final raw = (v ?? '').replaceAll(RegExp(r'\D'), '');
  if (raw.isEmpty) return 'Mobile number is required';
  final d = raw.startsWith('91') && raw.length == 12
      ? raw.substring(2)
      : tenDigits(raw);
  if (d.length != 10) return 'Enter the 10-digit mobile number';
  if (!RegExp(r'^[6-9]\d{9}$').hasMatch(d)) {
    return 'Indian mobiles start with 6, 7, 8 or 9';
  }
  return null;
}

String tenDigits(String v) {
  final d = v.replaceAll(RegExp(r'\D'), '');
  return d.length > 10 ? d.substring(d.length - 10) : d;
}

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

    // Keep startup independent from the network/session service. If restoring
    // a previous session is slow or fails, show login instead of waiting here.
    // No onboarding slides on launch: a returning Pro goes straight to work,
    // a new Pro goes straight to login.
    Widget next = const LoginScreen();
    try {
      final user = await Api.restoreSession().timeout(
        const Duration(seconds: 5),
        onTimeout: () => null,
      );
      if (user != null) next = const ProviderShell();
    } catch (error, stackTrace) {
      debugPrint('Provider startup session restore failed: $error');
      debugPrintStack(stackTrace: stackTrace);
    }

    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(builder: (_) => next),
    );
  }

  @override
  Widget build(BuildContext context) {
    // Use the same dark navy as the native Android launch screen, so launch
    // shows one splash (no blue page then a second green page).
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
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(color: PColors.cardAlt, borderRadius: BorderRadius.circular(999)),
              child: const Text('PROVIDER',
                  style: TextStyle(
                      color: Colors.white,
                      fontSize: 11,
                      letterSpacing: 1.6,
                      fontWeight: FontWeight.w500)),
            ),
            const SizedBox(height: 10),
            const Text('HAR KAAM TURANT',
                style: TextStyle(color: PColors.amber, fontSize: 14, letterSpacing: 2, fontWeight: FontWeight.w500)),
            const SizedBox(height: 24),
            const SizedBox(
              width: 26,
              height: 26,
              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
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
                      style: TextStyle(color: PColors.amber, fontSize: 9, fontWeight: FontWeight.w500)),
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
    (Icons.work_outline, 'Get Service Requests Near You',
        'Customer ke request aapke phone par — jo pehle accept karega, job uski.'),
    (Icons.sync_alt, 'Manage Jobs Easily',
        'Accept, navigate, start OTP, complete — sab kuch ek app me.'),
    (Icons.account_balance_wallet_outlined, 'Secure Payments',
        'Direct payments to your wallet with complete transparency.'),
  ];

  Future<void> _done() async {
    await Api.setOnboarded();
    if (!mounted) return;
    Navigator.of(context)
        .pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen()));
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
                    padding: const EdgeInsets.all(30),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        IconBox(
                          icon: icon,
                          color: PColors.flame,
                          size: 124,
                          iconSize: 64,
                          radius: 62,
                          tint: 0.1,
                          backgroundColor: PColors.green.withValues(alpha: .1),
                        ),
                        const SizedBox(height: 32),
                        Text(title,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w500,
                                color: PColors.text)),
                        const SizedBox(height: 12),
                        Text(sub,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                                color: PColors.muted, fontSize: 14, height: 1.5)),
                      ],
                    ),
                  );
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 28),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(_slides.length, (i) {
                      return AnimatedContainer(
                        duration: const Duration(milliseconds: 220),
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        height: 7,
                        width: _index == i ? 22 : 7,
                        decoration: BoxDecoration(
                          color: _index == i ? PColors.flame : PColors.border,
                          borderRadius: BorderRadius.circular(99),
                        ),
                      );
                    }),
                  ),
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      TextButton(
                          onPressed: _done,
                          child: const Text('Skip',
                              style: TextStyle(color: PColors.muted))),
                      const Spacer(),
                      SizedBox(
                        width: 150,
                        child: PrimaryBtn(
                          label: _index == _slides.length - 1 ? 'Get Started' : 'Next',
                          icon: Icons.arrow_forward,
                          onPressed: () {
                            if (_index == _slides.length - 1) {
                              _done();
                            } else {
                              _page.nextPage(
                                  duration: const Duration(milliseconds: 280),
                                  curve: Curves.easeOut);
                            }
                          },
                        ),
                      ),
                    ],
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

/* ------------------------------- login ------------------------------- */

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  final _otp = TextEditingController();
  final _otpFocus = FocusNode();
  bool _otpSent = false;
  bool _busy = false;
  String? _error;
  String? _hint;

  @override
  void dispose() {
    _phone.dispose();
    _otp.dispose();
    _otpFocus.dispose();
    super.dispose();
  }

  Future<void> _sendOtp() async {
    if (validateIndianMobile(_phone.text) != null) {
      setState(() => _error = validateIndianMobile(_phone.text));
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final code = await Api.sendOtp(tenDigits(_phone.text));
      if (!mounted) return;
      setState(() {
        _otpSent = true;
        _hint = code.isEmpty ? null : 'Demo OTP: $code';
      });
      _otpFocus.requestFocus();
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

  /// Same number on a second phone: no OTP is sent. Show a clear popup.
  Future<void> _showAlreadyLoggedIn(String message) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        icon: Icon(Icons.devices_other_rounded, color: PColors.flame, size: 34),
        title: const Text('Already logged in'),
        content: Text(message),
        actions: [
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK')),
        ],
      ),
    );
  }

  /// Show the location permission popup right after OTP verification, before
  /// profile/registration, so the Pro is asked for location at login time.
  Future<void> _askLocationAfterOtp() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        if (!mounted) return;
        final open = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            icon: Icon(Icons.location_on_rounded, color: PColors.flame, size: 34),
            title: const Text('Turn on location'),
            content: const Text('Kaamdaar needs your location to send nearby service requests. Please turn on GPS / Location Services.'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Later')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Open settings')),
            ],
          ),
        );
        if (open == true) await Geolocator.openLocationSettings();
        return;
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        if (!mounted) return;
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            icon: Icon(Icons.location_on_rounded, color: PColors.flame, size: 34),
            title: const Text('Allow location access'),
            content: const Text('Kaamdaar needs your location to send nearby service requests. Tap Allow on the next popup.'),
            actions: [
              FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Allow')),
            ],
          ),
        );
        if (!mounted) return;
        permission = await Geolocator.requestPermission();
      }
    } catch (_) {
      // Location can be asked again from the dashboard.
    }
  }

  Future<void> _verify() async {
    final code = _otp.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _error = 'Enter the 6-digit OTP sent to your mobile');
      return;
    }
    // Close the keyboard immediately when verification starts.
    FocusManager.instance.primaryFocus?.unfocus();
    await SystemChannels.textInput.invokeMethod('TextInput.hide');
    if (!mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final user = await Api.verifyOtp(tenDigits(_phone.text), code);
      // OTP verified: ask for location now, not after profile completion.
      await _askLocationAfterOtp();
      if (!mounted) return;
      final provider = await Api.me(user.phone);
      if (!mounted) return;
      final Widget destination = provider == null
          ? RegistrationScreen(user: user)
          : const ProviderShell();
      final savedLanguage = await KaamdaarLanguage.load();
      final Widget next = savedLanguage.isEmpty
          ? LanguageSelectionScreen(next: destination)
          : destination;
      FocusManager.instance.primaryFocus?.unfocus();
      await SystemChannels.textInput.invokeMethod('TextInput.hide');
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => next),
        (route) => false,
      );
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    const ink = Color(0xFF14283F);
    const muted = PColors.muted;
    const green = PColors.flame;
    const orange = Color(0xFFFF7A00);
    return Scaffold(
      backgroundColor: PColors.bg,
      body: SafeArea(child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(22, 22, 22, 28),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Container(width: 52, height: 52, padding: const EdgeInsets.all(7),
              decoration: BoxDecoration(color: ink, borderRadius: BorderRadius.circular(16)),
              child: Image.asset('assets/kaamdaar-logo-white.png', fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => const Icon(Icons.handyman, color: Colors.white))),
            const SizedBox(width: 12),
            const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('KAAMDAAR', style: TextStyle(color: PColors.text, fontSize: 18, fontWeight: FontWeight.w500, letterSpacing: 1.5)),
              Text('PARTNER NETWORK', style: TextStyle(color: green, fontSize: 10, fontWeight: FontWeight.w500, letterSpacing: 2)),
            ]),
            const Spacer(),
            Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
              decoration: BoxDecoration(color: PColors.flame.withValues(alpha: .16), borderRadius: BorderRadius.circular(30)),
              child: const Row(children: [Icon(Icons.trending_up, color: green, size: 14), SizedBox(width: 5), Text('PARTNER', style: TextStyle(color: green, fontSize: 10, fontWeight: FontWeight.w500))])),
          ]),
          const SizedBox(height: 30),
          Container(padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF102A43), Color(0xFF176B65)], begin: Alignment.topLeft, end: Alignment.bottomRight), borderRadius: BorderRadius.circular(24)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: Colors.white.withOpacity(.16), borderRadius: BorderRadius.circular(14)),
                child: const Icon(Icons.workspace_premium_outlined, color: Color(0xFF8FB3E0), size: 26)),
              const SizedBox(height: 18),
              const Text('Your skills.\nYour earning.', style: TextStyle(color: Colors.white, fontSize: 27, height: 1.12, fontWeight: FontWeight.w500)),
              const SizedBox(height: 8),
              Text('Get local service requests and grow your work with Kaamdaar.', style: TextStyle(color: Colors.white.withOpacity(.78), fontSize: 13, height: 1.45)),
            ]),
          ),
          const SizedBox(height: 28),
          Text(_otpSent ? 'Verify your number' : 'Welcome, Partner', style: const TextStyle(color: PColors.text, fontSize: 23, fontWeight: FontWeight.w500)),
          const SizedBox(height: 6),
          Text(_otpSent ? 'Enter the six-digit code sent to +91 ${_phone.text}.' : 'Sign in with your registered mobile number to receive jobs.', style: const TextStyle(color: muted, fontSize: 13)),
          const SizedBox(height: 20),
          Container(padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(color: PColors.card, borderRadius: BorderRadius.circular(22), border: Border.all(color: PColors.border), boxShadow: const [BoxShadow(color: Color(0x0D14283F), blurRadius: 24, offset: Offset(0, 10))]),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(_otpSent ? '6-DIGIT OTP' : 'REGISTERED MOBILE NUMBER', style: const TextStyle(color: PColors.muted, fontSize: 10, letterSpacing: 1.4, fontWeight: FontWeight.w500)),
              const SizedBox(height: 10),
              if (!_otpSent)
                TextField(controller: _phone, keyboardType: TextInputType.phone,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                  onChanged: (value) {
                    setState(() => _error = null);
                    // Hide the keyboard as soon as the 10-digit number is complete.
                    if (value.length == 10) {
                      FocusManager.instance.primaryFocus?.unfocus();
                      SystemChannels.textInput.invokeMethod('TextInput.hide');
                    }
                  },
                  style: const TextStyle(color: PColors.text, fontSize: 18, fontWeight: FontWeight.w500, letterSpacing: 1),
                  decoration: InputDecoration(
                    prefixIcon: Padding(
                      padding: const EdgeInsets.only(left: 12, right: 4),
                      child: IconBox(icon: Icons.phone_rounded, color: PColors.flame, size: 34, iconSize: 18, radius: 9, tint: 0.14),
                    ),
                    prefixIconConstraints: const BoxConstraints(minWidth: 52, minHeight: 40),
                    prefixText: '+91  ', hintText: '98765 43210',
                    prefixStyle: const TextStyle(color: muted, fontWeight: FontWeight.w500),
                    filled: true, fillColor: PColors.bg, contentPadding: const EdgeInsets.symmetric(horizontal: 15, vertical: 17),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: PColors.border)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: green, width: 1.5))))
              else
                TextField(controller: _otp, focusNode: _otpFocus, keyboardType: TextInputType.number, textAlign: TextAlign.center, maxLength: 6,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                  onChanged: (v) { setState(() => _error = null); if (v.length == 6 && !_busy) _verify(); },
                  style: const TextStyle(color: PColors.text, fontSize: 27, fontWeight: FontWeight.w500, letterSpacing: 13),
                  decoration: InputDecoration(
                    prefixIcon: Padding(
                      padding: const EdgeInsets.only(left: 12, right: 4),
                      child: IconBox(icon: Icons.lock_outline_rounded, color: PColors.flame, size: 34, iconSize: 18, radius: 9, tint: 0.14),
                    ),
                    prefixIconConstraints: const BoxConstraints(minWidth: 52, minHeight: 40),
                    counterText: '', hintText: '• • • • • •', hintStyle: const TextStyle(color: Color(0xFFB5BFCA), letterSpacing: 7),
                    filled: true, fillColor: PColors.bg, contentPadding: const EdgeInsets.symmetric(vertical: 21),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: BorderSide.none),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: PColors.border)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: green, width: 1.5)))),
              if (_hint != null && _otpSent) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_hint!, textAlign: TextAlign.center, style: const TextStyle(color: green, fontSize: 12, fontWeight: FontWeight.w500))),
              if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Container(padding: const EdgeInsets.all(11), decoration: BoxDecoration(color: const Color(0xFF4A2B2E), borderRadius: BorderRadius.circular(10)), child: Text(_error!, style: const TextStyle(color: Color(0xFFF87171), fontSize: 12)))),
              const SizedBox(height: 18),
              SizedBox(height: 54, child: ElevatedButton(
                onPressed: _busy ? null : (_otpSent ? _verify : _sendOtp),
                style: ElevatedButton.styleFrom(backgroundColor: green, foregroundColor: Colors.white, disabledBackgroundColor: const Color(0xFFFFC28F), disabledForegroundColor: const Color(0xFF7C3A00), elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15))),
                child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(_otpSent ? 'Verify & Continue' : 'Send OTP', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500)),
              )),
              if (_otpSent) TextButton(onPressed: _busy ? null : () => setState(() { _otpSent = false; _otp.clear(); _error = null; }), child: const Text('Change mobile number', style: TextStyle(color: green, fontWeight: FontWeight.w500))),
              const SizedBox(height: 8),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                const Icon(Icons.lock_outline, color: muted, size: 14), const SizedBox(width: 6),
                const Flexible(child: Text('Secure OTP authentication', textAlign: TextAlign.center, style: TextStyle(color: muted, fontSize: 10.5))),
              ]),
            ]),
          ),
          const SizedBox(height: 22),
          const Text('By continuing, you agree to our Terms & Privacy Policy.', textAlign: TextAlign.center, style: TextStyle(color: muted, fontSize: 11)),
          const SizedBox(height: 8),
          const Text('© Unique IT Solutions  •  Kaamdaar Partner', textAlign: TextAlign.center, style: TextStyle(color: PColors.muted, fontSize: 10)),
        ]),
      )),
    );
  }
}

class _ProviderGlow extends StatelessWidget {
  final Color color;
  const _ProviderGlow({required this.color});
  @override
  Widget build(BuildContext context) => Container(width: 270, height: 270,
    decoration: BoxDecoration(shape: BoxShape.circle, boxShadow: [BoxShadow(color: color, blurRadius: 95, spreadRadius: 28)]));
}

/* ---------------------------- registration ---------------------------- */

class RegistrationScreen extends StatefulWidget {
  final SessionUser? user;
  const RegistrationScreen({super.key, this.user});

  @override
  State<RegistrationScreen> createState() => _RegistrationScreenState();
}

class _RegistrationScreenState extends State<RegistrationScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _city = TextEditingController(text: 'Jaipur');
  final _area = TextEditingController();
  final _experience = ValueNotifier<String>('1-3 years');
  final Set<String> _services = {};
  List<ServiceItem> _catalog = [];
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _name.dispose();
    _city.dispose();
    _area.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final list = await Api.catalog();
      if (!mounted) return;
      setState(() => _catalog = list);
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_services.isEmpty) {
      setState(() => _error = 'Select at least one service you can provide');
      return;
    }
    final user = widget.user ?? await Api.restoreSession();
    if (user == null) {
      setState(() => _error = 'Session expired, please log in again.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        throw Exception('Provider registration ke liye location permission zaroori hai.');
      }
      if (!await Geolocator.isLocationServiceEnabled()) {
        throw Exception('GPS on karein, phir registration complete karein.');
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 12),
        ),
      );
      await Api.register({
        'phone': user.phone,
        'name': _name.text.trim(),
        'services': _services.toList(),
        'city': '${_area.text.trim()}, ${_city.text.trim()}',
        'lat': position.latitude,
        'lng': position.longitude,
        'experience': int.tryParse(_experience.value.split('-').first) ?? 1,
      });
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute(builder: (_) => const ProviderShell()), (route) => false);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Create Your Profile')),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: PColors.green))
          : Form(
              key: _form,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
                children: [
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        colors: [PColors.greenDark, PColors.green],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Row(
                      children: [
                        IconBox(
                          icon: Icons.person_add_alt_1_rounded,
                          color: Colors.white,
                          size: 46,
                          iconSize: 24,
                          radius: 14,
                          backgroundColor: Colors.white.withOpacity(.18),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: const [
                              Text('Create your profile',
                                  style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w500)),
                              SizedBox(height: 4),
                              Text('Basic details to get started',
                                  style: TextStyle(color: Colors.white70, fontSize: 12.5)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  TextFormField(
                    controller: _name,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(labelText: 'Full name'),
                    validator: (v) =>
                        (v ?? '').trim().length < 3 ? 'Enter your full name' : null,
                  ),
                  const SizedBox(height: 12),
                  ValueListenableBuilder<String>(
                    valueListenable: _experience,
                    builder: (context, value, _) => DropdownButtonFormField<String>(
                      initialValue: value,
                      decoration: const InputDecoration(labelText: 'Experience'),
                      items: const ['0-1 years', '1-3 years', '3-5 years', '5+ years']
                          .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                          .toList(),
                      onChanged: (v) => _experience.value = v ?? value,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _area,
                          decoration: const InputDecoration(labelText: 'Area / locality'),
                          validator: (v) =>
                              (v ?? '').trim().isEmpty ? 'Area is required' : null,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextFormField(
                          controller: _city,
                          decoration: const InputDecoration(labelText: 'City'),
                          validator: (v) =>
                              (v ?? '').trim().isEmpty ? 'City is required' : null,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  const Text(
                      'Jaipur mein pehle 3 km aur zaroorat par 5 km tak ke customer requests milenge.',
                      style: TextStyle(fontSize: 11, color: PColors.muted)),
                  const SizedBox(height: 18),
                  const Text('Select service categories',
                      style: TextStyle(fontWeight: FontWeight.w500, fontSize: 14)),
                  const SizedBox(height: 8),
                  if (_catalog.isEmpty)
                    CardBox(
                        child: Text(KaamdaarLanguage.text('No services in the catalogue yet. Ask the admin to add services.', 'No services in the catalogue yet. Ask the admin to add services.', 'कैटलॉग में अभी सेवाएँ नहीं हैं। एडमिन से सेवाएँ जोड़ने को कहें।'),
                            style: TextStyle(color: PColors.muted, fontSize: 12.5)))
                  else
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _catalog.take(24).map((s) {
                        final picked = _services.contains(s.id);
                        return FilterChip(
                          label: Text(s.name, style: const TextStyle(fontSize: 12)),
                          selected: picked,
                          selectedColor: PColors.flame.withValues(alpha: .18),
                          checkmarkColor: PColors.flame,
                          onSelected: (on) => setState(() {
                            if (on) {
                              _services.add(s.id);
                            } else {
                              _services.remove(s.id);
                            }
                          }),
                        );
                      }).toList(),
                    ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(_error!, style: const TextStyle(color: PColors.red, fontSize: 13)),
                  ],
                  const SizedBox(height: 20),
                  PrimaryBtn(label: 'Continue to KYC', busy: _busy, onPressed: _submit),
                  const SizedBox(height: 10),
                  const Text(
                    'Documents (Aadhaar / PAN / photo) admin dashboard se verify hote hain — approval ke baad aapko live requests milna shuru ho jayenge.',
                    style: TextStyle(fontSize: 11, color: PColors.muted),
                  ),
                ],
              ),
            ),
    );
  }
}

/// Entry point after location permission: restore the secure provider session
/// directly, without the legacy splash/onboarding flow.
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
    final Widget next = user == null ? const LoginScreen() : const ProviderShell();
    Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => next));
  }

  @override
  Widget build(BuildContext context) => const Scaffold(
    body: Center(child: CircularProgressIndicator(color: PColors.green)),
  );
}

