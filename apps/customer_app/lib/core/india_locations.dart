/// India state -> district -> area/PIN lookup.
/// Uses the same public dataset as the web app so both stay in sync.
library;
import 'dart:convert';
import 'package:http/http.dart' as http;

class IndianState {
  final String name;
  final String slug;
  const IndianState(this.name, this.slug);
}

class IndianDistrict {
  final String name;
  final String slug;
  const IndianDistrict(this.name, this.slug);
}

class IndianArea {
  final String name;
  final String pincode;
  final double? lat;
  final double? lng;
  const IndianArea(this.name, this.pincode, {this.lat, this.lng});
}

class IndiaLocations {
  static const String _base = 'https://aniket-thapa.github.io/india-pincode-api';
  static List<IndianState>? _states;

  static double? _toDouble(dynamic value) {
    if (value is num) return value.toDouble();
    return double.tryParse('${value ?? ''}');
  }

  static Future<List<IndianState>> states() async {
    if (_states != null) return _states!;
    final res = await http
        .get(Uri.parse('$_base/states.json'))
        .timeout(const Duration(seconds: 20));
    if (res.statusCode != 200) throw Exception('Could not load states');
    final data = jsonDecode(res.body) as List? ?? const [];
    _states = data
        .whereType<Map>()
        .map((row) => IndianState(
              (row['name'] ?? '').toString(),
              (row['slug'] ?? '').toString(),
            ))
        .where((s) => s.name.isNotEmpty && s.slug.isNotEmpty)
        .toList();
    return _states!;
  }

  static Future<List<IndianDistrict>> districts(String stateSlug) async {
    final res = await http
        .get(Uri.parse('$_base/states/$stateSlug.json'))
        .timeout(const Duration(seconds: 20));
    if (res.statusCode != 200) throw Exception('Could not load districts');
    final data = jsonDecode(res.body) as Map<String, dynamic>? ?? const {};
    final rows = data['districts'] as List? ?? const [];
    return rows
        .whereType<Map>()
        .map((row) => IndianDistrict(
              (row['name'] ?? '').toString(),
              (row['slug'] ?? '').toString(),
            ))
        .where((d) => d.name.isNotEmpty && d.slug.isNotEmpty)
        .toList();
  }

  static Future<List<IndianArea>> areas(String stateSlug, String districtSlug) async {
    final res = await http
        .get(Uri.parse('$_base/districts/$stateSlug/$districtSlug.json'))
        .timeout(const Duration(seconds: 20));
    if (res.statusCode != 200) throw Exception('Could not load areas');
    final data = jsonDecode(res.body) as Map<String, dynamic>? ?? const {};
    final rows = data['offices'] as List? ?? const [];
    final seen = <String>{};
    final out = <IndianArea>[];
    for (final row in rows.whereType<Map>()) {
      final name = (row['officeName'] ?? '').toString();
      final pin = (row['pincode'] ?? '').toString();
      if (name.isEmpty || pin.isEmpty) continue;
      final key = '$name|$pin';
      if (!seen.add(key)) continue;
      out.add(IndianArea(name, pin,
          lat: _toDouble(row['latitude']), lng: _toDouble(row['longitude'])));
    }
    return out;
  }

  /// Case-insensitive name match. Returns null when nothing matches.
  static T? matchByName<T>(List<T> list, String name, String Function(T) nameOf) {
    final target = name.trim().toUpperCase();
    if (target.isEmpty) return null;
    for (final item in list) {
      if (nameOf(item).trim().toUpperCase() == target) return item;
    }
    return null;
  }
}
