import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/theme.dart';

class LoginScreen extends StatefulWidget {
  final VoidCallback? onLogin;
  const LoginScreen({super.key, this.onLogin});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  String _mode = 'password'; // password | otp
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _phone = TextEditingController();
  final _otp = TextEditingController();
  bool _otpSent = false;
  String? _devOtp;
  String? _error;
  bool _busy = false;

  Future<void> _submitPassword() async {
    setState(() { _error = null; _busy = true; });
    try {
      await Api.loginPassword(_email.text, _password.text);
      widget.onLogin?.call();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendOtp() async {
    final digits = _phone.text.replaceAll(RegExp(r'\D'), '');
    if (digits.length != 10) {
      setState(() => _error = 'Enter a valid 10-digit mobile number.');
      return;
    }
    setState(() { _error = null; _busy = true; });
    try {
      await Api.sendOtp(digits);
      // dev otp not returned by prod; try reading not available
      setState(() => _otpSent = true);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verifyOtp() async {
    final digits = _phone.text.replaceAll(RegExp(r'\D'), '');
    setState(() { _error = null; _busy = true; });
    try {
      await Api.verifyOtp(digits, _otp.text.trim());
      widget.onLogin?.call();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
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
                  const SizedBox(height: 16),
                  const Text('Kaamdaar Admin', style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  const Text('Back-office access', style: TextStyle(color: Colors.white70, fontSize: 13)),
                  const SizedBox(height: 24),
                  Container(
                    decoration: BoxDecoration(color: Colors.white10, borderRadius: BorderRadius.circular(12)),
                    child: Row(
                      children: [
                        _tab('password', 'Email & password'),
                        _tab('otp', 'Phone OTP'),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_mode == 'password') ...[
                          TextField(controller: _email, decoration: const InputDecoration(labelText: 'Email address', prefixIcon: Icon(Icons.email_outlined))),
                          const SizedBox(height: 12),
                          TextField(controller: _password, obscureText: true, decoration: const InputDecoration(labelText: 'Password', prefixIcon: Icon(Icons.lock_outline))),
                          const SizedBox(height: 16),
                          PrimaryBtn(label: 'Sign in to Dashboard', busy: _busy, onPressed: _submitPassword),
                        ] else ...[
                          TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number', prefixIcon: Icon(Icons.phone_outlined))),
                          if (_otpSent) ...[
                            const SizedBox(height: 12),
                            TextField(controller: _otp, decoration: const InputDecoration(labelText: 'OTP', prefixIcon: Icon(Icons.lock_outline))),
                            if (_devOtp != null && _devOtp!.isNotEmpty)
                              Padding(padding: const EdgeInsets.only(top: 6), child: Text('Demo OTP: $_devOtp', style: const TextStyle(color: Colors.green, fontSize: 12))),
                          ],
                          const SizedBox(height: 16),
                          if (!_otpSent)
                            PrimaryBtn(label: 'Send OTP', busy: _busy, onPressed: _sendOtp)
                          else
                            PrimaryBtn(label: 'Verify & Continue', busy: _busy, onPressed: _verifyOtp),
                        ],
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 13)),
                        ],
                      ],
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

  Widget _tab(String mode, String label) {
    final sel = _mode == mode;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() { _mode = mode; _error = null; }),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            color: sel ? Colors.white : Colors.transparent,
            borderRadius: BorderRadius.circular(12),
          ),
          alignment: Alignment.center,
          child: Text(label, style: TextStyle(color: sel ? KColors.navy : Colors.white, fontWeight: FontWeight.w600, fontSize: 13)),
        ),
      ),
    );
  }
}