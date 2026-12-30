/// HTTP client for the Kaamdaar backend, from the Professional's side.
///
/// Override the API host for a device/desktop run:
///   flutter run --dart-define=API_BASE=http://192.168.1.5:3100
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:flutter/foundation.dart' show kDebugMode, debugPrint, ValueNotifier;
import 'package:firebase_auth/firebase_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';

import 'app_language.dart';
import 'models.dart';

class ApiException implements Exception {
  final String message;
  final int? status;
  ApiException(this.message, [this.status]);
  @override
  String toString() => message;
}

class Api {
  static const FlutterSecureStorage _secureStorage = FlutterSecureStorage();

  /// Server clock minus device clock (ms). Timers use this so a phone whose
  /// clock is off (for example set to UTC) still matches the customer timer.
  static int clockSkewMs = 0;
  static DateTime get serverNow =>
      DateTime.now().add(Duration(milliseconds: clockSkewMs));

  static void _syncClock(Map<String, dynamic> data) {
    final serverNow = (data['serverNow'] as num?)?.toInt() ?? 0;
    if (serverNow > 0) {
      clockSkewMs = serverNow - DateTime.now().millisecondsSinceEpoch;
    }
  }

  static Future<String?> _secureRead(String key) async {
    try {
      return await _secureStorage.read(key: key);
    } on PlatformException catch (error) {
      debugPrint('Secure storage read failed for $key: $error');
      try {
        await _secureStorage.deleteAll();
      } catch (_) {}
      return null;
    } catch (error) {
      debugPrint('Secure storage read failed for $key: $error');
      return null;
    }
  }

  static Future<void> _secureWrite(String key, String value) async {
    try {
      await _secureStorage.write(key: key, value: value);
    } on PlatformException catch (error) {
      debugPrint('Secure storage write failed for $key: $error');
      try {
        await _secureStorage.deleteAll();
        await _secureStorage.write(key: key, value: value);
      } catch (retryError) {
        debugPrint('Secure storage retry write failed for $key: $retryError');
      }
    } catch (error) {
      debugPrint('Secure storage write failed for $key: $error');
    }
  }

  static Future<void> _secureDelete(String key) async {
    try {
      await _secureStorage.delete(key: key);
    } catch (_) {}
  }
  // Enabled only for explicitly-built QA debug APKs. Production release builds
  // keep Firebase app verification enabled.
  static const bool _firebasePhoneAuthTesting = bool.fromEnvironment(
    'FIREBASE_PHONE_AUTH_TESTING',
    defaultValue: false,
  );

  static const bool _qaMobileAuthEnabled = bool.fromEnvironment(
    'QA_MOBILE_AUTH',
    defaultValue: false,
  );

  static const String baseUrl = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'https://kaamdaar.netlify.app',
  );

  static Future<Map<String, String>> _headers() async {
    final sessionToken = await _secureRead('kaamdaar.device.session.token');
    if (sessionToken != null && sessionToken.isNotEmpty) {
      return {
        'Content-Type': 'application/json',
        'X-Kaamdaar-Client': 'mobile',
        'Authorization': 'Bearer $sessionToken',
      };
    }
    String? firebaseToken;
    try {
      firebaseToken = await FirebaseAuth.instance.currentUser?.getIdToken();
    } catch (error) {
      debugPrint('Firebase token fetch failed: $error');
      firebaseToken = null;
    }
    return {
      'Content-Type': 'application/json',
      'X-Kaamdaar-Client': 'mobile',
      if (firebaseToken != null && firebaseToken.isNotEmpty)
        'Authorization': 'Bearer $firebaseToken',
    };
  }

  static Future<Map<String, dynamic>> _deviceDetails() async {
    final prefs = await SharedPreferences.getInstance();
    var id = prefs.getString('kaamdaar.device.installation.id');
    if (id == null || id.isEmpty) {
      final random = Random.secure();
      id = List.generate(40, (_) => random.nextInt(16).toRadixString(16)).join();
      await prefs.setString('kaamdaar.device.installation.id', id);
    }
    final name = Platform.isAndroid
        ? 'Android phone'
        : Platform.isIOS
            ? 'iPhone / iPad'
            : 'Mobile device';
    final details = <String, dynamic>{'deviceId': id, 'deviceName': name};
    try {
      final position = await Geolocator.getLastKnownPosition()
          .timeout(const Duration(milliseconds: 500));
      if (position != null) {
        details['latitude'] = position.latitude;
        details['longitude'] = position.longitude;
        details['locationLabel'] = 'Last known GPS (${position.latitude.toStringAsFixed(4)}, ${position.longitude.toStringAsFixed(4)})';
      }
    } catch (_) {
      // Device location is optional for sign-in; the session records it when available.
    }
    return details;
  }

  static Map<String, dynamic> _decode(http.Response r) {
    final raw = r.body.isEmpty ? '{}' : r.body;
    try {
      final data = jsonDecode(raw);
      return data is Map<String, dynamic> ? data : <String, dynamic>{};
    } catch (_) {
      return <String, dynamic>{};
    }
  }

  static String _errorMessage(http.Response response, Map<String, dynamic> data, {String fallback = 'Request failed'}) {
    final apiError = (data['error'] ?? '').toString().trim();
    if (apiError.isNotEmpty) return apiError;
    if (response.statusCode == 402) return 'Kaamdaar server is temporarily unavailable (HTTP 402). Please contact support or try again later.';
    if (response.statusCode == 503) return 'Kaamdaar service is temporarily unavailable. Please try again shortly.';
    if (response.statusCode == 502 || response.statusCode == 504) return 'Kaamdaar server could not be reached. Please try again shortly.';
    if (response.body.toLowerCase().contains('payment required')) return 'Kaamdaar server access is currently restricted (HTTP 402). Please contact support.';
    return fallback;
  }

  /// POST is a write operation: it is NOT retried automatically, because a
  /// retry after a lost response could create a duplicate booking, payment or
  /// charge. Only a timeout is applied so the call cannot hang forever; a
  /// transport failure is converted into a friendly error.
  static Future<Map<String, dynamic>> post(String path, Map body) async {
    try {
      final r = await http
          .post(Uri.parse('$baseUrl$path'),
              headers: await _headers(), body: jsonEncode(body))
          .timeout(const Duration(seconds: 30));
      final data = _decode(r);
      // An invalid OTP from /api/auth is a form error, not an expired session.
      // Never log the provider out because of it.
      if (r.statusCode == 401 && path != '/api/auth') {
        await clearSession();
        sessionExpired.value = true;
      }
      if (r.statusCode >= 400) {
        throw ApiException(_errorMessage(r, data), r.statusCode);
      }
      return data;
    } on SocketException {
      throw ApiException(
        'Internet connection is temporarily unavailable. Please check your network and try again.',
      );
    } on TimeoutException {
      throw ApiException(
        'Request timed out. Please check your network and try again.',
      );
    } on http.ClientException {
      throw ApiException(
        'Internet connection is temporarily unavailable. Please check your network and try again.',
      );
    }
  }

  /// GET requests are safe to retry after transient mobile-network failures.
  /// Android can briefly lose DNS/connectivity while the app is backgrounded or
  /// the device is locked; retry without replaying any write operation.
  static Future<Map<String, dynamic>> get(String path) async {
    const delays = [Duration.zero, Duration(milliseconds: 500), Duration(seconds: 1)];
    for (var attempt = 0; attempt < delays.length; attempt++) {
      if (delays[attempt] > Duration.zero) {
        await Future<void>.delayed(delays[attempt]);
      }
      try {
        final r = await http
            .get(Uri.parse('$baseUrl$path'), headers: await _headers())
            .timeout(const Duration(seconds: 15));
        final data = _decode(r);
        if (r.statusCode == 401) {
          await clearSession();
          sessionExpired.value = true;
        }
        if (r.statusCode >= 500 && attempt < delays.length - 1) {
          continue;
        }
        if (r.statusCode >= 400) {
          throw ApiException(_errorMessage(r, data), r.statusCode);
        }
        return data;
      } on ApiException catch (error) {
        if (error.status == null || error.status! < 500 || attempt == delays.length - 1) {
          rethrow;
        }
      } on SocketException {
        // Retry after transient DNS/connectivity loss.
      } on TimeoutException {
        // Retry a timed-out safe GET request.
      } on http.ClientException {
        // Retry transient HTTP transport failures.
      }
    }
    throw ApiException(
      'Internet connection is temporarily unavailable. Please check your network and try again.',
    );
  }

  static Future<Map<String, dynamic>> patch(String path, Map body) async {
    try {
      final r = await http
          .patch(Uri.parse('$baseUrl$path'),
              headers: await _headers(), body: jsonEncode(body))
          .timeout(const Duration(seconds: 30));
      final data = _decode(r);
      if (r.statusCode == 401) {
        await clearSession();
        sessionExpired.value = true;
      }
      if (r.statusCode >= 400) {
        throw ApiException((data['error'] ?? 'Request failed').toString(), r.statusCode);
      }
      return data;
    } on SocketException {
      throw ApiException(
        'Internet connection is temporarily unavailable. Please check your network and try again.',
      );
    } on TimeoutException {
      throw ApiException(
        'Request timed out. Please check your network and try again.',
      );
    } on http.ClientException {
      throw ApiException(
        'Internet connection is temporarily unavailable. Please check your network and try again.',
      );
    }
  }

  /* ----------------------------- auth ----------------------------- */

  /// Backend expects E.164 (+91XXXXXXXXXX) — accept any user input shape.
  /// Resolve a server-relative asset path (/api/uploads/...) to a full URL.
  static String assetUrl(String path) {
    final value = path.trim();
    if (value.isEmpty) return '';
    if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('data:')) return value;
    return value.startsWith('/') ? '$baseUrl$value' : '$baseUrl/$value';
  }

  /// Auth headers for private document downloads (GET requests).
  static Future<Map<String, String>> authHeaders() async {
    final headers = await _headers();
    headers.remove('Content-Type');
    return headers;
  }

  static String e164(String phone) {
    final d = phone.replaceAll(RegExp(r'\D'), '');
    final ten = d.length > 10 ? d.substring(d.length - 10) : d;
    return '+91$ten';
  }

  static String? _phoneVerificationId;

  static Future<String> sendOtp(String phone) async {
    final device = await _deviceDetails();
    final data = await post('/api/auth', {
      'action': 'send_otp',
      'phone': e164(phone),
      'role': 'provider',
      'platform': 'mobile_app',
      ...device,
    });
    return (data['otp'] ?? '').toString();
  }

  static Future<SessionUser> verifyOtp(String phone, String code) async {
    final device = await _deviceDetails();
    final data = await post('/api/auth', {
      'action': 'verify_otp', 'phone': e164(phone), 'otp': code.trim(),
      'role': 'provider', 'platform': 'mobile_app', ...device,
    });
    final sessionToken = (data['sessionToken'] ?? '').toString();
    if (sessionToken.isEmpty) throw ApiException('Secure device session was not returned.');
    await _secureWrite('kaamdaar.device.session.token', sessionToken);
    final provider = data['provider'];
    if (provider is! Map<String, dynamic>) throw ApiException('Provider profile was not returned');
    final user = SessionUser(
      id: (provider['id'] ?? '').toString(),
      phone: (provider['phone'] ?? e164(phone)).toString(),
      firstName: (provider['name'] ?? '').toString(),
    );
    await saveSession(user);
    return user;
  }
  /* --------------------------- session ---------------------------- */

  static const _kSession = 'kaamdaar.provider.session';
  static final ValueNotifier<bool> sessionExpired = ValueNotifier<bool>(false);
  static const _kOnboarded = 'kaamdaar.provider.onboarded';
  static SessionUser? cached;

  static Future<void> saveSession(SessionUser user) async {
    cached = user;
    final p = await SharedPreferences.getInstance();
    await p.setString(_kSession, jsonEncode(user.toJson()));
  }

  static Future<SessionUser?> restoreSession() async {
    if (cached != null) return cached;
    final p = await SharedPreferences.getInstance();
    final raw = p.getString(_kSession);
    final token = await _secureRead('kaamdaar.device.session.token');
    final installId = p.getString('kaamdaar.device.installation.id');
    if (installId == null || installId.isEmpty) {
      if (token != null && token.isNotEmpty) {
        await _secureDelete('kaamdaar.device.session.token');
        await p.remove(_kSession);
      }
      return null;
    }
    if (raw == null || token == null || token.isEmpty) return null;
    try {
      await get('/api/auth/session').timeout(const Duration(seconds: 2));
    } on ApiException catch (error) {
      if (error.status == 401) {
        await p.remove(_kSession);
        await _secureDelete('kaamdaar.device.session.token');
        sessionExpired.value = true;
        return null;
      }
    } catch (_) {
      // Keep the local session on temporary network failure; protected API
      // calls still validate the server session before returning account data.
    }
    final j = jsonDecode(raw);
    if (j is! Map<String, dynamic>) return null;
    cached = SessionUser.fromJson(j);
    return cached;
  }

  static Future<void> clearSession() async {
    final headers = await _headers();
    try {
      await http
          .delete(Uri.parse('$baseUrl/api/auth/session'), headers: headers)
          .timeout(const Duration(seconds: 6));
    } catch (_) {
      // Best-effort server revoke; local logout still completes.
    }
    cached = null;
    final p = await SharedPreferences.getInstance();
    await Future.wait([
      p.remove(_kSession),
      p.remove('kaamdaar.qa.mobile.token'),
      _secureDelete('kaamdaar.device.session.token'),
    ]);
  }

  static Future<Map<String, dynamic>> createPairingCode() async {
    return post('/api/auth/session/pairing', const {});
  }

  static Future<bool> get onboarded async {
    final p = await SharedPreferences.getInstance();
    return p.getBool(_kOnboarded) ?? false;
  }

  static Future<void> setOnboarded() async {
    final p = await SharedPreferences.getInstance();
    await p.setBool(_kOnboarded, true);
  }

  /// Register an FCM token only when Firebase proves the provider's phone.
  static Future<void> registerDeviceToken(String providerId, String token) async {
    final session = await restoreSession();
    if (session == null || session.id != providerId) {
      throw ApiException('Please sign in again to enable job notifications.');
    }
    final firebaseUser = FirebaseAuth.instance.currentUser;
    final rawFirebasePhone = firebaseUser?.phoneNumber ?? '';
    final firebasePhone = rawFirebasePhone.isEmpty ? '' : e164(rawFirebasePhone);
    final idToken = _qaMobileAuthEnabled ? null : await firebaseUser?.getIdToken(true);
    if (!_qaMobileAuthEnabled && idToken != null && firebasePhone != e164(session.phone)) {
      throw ApiException('Provider account does not match the verified phone number.');
    }
    await post('/api/providers/device-token', {
      'providerId': providerId,
      'token': token,
      'platform': 'android',
      if (idToken != null) 'idToken': idToken,
    });
  }

  /* --------------------------- catalogue --------------------------- */

  static Future<List<ServiceItem>> catalog() async {
    final data = await get('/api/catalog');
    final services = ((data['services'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map(ServiceItem.fromJson)
        .toList();
    KaamdaarLanguage.registerServiceNames([
      ...services.map((s) => s.name),
      ...((data['categories'] as List?) ?? []).map((e) => e.toString()),
      ...((data['categoryRecords'] as List?) ?? []).whereType<Map>().map((e) => (e['name'] ?? '').toString()),
      ...((data['subcategories'] as List?) ?? []).whereType<Map>().map((e) => (e['name'] ?? '').toString()),
    ]);
    return services;
  }

  /* --------------------------- my profile -------------------------- */

  /// Roster row tied to the signed-in phone (null until registration).
  static Future<ProviderItem?> me(String phone) async {
    final data = await get('/api/providers/me?phone=${Uri.encodeComponent(phone)}');
    final p = data['provider'];
    return p is Map<String, dynamic> ? ProviderItem.fromJson(p) : null;
  }

  static Future<ProviderItem?> setAvailability(bool online) async {
    final data = await patch("/api/providers/me", {"availabilityStatus": online ? "available" : "offline"});
    final p = data["provider"];
    return p is Map<String, dynamic> ? ProviderItem.fromJson(p) : null;
  }

  static Future<ProviderItem> register(Map<String, dynamic> body) async {
    final data = await post('/api/providers/me', {
      ...body,
      if (body['phone'] != null) 'phone': e164('${body['phone']}'),
    });
    return ProviderItem.fromJson(
        (data['provider'] as Map<String, dynamic>?) ?? const {});
  }

  /* ----------------------------- jobs ------------------------------ */

  /// Offers still waiting for a reply (notify list) + jobs already allotted.
  static Future<List<BookingItem>> inbox(String providerId) async {
    final data =
        await get('/api/bookings?providerId=${Uri.encodeComponent(providerId)}');
    _syncClock(data);
    return ((data['bookings'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map(BookingItem.fromJson)
        .toList();
  }

  static Future<BookingItem> updateJob(
      String id, Map<String, dynamic> changes, {String? completionOtp}) async {
    final data = await patch('/api/bookings/$id', {
      if (completionOtp != null) 'completionOtp': completionOtp,
      'patch': changes,
    });
    _syncClock(data);
    return BookingItem.fromJson(
        (data['booking'] as Map<String, dynamic>?) ?? const {});
  }

  /// First accept wins: the server answers 409 to a second Pro, stamps the
  /// profile / start OTP / ETA and withdraws the offer from everyone else.
  static Future<BookingItem> accept(BookingItem b, ProviderItem me) async {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      throw ApiException('Job accept karne ke liye location permission zaroori hai.');
    }
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw ApiException('GPS on karein, phir job accept karein.');
    }

    final position = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        timeLimit: Duration(seconds: 10),
      ),
    );
    return updateJob(b.id, {
      'status': 'accepted',
      'providerId': me.id,
      'providerAcceptPoint': {
        'lat': position.latitude,
        'lng': position.longitude,
        'accuracy': position.accuracy,
      },
      'enrouteAt': DateTime.now().millisecondsSinceEpoch,
    });
  }

  /// Drop the offer from this Pro's list only — the server removes just my id.
  static Future<BookingItem> decline(BookingItem b, String providerId) async {
    return updateJob(b.id, {'withdrawNotify': providerId});
  }

  /* ---------------------------- wallet ----------------------------- */

  static Future<WalletInfo> wallet(String providerId) async {
    final data = await get('/api/wallets/${Uri.encodeComponent(providerId)}');
    return WalletInfo.fromJson(
        (data['wallet'] as Map<String, dynamic>?) ?? const {});
  }

  static Future<List<WalletTxn>> walletTxns(String providerId) async {
    final data = await get('/api/wallets/${Uri.encodeComponent(providerId)}');
    return ((data['txns'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map(WalletTxn.fromJson)
        .toList();
  }

  static Future<void> recharge(String providerId, int amount) async {
    await post('/api/wallets/${Uri.encodeComponent(providerId)}',
        {'kind': 'recharge', 'amount': amount});
  }

  /// 10% platform commission, debited when a paid job is closed.
  static Future<void> commission(
      String providerId, int amount, {String? service}) async {
    final body = <String, dynamic>{
      'kind': 'commission',
      'amount': amount,
      'note': service == null ? '10% commission' : '10% commission — $service',
    };
    if (service != null) body['service'] = service;
    await post('/api/wallets/${Uri.encodeComponent(providerId)}', body);
  }
}
