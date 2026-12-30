/// HTTP client for the Kaamdaar Next.js backend.
library;
///
/// The API base URL defaults to the production Netlify backend; override it
/// for a device or desktop run:
///   flutter run --dart-define=API_BASE=http://192.168.1.5:3100
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:flutter/foundation.dart' show kDebugMode, debugPrint, ValueNotifier;
import 'package:firebase_auth/firebase_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter/services.dart';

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
  /// clock is off (for example set to UTC) still matches the server timer.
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

  static Future<Map<String, dynamic>> _decode(http.Response r) async {
    final raw = r.body.trim();
    if (raw.isEmpty) return <String, dynamic>{};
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
    final body = response.body.trim();
    if (body.toLowerCase().contains('payment required')) return 'Kaamdaar server access is currently restricted (HTTP 402). Please contact support.';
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
      final data = await _decode(r);
      // An invalid OTP from /api/auth is a form error, not an expired session.
      // Never log the customer out because of it.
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
        final data = await _decode(r);
        if (r.statusCode >= 500 && attempt < delays.length - 1) {
          continue;
        }
        if (r.statusCode == 401) {
          await clearSession();
          sessionExpired.value = true;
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

  static Future<Uint8List> invoicePdf(String bookingId) async {
    final r = await http.get(
      Uri.parse('$baseUrl/api/bookings/$bookingId/invoice'),
      headers: await _headers(),
    ).timeout(const Duration(seconds: 30));
    if (r.statusCode >= 400) {
      final data = await _decode(r);
      throw ApiException(_errorMessage(r, data, fallback: 'Invoice download failed'), r.statusCode);
    }
    return r.bodyBytes;
  }

  static Future<Map<String, dynamic>> patch(String path, Map body) async {
    try {
      final r = await http
          .patch(Uri.parse('$baseUrl$path'),
              headers: await _headers(), body: jsonEncode(body))
          .timeout(const Duration(seconds: 30));
      final data = await _decode(r);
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

  /* ---------------------------- auth ---------------------------- */

  /// Backend expects E.164 (+91XXXXXXXXXX) — accept any user input shape.
  static String e164(String phone) {
    final d = phone.replaceAll(RegExp(r'\D'), '');
    final ten = d.length > 10 ? d.substring(d.length - 10) : d;
    return '+91$ten';
  }

  static bool isValidIndianMobile(String phone) {
    final digits = phone.replaceAll(RegExp(r'\D'), '');
    final mobile = digits.startsWith('91') && digits.length == 12
        ? digits.substring(2)
        : digits;
    return RegExp(r'^[6-9]\d{9}$').hasMatch(mobile);
  }

  static String? _phoneVerificationId;

  static Future<String> sendOtp(String phone) async {
    final device = await _deviceDetails();
    final data = await post('/api/auth', {
      'action': 'send_otp',
      'phone': e164(phone),
      'role': 'customer',
      'platform': 'mobile_app',
      ...device,
    });
    return (data['otp'] ?? '').toString();
  }

  static Future<({SessionUser user, bool isNew})> verifyOtp(String phone, String code) async {
    final device = await _deviceDetails();
    final data = await post('/api/auth', {
      'action': 'verify_otp', 'phone': e164(phone), 'otp': code.trim(),
      'role': 'customer', 'platform': 'mobile_app', ...device,
    });
    final sessionToken = (data['sessionToken'] ?? '').toString();
    if (sessionToken.isEmpty) throw ApiException('Secure device session was not returned.');
    await _secureWrite('kaamdaar.device.session.token', sessionToken);
    final userJson = Map<String, dynamic>.from((data['user'] as Map<String, dynamic>?) ?? const {});
    if (data['suspended'] == true) userJson['suspended'] = true;
    final user = SessionUser.fromJson(userJson);
    await saveSession(user);
    return (user: user, isNew: data['isNew'] == true);
  }
  /// Verify an OTP for the signed-in customer without logging in again.
  static Future<void> verifyProfileOtp(String phone, String code) async {
    await post('/api/auth', {
      'action': 'verify_profile_otp',
      'phone': e164(phone),
      'otp': code.trim(),
      'role': 'customer',
      'platform': 'mobile_app',
    });
  }

  /// Fetch the latest customer profile from the shared backend.
  static Future<SessionUser> refreshProfile(String phone) async {
    final data = await get('/api/users/resolve?phone=${Uri.encodeQueryComponent(e164(phone))}');
    final user = SessionUser.fromJson((data['user'] as Map<String, dynamic>?) ?? const {});
    await saveSession(user);
    return user;
  }

  /// Update customer profile through the shared backend.
  static Future<SessionUser> updateProfile(String id, Map<String, dynamic> body) async {
    final data = await patch('/api/users/${Uri.encodeComponent(id)}', body);
    final user = SessionUser.fromJson((data['user'] as Map<String, dynamic>?) ?? const {});
    await saveSession(user);
    return user;
  }

  /* -------------------------- session --------------------------- */

  static const _kSession = 'kaamdaar.customer.session';
  static final ValueNotifier<bool> sessionExpired = ValueNotifier<bool>(false);
  static const _kOnboarded = 'kaamdaar.onboarded';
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
    // Uninstall or cache clear removes the saved device id; treat that as a
    // forced logout so the old device session cannot stay active.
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

  /// Logout: revoke the server session first, then clear local state. This
  /// keeps the admin panel from still showing this device as logged in.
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

  /* ------------------------- catalogue -------------------------- */

  /// `lat`/`lng` make the catalogue area-aware: services a nearby Pro covers
  /// come back first, every other service still follows in the same list.
  static Future<List<ServiceItem>> catalog({double? lat, double? lng}) async {
    final q = (lat != null && lng != null) ? '?lat=$lat&lng=$lng' : '';
    final data = await get('/api/catalog$q');
    _catalogMetaLoaded = true;
    _applyCatalogMeta(data);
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

  static final Map<String, String> categoryIconKeys = <String, String>{};
  static final Map<String, String> subcategoryIconKeys = <String, String>{};
  /// Admin-managed category records (ordered, active) — same source as the web.
  static List<Map<String, dynamic>> categoryRecords = <Map<String, dynamic>>[];
  /// Admin-managed subcategory records — same source as the web.
  static List<Map<String, dynamic>> subcategoryRecords = <Map<String, dynamic>>[];
  static bool _catalogMetaLoaded = false;
  static List<String> _catalogCategoryNames = const [];

  static void _applyCatalogMeta(Map<String, dynamic> data) {
    final records = ((data['categoryRecords'] as List?) ?? [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList();
    final subs = ((data['subcategories'] as List?) ?? [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList();
    categoryRecords = records;
    subcategoryRecords = subs;
    categoryIconKeys
      ..clear()
      ..addEntries(records
        .where((row) => (row['icon'] ?? '').toString().trim().isNotEmpty)
        .map((row) => MapEntry((row['name'] ?? '').toString(), (row['icon'] ?? '').toString())));
    // Fall back to categoryIconKey-derived keys for records missing an icon.
    for (final row in records) {
      final name = (row['name'] ?? '').toString();
      if (name.isEmpty) continue;
      if (!categoryIconKeys.containsKey(name)) {
        final icon = (row['icon'] ?? '').toString().trim();
        if (icon.isNotEmpty) categoryIconKeys[name] = icon;
      }
    }
    subcategoryIconKeys
      ..clear()
      ..addEntries(subs
        .where((row) => (row['icon'] ?? '').toString().trim().isNotEmpty)
        .map((row) => MapEntry((row['id'] ?? '').toString(), (row['icon'] ?? '').toString())));
    // Prefer admin-managed category records (ordered, active) so the app shows
    // the same categories, in the same order, as the web.
    if (records.isNotEmpty) {
      _catalogCategoryNames = records
          .map((row) => (row['name'] ?? '').toString())
          .where((name) => name.isNotEmpty)
          .toList();
    } else {
      _catalogCategoryNames = ((data['categories'] as List?) ?? []).map((e) => '$e').toList();
    }
  }

  static Future<List<String>> categories() async {
    // Reuse the catalogue response when it was already loaded; this removes a
    // duplicate /api/catalog request on home-screen startup.
    if (_catalogMetaLoaded) return _catalogCategoryNames;
    final data = await get('/api/catalog');
    _catalogMetaLoaded = true;
    _applyCatalogMeta(data);
    return _catalogCategoryNames;
  }

  /* ------------------- service area, coupons, ads ------------------- */

  /// Checks whether the current device location is inside an active service area.
  static Future<Map<String, dynamic>> serviceArea(double lat, double lng) =>
      get('/api/service-areas?lat=$lat&lng=$lng');

  static Future<Map<String, dynamic>> reverseGeocode(double lat, double lng) =>
      get('/api/geocode?lat=$lat&lng=$lng');

  /// Registers the device FCM token so the customer gets booking updates.
  static Future<void> registerDeviceToken(String token) async {
    await post('/api/users/device-token', {'token': token, 'platform': 'android'});
  }

  /// Place-name suggestions for the location search box.
  static Future<List<Map<String, dynamic>>> searchLocations(String query) async {
    final data = await get('/api/geocode?q=${Uri.encodeQueryComponent(query)}');
    return ((data['results'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .toList();
  }

  /// Shared wishlist state so the home heart markers stay in sync with every
  /// add/remove, including removals made directly on the Wishlist screen.
  static final ValueNotifier<Set<String>> wishlistChanges =
      ValueNotifier<Set<String>>(<String>{});

  static List<String> _syncWishlist(Map<String, dynamic> data) {
    final list = ((data['wishlist'] as List?) ?? []).map((e) => e.toString()).toList();
    wishlistChanges.value = list.toSet();
    return list;
  }

  /// Wishlist: saved service IDs for the signed-in customer.
  static Future<List<String>> wishlist(String userId) async {
    final data = await get('/api/users/${Uri.encodeComponent(userId)}/wishlist');
    return _syncWishlist(data);
  }

  static Future<List<String>> toggleWishlist(String userId, String serviceId, {bool? save}) async {
    final data = await post('/api/users/${Uri.encodeComponent(userId)}/wishlist', {
      'serviceId': serviceId,
      if (save != null) 'action': save ? 'add' : 'remove',
    });
    return _syncWishlist(data);
  }

  /// Kaamdaar Plus subscription (10% off all bookings).
  static Future<Map<String, dynamic>> setSubscription(String userId, bool active) async {
    return post('/api/users/${Uri.encodeComponent(userId)}/subscription', {
      'action': active ? 'subscribe' : 'cancel',
    });
  }

  /// Own profile with saved preferences (notification switch, theme).
  static Future<Map<String, dynamic>> userProfile(String userId) async {
    final data = await get('/api/users/${Uri.encodeComponent(userId)}');
    return ((data['user'] as Map?) ?? const {}).cast<String, dynamic>();
  }

  /// Applicable coupons + live GST configuration for a booking context.
  static Future<Map<String, dynamic>> coupons({
    required String serviceId,
    List<String> serviceIds = const [],
    String categoryId = '',
    String category = '',
    required int amount,
  }) {
    final query = Uri(queryParameters: {
      'serviceId': serviceId,
      if (serviceIds.isNotEmpty) 'serviceIds': serviceIds.join(','),
      if (categoryId.isNotEmpty) 'categoryId': categoryId,
      if (category.isNotEmpty) 'category': category,
      'amount': '$amount',
    }).query;
    return get('/api/coupons?$query');
  }

  static Future<Map<String, dynamic>> validateCoupon({
    required String code,
    required String serviceId,
    List<String> serviceIds = const [],
    required int amount,
    String category = '',
  }) async {
    final data = await post('/api/coupons/validate', {
      'code': code,
      'serviceId': serviceId,
      'serviceIds': serviceIds,
      'amount': amount,
      if (category.isNotEmpty) 'category': category,
    });
    return data;
  }

  static Future<List<Map<String, dynamic>>> ads(String placement) async {
    final data = await get('/api/ads?placement=${Uri.encodeComponent(placement)}');
    return ((data['ads'] as List?) ?? [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList();
  }

  /* -------------------------- providers ------------------------- */

  static Future<List<ProviderItem>> nearby(
      String serviceId, double lat, double lng,
      {double radiusKm = 3}) async {
    final q = Uri.encodeComponent(serviceId);
    final data = await get(
        '/api/providers?serviceId=$q&lat=$lat&lng=$lng&radiusKm=$radiusKm');
    return ((data['providers'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map((row) => ProviderItem.fromJson(
            (row['provider'] as Map<String, dynamic>?) ?? const {},
            distance: (row['distanceKm'] is num)
                ? (row['distanceKm'] as num).toDouble()
                : 0))
        .toList();
  }

  /* -------------------------- addresses ------------------------- */

  /// Live count of eligible, online providers for every catalogue service.
  static Future<Map<String, int>> providerCounts(
      List<String> serviceIds, double lat, double lng) async {
    if (serviceIds.isEmpty) return <String, int>{};
    final query = Uri(queryParameters: {
      'serviceIds': serviceIds.join(','),
      'lat': '$lat',
      'lng': '$lng',
    }).query;
    final data = await get('/api/providers?$query');
    final raw = data['serviceCounts'] as Map? ?? const {};
    return raw.map((key, value) => MapEntry(
        key.toString(), value is num ? value.toInt() : int.tryParse('$value') ?? 0));
  }

  static Future<List<AddressItem>> addresses(String userId) async {
    final data = await get('/api/users/${Uri.encodeComponent(userId)}/addresses');
    final list = (data['addresses'] as List?) ?? (data as List? ?? []);
    return list
        .whereType<Map<String, dynamic>>()
        .map(AddressItem.fromJson)
        .toList();
  }

  static Future<List<AddressItem>> addAddress(
      String userId, Map<String, dynamic> body) async {
    final data =
        await post('/api/users/${Uri.encodeComponent(userId)}/addresses', body);
    return ((data['addresses'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map(AddressItem.fromJson)
        .toList();
  }

  static Future<void> deleteAddress(String userId, String addressId) async {
    try {
      final r = await http
          .delete(Uri.parse(
              '$baseUrl/api/users/${Uri.encodeComponent(userId)}/addresses/${Uri.encodeComponent(addressId)}'),
              headers: await _headers())
          .timeout(const Duration(seconds: 30));
      if (r.statusCode == 401) {
        await clearSession();
        sessionExpired.value = true;
      }
      if (r.statusCode >= 400) {
        throw ApiException('Could not remove address', r.statusCode);
      }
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

  /* -------------------------- bookings -------------------------- */

  static Future<BookingItem> createBooking(Map body) async {
    final data = await post('/api/bookings', body);
    return BookingItem.fromJson(
        (data['booking'] as Map<String, dynamic>?) ?? const {});
  }

  static Future<List<BookingItem>> userBookings(String userId) async {
    final data = await get('/api/bookings?userId=${Uri.encodeComponent(userId)}');
    _syncClock(data);
    return ((data['bookings'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .map(BookingItem.fromJson)
        .toList();
  }

  static Future<BookingItem?> booking(String userId, String id) async {
    final all = await userBookings(userId);
    for (final b in all) {
      if (b.id == id) return b;
    }
    return null;
  }

  static Future<void> submitReview({
    required String bookingId,
    required int providerRating,
    required int serviceRating,
    String text = '',
  }) async {
    await post('/api/reviews', {
      'bookingId': bookingId,
      'providerRating': providerRating,
      'serviceRating': serviceRating,
      'text': text,
    });
  }

  static Future<Map<String, dynamic>?> getReview(String bookingId) async {
    final data = await get('/api/reviews');
    final rows = (data['reviews'] as List? ?? []).whereType<Map<String, dynamic>>();
    for (final row in rows) {
      if (row['bookingId']?.toString() == bookingId) return row;
    }
    return null;
  }

  static Future<void> editReview({
    required String bookingId,
    required int providerRating,
    required int serviceRating,
    String text = '',
  }) async {
    await patch('/api/reviews', {
      'bookingId': bookingId, 'actorRole': 'customer',
      'providerRating': providerRating, 'serviceRating': serviceRating, 'text': text,
    });
  }

  static Future<BookingItem> updateBooking(
      String userId, String id, Map<String, dynamic> changes,
      {String? completionOtp}) async {
    final data = await patch('/api/bookings/$id', {
      'userId': userId,
      if (completionOtp != null) 'completionOtp': completionOtp,
      'patch': changes,
    });
    _syncClock(data);
    return BookingItem.fromJson(
        (data['booking'] as Map<String, dynamic>?) ?? const {});
  }

  /* --------------------------- wallet --------------------------- */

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

  static Future<void> rechargeWallet(String providerId, int amount) async {
    await post('/api/wallets/${Uri.encodeComponent(providerId)}',
        {'kind': 'recharge', 'amount': amount});
  }

  /// 10% company commission — debited the moment a paid service closes.
  static Future<void> debitCommission(
      String providerId, int amount, String note) async {
    await post('/api/wallets/${Uri.encodeComponent(providerId)}',
        {'kind': 'commission', 'amount': amount, 'note': note});
  }

  static Future<void> requestUnsuspend(String userId) async {
    await post('/api/users/${Uri.encodeComponent(userId)}/unsuspend-request', {});
  }
}
