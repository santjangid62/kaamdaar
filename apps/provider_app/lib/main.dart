import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'core/job_alerts.dart';
import 'core/push_notifications.dart';
import 'core/theme.dart';
import 'core/app_language.dart';
import 'screens/auth.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Paint Flutter UI immediately. Startup failures must never leave Android on
  // a blank window while Firebase or local preferences are initializing.
  runApp(const KaamdaarProviderApp());
}

class KaamdaarProviderApp extends StatefulWidget {
  const KaamdaarProviderApp({super.key});

  @override
  State<KaamdaarProviderApp> createState() => _KaamdaarProviderAppState();
}

class _KaamdaarProviderAppState extends State<KaamdaarProviderApp> {
  late Future<void> _startup;
  DateTime _themeNow = DateTime.now();
  Timer? _themeClock;

  @override
  void initState() {
    super.initState();
    _startup = _initialize();
    _themeClock = Timer.periodic(const Duration(minutes: 1), (_) {
      if (mounted) setState(() => _themeNow = DateTime.now());
    });
  }

  Future<void> _initialize() async {
    if (defaultTargetPlatform == TargetPlatform.android) {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    }
    await KaamdaarLanguage.load();
  }

  @override
  void dispose() {
    _themeClock?.cancel();
    super.dispose();
  }

  void _retryStartup() {
    setState(() => _startup = _initialize());
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Kaamdaar Provider',
      debugShowCheckedModeBanner: false,
      navigatorKey: jobAlertNavigatorKey,
      theme: providerTheme(now: _themeNow),
      builder: (context, child) => ValueListenableBuilder<String>(
        valueListenable: KaamdaarLanguage.language,
        child: child,
        builder: (context, language, child) => KeyedSubtree(
          key: ValueKey<String>(language),
          child: child ?? const SizedBox.shrink(),
        ),
      ),
      home: FutureBuilder<void>(
        future: _startup,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return ProviderStartupFailureScreen(
              error: snapshot.error.toString(),
              onRetry: _retryStartup,
            );
          }
          if (snapshot.connectionState != ConnectionState.done) {
            return const ProviderStartupLoadingScreen();
          }
          return const SplashScreen();
        },
      ),
    );
  }
}

class ProviderStartupLoadingScreen extends StatelessWidget {
  const ProviderStartupLoadingScreen({super.key});

  @override
  Widget build(BuildContext context) => const Scaffold(
        backgroundColor: PColors.greenDark,
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(color: PColors.amber),
              SizedBox(height: 16),
              Text('Starting Kaamdaar Provider...',
                  style: TextStyle(color: Colors.white, fontSize: 14)),
            ],
          ),
        ),
      );
}

class ProviderStartupFailureScreen extends StatelessWidget {
  final String error;
  final VoidCallback onRetry;

  const ProviderStartupFailureScreen({
    super.key,
    required this.error,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: PColors.greenDark,
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.warning_amber_rounded,
                      color: PColors.amber, size: 52),
                  const SizedBox(height: 16),
                  const Text(
                    'Kaamdaar Provider could not finish starting',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                        color: Colors.white,
                        fontSize: 20,
                        fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'Please check your internet connection and try again. If this continues, share the error details with support.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.white70, fontSize: 14),
                  ),
                  const SizedBox(height: 16),
                  SelectableText(
                    error,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                        color: PColors.amber, fontSize: 11),
                  ),
                  const SizedBox(height: 22),
                  FilledButton.icon(
                    onPressed: onRetry,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Try again'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
}
