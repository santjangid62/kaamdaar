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

  // Firebase/FCM is not allowed to prevent the provider UI from starting.
  // Keep the login screen available even if Firebase configuration or network
  // initialization fails; notification setup can be retried after startup.
  var firebaseReady = false;
  try {
    if (defaultTargetPlatform == TargetPlatform.android) {
      await Firebase.initializeApp();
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

  try {
    await KaamdaarLanguage.load();
  } catch (error, stackTrace) {
    debugPrint('Kaamdaar Provider language preference load failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  runApp(const KaamdaarProviderApp());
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
        builder: (context, language, child) => KeyedSubtree(
          key: ValueKey<String>(language),
          child: child ?? const SizedBox.shrink(),
        ),
      ),
      home: const SplashScreen(),
    );
  }
}
