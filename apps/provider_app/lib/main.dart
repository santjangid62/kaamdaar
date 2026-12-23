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
          child: child ?? const SizedBox.shrink(),
        ),
      ),
      home: const SplashScreen(),
    );
  }
}