import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _secure = FlutterSecureStorage();
const _kToken = 'kaamdaar.admin.session.token';
const _kEmail = 'kaamdaar.admin.email';

class ApiException implements Exception {
  final String message;
  final int? status;
  ApiException(this.message, [this.status]);
  @override
  String toString() => message;
}

class Api {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'http://localhost:54137',
  );

  static const String _networkMessage =
      'Unable to reach the server. Check your internet connection and try again.';
  static const String _timeoutMessage =
      'Request timed out. Check your internet connection and try again.';

  static Future<String?> _token() => _secure.read(key: _kToken);

  static Future<Map<String, String>> _headers() async {
    final t = await _token();
    return {
      'Content-Type': 'application/json',
      'X-Kaamdaar-Client': 'mobile',
      if (t != null && t.isNotEmpty) 'Cookie': 'kaamdaar_admin_session=$t',
    };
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

  static void _captureCookie(http.Response r) {
    // http package exposes cookies via headers['set-cookie'].
    final sc = r.headers['set-cookie'];
    if (sc == null || sc.isEmpty) return;
    // Extract kaamdaar_admin_session value.
    final m = RegExp(r'kaamdaar_admin_session=([^;]+)').firstMatch(sc);
    if (m != null) {
      _secure.write(key: _kToken, value: m.group(1)!);
    }
  }

  static ApiException _networkError(Object error) {
    if (error is ApiException) return error;
    if (error is TimeoutException) return ApiException(_timeoutMessage);
    return ApiException(_networkMessage);
  }

  static Future<Map<String, dynamic>> get(String path) async {
    Object? lastError;
    // GET is safe to retry once after a transient network failure.
    for (var attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await Future<void>.delayed(const Duration(milliseconds: 500));
      }
      try {
        final r = await http
            .get(Uri.parse('$baseUrl$path'), headers: await _headers())
            .timeout(const Duration(seconds: 20));
        final data = await _decode(r);
        if (r.statusCode == 401) {
          await clearSession();
        }
        if (r.statusCode >= 400) {
          throw ApiException((data['error'] ?? 'Request failed').toString(), r.statusCode);
        }
        return data;
      } catch (error) {
        lastError = error;
        if (error is ApiException && error.status != null && error.status! < 500) {
          rethrow;
        }
      }
    }
    throw _networkError(lastError ?? Exception('network'));
  }

  static Future<Map<String, dynamic>> post(String path, Map body) async {
    try {
      final r = await http
          .post(Uri.parse('$baseUrl$path'), headers: await _headers(), body: jsonEncode(body))
          .timeout(const Duration(seconds: 20));
      _captureCookie(r);
      final data = await _decode(r);
      if (r.statusCode == 401) {
        await clearSession();
      }
      if (r.statusCode >= 400) {
        throw ApiException((data['error'] ?? 'Request failed').toString(), r.statusCode);
      }
      return data;
    } catch (error) {
      throw _networkError(error);
    }
  }

  static Future<Map<String, dynamic>> delete(String path) async {
    try {
      final r = await http
          .delete(Uri.parse('$baseUrl$path'), headers: await _headers())
          .timeout(const Duration(seconds: 20));
      final data = await _decode(r);
      if (r.statusCode >= 400) {
        throw ApiException((data['error'] ?? 'Request failed').toString(), r.statusCode);
      }
      return data;
    } catch (error) {
      throw _networkError(error);
    }
  }

  static Future<Map<String, dynamic>> patch(String path, Map body) async {
    try {
      final r = await http
          .patch(Uri.parse('$baseUrl$path'), headers: await _headers(), body: jsonEncode(body))
          .timeout(const Duration(seconds: 20));
      final data = await _decode(r);
      if (r.statusCode >= 400) {
        throw ApiException((data['error'] ?? 'Request failed').toString(), r.statusCode);
      }
      return data;
    } catch (error) {
      throw _networkError(error);
    }
  }

  /* ---------------- data CRUD ---------------- */

  static Future<Map<String, dynamic>> dataGet(String collection) =>
      get('/api/admin/data/$collection');

  static Future<Map<String, dynamic>> dataCreate(String collection, Map<String, dynamic> body) =>
      post('/api/admin/data/$collection', body);

  static Future<Map<String, dynamic>> dataUpdate(String collection, String id, Map<String, dynamic> body) =>
      patch('/api/admin/data/$collection/$id', body);

  static Future<Map<String, dynamic>> dataDelete(String collection, String id) =>
      delete('/api/admin/data/$collection/$id');

  /* ---------------- auth ---------------- */

  static Future<bool> isLoggedIn() async {
    final t = await _token();
    if (t == null || t.isEmpty) return false;
    try {
      final data = await get('/api/admin/login');
      return data['authed'] == true;
    } catch (_) {
      return false;
    }
  }

  static Future<void> loginPassword(String email, String password) async {
    try {
      final r = await http
          .post(
            Uri.parse('$baseUrl/api/admin/login'),
            headers: {'Content-Type': 'application/json', 'X-Kaamdaar-Client': 'mobile'},
            body: jsonEncode({'email': email.trim(), 'password': password}),
          )
          .timeout(const Duration(seconds: 20));
      _captureCookie(r);
      final data = await _decode(r);
      if (r.statusCode >= 400) {
        throw ApiException((data['error'] ?? 'Login failed').toString(), r.statusCode);
      }
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_kEmail, email.trim().toLowerCase());
    } catch (error) {
      throw _networkError(error);
    }
  }

  static Future<void> sendOtp(String phone) async {
    await post('/api/admin/otp/send', {'phone': '+91$phone'});
  }

  static Future<void> verifyOtp(String phone, String otp) async {
    try {
      final r = await http
          .post(
            Uri.parse('$baseUrl/api/admin/otp/verify'),
            headers: {'Content-Type': 'application/json', 'X-Kaamdaar-Client': 'mobile'},
            body: jsonEncode({'phone': '+91$phone', 'otp': otp}),
          )
          .timeout(const Duration(seconds: 20));
      _captureCookie(r);
      final data = await _decode(r);
      if (r.statusCode >= 400) {
        throw ApiException((data['error'] ?? 'Invalid OTP').toString(), r.statusCode);
      }
    } catch (error) {
      throw _networkError(error);
    }
  }

  static Future<void> logout() async {
    try {
      await http
          .delete(Uri.parse('$baseUrl/api/admin/logout'), headers: await _headers())
          .timeout(const Duration(seconds: 10));
    } catch (_) {}
    await clearSession();
  }

  static Future<void> clearSession() async {
    await _secure.delete(key: _kToken);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kEmail);
  }

  static Future<String?> savedEmail() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_kEmail);
  }

  /* ---------------- data ---------------- */

  static Future<Map<String, dynamic>> overview() => get('/api/admin/overview');

  static Future<Map<String, dynamic>> section(String slug) => get('/api/admin/$slug');

  static Future<Map<String, dynamic>> me() => get('/api/admin/me');
}
