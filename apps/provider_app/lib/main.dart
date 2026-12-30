import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' hide Text;
import './core/tr_text.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'core/job_alerts.dart';
import 'core/push_notifications.dart';
import 'core/theme.dart';
import 'core/app_language.dart';
import 'core/api.dart';
import 'core/location_gate.dart';
import 'screens/auth.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Firebase and the FCM background handler must be ready before the first
  // frame so a notification tap can launch the app and show the offer even
  // when the process was terminated.
  var firebaseReady = false;
  try {
    if (defaultTargetPlatform == TargetPlatform.android) {
      await Firebase.initializeApp().timeout(const Duration(seconds: 8));
      firebaseReady = true;
    }
  } catch (error, stackTrace) {
    debugPrint('Kaamdaar Provider Firebase startup failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  if (firebaseReady) {
    try {
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    } catch (error, stackTrace) {
      debugPrint('Kaamdaar Provider FCM background handler setup failed: $error');
      debugPrintStack(stackTrace: stackTrace);
    }
  }

  runApp(const KaamdaarProviderApp());

  // Language preference is optional for the first frame and stays deferred.
  WidgetsBinding.instance.addPostFrameCallback((_) {
    _loadLanguage();
  });
}

Future<void> _loadLanguage() async {
  try {
    await KaamdaarLanguage.load().timeout(const Duration(seconds: 4));
  } catch (error, stackTrace) {
    debugPrint('Kaamdaar Provider language preference load failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }
}

class KaamdaarProviderApp extends StatelessWidget {
  const KaamdaarProviderApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Kaamdaar Provider',
      debugShowCheckedModeBanner: false,
      navigatorKey: jobAlertNavigatorKey,
      theme: providerTheme(),
      builder: (context, child) => ValueListenableBuilder<String>(
        valueListenable: KaamdaarLanguage.language,
        child: child,
        builder: (context, language, child) => KeyedSubtree(
          key: ValueKey<String>(language),
          child: _ProviderSessionExpiryWatcher(child: child ?? const SizedBox.shrink()),
        ),
      ),
      home: LocationGate(
        appTitle: 'Kaamdaar Provider',
        background: const Color(0xFF0B2240),
        accent: const Color(0xFF176B65),
        child: const SplashScreen(),
      ),
    );
  }
}

class _ProviderSessionExpiryWatcher extends StatefulWidget {
  final Widget child;
  const _ProviderSessionExpiryWatcher({required this.child});

  @override
  State<_ProviderSessionExpiryWatcher> createState() => _ProviderSessionExpiryWatcherState();
}

class _ProviderSessionExpiryWatcherState extends State<_ProviderSessionExpiryWatcher> {
  @override
  void initState() {
    super.initState();
    Api.sessionExpired.addListener(_onExpired);
  }

  @override
  void dispose() {
    Api.sessionExpired.removeListener(_onExpired);
    super.dispose();
  }

  void _onExpired() {
    if (!Api.sessionExpired.value) return;
    final ctx = jobAlertNavigatorKey.currentContext;
    if (ctx == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final dialogContext = jobAlertNavigatorKey.currentContext;
      if (dialogContext == null) return;
      showDialog<void>(
        context: dialogContext,
        barrierDismissible: false,
        builder: (dialogCtx) => AlertDialog(
          title: const Text('You are logged out'),
          content: const Text('You are logged out, Login Again to use'),
          actions: [
            FilledButton(
              onPressed: () {
                Navigator.of(dialogCtx).pop();
                Api.sessionExpired.value = false;
                jobAlertNavigatorKey.currentState?.pushAndRemoveUntil(
                  MaterialPageRoute<void>(builder: (_) => const LoginScreen()),
                  (_) => false,
                );
              },
              child: const Text('Login'),
            ),
          ],
        ),
      );
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}