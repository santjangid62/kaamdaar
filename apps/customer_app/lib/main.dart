import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' hide Text;
import './core/tr_text.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'core/push_notifications.dart';
import 'core/theme.dart';
import 'core/app_language.dart';
import 'core/api.dart';
import 'core/location_gate.dart';
import 'screens/auth.dart';

final GlobalKey<NavigatorState> appNavigatorKey = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Paint the first Flutter frame before touching Firebase or preferences.
  // Optional plugin initialization must never block app startup.
  runApp(const KaamdaarApp());
  WidgetsBinding.instance.addPostFrameCallback((_) {
    _initializeStartupServices();
  });
}

Future<void> _initializeStartupServices() async {
  try {
    await ThemeController.load().timeout(const Duration(seconds: 3));
  } catch (error) {
    debugPrint('Kaamdaar Customer theme load failed: $error');
  }

  try {
    if (defaultTargetPlatform == TargetPlatform.android) {
      await Firebase.initializeApp().timeout(const Duration(seconds: 8));
      try {
        FirebaseMessaging.onBackgroundMessage(customerMessagingBackgroundHandler);
      } catch (_) {}
    }
  } catch (error, stackTrace) {
    debugPrint('Kaamdaar Customer Firebase startup failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  try {
    await KaamdaarLanguage.load().timeout(const Duration(seconds: 4));
  } catch (error, stackTrace) {
    debugPrint('Kaamdaar Customer language preference load failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }
}

class KaamdaarApp extends StatelessWidget {
  const KaamdaarApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: ThemeController.notifier,
      builder: (context, dark, _) {
        KColors.setDark(dark);
        final theme = kamTheme();
        return MaterialApp(
          navigatorKey: appNavigatorKey,
          title: 'Kaamdaar',
          debugShowCheckedModeBanner: false,
          theme: theme,
          darkTheme: theme,
          themeMode: dark ? ThemeMode.dark : ThemeMode.light,
          builder: (context, child) => ValueListenableBuilder<String>(
            valueListenable: KaamdaarLanguage.language,
            child: child,
            builder: (context, language, child) => KeyedSubtree(
              key: ValueKey<String>(language),
              child: _SessionExpiryWatcher(child: child ?? const SizedBox.shrink()),
            ),
          ),
          home: LocationGate(
            appTitle: 'Kaamdaar Customer',
            background: const Color(0xFF0B2240),
            accent: const Color(0xFFFF7A00),
            child: const SplashScreen(),
          ),
        );
      },
    );
  }
}

class _SessionExpiryWatcher extends StatefulWidget {
  final Widget child;
  const _SessionExpiryWatcher({required this.child});

  @override
  State<_SessionExpiryWatcher> createState() => _SessionExpiryWatcherState();
}

class _SessionExpiryWatcherState extends State<_SessionExpiryWatcher> {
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
    final ctx = appNavigatorKey.currentContext;
    if (ctx == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final dialogContext = appNavigatorKey.currentContext;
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
                appNavigatorKey.currentState?.pushAndRemoveUntil(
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