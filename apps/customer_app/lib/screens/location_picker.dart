/// Location details page: map, place-name search suggestions and full details.
/// Opens when the customer taps the location under the Kaamdaar logo.
library;
import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import '../core/api.dart';
import '../core/theme.dart';

class LocationChoice {
  final String label;
  final String area;
  final String city;
  final String state;
  final String pincode;
  final double lat;
  final double lng;
  const LocationChoice({
    required this.label,
    this.area = '',
    this.city = '',
    this.state = '',
    this.pincode = '',
    required this.lat,
    required this.lng,
  });
}

class LocationPickerScreen extends StatefulWidget {
  final double? lat;
  final double? lng;
  final String label;
  const LocationPickerScreen({super.key, this.lat, this.lng, this.label = ''});

  @override
  State<LocationPickerScreen> createState() => _LocationPickerScreenState();
}

class _LocationPickerScreenState extends State<LocationPickerScreen> {
  final _search = TextEditingController();
  final _mapController = MapController();
  Timer? _debounce;
  List<Map<String, dynamic>> _suggestions = [];
  bool _searching = false;
  bool _locating = false;
  String? _message;
  late double _lat;
  late double _lng;
  late String _label;
  String _area = '', _city = '', _state = '', _pincode = '';
  bool _hasPoint = false;

  @override
  void initState() {
    super.initState();
    _label = widget.label;
    _hasPoint = widget.lat != null && widget.lng != null;
    _lat = widget.lat ?? 26.9124;
    _lng = widget.lng ?? 75.7873;
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    final query = value.trim();
    if (query.length < 2) {
      setState(() => _suggestions = []);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 350), () => _searchPlaces(query));
  }

  Future<void> _searchPlaces(String query) async {
    if (!mounted) return;
    setState(() => _searching = true);
    try {
      final rows = await Api.searchLocations(query);
      if (!mounted) return;
      setState(() {
        _suggestions = rows;
        _message = rows.isEmpty ? 'No place found. Try another name.' : null;
      });
    } catch (_) {
      if (mounted) setState(() => _message = 'Could not search right now. Try again.');
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  void _pickSuggestion(Map<String, dynamic> row) {
    final lat = (row['lat'] as num?)?.toDouble() ?? 0;
    final lng = (row['lng'] as num?)?.toDouble() ?? 0;
    if (lat == 0 || lng == 0) return;
    setState(() {
      _lat = lat;
      _lng = lng;
      _label = (row['label'] ?? row['fullLabel'] ?? 'Selected location').toString();
      _area = (row['area'] ?? '').toString();
      _city = (row['city'] ?? '').toString();
      _state = (row['state'] ?? '').toString();
      _pincode = (row['pincode'] ?? '').toString();
      _hasPoint = true;
      _suggestions = [];
      _message = null;
    });
    _mapController.move(LatLng(_lat, _lng), 15);
  }

  Future<void> _useCurrentLocation() async {
    setState(() {
      _locating = true;
      _message = null;
    });
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        throw Exception('Turn on phone Location (GPS) to detect your current location.');
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        throw Exception('Allow location permission to detect your current location.');
      }
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)),
      );
      Map<String, dynamic> data = const {};
      try {
        data = await Api.reverseGeocode(pos.latitude, pos.longitude);
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _lat = pos.latitude;
        _lng = pos.longitude;
        _label = (data['label'] ?? 'Current location').toString();
        _area = (data['locality'] ?? data['area'] ?? '').toString();
        _city = (data['city'] ?? data['district'] ?? '').toString();
        _state = (data['state'] ?? '').toString();
        _pincode = (data['pincode'] ?? '').toString();
        _hasPoint = true;
      });
      _mapController.move(LatLng(_lat, _lng), 15);
    } catch (e) {
      if (mounted) setState(() => _message = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  void _confirm() {
    Navigator.of(context).pop(LocationChoice(
      label: _label,
      area: _area,
      city: _city,
      state: _state,
      pincode: _pincode,
      lat: _lat,
      lng: _lng,
    ));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: KColors.bg,
      appBar: AppBar(title: const Text('Location details')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _search,
              onChanged: _onSearchChanged,
              textInputAction: TextInputAction.search,
              onSubmitted: (value) {
                if (value.trim().length >= 2) _searchPlaces(value.trim());
              },
              decoration: InputDecoration(
                hintText: 'Search area, locality or city',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _searching
                    ? const Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)))
                    : (_search.text.isEmpty ? null : IconButton(icon: const Icon(Icons.close), onPressed: () {
                        _search.clear();
                        setState(() => _suggestions = []);
                      })),
              ),
            ),
          ),
          if (_suggestions.isNotEmpty)
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 16),
              constraints: const BoxConstraints(maxHeight: 220),
              decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: KColors.border)),
              child: ListView.separated(
                shrinkWrap: true,
                itemCount: _suggestions.length,
                separatorBuilder: (_, __) => Divider(height: 1, color: KColors.border),
                itemBuilder: (_, i) {
                  final row = _suggestions[i];
                  return ListTile(
                    dense: true,
                    leading: const Icon(Icons.location_on_outlined, color: KColors.flame),
                    title: Text((row['label'] ?? '').toString(), style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.normal)),
                    subtitle: Text((row['fullLabel'] ?? '').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: KColors.muted)),
                    onTap: () => _pickSuggestion(row),
                  );
                },
              ),
            ),
          if (_message != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
              child: Text(_message!, style: const TextStyle(color: KColors.red, fontSize: 12)),
            ),
          const SizedBox(height: 8),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: FlutterMap(
                  mapController: _mapController,
                  options: MapOptions(
                    initialCenter: LatLng(_lat, _lng),
                    initialZoom: 14,
                    onTap: (tapPosition, point) {
                      setState(() {
                        _lat = point.latitude;
                        _lng = point.longitude;
                      });
                    },
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'in.kaamdaar.customer',
                    ),
                    if (_hasPoint)
                      MarkerLayer(markers: [
                        Marker(
                          point: LatLng(_lat, _lng),
                          width: 44,
                          height: 44,
                          child: const Icon(Icons.location_pin, color: KColors.flame, size: 42),
                        ),
                      ]),
                  ],
                ),
              ),
            ),
          ),
          Container(
            margin: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: KColors.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: KColors.border)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  const Icon(Icons.location_on, color: KColors.flame, size: 18),
                  const SizedBox(width: 6),
                  Expanded(child: Text(_label.isEmpty ? 'Location not selected' : _label,
                      style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500))),
                ]),
                const SizedBox(height: 6),
                Text(
                  [
                    if (_area.isNotEmpty) 'Area: $_area',
                    if (_city.isNotEmpty) 'City: $_city',
                    if (_state.isNotEmpty) 'State: $_state',
                    if (_pincode.isNotEmpty) 'PIN: $_pincode',
                    'Lat: ${_lat.toStringAsFixed(5)} · Lng: ${_lng.toStringAsFixed(5)}',
                  ].join('  •  '),
                  style: TextStyle(fontSize: 11.5, color: KColors.muted, height: 1.4),
                ),
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _locating ? null : _useCurrentLocation,
                      icon: _locating
                          ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.my_location_rounded, size: 17),
                      label: const Text('Use current location'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: _hasPoint ? _confirm : null,
                      style: FilledButton.styleFrom(backgroundColor: KColors.flame),
                      icon: const Icon(Icons.check_rounded, size: 17),
                      label: const Text('Use this location'),
                    ),
                  ),
                ]),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
