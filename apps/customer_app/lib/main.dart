import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';

import 'core/theme.dart';
import 'core/app_language.dart';
import 'screens/auth.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Never leave the native splash/black frame visible because an optional
  // service failed during startup. The app shell must always render; Firebase
  // errors are logged and surfaced later when the user starts OTP sign-in.
  try {
    if (defaultTargetPlatform == TargetPlatform.android) {
      await Firebase.initializeApp();
    }
  } catch (error, stackTrace) {
    debugPrint('Kaamdaar Customer Firebase startup failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  try {
    await KaamdaarLanguage.load();
  } catch (error, stackTrace) {
    debugPrint('Kaamdaar Customer language preference load failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  runApp(const KaamdaarApp());
}

class KaamdaarApp extends StatelessWidget {
  const KaamdaarApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Kaamdaar',
      debugShowCheckedModeBanner: false,
      theme: kamTheme(),
      builder: (context, child) => ValueListenableBuilder<String>(
        valueListenable: KaamdaarLanguage.language,
        builder: (context, language, child) => KeyedSubtree(
          key: ValueKey<String>(language),
          child: child ?? const SizedBox.shrink(),
        ),
      ),
      home: const SplashScreen(),
    );
  }
}
