import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';

import 'core/theme.dart';
import 'core/app_language.dart';
import 'screens/auth.dart';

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
              child: child ?? const SizedBox.shrink(),
            ),
          ),
          home: const SplashScreen(),
        );
      },
    );
  }
}
