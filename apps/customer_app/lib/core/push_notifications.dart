import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'api.dart';

const String _updatesChannelId = 'kaamdaar_updates_v1';
const String _updatesChannelName = 'Kaamdaar booking updates';

@pragma('vm:entry-point')
Future<void> customerMessagingBackgroundHandler(RemoteMessage message) async {
  // Data pushes are shown by the system while the app is not in the foreground.
}

/// Requests the notification permission (Android 13+ popup), registers the
/// device token with the server and shows local alerts for foreground pushes.
class CustomerPushNotifications {
  CustomerPushNotifications._();
  static final CustomerPushNotifications instance = CustomerPushNotifications._();

  final FlutterLocalNotificationsPlugin _local = FlutterLocalNotificationsPlugin();
  StreamSubscription<String>? _tokenSub;
  StreamSubscription<RemoteMessage>? _messageSub;
  String? _registeredToken;
  bool _started = false;

  Future<void> initialize() async {
    if (_started || Firebase.apps.isEmpty) return;
    _started = true;
    try {
      await _prepareLocalNotifications();
    } catch (error) {
      debugPrint('Kaamdaar Customer local notification setup failed: $error');
    }
    final messaging = FirebaseMessaging.instance;
    try {
      final settings = await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      debugPrint('Kaamdaar Customer notification permission: ${settings.authorizationStatus}');
    } catch (error) {
      debugPrint('Kaamdaar Customer notification permission request failed: $error');
    }
    try {
      await messaging.setAutoInitEnabled(true);
      await messaging.setForegroundNotificationPresentationOptions(alert: true, badge: true, sound: true);
    } catch (_) {}

    Future<void> register(String token) async {
      if (token.isEmpty || _registeredToken == token) return;
      try {
        await Api.registerDeviceToken(token);
        _registeredToken = token;
      } catch (_) {
        // Retry on the next token refresh or app launch.
      }
    }

    try {
      final token = await messaging.getToken();
      if (token != null) await register(token);
    } catch (_) {}
    await _tokenSub?.cancel();
    _tokenSub = messaging.onTokenRefresh.listen(register);

    await _messageSub?.cancel();
    _messageSub = FirebaseMessaging.onMessage.listen((message) async {
      final title = message.notification?.title ?? message.data['title']?.toString() ?? 'Kaamdaar';
      final body = message.notification?.body ?? message.data['body']?.toString() ?? '';
      if (body.isEmpty) return;
      try {
        await _local.show(
          title.hashCode & 0x7fffffff,
          title,
          body,
          const NotificationDetails(
            android: AndroidNotificationDetails(
              _updatesChannelId,
              _updatesChannelName,
              channelDescription: 'Booking status, payment and offer updates',
              importance: Importance.high,
              priority: Priority.high,
            ),
          ),
        );
      } catch (_) {}
    });
  }

  Future<void> _prepareLocalNotifications() async {
    await _local.initialize(
      const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
      ),
    );
    final android = _local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    await android?.createNotificationChannel(
      const AndroidNotificationChannel(
        _updatesChannelId,
        _updatesChannelName,
        description: 'Booking status, payment and offer updates',
        importance: Importance.high,
      ),
    );
  }
}
