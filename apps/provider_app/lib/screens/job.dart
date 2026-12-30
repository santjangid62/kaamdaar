/// Job lifecycle: navigate → arrived → start OTP → in progress →
/// work completed (completion OTP) → payment received (10% commission).
library;

import 'dart:async';
import '../core/app_language.dart';

import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import 'package:geolocator/geolocator.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';

class JobDetailScreen extends StatefulWidget {
  final String bookingId;
  final ProviderItem? provider;
  const JobDetailScreen({super.key, required this.bookingId, this.provider});

  @override
  State<JobDetailScreen> createState() => _JobDetailScreenState();
}

class _JobDetailScreenState extends State<JobDetailScreen> with WidgetsBindingObserver {
  BookingItem? _booking;
  ProviderItem? _me;
  Timer? _poll;
  Timer? _gpsTimer;
  Timer? _workClock;
  bool _loading = true;
  bool _busy = false;
  String? _error;
  final _otp = TextEditingController();
  final _completionOtp = TextEditingController();
  String? _otpError;
  String? _lastOtpDialogKey;
  int _customerRating = 0;
  bool _customerReviewSubmitted = false;
  bool _paymentSuccessPopupShown = false;
  final GlobalKey _providerReviewKey = GlobalKey();
  final _customerReviewText = TextEditingController();
  Position? _currentPosition;
  final GlobalKey _navigationSectionKey = GlobalKey();
  final MapController _navigationMapController = MapController();
  List<LatLng> _roadRoute = [];
  List<Map<String, dynamic>> _roadSteps = [];
  int _roadStepIndex = 0;
  bool _routeLoading = false;
  String? _routeError;
  DateTime? _lastRouteRequest;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _me = widget.provider;
    _init();
    _workClock = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && ['in_progress', 'pending_confirm'].contains(_booking?.status)) setState(() {});
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    _gpsTimer?.cancel();
    _workClock?.cancel();
    unawaited(WakelockPlus.disable());
    _otp.dispose();
    _completionOtp.dispose();
    _customerReviewText.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // Refresh the authoritative job state immediately after Android resumes.
      unawaited(_refresh());
      if (_booking?.status == 'enroute') _startLiveGps();
    }
  }

  Future<void> _init() async {
    final user = await Api.restoreSession();
    if (user == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    _me ??= await Api.me(user.phone);
    try {
      final reviewData = await Api.get('/api/reviews');
      final authored = (reviewData['authoredReviews'] as List? ?? [])
          .whereType<Map<String, dynamic>>();
      Map<String, dynamic>? existing;
      for (final row in authored) {
        if (row['bookingId']?.toString() == widget.bookingId) { existing = row; break; }
      }
      final savedReview = existing;
      if (savedReview != null && mounted) {
        setState(() {
          _customerReviewSubmitted = true;
          _customerRating = ((savedReview['customerRating'] ?? savedReview['rating'] ?? 0) as num).toInt();
          _customerReviewText.text = (savedReview['text'] ?? '').toString();
        });
      }
    } catch (_) {
      // The review management screen can retry loading history independently.
    }
    await _refresh();
    _poll = Timer.periodic(const Duration(seconds: 4), (_) {
      final b = _booking;
      if (b != null && b.status != 'cancelled' && (b.status != 'completed' || b.paidAt == null)) _refresh();
    });
  }

  Future<void> _refresh() async {
    final me = _me;
    if (me == null) return;
    try {
      final jobs = await Api.inbox(me.id);
      final found = jobs.where((b) => b.id == widget.bookingId).toList();
      if (!mounted) return;
      final previousPaidAt = _booking?.paidAt;
      final latest = found.isEmpty ? null : found.first;
      setState(() {
        _booking = latest;
        _error = found.isEmpty ? 'This job is no longer assigned to you.' : null;
      });
      if (latest != null) {
        final otpStage = latest.status == 'arrived' ? 'start' : latest.status == 'pending_confirm' ? 'complete' : null;
        final otpExpiry = otpStage == 'start' ? latest.startOtpExpiresAt : otpStage == 'complete' ? latest.completeOtpExpiresAt : null;
        final otpKey = otpStage == null ? null : latest.id + ':' + otpStage + ':' + (otpExpiry?.toString() ?? '');
        if (otpKey != null && otpKey != _lastOtpDialogKey) {
          _lastOtpDialogKey = otpKey;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) unawaited(_showOtpEntryDialog(completion: otpStage == 'complete'));
          });
        }
      }
      if (!_paymentSuccessPopupShown && previousPaidAt == null && latest?.paidAt != null && mounted) {
        _paymentSuccessPopupShown = true;
        final prefs = await SharedPreferences.getInstance();
        final popupKey = 'kaamdaar_provider_earning_popup_${widget.bookingId}';
        if (prefs.getBool(popupKey) != true) {
          await prefs.setBool(popupKey, true);
          final earnings = (latest!.amount - latest.commission).clamp(0, latest.amount);
          WidgetsBinding.instance.addPostFrameCallback((_) async {
            if (!mounted) return;
            await showDialog<void>(
              context: context,
              barrierDismissible: false,
              builder: (ctx) => AlertDialog(
                title: const Text('Services successfully completed!'),
                content: Text('Your total earning after Kaamdaar commission is ₹$earnings.'),
                actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
              ),
            );
            if (!mounted) return;
            final target = _providerReviewKey.currentContext;
            if (target != null) await Scrollable.ensureVisible(target, duration: const Duration(milliseconds: 450), alignment: 0.15);
          });
        }
      }
      if (_booking?.status == 'enroute') {
        await WakelockPlus.enable();
        _startLiveGps();
      } else {
        await WakelockPlus.disable();
        _gpsTimer?.cancel();
        _gpsTimer = null;
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _startLiveGps() {
    if (_gpsTimer != null) return;
    // Send a fresh point every 8 seconds while travelling. The server stamps
    // each ping and shares the same point with the customer and admin maps.
    _gpsTimer = Timer.periodic(const Duration(seconds: 8), (_) => _sendGpsPing());
    _sendGpsPing();
  }

  Future<void> _sendGpsPing() async {
    final b = _booking;
    if (b == null || b.status != 'enroute' || _busy) return;
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return;
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) return;
      final point = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 8),
        ),
      );
      if (mounted) {
        setState(() => _currentPosition = point);
        if (_roadRoute.isNotEmpty) {
          _updateRoadStep(point);
          try { _navigationMapController.move(LatLng(point.latitude, point.longitude), 16); } catch (_) {}
        }
      }
      if (_roadRoute.isEmpty && _booking?.status == 'enroute') {
        await _fetchRoadRoute(fromLat: point.latitude, fromLng: point.longitude);
      } else if (_roadRoute.isNotEmpty && (_lastRouteRequest == null ||
          DateTime.now().difference(_lastRouteRequest!).inMinutes >= 3)) {
        final offRoute = _distanceToRoute(point) > 90;
        if (offRoute) await _fetchRoadRoute(fromLat: point.latitude, fromLng: point.longitude);
      }
      await Api.updateJob(b.id, {
        'providerPing': {
          'lat': point.latitude,
          'lng': point.longitude,
          'accuracy': point.accuracy,
        },
      });
    } catch (_) {
      // A transient GPS/network failure must not stop the journey timer.
    }
  }


  Future<void> _fetchRoadRoute({double? fromLat, double? fromLng}) async {
    final booking = _booking;
    final gps = _currentPosition;
    final startLat = fromLat ?? gps?.latitude ?? _me?.lat;
    final startLng = fromLng ?? gps?.longitude ?? _me?.lng;
    final endLat = booking?.customerLat;
    final endLng = booking?.customerLng;
    if (startLat == null || startLng == null || endLat == null || endLng == null) return;
    if (_routeLoading) return;
    _routeLoading = true;
    _lastRouteRequest = DateTime.now();
    if (mounted) setState(() => _routeError = null);
    try {
      final uri = Uri.https('router.project-osrm.org',
          '/route/v1/driving/$startLng,$startLat;$endLng,$endLat', {
        'overview': 'full',
        'geometries': 'geojson',
        'steps': 'true',
      });
      final response = await http.get(uri).timeout(const Duration(seconds: 18));
      if (response.statusCode != 200) throw Exception('Route service returned ${response.statusCode}');
      final payload = jsonDecode(response.body) as Map<String, dynamic>;
      if (payload['code'] != 'Ok') throw Exception('No driving route found');
      final routes = payload['routes'] as List? ?? [];
      if (routes.isEmpty) throw Exception('No driving route found');
      final route = routes.first as Map<String, dynamic>;
      final geometry = route['geometry'] as Map<String, dynamic>;
      final coordinates = geometry['coordinates'] as List? ?? [];
      final points = coordinates.whereType<List>().where((v) => v.length >= 2)
          .map((v) => LatLng((v[1] as num).toDouble(), (v[0] as num).toDouble()))
          .toList();
      final legs = route['legs'] as List? ?? [];
      final leg = legs.isEmpty ? <String, dynamic>{} : legs.first as Map<String, dynamic>;
      final steps = (leg['steps'] as List? ?? [])
          .whereType<Map>()
          .map((step) => Map<String, dynamic>.from(step))
          .toList();
      if (!mounted) return;
      setState(() {
        _roadRoute = points;
        _roadSteps = steps;
        _roadStepIndex = 0;
        _routeError = null;
      });
    } catch (error) {
      if (mounted) setState(() => _routeError = error.toString());
    } finally {
      _routeLoading = false;
      if (mounted) setState(() {});
    }
  }

  void _updateRoadStep(Position position) {
    if (_roadSteps.isEmpty) return;
    var nearest = _roadStepIndex;
    var nearestDistance = double.infinity;
    for (var i = _roadStepIndex; i < _roadSteps.length; i++) {
      final maneuver = _roadSteps[i]['maneuver'] as Map? ?? {};
      final location = maneuver['location'] as List? ?? [];
      if (location.length < 2) continue;
      final distance = Geolocator.distanceBetween(
        position.latitude, position.longitude,
        (location[1] as num).toDouble(), (location[0] as num).toDouble(),
      );
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = i;
      }
    }
    if (nearest != _roadStepIndex && mounted) {
      setState(() => _roadStepIndex = nearest);
    }
  }

  double _distanceToRoute(Position position) {
    if (_roadRoute.isEmpty) return double.infinity;
    var best = double.infinity;
    for (final point in _roadRoute) {
      final distance = Geolocator.distanceBetween(
        position.latitude, position.longitude, point.latitude, point.longitude);
      if (distance < best) best = distance;
    }
    return best;
  }

  String _roadInstruction(Map<String, dynamic> step) {
    final maneuver = step['maneuver'] as Map? ?? {};
    final type = (maneuver['type'] ?? 'continue').toString();
    final modifier = (maneuver['modifier'] ?? '').toString();
    final road = (step['name'] ?? '').toString();
    final action = switch (type) {
      'depart' => 'Start driving',
      'arrive' => 'You have arrived',
      'turn' => 'Turn ${modifier.isEmpty ? 'ahead' : modifier}',
      'merge' => 'Merge ${modifier.isEmpty ? 'ahead' : modifier}',
      'roundabout' || 'rotary' => 'Enter the roundabout',
      'on ramp' => 'Take the ramp',
      'off ramp' => 'Take the exit',
      'fork' => 'Keep ${modifier.isEmpty ? 'ahead' : modifier}',
      'end of road' => 'At the end, turn ${modifier.isEmpty ? 'ahead' : modifier}',
      _ => 'Continue',
    };
    return road.isEmpty ? action : '$action onto $road';
  }

  String _metersLabel(double? meters) {
    if (meters == null) return '';
    return meters >= 1000 ? '${(meters / 1000).toStringAsFixed(1)} km' : '${meters.round()} m';
  }

  void _focusInAppMap() {
    final target = _navigationSectionKey.currentContext;
    if (target != null) {
      Scrollable.ensureVisible(target,
        duration: const Duration(milliseconds: 420),
        curve: Curves.easeInOut,
        alignment: .12,
      );
    }
  }

  Future<void> _patch(Map<String, dynamic> changes) async {
    final b = _booking;
    if (b == null) return;
    setState(() => _busy = true);
    try {
      final updated = await Api.updateJob(b.id, changes);
      if (!mounted) return;
      setState(() => _booking = updated);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showOtpEntryDialog({required bool completion}) async {
    if (completion) {
      _completionOtp.clear();
    } else {
      _otp.clear();
    }
    _otpError = null;
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          icon: const Icon(Icons.verified_user_outlined, color: PColors.green, size: 34),
          title: Text(completion ? 'Work completion OTP' : 'Service start OTP'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(completion
                ? 'Customer se completion OTP lein aur job verify karein.'
                : 'Customer se service start OTP lein. OTP 5 minute tak valid hai.'),
              const SizedBox(height: 14),
              TextField(
                controller: completion ? _completionOtp : _otp,
                keyboardType: TextInputType.number,
                maxLength: 6,
                autofocus: true,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 25, fontWeight: FontWeight.normal, letterSpacing: 8),
                decoration: InputDecoration(counterText: '', errorText: _otpError, hintText: '••••••'),
                onChanged: (_) => setDialogState(() {}),
              ),
              if (_otpError != null) Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(_otpError!, style: const TextStyle(color: PColors.red, fontSize: 12)),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
            FilledButton(
              onPressed: _busy || (completion ? _completionOtp.text.trim().length : _otp.text.trim().length) != 6
                ? null
                : () async {
                    if (completion) {
                      await _verifyCompletionOtp();
                    } else {
                      await _startOtp();
                    }
                    if (!mounted) return;
                    if (_booking?.status == (completion ? 'completed' : 'in_progress')) {
                      Navigator.pop(ctx);
                    } else {
                      setDialogState(() {});
                    }
                  },
              child: Text(completion ? 'Verify & Close Job' : 'Start Service'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _startOtp() async {
    final b = _booking;
    if (b == null) return;
    final entered = _otp.text.trim();
    if (entered.isEmpty) {
      setState(() => _otpError = 'Customer se OTP lein');
      return;
    }
    final expected = b.startOtp ?? '';
    if (expected.isNotEmpty && entered != expected) {
      setState(() => _otpError = 'OTP galat hai — customer se dobara poochein');
      return;
    }
    setState(() => _otpError = null);
    await _patch({
      'status': 'in_progress',
      'startOtp': entered,
    });
  }

  Future<void> _completeWork() async {
    await _patch({'status': 'pending_confirm'});
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Customer ko completion OTP bhej diya gaya hai. OTP lekar yahan verify karein.')),
    );
  }

  Future<void> _verifyCompletionOtp() async {
    final b = _booking;
    final entered = _completionOtp.text.trim();
    if (b == null || entered.length != 6) return;
    setState(() => _busy = true);
    try {
      final updated = await Api.updateJob(b.id, {'status': 'completed'},
          completionOtp: entered);
      if (!mounted) return;
      setState(() {
        _booking = updated;
        _completionOtp.clear();
        _otpError = null;
      });
    } catch (e) {
      if (mounted) setState(() => _otpError = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancelJob() async {
    final b = _booking;
    if (b == null) return;
    final controller = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request job cancellation?'),
        content: TextField(controller: controller, maxLines: 3, decoration: const InputDecoration(labelText: 'Cancellation reason (required)')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Keep job')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: PColors.red),
            onPressed: () => Navigator.pop(ctx, controller.text.trim()),
            child: const Text('Send to Admin'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (reason == null) return;
    if (reason.trim().length < 10) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(KaamdaarLanguage.text('Please enter a genuine reason (at least 10 characters).', 'Please enter a genuine reason (at least 10 characters).', 'कृपया सही कारण लिखें (कम से कम 10 अक्षर)।')),
        ));
      }
      return;
    }
    try {
      await _patch({'status': 'cancelled', 'cancellationReason': reason.trim()});
      await _refresh();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(KaamdaarLanguage.text('Cancellation request sent to Kaamdaar Admin. Your booking stays active until Admin reviews it.', 'Cancellation request sent to Kaamdaar Admin. Your booking stays active until Admin reviews it.', 'रद्द करने का अनुरोध एडमिन को भेज दिया गया है। एडमिन की समीक्षा तक बुकिंग चालू रहेगी।')),
        ));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  Widget _cancelAction(BookingItem b) {
    return OutlinedButton.icon(
      onPressed: _busy ? null : _cancelJob,
      icon: const Icon(Icons.cancel_outlined, color: PColors.red),
      label: const Text('Cancel job (reason required)', style: TextStyle(color: PColors.red)),
      style: OutlinedButton.styleFrom(side: const BorderSide(color: PColors.red)),
    );
  }

  Future<void> _proposeAdditionalWork() async {
    final booking = _booking;
    final provider = _me;
    if (booking == null || provider == null) return;
    try {
      final catalog = await Api.get('/api/catalog');
      final offered = ((catalog['services'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .where((row) => provider.services.contains(row['id']?.toString()) && row['active'] != false)
          .toList();
      if (offered.isEmpty) throw Exception('Your approved service list is empty. Contact Admin to update your services.');

      String serviceId = offered.first['id'].toString();
      final name = TextEditingController(text: (offered.first['name'] ?? '').toString());
      final description = TextEditingController();
      final price = TextEditingController();
      final quantity = TextEditingController(text: '1');
      final duration = TextEditingController(text: '0');
      final items = <Map<String, dynamic>>[];
      final submitted = await showDialog<List<Map<String, dynamic>>>(
        context: context,
        builder: (ctx) => StatefulBuilder(builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Additional work quote'),
          content: SizedBox(
            width: 420,
            child: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Customer ko har extra kaam aur uska rate clearly batayein. Customer approval OTP ke bina amount add nahi hoga.'),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: serviceId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Your approved service category'),
                  items: offered.map((row) => DropdownMenuItem(
                    value: row['id'].toString(),
                    child: Text((row['name'] ?? row['id']).toString(), overflow: TextOverflow.ellipsis),
                  )).toList(),
                  onChanged: (value) {
                    if (value == null) return;
                    setDialogState(() {
                      serviceId = value;
                      final row = offered.firstWhere((item) => item['id'].toString() == value);
                      name.text = (row['name'] ?? '').toString();
                    });
                  },
                ),
                const SizedBox(height: 8),
                TextField(controller: name, decoration: const InputDecoration(labelText: 'Work / part name')),
                TextField(controller: description, maxLines: 2, decoration: const InputDecoration(labelText: 'Details (optional)')),
                Row(children: [
                  Expanded(child: TextField(controller: price, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Rate (₹)', prefixText: '₹'))),
                  const SizedBox(width: 8),
                  Expanded(child: TextField(controller: quantity, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Quantity'))),
                ]),
                TextField(controller: duration, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Extra time (minutes)')),
                const SizedBox(height: 10),
                FilledButton.icon(
                  onPressed: () {
                    final rate = int.tryParse(price.text.trim()) ?? 0;
                    final qty = int.tryParse(quantity.text.trim()) ?? 0;
                    final mins = int.tryParse(duration.text.trim()) ?? 0;
                    if (name.text.trim().isEmpty || rate <= 0 || qty < 1 || qty > 20 || mins < 0) {
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Work name, valid rate and quantity are required.')));
                      return;
                    }
                    setDialogState(() {
                      items.add({
                        'serviceId': serviceId,
                        'name': name.text.trim(),
                        'description': description.text.trim(),
                        'unitPrice': rate,
                        'quantity': qty,
                        'durationMinutes': mins,
                      });
                      price.clear();
                      quantity.text = '1';
                      duration.text = '0';
                      description.clear();
                    });
                  },
                  icon: const Icon(Icons.add),
                  label: const Text('Add work item'),
                ),
                if (items.isNotEmpty) ...[
                  const Divider(height: 20),
                  ...items.asMap().entries.map((entry) {
                    final row = entry.value;
                    return ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(row['name'].toString()),
                      subtitle: Text('${row['quantity']} × ₹${row['unitPrice']}'),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete_outline, color: PColors.red),
                        onPressed: () => setDialogState(() => items.removeAt(entry.key)),
                      ),
                    );
                  }),
                  Text('Quote total: ₹${items.fold<int>(0, (sum, row) => sum + (row['quantity'] as int) * (row['unitPrice'] as int))}',
                    style: const TextStyle(fontWeight: FontWeight.normal)),
                ],
              ]),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: items.isEmpty ? null : () => Navigator.pop(ctx, List<Map<String, dynamic>>.from(items)),
              child: const Text('Send quote to customer'),
            ),
          ],
        )),
      );
      name.dispose();
      description.dispose();
      price.dispose();
      quantity.dispose();
      duration.dispose();
      if (submitted == null || submitted.isEmpty || !mounted) return;
      setState(() => _busy = true);
      await Api.post('/api/bookings/${booking.id}/additional-work', {'items': submitted});
      await _refresh();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Additional work quote sent. Customer approval OTP is required before work continues.')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verifyAdditionalWorkOtp() async {
    final booking = _booking;
    if (booking == null) return;
    final controller = TextEditingController();
    final otp = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Customer approval OTP'),
        content: TextField(
          controller: controller,
          autofocus: true,
          keyboardType: TextInputType.number,
          maxLength: 6,
          decoration: const InputDecoration(labelText: 'Enter OTP shared by customer'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, controller.text.trim()), child: const Text('Verify & add work')),
        ],
      ),
    );
    controller.dispose();
    if (otp == null || otp.length != 6) return;
    setState(() => _busy = true);
    try {
      await Api.patch('/api/bookings/${booking.id}/additional-work', {'action': 'accept', 'otp': otp});
      await _refresh();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Customer approved. Additional work added and work timer restarted.')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Provider confirmed "Payment Received". The server auto-verifies the
  /// payment — no manual Admin approval is needed.
  Future<void> _confirmPaymentReceived({String? method, String? reference}) async {
    final b = _booking;
    if (b == null) return;
    final useMethod = (method ?? '').trim().isNotEmpty ? method!.trim() : (b.paymentMethod ?? '').trim();
    final useRef = (reference ?? '').trim().isNotEmpty ? reference!.trim() : (b.paymentReference ?? '').trim();
    if (useMethod != 'cash' && useMethod != 'upi') {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Customer ka payment method available nahi hai. Cash ya UPI choose karein.')));
      }
      return _takePayment();
    }
    await _patch({
      'paymentConfirmed': true,
      'paymentMethod': useMethod,
      if (useRef.isNotEmpty) 'paymentReference': useRef,
    });
    if (!mounted) return;
    await _refresh();
    if (!mounted) return;
    if (_booking?.paidAt != null || _booking?.paymentStatus == 'verified') {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Payment receive confirm ho gaya — auto verified. Invoice ready hai.')));
    }
  }

  Future<void> _takePayment() async {
    final b = _booking;
    final me = _me;
    if (b == null || me == null) return;
    // Customer ne method choose kar liya hai to seedha confirm karein.
    if ((b.paymentMethod ?? '').isNotEmpty) {
      return _confirmPaymentReceived();
    }
    final method = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: EdgeInsets.all(16),
              child: Text(KaamdaarLanguage.text('Payment received', 'Payment received', 'भुगतान प्राप्त हुआ'),
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.normal)),
            ),
            ListTile(
              leading: const Icon(Icons.payments_outlined, color: PColors.green),
              title: Text('Cash — ${rupees(b.amount)}'),
              onTap: () => Navigator.pop(ctx, 'cash'),
            ),
            ListTile(
              leading: const Icon(Icons.qr_code_2, color: PColors.blue),
              title: Text('UPI / PhonePe — ${rupees(b.amount)}'),
              onTap: () => Navigator.pop(ctx, 'upi'),
            ),
            const SizedBox(height: 10),
          ],
        ),
      ),
    );
    if (method == null) return;
    String reference = '';
    if (method == 'upi') {
      final controller = TextEditingController();
      final entered = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('UPI transaction reference (optional)'),
          content: TextField(controller: controller, autofocus: true, decoration: const InputDecoration(labelText: 'UTR / Transaction ID')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, controller.text.trim()), child: const Text('Payment Received')),
          ],
        ),
      );
      controller.dispose();
      if (entered == null) return;
      reference = entered.trim();
    }
    if (!mounted) return;
    await _confirmPaymentReceived(method: method, reference: reference);
  }

  @override
  Widget build(BuildContext context) {
    final b = _booking;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Job Details'),
        actions: [
          IconButton(onPressed: _refresh, icon: const Icon(Icons.refresh)),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: PColors.green))
          : b == null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(_error ?? 'Job not found',
                        textAlign: TextAlign.center),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _refresh,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      _header(b),
                      const SizedBox(height: 14),
                      _customerCard(b),
                      if (['in_progress', 'pending_confirm'].contains(b.status)) ...[
                        const SizedBox(height: 14),
                        _workTimerCard(b),
                      ],
                      const SizedBox(height: 14),
                      _addressCard(b),
                      if (b.status == 'enroute') ...[
                        const SizedBox(height: 14),
                        KeyedSubtree(key: _navigationSectionKey, child: _navigationCard(b)),
                      ],
                      if (b.deliveryMode == 'online' && b.status == 'accepted') ...[
                        const SizedBox(height: 14),
                        CardBox(child: Text('Online class accepted. Tap Start Online Class when you are ready to teach.', style: TextStyle(color: PColors.blue, fontSize: 12.5))),
                      ],
                      if (b.status == 'completed') ...[
                        const SizedBox(height: 14),
                        _invoiceCard(b),
                        if (b.paidAt != null) ...[
                          const SizedBox(height: 14),
                          KeyedSubtree(key: _providerReviewKey, child: _customerReviewCard(b)),
                        ],
                      ],
                      const SizedBox(height: 16),
                      _primaryAction(b),
                      if (['accepted', 'scheduled', 'enroute', 'arrived'].contains(b.status)) ...[
                        const SizedBox(height: 8),
                        _cancelAction(b),
                      ],
                      const SizedBox(height: 24),
                    ],
                  ),
                ),
    );
  }

  Widget _workTimerCard(BookingItem booking) {
    final startedAt = booking.startedAt;
    final elapsed = startedAt == null
        ? Duration.zero
        : Api.serverNow.difference(DateTime.fromMillisecondsSinceEpoch(startedAt));
    final safe = elapsed.isNegative ? Duration.zero : elapsed;
    final hours = safe.inHours.toString().padLeft(2, '0');
    final minutes = (safe.inMinutes % 60).toString().padLeft(2, '0');
    final seconds = (safe.inSeconds % 60).toString().padLeft(2, '0');
    return CardBox(
      borderColor: PColors.green.withValues(alpha: .35),
      child: Row(children: [
        const Icon(Icons.timer_outlined, color: PColors.green, size: 25),
        const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                     Text(KaamdaarLanguage.text('Work duration', 'Work duration', 'काम की अवधि'), style: TextStyle(fontWeight: FontWeight.w500, color: PColors.text)),
          Text(KaamdaarLanguage.text('Timer starts from server-recorded work start time', 'Timer starts from server-recorded work start time', 'टाइमर सर्वर पर दर्ज काम शुरू होने के समय से चलेगा'), style: TextStyle(fontSize: 10.5, color: PColors.muted)),
        ])),
                 Text('$hours:$minutes:$seconds', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w500, color: PColors.green)),
      ]),
    );
  }

  Widget _navigationCard(BookingItem booking) {
    final destinationLat = booking.customerLat;
    final destinationLng = booking.customerLng;
    if (destinationLat == null || destinationLng == null ||
        !destinationLat.isFinite || !destinationLng.isFinite ||
        destinationLat.abs() > 90 || destinationLng.abs() > 180) {
      return CardBox(child: Text(KaamdaarLanguage.text('Customer map pin is not available for in-app navigation.', 'Customer map pin is not available for in-app navigation.', 'ऐप में नेविगेशन के लिए ग्राहक का मैप पिन उपलब्ध नहीं है।')));
    }
    final gps = _currentPosition;
    final fallback = _me;
    final currentLat = gps?.latitude ?? fallback?.lat;
    final currentLng = gps?.longitude ?? fallback?.lng;
    if (currentLat == null || currentLng == null ||
        !currentLat.isFinite || !currentLng.isFinite ||
        currentLat.abs() > 90 || currentLng.abs() > 180) {
      return CardBox(child: Text(KaamdaarLanguage.text('Waiting for your current GPS location…', 'Waiting for your current GPS location…', 'आपकी वर्तमान GPS लोकेशन का इंतज़ार है…')));
    }
    final current = LatLng(currentLat, currentLng);
    final destination = LatLng(destinationLat, destinationLng);
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            const Icon(Icons.navigation_rounded, color: PColors.green, size: 21),
            const SizedBox(width: 7),
                         const Expanded(child: Text('Turn-by-turn navigation', style: TextStyle(fontWeight: FontWeight.w500, color: PColors.text))),
            if (_routeLoading) const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
            IconButton(
              tooltip: 'Refresh route',
              onPressed: _routeLoading ? null : () => _fetchRoadRoute(),
              icon: const Icon(Icons.refresh_rounded, size: 19),
            ),
          ]),
          if (_roadSteps.isNotEmpty) Container(
            width: double.infinity,
            padding: const EdgeInsets.all(13),
            decoration: BoxDecoration(color: PColors.green.withValues(alpha: .10), borderRadius: BorderRadius.circular(14)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(_roadInstruction(_roadSteps[_roadStepIndex]),
                                 style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15, color: PColors.text)),
              const SizedBox(height: 5),
              Text('Next turn in ${_metersLabel((_roadSteps[_roadStepIndex]['distance'] as num?)?.toDouble())}',
                style: const TextStyle(fontSize: 11.5, color: PColors.muted)),
            ]),
          ) else if (_routeError != null)
            Text('Route unavailable: $_routeError. Check internet and refresh.',
              style: const TextStyle(fontSize: 11, color: PColors.red))
          else
            const Text('Preparing driving route…', style: TextStyle(fontSize: 11.5, color: PColors.muted)),
          const SizedBox(height: 10),
          SizedBox(
            height: 250,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: FlutterMap(
                mapController: _navigationMapController,
                options: MapOptions(initialCenter: current, initialZoom: 15),
                children: [
                  TileLayer(
                    urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                    userAgentPackageName: 'com.kaamdaar.kaamdaar_provider',
                  ),
                  PolylineLayer(polylines: [
                    Polyline(points: _roadRoute.isNotEmpty ? _roadRoute : [current, destination], strokeWidth: 5, color: PColors.green),
                  ]),
                  MarkerLayer(markers: [
                    Marker(point: current, width: 44, height: 44,
                      child: const Icon(Icons.two_wheeler, color: PColors.green, size: 34)),
                    Marker(point: destination, width: 44, height: 44,
                      child: const Icon(Icons.location_on, color: PColors.red, size: 38)),
                  ]),
                  RichAttributionWidget(attributions: [
                    TextSourceAttribution('© OpenStreetMap contributors'),
                  ]),
                ],
              ),
            ),
          ),
          const SizedBox(height: 6),
          const Text('Live location updates are active. Follow the route shown here and tap “I Have Arrived” when you reach the customer.',
              style: TextStyle(fontSize: 11.5, color: PColors.muted)),
        ],
      ),
    );
  }

  Widget _header(BookingItem b) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [jobStatusColor(b.status), jobStatusColor(b.status).withValues(alpha: .8)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(jobStatusLabels[b.status] ?? b.status,
              style: const TextStyle(
                  color: Colors.white, fontSize: 17, fontWeight: FontWeight.normal)),
          const SizedBox(height: 4),
          Text(b.serviceName,
              style: TextStyle(
                  color: Colors.white.withValues(alpha: .85), fontSize: 13)),
          const SizedBox(height: 12),
          Row(
            children: [
              _pill('Total amount', rupees((b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble()).round())),
              const SizedBox(width: 8),
              _pill('You get', rupees(((b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble()) - b.commission).clamp(0, double.infinity).round())),
              const SizedBox(width: 8),
              _pill('Slot', b.slot),
            ],
          ),
        ],
      ),
    );
  }

  Widget _pill(String label, String value) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: PColors.card.withValues(alpha: .18),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        children: [
          Text('$label ',
              style: TextStyle(
                  color: Colors.white.withValues(alpha: .8), fontSize: 10.5)),
          Text(value,
              style: const TextStyle(
                  color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.normal)),
        ],
      ),
    );
  }

  Widget _customerCard(BookingItem b) {
    return CardBox(
      child: Row(
        children: [
          CircleAvatar(
            radius: 22,
            backgroundColor: PColors.cardAlt,
            child: const Icon(Icons.person, color: PColors.text, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(b.phone.isEmpty ? 'Customer' : '+91 ${b.phone}',
                    style: const TextStyle(
                        fontWeight: FontWeight.normal, fontSize: 14)),
                Text('Booking #${b.id}',
                    style: const TextStyle(fontSize: 11, color: PColors.textDim)),
                if (b.contactName.isNotEmpty || b.contactPhone.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text('Contact at address: ${b.contactName}${b.contactPhone.isNotEmpty ? ' • +91 ${b.contactPhone}' : ''}',
                      style: const TextStyle(fontSize: 11.5, color: PColors.green, fontWeight: FontWeight.w500)),
                ],
              ],
            ),
          ),
          IconButton(
            onPressed: () => Clipboard.setData(ClipboardData(text: b.contactPhone.isNotEmpty ? b.contactPhone : b.phone)),
            icon: const Icon(Icons.copy, size: 18, color: PColors.muted),
          ),
        ],
      ),
    );
  }

  Widget _addressCard(BookingItem b) {
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.location_on, size: 16, color: PColors.green),
              const SizedBox(width: 6),
              const Text('Service Address',
                                     style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
              const Spacer(),
              StatusChip(status: b.status),
            ],
          ),
          const SizedBox(height: 8),
          Text(b.address.oneLine,
              style: const TextStyle(fontSize: 12.5, color: PColors.muted)),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => _focusInAppMap(),
              icon: const Icon(Icons.map_outlined, size: 18),
              label: const Text('View customer location / Navigate'),
            ),
          ),
          const SizedBox(height: 6),
          Text('${b.date} • ${b.slot}',
              style: const TextStyle(fontSize: 12, color: PColors.muted)),
          if (b.notes.isNotEmpty) ...[
            const Divider(height: 20),
            Text('Customer note: ${b.notes}',
                style: const TextStyle(fontSize: 12, color: PColors.muted)),
          ],
        ],
      ),
    );
  }

  Widget _otpCard() {
    return CardBox(
      borderColor: PColors.green.withValues(alpha: .45),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Enter Customer OTP',
              style: TextStyle(fontWeight: FontWeight.normal, fontSize: 13.5)),
          const SizedBox(height: 4),
          const Text('Kaam shuru karne se pehle customer se OTP lein.',
              style: TextStyle(fontSize: 11.5, color: PColors.muted)),
          const SizedBox(height: 10),
          TextField(
            controller: _otp,
            keyboardType: TextInputType.number,
            maxLength: 6,
            textAlign: TextAlign.center,
            style: const TextStyle(
                fontSize: 24, fontWeight: FontWeight.normal, letterSpacing: 10),
            decoration: InputDecoration(counterText: '', errorText: _otpError),
          ),
        ],
      ),
    );
  }

  Widget _waitingCard(BookingItem b) {
    return CardBox(
      borderColor: PColors.amber.withValues(alpha: .6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Enter customer completion OTP',
              style: TextStyle(fontWeight: FontWeight.normal, fontSize: 13.5)),
          const SizedBox(height: 6),
          const Text('Customer ko app par mila OTP lein aur yahan enter karein.',
              style: TextStyle(fontSize: 11.5, color: PColors.muted)),
          const SizedBox(height: 10),
          TextField(
            controller: _completionOtp,
            keyboardType: TextInputType.number,
            maxLength: 6,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.normal, letterSpacing: 8),
            decoration: InputDecoration(counterText: '', errorText: _otpError),
          ),
          PrimaryBtn(
            label: 'Verify & Close Job',
            busy: _busy,
            onPressed: _completionOtp.text.trim().length == 6 ? _verifyCompletionOtp : null,
          ),
        ],
      ),
    );
  }

  Widget _invoiceCard(BookingItem b) {
    final paid = b.paymentStatus == 'verified' || b.paidAt != null;
    final reported = b.paymentStatus == 'reported';
    final total = b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble();
    final subtotal = b.subtotal > 0
        ? b.subtotal
        : (b.taxableAmount > 0 ? b.taxableAmount + b.discount : total / 1.05);
    final taxable = b.taxableAmount > 0 ? b.taxableAmount : (b.subtotal > 0 ? subtotal - b.discount : total / 1.05);
    final totalGst = b.totalGst > 0 ? b.totalGst : (total - taxable > 0 ? total - taxable : 0.0);
    final cgst = b.cgst > 0 ? b.cgst : totalGst / 2;
    final sgst = b.sgst > 0 ? b.sgst : totalGst - cgst;
    final discount = b.discount > 0 ? b.discount : (subtotal - taxable > 0 ? subtotal - taxable : 0.0);
    final commission = b.commission > 0 ? b.commission : (taxable * 0.10).round();
    final earning = (total - commission).clamp(0, total);
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Text('Invoice',
                  style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13.5)),
              const Spacer(),
              Text(paid ? 'PAID — VERIFIED' : reported ? 'AWAITING YOUR VERIFICATION' : b.paymentStatus == 'disputed' ? 'DISPUTED' : 'PENDING PAYMENT',
                  style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w500,
                      color: paid ? PColors.green : PColors.blue)),
            ],
          ),
          const Divider(height: 20),
          if (b.serviceItems.isNotEmpty)
            ...b.serviceItems.map((item) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: _row(
                '${item['name'] ?? 'Service'}${item['quantity'] == null ? '' : ' × ${item['quantity']}'}',
                rupees((item['price'] as num? ?? 0).round()),
              ),
            ))
          else
            _row(b.serviceName, rupees(subtotal.round())),
          const Divider(height: 18),
          _row('Service amount (base price)', rupees(subtotal.round())),
          if (discount > 0) _row('Coupon discount', '− ${rupees(discount.round())}'),
          _row('Taxable amount', rupees(taxable.round())),
          _row('CGST (2.5%)', rupees(cgst.round())),
          _row('SGST (2.5%)', rupees(sgst.round())),
          _row('Total GST (5%)', rupees(totalGst.round())),
          const Divider(height: 18),
          _row('Total amount (customer pays)', rupees(total.round()), bold: true),
          if ((b.paymentMethod ?? '').isNotEmpty) ...[
            const SizedBox(height: 6),
            Text('Payment: ${(b.paymentMethod ?? '').toUpperCase()} · ${(b.paymentStatus ?? 'unpaid').toUpperCase()}${(b.paymentReference ?? '').isEmpty ? '' : ' · ${b.paymentReference}'}',
                style: const TextStyle(fontSize: 11, color: PColors.muted)),
          ],
          const Divider(height: 18),
          _row('Kaamdaar commission (10% of base)', '− ${rupees(commission)}'),
          const SizedBox(height: 2),
          Text('Full ₹${total.round()} customer se collect hota hai (Cash/UPI). Commission sirf wallet se debit hota hai.',
              style: const TextStyle(fontSize: 10.5, color: PColors.muted)),
          const Divider(height: 18),
          _row('Your total earning', rupees(earning.round()), bold: true),
        ],
      ),
    );
  }

  Widget _row(String label, String value, {bool bold = false}) {
    return Row(
      children: [
        Expanded(
            child: Text(label,
                style: TextStyle(
                    fontSize: bold ? 13.5 : 12.5,
                    fontWeight: bold ? FontWeight.normal : FontWeight.normal))),
        Text(value,
            style: TextStyle(
                fontSize: bold ? 14 : 12.5,
                fontWeight: bold ? FontWeight.normal : FontWeight.normal,
                color: bold ? PColors.green : PColors.text)),
      ],
    );
  }

  Widget _customerReviewCard(BookingItem booking) {
    if (_customerReviewSubmitted) {
      return CardBox(child: Text(KaamdaarLanguage.text('Customer rating submitted. Thank you.', 'Customer rating submitted. Thank you.', 'ग्राहक की रेटिंग भेज दी गई। धन्यवाद।'),
          style: TextStyle(color: PColors.green, fontWeight: FontWeight.normal)));
    }
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Rate the Customer', style: TextStyle(fontWeight: FontWeight.normal, color: PColors.text)),
          const SizedBox(height: 4),
          const Text('Optional feedback helps Kaamdaar maintain service quality.',
              style: TextStyle(fontSize: 11.5, color: PColors.muted)),
          Row(
            children: List.generate(5, (index) => IconButton(
              onPressed: () => setState(() => _customerRating = index + 1),
              icon: Icon(index < _customerRating ? Icons.star : Icons.star_border,
                  color: Colors.amber, size: 28),
            )),
          ),
          TextField(
            controller: _customerReviewText,
            maxLines: 2,
            maxLength: 500,
            decoration: const InputDecoration(
              hintText: 'Optional note about the customer',
              border: OutlineInputBorder(),
            ),
          ),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _busy || _customerRating == 0 ? null : () async {
                setState(() => _busy = true);
                try {
                  await Api.post('/api/reviews', {
                    'bookingId': booking.id,
                    'actorRole': 'provider',
                    'customerRating': _customerRating,
                    'text': _customerReviewText.text.trim(),
                  });
                  if (mounted) setState(() => _customerReviewSubmitted = true);
                } catch (e) {
                  if (mounted) ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text(e.toString())),
                  );
                } finally {
                  if (mounted) setState(() => _busy = false);
                }
              },
              child: const Text('Submit Customer Rating'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _primaryAction(BookingItem b) {
    switch (b.status) {
      case 'accepted':
      case 'scheduled':
        if (b.deliveryMode == 'online') {
          return PrimaryBtn(
            label: 'Start Online Class',
            icon: Icons.videocam,
            busy: _busy,
            onPressed: () => _patch({'status': 'in_progress'}),
          );
        }
        return PrimaryBtn(
          label: 'Start Navigation',
          icon: Icons.navigation,
          busy: _busy,
          onPressed: () async {
            await _patch({'navigationStarted': true, 'status': 'enroute'});
            if (_booking?.status == 'enroute') {
              _startLiveGps();
              unawaited(_fetchRoadRoute());
            }
          },
        );
      case 'enroute':
        return PrimaryBtn(
          label: 'I Have Arrived',
          icon: Icons.location_on,
          busy: _busy,
          onPressed: () => _patch({
            'status': 'arrived',
            'arrivedAt': DateTime.now().millisecondsSinceEpoch,
          }),
        );
      case 'arrived':
        return PrimaryBtn(
          label: 'Start Service',
          icon: Icons.play_arrow,
          busy: _busy,
          onPressed: _startOtp,
        );
      case 'in_progress':
        final quote = b.additionalWorkProposal;
        final quotePending = quote != null && quote['status'] == 'pending' &&
            ((quote['expiresAt'] as num?)?.toInt() ?? 0) > DateTime.now().millisecondsSinceEpoch;
        if (quotePending) {
          final fromCustomer = quote['requestedBy'] == 'customer';
          return CardBox(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(fromCustomer ? 'Customer added extra services' : 'Additional work quote sent', style: const TextStyle(fontWeight: FontWeight.normal)),
            Text(fromCustomer
                ? '₹${quote['total'] ?? 0} ke extra services add hue hain. Customer se approval OTP lein aur verify karein — uske baad hi extra kaam start hoga.'
                : 'Waiting for customer OTP approval · ₹${quote['total'] ?? 0}'),
            const SizedBox(height: 8),
            PrimaryBtn(label: 'Enter customer approval OTP', icon: Icons.verified_user, busy: _busy, onPressed: _verifyAdditionalWorkOtp),
          ]));
        }
        return Column(children: [
          OutlinedButton.icon(
            onPressed: _busy ? null : _proposeAdditionalWork,
            icon: const Icon(Icons.add_circle_outline),
            label: const Text('Add additional work / parts'),
          ),
          const SizedBox(height: 8),
          PrimaryBtn(label: 'Work Completed', icon: Icons.check_circle_outline, busy: _busy, onPressed: _completeWork),
          const SizedBox(height: 8),
          const Text('Customer ko completion OTP dikhega — verify karte hi payment lega.', style: TextStyle(fontSize: 11, color: PColors.muted)),
        ]);
      case 'pending_confirm':
        return const SizedBox.shrink();
      case 'completed':
        if (b.paidAt != null || b.paymentStatus == 'verified') {
          return Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: PColors.green.withValues(alpha: .1),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              children: [
                const Icon(Icons.check_circle, color: PColors.green),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Payment ${b.paymentMethod == 'upi' ? 'via UPI' : 'in cash'} received & verified — job closed.',
                    style: const TextStyle(fontSize: 12.5, color: PColors.greenDark),
                  ),
                ),
              ],
            ),
          );
        }
        if (b.paymentStatus == 'disputed') {
          return CardBox(child: Text(KaamdaarLanguage.text('Payment report is disputed. Please contact Admin.', 'Payment report is disputed. Please contact Admin.', 'भुगतान रिपोर्ट पर विवाद है। कृपया एडमिन से संपर्क करें।'), style: TextStyle(color: PColors.red, fontSize: 12.5)));
        }
        if (b.paymentStatus == 'reported') {
          final submittedByCustomer = b.paymentReportedBy.isNotEmpty && b.paymentReportedBy == b.userId;
          final hasMethod = (b.paymentMethod ?? '').isNotEmpty;
          if (submittedByCustomer || hasMethod) {
            return CardBox(
              borderColor: PColors.green.withValues(alpha: .45),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  const Icon(Icons.notifications_active_rounded, color: PColors.green, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      submittedByCustomer
                          ? 'Customer ne ${(b.paymentMethod ?? '').toUpperCase()} se payment kar diya hai — Verify karein'
                          : 'Customer ne ${(b.paymentMethod ?? '').toUpperCase()} payment choose kiya hai — Verify karein',
                      style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13.5, color: PColors.text),
                    ),
                  ),
                ]),
                const SizedBox(height: 6),
                Text('Amount: ${rupees((b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble()).round())}${(b.paymentReference ?? '').isEmpty ? '' : ' · Ref: ${b.paymentReference}'}',
                    style: TextStyle(fontSize: 11.5, color: PColors.muted)),
                const SizedBox(height: 4),
                Text('Confirm karte hi payment auto-verified ho jayega aur customer ka invoice download active ho jayega.',
                    style: TextStyle(fontSize: 11, color: PColors.muted)),
                const SizedBox(height: 10),
                PrimaryBtn(
                  label: 'Payment Received — Verify',
                  icon: Icons.verified_rounded,
                  busy: _busy,
                  onPressed: () => _confirmPaymentReceived(),
                ),
              ]),
            );
          }
          return CardBox(child: Text(KaamdaarLanguage.text('Payment report sent. Admin verification is pending.', 'Payment report sent. Admin verification is pending.', 'भुगतान रिपोर्ट भेज दी गई है। एडमिन की जाँच बाकी है।'), style: TextStyle(color: PColors.blue, fontSize: 12.5)));
        }
        return Column(children: [
          if ((b.paymentMethod ?? '').isNotEmpty) ...[
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(
                'Customer ne ${(b.paymentMethod ?? '').toUpperCase()} payment choose kiya hai. Payment receive hone par confirm karein.',
                style: TextStyle(fontSize: 11.5, color: PColors.muted),
                textAlign: TextAlign.center,
              ),
            ),
          ],
          PrimaryBtn(
            label: 'Payment Received',
            icon: Icons.payments,
            busy: _busy,
            onPressed: _takePayment,
          ),
        ]);
      case 'cancelled':
        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: PColors.red.withValues(alpha: .08),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Text('This booking was cancelled by ${b.cancelledBy ?? "customer"}. ${b.cancellationReason ?? ""}',
              style: const TextStyle(fontSize: 12.5, color: PColors.red)),
        );
      default:
        return const SizedBox.shrink();
    }
  }
}
