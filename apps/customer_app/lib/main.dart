import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';

import 'core/theme.dart';
import 'core/app_language.dart';
import 'screens/auth.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Paint Flutter UI immediately. Startup failures must never leave Android on
  // a blank window while Firebase or local preferences are initializing.
  runApp(const KaamdaarApp());
}

class KaamdaarApp extends StatefulWidget {
  const KaamdaarApp({super.key});

  @override
  State<KaamdaarApp> createState() => _KaamdaarAppState();
}

class _KaamdaarAppState extends State<KaamdaarApp> {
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
      title: 'Kaamdaar',
      debugShowCheckedModeBanner: false,
      theme: kamTheme(now: _themeNow),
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
            return StartupFailureScreen(
              error: snapshot.error.toString(),
              onRetry: _retryStartup,
            );
          }
          if (snapshot.connectionState != ConnectionState.done) {
            return const StartupLoadingScreen();
          }
          return const SplashScreen();
        },
      ),
    );
  }
}

class StartupLoadingScreen extends StatelessWidget {
  const StartupLoadingScreen({super.key});

  @override
  Widget build(BuildContext context) => const Scaffold(
        backgroundColor: Color(0xFF0B2240),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(color: Color(0xFFFFC857)),
              SizedBox(height: 16),
              Text('Starting Kaamdaar...',
                  style: TextStyle(color: Colors.white, fontSize: 14)),
            ],
          ),
        ),
      );
}

class StartupFailureScreen extends StatelessWidget {
  final String error;
  final VoidCallback onRetry;

  const StartupFailureScreen({
    super.key,
    required this.error,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: const Color(0xFF0B2240),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.warning_amber_rounded,
                      color: Color(0xFFFFC857), size: 52),
                  const SizedBox(height: 16),
                  const Text(
                    'Kaamdaar could not finish starting',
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
                        color: Color(0xFFFFC857), fontSize: 11),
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
