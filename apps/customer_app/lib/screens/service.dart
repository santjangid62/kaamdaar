/// Service detail (Overview / Pricing / FAQ tabs) → booking review → dispatch.
library;
import 'dart:convert';
import '../core/app_language.dart';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:geolocator/geolocator.dart';

import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'home.dart' show iconFor;
import 'tracking.dart';

class ServiceDetailScreen extends StatefulWidget {
  final ServiceItem service;
  const ServiceDetailScreen({super.key, required this.service});

  @override
  State<ServiceDetailScreen> createState() => _ServiceDetailScreenState();
}

class _ServiceDetailScreenState extends State<ServiceDetailScreen> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final s = widget.service;
    return Scaffold(
      body: CustomScrollView(
        slivers: [
          SliverAppBar(
            expandedHeight: 190,
            pinned: true,
            backgroundColor: KColors.navy,
            foregroundColor: Colors.white,
            flexibleSpace: FlexibleSpaceBar(
              background: Container(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                      colors: [KColors.navy, Color(0xFF1B4179)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight),
                ),
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.all(22),
                    decoration: BoxDecoration(color: KColors.card.withOpacity(.12), shape: BoxShape.circle),
                    child: Icon(iconFor(s.icon.isEmpty ? s.category : s.icon),
                        color: KColors.flame, size: 56),
                  ),
                ),
              ),
            ),
          ),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(s.name,
                      style: const TextStyle(
                          fontSize: 24, fontWeight: FontWeight.normal, color: KColors.text)),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      const Icon(Icons.star, color: KColors.amber, size: 18),
                      const SizedBox(width: 4),
                      const Text('4.8', style: TextStyle(fontWeight: FontWeight.normal)),
                      const Text(' (2.5K reviews)',
                          style: TextStyle(color: KColors.muted, fontSize: 13)),
                      const Spacer(),
                      Text('${rupees(s.price)} onwards',
                          style: const TextStyle(
                              fontWeight: FontWeight.normal, color: KColors.flame, fontSize: 16)),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: const [
                      _Badge(icon: Icons.verified, label: 'Verified Experts'),
                      _Badge(icon: Icons.currency_rupee, label: 'Transparent Pricing'),
                      _Badge(icon: Icons.workspace_premium, label: 'Warranty on Service'),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: ['Overview', 'Pricing', 'FAQ'].asMap().entries.map((e) {
                      final active = _tab == e.key;
                      return Padding(
                        padding: const EdgeInsets.only(right: 10),
                        child: InkWell(
                          onTap: () => setState(() => _tab = e.key),
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            padding:
                                const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
                            decoration: BoxDecoration(
                              color: active ? Colors.white : KColors.muted,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                  color: active ? KColors.navy : KColors.border),
                            ),
                            child: Text(e.value,
                                style: TextStyle(
                                    color: active ? Colors.white : KColors.muted,
                                    fontWeight: FontWeight.normal,
                                    fontSize: 13.5)),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                  if (_tab == 0) ...[
                    if (s.description.isNotEmpty) ...[
                      Text(s.description,
                          style: const TextStyle(height: 1.5, color: KColors.text)),
                      const SizedBox(height: 14),
                    ],
                    const Text('What’s included',
                        style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                    const SizedBox(height: 8),
                    ...(s.includes.isEmpty
                        ? <Widget>[
                            const Text('Standard service as per category norms',
                                style: TextStyle(color: KColors.muted))
                          ]
                        : s.includes.map((i) => Row(
                              children: [
                                const Icon(Icons.check_circle, color: KColors.green, size: 18),
                                const SizedBox(width: 8),
                                Expanded(
                                    child:
                                        Text(i, style: const TextStyle(fontSize: 14))),
                              ],
                            ))),
                    if (s.excludes.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      const Text('Not included',
                          style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                      const SizedBox(height: 8),
                      ...s.excludes.map((i) => Row(
                            children: [
                              const Icon(Icons.cancel, color: KColors.red, size: 18),
                              const SizedBox(width: 8),
                              Expanded(child: Text(i, style: const TextStyle(fontSize: 14))),
                            ],
                          )),
                    ],
                    const SizedBox(height: 12),
                    Row(children: [
                      const Icon(Icons.schedule, size: 16, color: KColors.muted),
                      const SizedBox(width: 6),
                      Text(s.duration.isEmpty ? 'As per requirement' : s.duration,
                          style: const TextStyle(color: KColors.muted, fontSize: 13.5)),
                    ]),
                  ] else if (_tab == 1) ...[
                    CardBox(
                      child: Column(
                        children: [
                          _PriceRow(s.name, rupees(s.price), s.unit),
                          const Divider(height: 24),
                          const _PriceRow('Visit / diagnosis', '₹0', 'free'),
                          const Divider(height: 24),
                          const _PriceRow('Additional work', 'As quoted', 'before start'),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text('Final price is confirmed by the Professional before work begins.',
                        style: TextStyle(color: KColors.muted, fontSize: 12.5)),
                  ] else ...[
                    const _Faq(
                        q: 'How quickly will a Professional reach me?',
                        a: 'Most bookings are assigned within a few minutes and Pros reach in about 30 minutes, depending on your area.'),
                    const _Faq(
                        q: 'Is the service guaranteed?',
                        a: 'Yes — every service carries a workmanship warranty. If an issue reappears, we re-visit free of cost.'),
                    const _Faq(
                        q: 'When do I pay?',
                        a: 'After the service is completed. Pay by UPI or cash directly to the Professional.'),
                  ],
                  const SizedBox(height: 90),
                ],
              ),
            ),
          ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
          decoration: BoxDecoration(color: KColors.card,
              border: const Border(top: BorderSide(color: KColors.border))),
          child: PrimaryBtn(
            label: 'Book Now • ${rupees(s.price)}',
            icon: Icons.arrow_forward,
            onPressed: () async {
              await Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => BookingScreen(service: s)));
            },
          ),
        ),
      ),
    );
  }
}

class _Badge extends StatelessWidget {
  final IconData icon;
  final String label;
  const _Badge({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: KColors.green.withOpacity(.1),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 14, color: KColors.green),
        const SizedBox(width: 4),
        Text(label,
            style: const TextStyle(
                fontSize: 11.5, color: KColors.green, fontWeight: FontWeight.normal)),
      ]),
    );
  }
}

class _PriceRow extends StatelessWidget {
  final String label, amount, unit;
  const _PriceRow(this.label, this.amount, this.unit);

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(child: Text(label, style: const TextStyle(fontWeight: FontWeight.normal))),
        Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Text(amount, style: const TextStyle(fontWeight: FontWeight.normal)),
            Text(unit, style: const TextStyle(fontSize: 11, color: KColors.muted)),
          ],
        ),
      ],
    );
  }
}

class _Faq extends StatelessWidget {
  final String q, a;
  const _Faq({required this.q, required this.a});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: KColors.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: KColors.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(q, style: const TextStyle(fontWeight: FontWeight.normal, fontSize: 14)),
          const SizedBox(height: 6),
          Text(a, style: const TextStyle(color: KColors.muted, fontSize: 13, height: 1.45)),
        ],
      ),
    );
  }
}

/* --------------------------- booking review --------------------------- */

class BookingScreen extends StatefulWidget {
  final ServiceItem service;
  const BookingScreen({super.key, required this.service});

  @override
  State<BookingScreen> createState() => _BookingScreenState();
}

class _BookingScreenState extends State<BookingScreen> {
  List<AddressItem> _addresses = [];
  List<ServiceItem> _subServices = [];
  final Set<String> _selectedSubServiceIds = {};
  AddressItem? _picked;
  SessionUser? _user;
  final _notes = TextEditingController();
  final _couponCtrl = TextEditingController();
  String _tierPreference = 'both';
  List<Map<String, dynamic>> _applicableCoupons = [];
  String _couponCode = '';
  int _couponDiscount = 0;
  bool _couponBusy = false;
  String? _couponMessage;
  bool _gstEnabled = true;
  double _gstRate = 5, _cgstRate = 2.5, _sgstRate = 2.5;
  String _slot = 'ASAP';
  bool _scheduleSelected = false;
  DateTime _scheduledDate = DateTime.now().add(const Duration(days: 1));
  List<String> _scheduledSlots = [];
  bool _slotsLoading = false;
  String? _slotError;

  bool get _isOnline => widget.service.deliveryMode == 'online';

  String _dateIso(DateTime value) =>
      '${value.year}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';

  Future<void> _loadScheduledSlots() async {
    final address = _picked;
    if (!_isOnline && (address?.lat == null || address?.lng == null)) {
      if (mounted) setState(() {
        _scheduledSlots = [];
        _slotError = 'Select an address with a saved map pin to check available slots.';
      });
      return;
    }
    if (mounted) setState(() {
      _slotsLoading = true;
      _slotError = null;
    });
    try {
      final query = Uri(queryParameters: {
        'serviceId': widget.service.id,
        'date': _dateIso(_scheduledDate),
        if (!_isOnline) 'lat': '${address!.lat}',
        if (!_isOnline) 'lng': '${address!.lng}',
      }).query;
      final data = await Api.get('/api/booking-slots?$query');
      final slots = ((data['slots'] as List?) ?? [])
          .whereType<Map<String, dynamic>>()
          .map((row) => '${row['start']} - ${row['end']}')
          .toList();
      if (!mounted) return;
      setState(() {
        _scheduledSlots = slots;
        if (!_scheduledSlots.contains(_slot)) _slot = slots.isEmpty ? '' : slots.first;
        if (slots.isEmpty) _slotError = 'No provider time slots are available for this date.';
      });
    } catch (e) {
      if (mounted) setState(() {
        _scheduledSlots = [];
        _slot = '';
        _slotError = e.toString();
      });
    } finally {
      if (mounted) setState(() => _slotsLoading = false);
    }
  }

  Future<void> _chooseScheduledDate() async {
    final today = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _scheduledDate.isAfter(today) ? _scheduledDate : today.add(const Duration(days: 1)),
      firstDate: today,
      lastDate: today.add(const Duration(days: 30)),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _scheduledDate = DateTime(picked.year, picked.month, picked.day);
    });
    await _loadScheduledSlots();
  }
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final user = await Api.restoreSession();
      if (user == null) {
        setState(() {
          _loading = false;
          _error = 'Please log in to book a service.';
        });
        return;
      }
      final addrs = await Api.addresses(user.id);
      final catalogue = await Api.catalog();
      final subServices = catalogue.where((item) => item.parent == widget.service.id).toList();
      if (!mounted) return;
      setState(() {
        _user = user;
        _addresses = addrs;
        _subServices = subServices;
        _picked = addrs.cast<AddressItem?>().firstWhere(
              (a) => a!.isDefault,
              orElse: () => addrs.isEmpty ? null : addrs.first,
            );
        _loading = false;
      });
      await _loadCoupons();
      if (mounted) setState(() {});
      if (_scheduleSelected) await _loadScheduledSlots();
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = e.toString();
        });
      }
    }
  }

  int _priceOf(ServiceItem item) {
    if (_tierPreference == 'premium' && item.premiumPrice > 0) return item.premiumPrice;
    return item.price;
  }

  /// Subtotal before coupon and GST for the selected service tier.
  int get _totalAmount => _priceOf(widget.service) + _subServices
      .where((item) => _selectedSubServiceIds.contains(item.id))
      .fold<int>(0, (sum, item) => sum + _priceOf(item));

  double _round2(double v) => (v * 100).round() / 100;
  int get _discountApplied => _couponDiscount > _totalAmount ? _totalAmount : _couponDiscount;
  double get _taxableAmount => _round2((_totalAmount - _discountApplied).clamp(0, 1 << 30).toDouble());
  double get _cgstAmount => _gstEnabled ? _round2(_taxableAmount * _cgstRate / 100) : 0;
  double get _sgstAmount => _gstEnabled ? _round2(_taxableAmount * _sgstRate / 100) : 0;
  double get _totalGst => _round2(_cgstAmount + _sgstAmount);
  double get _grandTotal => _round2(_taxableAmount + _totalGst);
  String _money(double v) => '₹${v.toStringAsFixed(v == v.roundToDouble() ? 0 : 2)}';

  Future<void> _loadCoupons() async {
    try {
      final ids = [widget.service.id, ..._selectedSubServiceIds];
      final data = await Api.coupons(
        serviceId: widget.service.id,
        serviceIds: ids,
        categoryId: widget.service.categoryId,
        category: widget.service.category,
        amount: _totalAmount,
      );
      final gst = (data['gst'] as Map?)?.cast<String, dynamic>() ?? {};
      _gstEnabled = gst['enabled'] != false;
      _gstRate = (gst['gstRate'] as num?)?.toDouble() ?? 5;
      _cgstRate = (gst['cgstRate'] as num?)?.toDouble() ?? 2.5;
      _sgstRate = (gst['sgstRate'] as num?)?.toDouble() ?? 2.5;
      _applicableCoupons = ((data['coupons'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      if (_couponCode.isNotEmpty &&
          !_applicableCoupons.any((c) => (c['code'] ?? '').toString().toUpperCase() == _couponCode.toUpperCase())) {
        _couponCode = '';
        _couponDiscount = 0;
        _couponMessage = null;
      }
    } catch (_) {}
  }

  Future<void> _refreshCoupons({bool revalidate = false}) async {
    await _loadCoupons();
    if (revalidate && _couponCode.isNotEmpty) await _applyCoupon(_couponCode);
    if (mounted) setState(() {});
  }

  Future<void> _applyCoupon([String? raw]) async {
    final code = (raw ?? _couponCtrl.text).trim().toUpperCase();
    if (code.isEmpty) {
      setState(() {
        _couponCode = '';
        _couponDiscount = 0;
        _couponMessage = null;
      });
      return;
    }
    setState(() {
      _couponBusy = true;
      _couponMessage = null;
    });
    try {
      final data = await Api.validateCoupon(
        code: code,
        serviceId: widget.service.id,
        serviceIds: [widget.service.id, ..._selectedSubServiceIds],
        amount: _totalAmount,
        category: widget.service.category,
      );
      if (!mounted) return;
      setState(() {
        _couponCode = code;
        _couponDiscount = ((data['discount'] as num?) ?? 0).round();
        _couponCtrl.text = code;
        _couponMessage = 'Coupon applied: ${data['discount']} off';
      });
    } catch (e) {
      if (mounted) setState(() {
        _couponCode = '';
        _couponDiscount = 0;
        _couponMessage = e.toString();
      });
    } finally {
      if (mounted) setState(() => _couponBusy = false);
    }
  }

  Future<void> _changeTier(String tier) async {
    setState(() => _tierPreference = tier);
    await _refreshCoupons(revalidate: true);
  }

  int _minutes(ServiceItem item) {
    if (item.durationMinutes > 0) return item.durationMinutes;
    final values = RegExp(r'\d+').allMatches(item.duration).map((m) => int.tryParse(m.group(0) ?? '') ?? 0).where((n) => n > 0).toList();
    return values.isEmpty ? 0 : (values.reduce((a, b) => a + b) / values.length).round();
  }

  int get _totalDuration => _minutes(widget.service) + _subServices
      .where((item) => _selectedSubServiceIds.contains(item.id))
      .fold<int>(0, (sum, item) => sum + _minutes(item));

  Future<void> _confirm() async {
    final user = _user;
    final addr = _picked;
    if (user == null || (!_isOnline && addr == null)) {
      setState(() => _error = _isOnline ? 'Please log in to book.' : 'Select or add an address first.');
      return;
    }
    if (_scheduleSelected && (_slot.isEmpty || !_scheduledSlots.contains(_slot))) {
      setState(() => _error = 'Please select an available scheduled time slot.');
      return;
    }
    // Requirement: no booking can be created while device location is OFF.
    if (!await Geolocator.isLocationServiceEnabled()) {
      if (mounted) setState(() => _error = 'Location services are OFF. Please turn on GPS/location to create a booking.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      // Online classes need no address or GPS. On-site instant requests use a
      // fresh device GPS fix; scheduled requests keep the saved-address pin.
      double? lat;
      double? lng;
      late final Map<String, dynamic> bookingAddress;
      if (_isOnline) {
        bookingAddress = <String, dynamic>{
          'id': 'online',
          'label': 'Online session',
          'line1': 'Online video class',
          'city': 'Online',
          'pincode': '',
        };
      } else {
        final saved = addr!;
        lat = saved.lat;
        lng = saved.lng;
        bookingAddress = saved.toJson();
        if (!_scheduleSelected) {
          if (!await Geolocator.isLocationServiceEnabled()) {
            throw Exception('Booking ke liye phone ka GPS/location ON karein.');
          }
          var permission = await Geolocator.checkPermission();
          if (permission == LocationPermission.denied) {
            permission = await Geolocator.requestPermission();
          }
          if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
            throw Exception('Nearby providers dhoondhne ke liye location permission Allow karein.');
          }
          final current = await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(
              accuracy: LocationAccuracy.bestForNavigation,
              timeLimit: Duration(seconds: 20),
            ),
          );
          if (current.accuracy > 100) {
            throw Exception('GPS accuracy abhi low hai (±${current.accuracy.round()} m). Open area mein jaakar dobara try karein.');
          }
          lat = current.latitude;
          lng = current.longitude;
          bookingAddress['lat'] = lat;
          bookingAddress['lng'] = lng;
          bookingAddress['label'] = 'Current location';
          try {
            final uri = Uri.https('nominatim.openstreetmap.org', '/reverse', {
              'format': 'jsonv2', 'lat': '${current.latitude}', 'lon': '${current.longitude}',
              'zoom': '18', 'addressdetails': '1', 'accept-language': 'en',
            });
            final response = await http.get(uri, headers: {'User-Agent': 'Kaamdaar/1.0 (location lookup)'});
            if (response.statusCode == 200) {
              final data = jsonDecode(response.body) as Map<String, dynamic>;
              final a = (data['address'] as Map?)?.cast<String, dynamic>() ?? {};
              final street = [a['house_number'], a['road']].where((v) => v != null && '$v'.isNotEmpty).join(' ');
              final locality = a['suburb'] ?? a['neighbourhood'] ?? a['quarter'] ?? a['village'] ?? a['town'] ?? '';
              final city = a['city'] ?? a['town'] ?? a['village'] ?? a['state_district'] ?? saved.city;
              bookingAddress['line1'] = [street, locality].where((v) => '$v'.isNotEmpty).join(', ');
              bookingAddress['city'] = city;
              bookingAddress['pincode'] = a['postcode'] ?? saved.pincode;
            }
          } catch (_) {
            bookingAddress['line1'] = 'Current GPS location';
          }
        }
        if (lat == null || lng == null ||
            !lat.isFinite || !lng.isFinite ||
            lat.abs() > 90 || lng.abs() > 180) {
          throw Exception('Selected address ka map location save nahi hai. Map pin ke saath address update karein.');
        }
      }
      final booking = await Api.createBooking({
        'userId': user.id,
        'phone': user.phone,
        'serviceId': widget.service.id,
        'serviceName': widget.service.name,
        'providerId': '',
        'providerName': '',
        'address': bookingAddress,
        'mode': _scheduleSelected ? 'scheduled' : 'instant',
        'date': _dateIso(_scheduleSelected ? _scheduledDate : DateTime.now()),
        'slot': _scheduleSelected ? _slot : 'ASAP',
        'amount': _totalAmount,
        'tierPreference': _tierPreference,
        if (_couponCode.isNotEmpty) 'couponCode': _couponCode,
        'selectedSubServiceIds': _selectedSubServiceIds.toList(),
        'status': 'dispatched',
        'createdAt': DateTime.now().millisecondsSinceEpoch,
        'dispatchedAt': DateTime.now().millisecondsSinceEpoch,
        if (!_isOnline) 'originPoint': {'lat': lat, 'lng': lng},
        'notes': _notes.text.trim(),
      });
      if (!mounted) return;
      if (_scheduleSelected) {
        await showDialog<void>(
          context: context,
          barrierDismissible: false,
          builder: (ctx) => AlertDialog(
            icon: const Icon(Icons.event_available_rounded, color: KColors.green, size: 38),
            title: const Text('Scheduled booking confirmed'),
            content: Text('Your ${widget.service.name} booking is confirmed for ${_dateIso(_scheduledDate)} at $_slot. We will search and assign an available provider 5 hours before your selected slot.'),
            actions: [
              FilledButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('View booking'),
              ),
            ],
          ),
        );
      }
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => TrackScreen(bookingId: booking.id)));
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addAddress() async {
    final user = _user;
    if (user == null) return;
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Address'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Save this address while you are physically at the service location so we can pin it accurately.'),
            const SizedBox(height: 12),
            TextField(
              controller: ctrl,
              maxLines: 3,
              decoration: const InputDecoration(
                hintText: 'House no, Street, Area, City',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              style: FilledButton.styleFrom(backgroundColor: KColors.flame),
              child: const Text('Save')),
        ],
      ),
    );
    if (ok != true || ctrl.text.trim().isEmpty) return;
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        throw Exception('Address map pin save karne ke liye location permission dein.');
      }
      if (!await Geolocator.isLocationServiceEnabled()) {
        throw Exception('GPS on karein aur address save dobara karein.');
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 10),
        ),
      );
      final parts = ctrl.text.split(',').map((e) => e.trim()).toList();
      var city = '';
      var pincode = '';
      var area = '';
      try {
        final uri = Uri.https('nominatim.openstreetmap.org', '/reverse', {
          'format': 'jsonv2', 'lat': '${position.latitude}', 'lon': '${position.longitude}',
          'zoom': '18', 'addressdetails': '1',
        });
        final response = await http.get(uri, headers: {'User-Agent': 'Kaamdaar/1.0 (address lookup)'});
        if (response.statusCode == 200) {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          final address = (data['address'] as Map?)?.cast<String, dynamic>() ?? {};
          city = (address['city'] ?? address['town'] ?? address['village'] ?? address['state_district'] ?? '').toString();
          pincode = (address['postcode'] ?? '').toString();
          area = (address['suburb'] ?? address['neighbourhood'] ?? address['quarter'] ?? '').toString();
        }
      } catch (_) {}
      await Api.addAddress(user.id, {
        'label': 'Home',
        'line1': parts.first,
        if (parts.length > 1 || area.isNotEmpty) 'line2': [if (parts.length > 1) parts.sublist(1).join(', '), if (area.isNotEmpty) area].join(', '),
        'city': city.isEmpty ? 'Jaipur' : city,
        'pincode': pincode,
        'lat': position.latitude,
        'lng': position.longitude,
      });
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Widget _billRow(String label, String value, {bool bold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(children: [
        Text(label, style: TextStyle(fontSize: bold ? 14 : 12.5, fontWeight: bold ? FontWeight.bold : FontWeight.normal, color: bold ? KColors.text : KColors.muted)),
        const Spacer(),
        Text(value, style: TextStyle(fontSize: bold ? 16 : 12.5, fontWeight: bold ? FontWeight.bold : FontWeight.normal, color: bold ? KColors.text : KColors.text)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.service;
    return Scaffold(
      appBar: AppBar(title: const Text('Review Your Booking')),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: KColors.flame))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                CardBox(
                  child: Row(
                    children: [
                      Container(
                        height: 46,
                        width: 46,
                        decoration: BoxDecoration(
                            color: KColors.flame.withOpacity(.12),
                            borderRadius: BorderRadius.circular(12)),
                        child: Icon(iconFor(s.icon.isEmpty ? s.category : s.icon),
                            color: KColors.flame),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(s.name,
                            style: const TextStyle(
                                fontWeight: FontWeight.normal, fontSize: 15.5)),
                      ),
                      Text(rupees(s.price),
                          style: const TextStyle(
                              fontWeight: FontWeight.normal,
                              color: KColors.flame,
                              fontSize: 16)),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                CardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [
                        const Text('Service type', style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(color: KColors.amber.withOpacity(.25), borderRadius: BorderRadius.circular(999)),
                          child: const Text('Premium available', style: TextStyle(fontSize: 10, color: KColors.navy, fontWeight: FontWeight.bold)),
                        ),
                      ]),
                      const SizedBox(height: 8),
                      Wrap(spacing: 8, children: [
                        ChoiceChip(
                          label: const Text('Both'),
                          selected: _tierPreference == 'both',
                          selectedColor: KColors.flame.withOpacity(.2),
                          onSelected: (_) => _changeTier('both'),
                        ),
                        ChoiceChip(
                          label: Text('Regular ${rupees(widget.service.price)}'),
                          selected: _tierPreference == 'regular',
                          selectedColor: KColors.flame.withOpacity(.2),
                          onSelected: (_) => _changeTier('regular'),
                        ),
                        if (widget.service.premiumPrice > 0)
                          ChoiceChip(
                            label: Text('Premium ${rupees(widget.service.premiumPrice)}'),
                            selected: _tierPreference == 'premium',
                            selectedColor: KColors.amber.withOpacity(.35),
                            onSelected: (_) => _changeTier('premium'),
                          ),
                      ]),
                      const SizedBox(height: 6),
                      const Text('Regular = standard verified Pros at the base price. Premium = branded Premium Pros at a higher rate.', style: TextStyle(fontSize: 11, color: KColors.muted, height: 1.35)),
                    ],
                  ),
                ),
                if (_subServices.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  CardBox(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Add related services to this booking',
                            style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                        const SizedBox(height: 8),
                        ..._subServices.map((item) => CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          value: _selectedSubServiceIds.contains(item.id),
                          onChanged: (checked) {
                            setState(() {
                              if (checked == true) { _selectedSubServiceIds.add(item.id); }
                              else { _selectedSubServiceIds.remove(item.id); }
                            });
                            _refreshCoupons(revalidate: true);
                          },
                          title: Text(item.name, style: const TextStyle(fontWeight: FontWeight.normal, fontSize: 13)),
                          subtitle: Text(item.duration.isEmpty ? 'Additional service' : item.duration, style: const TextStyle(fontSize: 11)),
                          secondary: Text('+ ${rupees(_priceOf(item))}', style: const TextStyle(fontWeight: FontWeight.normal, color: KColors.flame)),
                        )),
                        const Divider(height: 18),
                        Row(children: [
                          const Text('Estimated time', style: TextStyle(fontSize: 12, color: KColors.muted)),
                          const Spacer(),
                          Text(_totalDuration > 0 ? '$_totalDuration min' : widget.service.duration,
                              style: const TextStyle(fontWeight: FontWeight.normal)),
                        ]),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                const Text('Date & Time',
                    style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                const SizedBox(height: 8),
                Wrap(spacing: 8, children: [
                  ChoiceChip(
                    label: const Text('Book Now'),
                    selected: !_scheduleSelected,
                    selectedColor: KColors.flame.withOpacity(.2),
                    onSelected: (_) => setState(() {
                      _scheduleSelected = false;
                      _slot = 'ASAP';
                    }),
                  ),
                  ChoiceChip(
                    label: const Text('Schedule'),
                    selected: _scheduleSelected,
                    selectedColor: KColors.flame.withOpacity(.2),
                    onSelected: (_) {
                      setState(() => _scheduleSelected = true);
                      _loadScheduledSlots();
                    },
                  ),
                ]),
                if (_scheduleSelected) ...[
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: _chooseScheduledDate,
                    icon: const Icon(Icons.calendar_month),
                    label: Text('Date: ${_scheduledDate.day.toString().padLeft(2, '0')}/${_scheduledDate.month.toString().padLeft(2, '0')}/${_scheduledDate.year}'),
                  ),
                  const SizedBox(height: 8),
                  if (_slotsLoading)
                    const Center(child: Padding(padding: EdgeInsets.all(8), child: CircularProgressIndicator()))
                  else if (_slotError != null)
                    Text(_slotError!, style: const TextStyle(color: KColors.red, fontSize: 12))
                  else
                    Wrap(spacing: 8, runSpacing: 8, children: _scheduledSlots.map((t) => ChoiceChip(
                      label: Text(t), selected: _slot == t,
                      selectedColor: KColors.flame.withOpacity(.2),
                      onSelected: (_) => setState(() => _slot = t),
                    )).toList()),
                ],
                const SizedBox(height: 16),
                Row(
                  children: [
                    const Text('Address',
                        style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                    const Spacer(),
                    TextButton(
                        onPressed: _addAddress,
                        child: const Text('+ Add New',
                            style: TextStyle(color: KColors.blue))),
                  ],
                ),
                if (_addresses.isEmpty)
                  CardBox(
                      child: Text(KaamdaarLanguage.text('No saved addresses. Tap “+ Add New” to add one.', 'No saved addresses. Tap “+ Add New” to add one.', 'कोई पता सेव नहीं है। जोड़ने के लिए “+ Add New” दबाएँ।'),
                          style: TextStyle(color: KColors.muted)))
                else
                  ..._addresses.map((a) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: CardBox(
                          onTap: () {
                            setState(() => _picked = a);
                            if (_scheduleSelected) _loadScheduledSlots();
                          },
                          child: Row(
                            children: [
                              Icon(
                                  _picked?.id == a.id
                                      ? Icons.radio_button_checked
                                      : Icons.radio_button_off,
                                  color: KColors.flame),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(a.label,
                                        style: const TextStyle(
                                            fontWeight: FontWeight.normal, fontSize: 14)),
                                    Text(a.oneLine,
                                        style: const TextStyle(
                                            color: KColors.muted, fontSize: 12.5)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      )),
                const SizedBox(height: 8),
                const Text('Notes for provider',
                    style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                const SizedBox(height: 8),
                TextField(
                  controller: _notes,
                  maxLines: 3,
                  decoration:
                      const InputDecoration(hintText: 'e.g. AC not cooling properly'),
                ),
                const SizedBox(height: 16),
                CardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Coupon', style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                      const SizedBox(height: 8),
                      Row(children: [
                        Expanded(
                          child: TextField(
                            controller: _couponCtrl,
                            textCapitalization: TextCapitalization.characters,
                            decoration: const InputDecoration(hintText: 'Enter coupon code'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        FilledButton(
                          onPressed: _couponBusy ? null : () => _applyCoupon(),
                          style: FilledButton.styleFrom(backgroundColor: KColors.flame, foregroundColor: Colors.white),
                          child: const Text('Apply'),
                        ),
                      ]),
                      if (_couponMessage != null) ...[
                        const SizedBox(height: 6),
                        Text(_couponMessage!, style: TextStyle(fontSize: 11.5, color: _couponCode.isEmpty ? KColors.red : KColors.green)),
                      ],
                      if (_applicableCoupons.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Wrap(spacing: 8, runSpacing: 6, children: _applicableCoupons.map((c) {
                          final code = (c['code'] ?? '').toString();
                          final selected = _couponCode.toUpperCase() == code.toUpperCase();
                          return ChoiceChip(
                            label: Text('$code · ${c['name'] ?? ''}'),
                            selected: selected,
                            selectedColor: KColors.green.withOpacity(.18),
                            onSelected: (_) => _applyCoupon(selected ? '' : code),
                          );
                        }).toList()),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                CardBox(
                  child: Column(
                    children: [
                      _billRow('Service amount', _money(_totalAmount.toDouble())),
                      if (_discountApplied > 0)
                        _billRow('Coupon discount${_couponCode.isNotEmpty ? ' (${_couponCode})' : ''}', '- ${_money(_discountApplied.toDouble())}'),
                      _billRow('Taxable amount', _money(_taxableAmount)),
                      if (_gstEnabled && _totalGst > 0) ...[
                        _billRow('CGST (${_cgstRate}%)', _money(_cgstAmount)),
                        _billRow('SGST (${_sgstRate}%)', _money(_sgstAmount)),
                        _billRow('Total GST (${_gstRate}%)', _money(_totalGst)),
                      ],
                      const Divider(height: 16),
                      _billRow('Grand total payable', _money(_grandTotal), bold: true),
                    ],
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(_error!, style: const TextStyle(color: KColors.red, fontSize: 13)),
                ],
                const SizedBox(height: 16),
                PrimaryBtn(
                    label: 'Confirm Booking', busy: _busy, onPressed: _confirm),
                const SizedBox(height: 24),
              ],
            ),
    );
  }
}