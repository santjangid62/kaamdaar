/// Service detail (Overview / Pricing / FAQ tabs) → booking review → dispatch.
library;
import '../core/app_language.dart';

import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'package:geolocator/geolocator.dart';

import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'home.dart' show iconFor;
import 'profile.dart' show AddressForm;
import 'tracking.dart';

class ServiceDetailScreen extends StatefulWidget {
  final ServiceItem service;
  const ServiceDetailScreen({super.key, required this.service});

  @override
  State<ServiceDetailScreen> createState() => _ServiceDetailScreenState();
}

class _ServiceDetailScreenState extends State<ServiceDetailScreen> {
  int _tab = 0;
  SessionUser? _user;
  bool _wishlisted = false;

  @override
  void initState() {
    super.initState();
    _loadWishlist();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _loadWishlist();
  }

  Future<void> _loadWishlist() async {
    try {
      final user = await Api.restoreSession();
      if (user == null) return;
      final list = await Api.wishlist(user.id);
      if (mounted) setState(() {
        _user = user;
        _wishlisted = list.contains(widget.service.id);
      });
    } catch (_) {}
  }

  Future<void> _toggleWishlist() async {
    final user = _user ?? await Api.restoreSession();
    if (user == null) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please log in to save services to your wishlist.')));
      return;
    }
    try {
      final list = await Api.toggleWishlist(user.id, widget.service.id);
      if (!mounted) return;
      setState(() {
        _user = user;
        _wishlisted = list.contains(widget.service.id);
      });
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(_wishlisted ? 'Saved to wishlist' : 'Removed from wishlist'),
      ));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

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
            actions: [
              IconButton(
                tooltip: 'Save to wishlist',
                onPressed: _toggleWishlist,
                icon: Icon(_wishlisted ? Icons.favorite_rounded : Icons.favorite_border_rounded, color: _wishlisted ? const Color(0xFFFF6B6B) : Colors.white),
              ),
            ],
            flexibleSpace: FlexibleSpaceBar(
              background: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                      colors: [KColors.navy, Color(0xFF1B4179)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight),
                ),
                child: Center(
                  child: Container(
                    width: 112,
                    height: 112,
                    decoration: BoxDecoration(
                      color: KColors.card.withOpacity(.14),
                      shape: BoxShape.circle,
                      border: Border.all(color: KColors.card.withOpacity(.25), width: 1.5),
                      boxShadow: [BoxShadow(color: KColors.flame.withOpacity(.25), blurRadius: 24, spreadRadius: 2)],
                    ),
                    child: Icon(iconFor(s.icon.isEmpty ? s.category : s.icon),
                        color: KColors.flame, size: 52),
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
                      style: TextStyle(
                          fontSize: 24, fontWeight: FontWeight.w500, color: KColors.text)),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(colors: [Color(0xFFFFE3A3), Color(0xFFFFD166)]),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(children: [
                          const Icon(Icons.star_rounded, color: Color(0xFFB45309), size: 16),
                          const SizedBox(width: 4),
                          Text(s.rating > 0 ? s.rating.toStringAsFixed(1) : 'Top rated',
                              style: const TextStyle(color: Color(0xFF7C3A00), fontWeight: FontWeight.w500, fontSize: 12.5)),
                        ]),
                      ),
                      const SizedBox(width: 8),
                      Text('(2.5K reviews)',
                          style: TextStyle(color: KColors.muted, fontSize: 13)),
                      const Spacer(),
                      Text('${rupees(s.price)} onwards',
                          style: TextStyle(
                              fontWeight: FontWeight.w500, color: KColors.flame, fontSize: 16)),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: const [
                      _Badge(icon: Icons.verified, label: 'Verified Experts'),
                      _Badge(icon: Icons.currency_rupee, label: 'Transparent Pricing'),
                      _Badge(icon: Icons.workspace_premium, label: '60-day warranty*'),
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
                          borderRadius: BorderRadius.circular(14),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 200),
                            padding:
                                const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
                            decoration: BoxDecoration(
                              color: active ? KColors.flame : KColors.cardAlt,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                  color: active ? KColors.flame : KColors.border),
                              boxShadow: active
                                  ? [
                                      BoxShadow(
                                          color: KColors.flame.withOpacity(.28),
                                          blurRadius: 12,
                                          offset: const Offset(0, 4)),
                                    ]
                                  : const [],
                            ),
                            child: Text(e.value,
                                style: TextStyle(
                                    color: active ? Colors.white : KColors.text,
                                    fontWeight: FontWeight.w500,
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
                          style: TextStyle(height: 1.5, color: KColors.text)),
                      const SizedBox(height: 14),
                    ],
                    Text('What’s included',
                        style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                    const SizedBox(height: 8),
                    ...(s.includes.isEmpty
                        ? <Widget>[
                            Text('Standard service as per category norms',
                                style: TextStyle(color: KColors.muted))
                          ]
                        : s.includes.map((i) => Row(
                              children: [
                                Icon(Icons.check_circle, color: KColors.green, size: 18),
                                const SizedBox(width: 8),
                                Expanded(
                                    child:
                                        Text(i, style: const TextStyle(fontSize: 14))),
                              ],
                            ))),
                    if (s.excludes.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text('Not included',
                          style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                      const SizedBox(height: 8),
                      ...s.excludes.map((i) => Row(
                            children: [
                              Icon(Icons.cancel, color: KColors.red, size: 18),
                              const SizedBox(width: 8),
                              Expanded(child: Text(i, style: const TextStyle(fontSize: 14))),
                            ],
                          )),
                    ],
                    const SizedBox(height: 12),
                    Row(children: [
                      Icon(Icons.schedule, size: 16, color: KColors.muted),
                      const SizedBox(width: 6),
                      Text(s.duration.isEmpty ? 'As per requirement' : s.duration,
                          style: TextStyle(color: KColors.muted, fontSize: 13.5)),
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
                    Text('Final price is confirmed by the Professional before work begins.',
                        style: TextStyle(color: KColors.muted, fontSize: 12.5)),
                  ] else ...[
                    const _Faq(
                        q: 'How quickly will a Professional reach me?',
                        a: 'Most bookings are assigned within a few minutes and Pros reach in about 30 minutes, depending on your area.'),
                    const _Faq(
                        q: 'Is the service guaranteed?',
                        a: 'Yes — every service carries a workmanship warranty. Appliance repair (AC, fridge, washing machine, microwave) has a 60-day warranty. If the same issue comes back, the Pro re-visits.'),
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
              border: Border(top: BorderSide(color: KColors.border))),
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
            style: TextStyle(
                fontSize: 11.5, color: KColors.green, fontWeight: FontWeight.w500)),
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
        Expanded(child: Text(label, style: const TextStyle(fontWeight: FontWeight.w500))),
        Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Text(amount, style: const TextStyle(fontWeight: FontWeight.w500)),
            Text(unit, style: TextStyle(fontSize: 11, color: KColors.muted)),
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
          Text(q, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14)),
          const SizedBox(height: 6),
          Text(a, style: TextStyle(color: KColors.muted, fontSize: 13, height: 1.45)),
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
  final Set<String> _extraServiceIds = {};
  List<ServiceItem> _otherServices = [];
  AddressItem? _picked;
  SessionUser? _user;
  final _notes = TextEditingController();
  final _contactName = TextEditingController();
  final _contactPhone = TextEditingController();
  final _couponCtrl = TextEditingController();
  bool _bookForOther = false;
  bool _recurringSelected = false;
  bool _useRewards = false;
  final Set<String> _recurringDays = {};
  String _tierPreference = 'regular';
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
      final otherServices = catalogue.where((item) =>
        item.parent.isEmpty && item.id != widget.service.id &&
        item.deliveryMode == widget.service.deliveryMode).toList();
      if (!mounted) return;
      setState(() {
        _user = user;
        _addresses = addrs;
        _subServices = subServices;
        _otherServices = otherServices;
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

  List<ServiceItem> get _extraServices => _otherServices.where((item) => _extraServiceIds.contains(item.id)).toList();

  /// Subtotal before coupon and GST for all selected services and add-ons.
  int get _totalAmount => _priceOf(widget.service) + _subServices
      .where((item) => _selectedSubServiceIds.contains(item.id))
      .fold<int>(0, (sum, item) => sum + _priceOf(item)) + _extraServices
      .fold<int>(0, (sum, item) => sum + _priceOf(item));

  double _round2(double v) => (v * 100).round() / 100;
  int get _discountApplied => _couponDiscount > _totalAmount ? _totalAmount : _couponDiscount;
  int get _subscriptionDiscount {
    if (_user?.subscriptionActive != true) return 0;
    return (_totalAmount * 0.10).round();
  }
  int get _rewardsUsed {
    if (!_useRewards || _user == null) return 0;
    final available = _user!.rewardsPoints;
    final maxUse = (_totalAmount * 0.20).round();
    final remaining = _totalAmount - _discountApplied - _subscriptionDiscount;
    var use = available < maxUse ? available : maxUse;
    if (use > remaining) use = remaining;
    return use < 0 ? 0 : use;
  }
  double get _taxableAmount => _round2((_totalAmount - _discountApplied - _subscriptionDiscount - _rewardsUsed).clamp(0, 1 << 30).toDouble());
  double get _cgstAmount => _gstEnabled ? _round2(_taxableAmount * _cgstRate / 100) : 0;
  double get _sgstAmount => _gstEnabled ? _round2(_taxableAmount * _sgstRate / 100) : 0;
  double get _totalGst => _round2(_cgstAmount + _sgstAmount);
  double get _grandTotal => _round2(_taxableAmount + _totalGst);
  String _money(double v) => '₹${v.toStringAsFixed(v == v.roundToDouble() ? 0 : 2)}';

  Future<void> _loadCoupons() async {
    try {
      final ids = [widget.service.id, ..._selectedSubServiceIds, ..._extraServiceIds];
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
      .fold<int>(0, (sum, item) => sum + _minutes(item)) + _extraServices
      .fold<int>(0, (sum, item) => sum + _minutes(item));

  Future<void> _pickExtraServices() async {
    if (_otherServices.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No other services are available right now.')));
      return;
    }
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add another service'),
          content: SizedBox(
            width: double.maxFinite,
            child: ListView(
              shrinkWrap: true,
              children: _otherServices.map((item) => CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                value: _extraServiceIds.contains(item.id),
                onChanged: (checked) {
                  setDialogState(() {
                    if (checked == true) { _extraServiceIds.add(item.id); } else { _extraServiceIds.remove(item.id); }
                  });
                  setState(() {});
                },
                title: Text(item.name, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
                subtitle: Text(item.category, style: const TextStyle(fontSize: 11)),
                secondary: Text('+ ${rupees(_priceOf(item))}', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.flame, fontSize: 12)),
              )).toList(),
            ),
          ),
          actions: [
            TextButton(onPressed: () {
              Navigator.pop(ctx);
              _refreshCoupons(revalidate: true);
            }, child: const Text('Done')),
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _notes.dispose();
    _contactName.dispose();
    _contactPhone.dispose();
    _couponCtrl.dispose();
    super.dispose();
  }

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
    if (_recurringSelected && _recurringDays.isEmpty) {
      setState(() => _error = 'Select at least one repeat day for the recurring booking.');
      return;
    }
    if (_bookForOther) {
      if (_contactName.text.trim().length < 2) {
        setState(() => _error = 'Enter the name of the person who will be at the address.');
        return;
      }
      final rawPhone = _contactPhone.text.replaceAll(RegExp(r'\D'), '');
      final phone = rawPhone.length > 10 ? rawPhone.substring(rawPhone.length - 10) : rawPhone;
      if (!RegExp(r'^[6-9]\d{9}$').hasMatch(phone)) {
        setState(() => _error = 'Enter a valid 10-digit mobile number for the contact person.');
        return;
      }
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
        // Keep the address the customer chose exactly as saved. A fresh GPS
        // fix is used only as the dispatch origin to find nearby providers.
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
        'mode': _recurringSelected ? 'recurring' : (_scheduleSelected ? 'scheduled' : 'instant'),
        'date': _dateIso(_scheduleSelected ? _scheduledDate : DateTime.now()),
        'slot': _scheduleSelected ? _slot : 'ASAP',
        'amount': _totalAmount,
        'tierPreference': _tierPreference,
        if (_couponCode.isNotEmpty) 'couponCode': _couponCode,
        'selectedSubServiceIds': _selectedSubServiceIds.toList(),
        if (_extraServiceIds.isNotEmpty) 'extraServiceIds': _extraServiceIds.toList(),
        'bookFor': _bookForOther ? 'other' : 'self',
        if (_bookForOther) 'contactName': _contactName.text.trim(),
        if (_bookForOther) 'contactPhone': _contactPhone.text.replaceAll(RegExp(r'\D'), ''),
        if (_recurringSelected) 'recurringDays': _recurringDays.toList(),
        if (_useRewards) 'useRewards': true,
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
            icon: Icon(Icons.event_available_rounded, color: KColors.green, size: 38),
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
    final before = _addresses.map((a) => a.id).toSet();
    String? newId;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
        child: AddressForm(
          onSave: (body) async {
            final list = await Api.addAddress(user.id, body);
            for (final a in list) {
              if (!before.contains(a.id)) {
                newId = a.id;
                break;
              }
            }
            return true;
          },
        ),
      ),
    );
    if (ok != true) return;
    await _load();
    if (newId != null && mounted) {
      final match = _addresses.where((a) => a.id == newId);
      if (match.isNotEmpty) setState(() => _picked = match.first);
    }
  }

  Widget _billRow(String label, String value, {bool bold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(children: [
        Text(label, style: TextStyle(fontSize: bold ? 14 : 12.5, fontWeight: bold ? FontWeight.w500 : FontWeight.normal, color: bold ? KColors.text : KColors.muted)),
        const Spacer(),
        Text(value, style: TextStyle(fontSize: bold ? 16 : 12.5, fontWeight: bold ? FontWeight.w500 : FontWeight.normal, color: bold ? KColors.text : KColors.text)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.service;
    return Scaffold(
      appBar: AppBar(title: const Text('Review Your Booking')),
      body: _loading
          ? Center(child: CircularProgressIndicator(color: KColors.flame))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                CardBox(
                  child: Row(
                    children: [
                      IconBox(
                        icon: iconFor(s.icon.isEmpty ? s.category : s.icon),
                        color: KColors.flame,
                        size: 46,
                        iconSize: 24,
                        radius: 12,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(s.name,
                            style: const TextStyle(
                                fontWeight: FontWeight.w500, fontSize: 15.5)),
                      ),
                      Text(rupees(s.price),
                          style: TextStyle(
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
                        Expanded(child: Text('Services in this booking', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text))),
                        TextButton(
                          onPressed: _pickExtraServices,
                          child: Text('+ Add another service', style: TextStyle(color: KColors.blue)),
                        ),
                      ]),
                      Text('Book multiple services in one visit. The total bill includes all selected services.', style: TextStyle(fontSize: 11, color: KColors.muted)),
                      ..._extraServices.map((item) => Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Row(children: [
                          const Icon(Icons.check_circle, color: KColors.green, size: 17),
                          const SizedBox(width: 6),
                          Expanded(child: Text(item.name, style: const TextStyle(fontSize: 13))),
                          Text('+ ${rupees(_priceOf(item))}', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.flame, fontSize: 12.5)),
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            onPressed: () {
                              setState(() => _extraServiceIds.remove(item.id));
                              _refreshCoupons(revalidate: true);
                            },
                            icon: Icon(Icons.close, size: 16, color: KColors.muted),
                          ),
                        ]),
                      )),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                CardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [
                        Text('Service type', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(color: KColors.amber.withOpacity(.25), borderRadius: BorderRadius.circular(999)),
                          child: Text('Premium available', style: TextStyle(fontSize: 10, color: KColors.accent, fontWeight: FontWeight.w500)),
                        ),
                      ]),
                      const SizedBox(height: 8),
                      Wrap(spacing: 8, children: [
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
                      Text('Regular = standard verified Pros at the base price. Premium = branded Premium Pros at a higher rate.', style: TextStyle(fontSize: 11, color: KColors.muted, height: 1.35)),
                    ],
                  ),
                ),
                if (_subServices.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  CardBox(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Add related services to this booking',
                            style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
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
                          title: Text(item.name, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
                          subtitle: Text(item.duration.isEmpty ? 'Additional service' : item.duration, style: const TextStyle(fontSize: 11)),
                          secondary: Text('+ ${rupees(_priceOf(item))}', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.flame)),
                        )),
                        const Divider(height: 18),
                        Row(children: [
                          Text('Estimated time', style: TextStyle(fontSize: 12, color: KColors.muted)),
                          const Spacer(),
                          Text(_totalDuration > 0 ? '$_totalDuration min' : widget.service.duration,
                              style: const TextStyle(fontWeight: FontWeight.w500)),
                        ]),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                Text('Date & Time',
                                        style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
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
                      setState(() {
                        _scheduleSelected = true;
                        _recurringSelected = false;
                      });
                      _loadScheduledSlots();
                    },
                  ),
                  ChoiceChip(
                    label: const Text('Recurring'),
                    selected: _recurringSelected,
                    selectedColor: KColors.flame.withOpacity(.2),
                    onSelected: (_) => setState(() {
                      _recurringSelected = !_recurringSelected;
                      if (_recurringSelected) { _scheduleSelected = false; _slot = 'ASAP'; }
                    }),
                  ),
                ]),
                if (_recurringSelected) ...[
                  const SizedBox(height: 10),
                  Text('Repeat this service on selected days', style: TextStyle(fontSize: 12, color: KColors.muted)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 6, runSpacing: 6, children: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) {
                    final key = day.toLowerCase();
                    return FilterChip(
                      label: Text(day),
                      selected: _recurringDays.contains(key),
                      onSelected: (selected) => setState(() {
                        if (selected) { _recurringDays.add(key); } else { _recurringDays.remove(key); }
                      }),
                    );
                  }).toList()),
                ],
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
                    Text(_slotError!, style: TextStyle(color: KColors.red, fontSize: 12))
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
                    Text('Address',
                        style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                    const Spacer(),
                    TextButton(
                        onPressed: _addAddress,
                        child: Text('+ Add New',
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
                                            fontWeight: FontWeight.w500, fontSize: 14)),
                                    Text(a.oneLine,
                                        style: TextStyle(
                                            color: KColors.muted, fontSize: 12.5)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      )),
                const SizedBox(height: 8),
                Text('Notes for provider',
                                        style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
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
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text('Book for someone else', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                        subtitle: Text('Add the name and mobile number of the person at the address. The Pro will call them.', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
                        value: _bookForOther,
                        activeThumbColor: KColors.flame,
                        onChanged: (v) => setState(() => _bookForOther = v),
                      ),
                      if (_bookForOther) ...[
                        const SizedBox(height: 6),
                        TextField(controller: _contactName, decoration: const InputDecoration(labelText: 'Contact person name')),
                        const SizedBox(height: 10),
                        TextField(controller: _contactPhone, keyboardType: TextInputType.phone, maxLength: 10, decoration: const InputDecoration(labelText: 'Contact person mobile number', counterText: '')),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                CardBox(
                  child: (_user?.rewardsPoints ?? 0) > 0
                    ? SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        secondary: Icon(Icons.card_giftcard, color: KColors.flame),
                        title: Text('Use reward points', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                        subtitle: Text('${_user!.rewardsPoints} points available (1 point = ₹1, up to 20% of bill)', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
                        value: _useRewards,
                        activeThumbColor: KColors.flame,
                        onChanged: (v) => setState(() => _useRewards = v),
                      )
                    : Row(children: [
                        Icon(Icons.card_giftcard, color: KColors.flame, size: 20),
                        const SizedBox(width: 8),
                        Expanded(child: Text('Earn reward points on every completed booking. 1 point per ₹100 — use points on your next booking.', style: TextStyle(fontSize: 11.5, color: KColors.muted))),
                      ]),
                ),
                const SizedBox(height: 12),
                CardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Coupon', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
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
                          onPressed: (_couponBusy || _couponCode.isNotEmpty) ? null : () => _applyCoupon(),
                          style: FilledButton.styleFrom(backgroundColor: KColors.flame, foregroundColor: Colors.white),
                          child: Text(_couponCode.isNotEmpty ? 'Applied' : 'Apply'),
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
                      if (_subscriptionDiscount > 0)
                        _billRow('Kaamdaar Plus discount (10%)', '- ${_money(_subscriptionDiscount.toDouble())}'),
                      if (_rewardsUsed > 0)
                        _billRow('Reward points used', '- ${_money(_rewardsUsed.toDouble())}'),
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
                  Text(_error!, style: TextStyle(color: KColors.red, fontSize: 13)),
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