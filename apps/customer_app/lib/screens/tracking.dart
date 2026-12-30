/// Live dispatch tracking — searching → assigned → enroute → arrived →
library;
/// in progress → OTP confirm → completed, mirroring the web /track page.
import 'dart:async';
import 'dart:ui' show FontFeature;
import '../core/app_language.dart';
import 'dart:convert';
import 'package:image_picker/image_picker.dart';
import 'package:http/http.dart' as http;

import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:printing/printing.dart';
import 'package:flutter/services.dart';

import '../core/api.dart';
import '../core/models.dart';
import '../widgets/ad_placeholder.dart';
import '../core/theme.dart';
import 'service.dart' show BookingScreen;

class TrackScreen extends StatefulWidget {
  final String bookingId;
  const TrackScreen({super.key, required this.bookingId});

  @override
  State<TrackScreen> createState() => _TrackScreenState();
}

class _TrackScreenState extends State<TrackScreen> with WidgetsBindingObserver {
  BookingItem? _booking;
  SessionUser? _user;
  Timer? _poll;
  Timer? _ticker;
  bool _loading = true;
  bool _busy = false;
  bool _refreshing = false;
  String? _error;
  int _rating = 5;
  int _serviceRating = 5;
  int _tipAmount = 0;
  final _reviewText = TextEditingController();
  final _upiRef = TextEditingController();
  final _customTipCtrl = TextEditingController();
  Map<String, dynamic>? _savedReview;
  DateTime? _startedAt;
  final _complaintText = TextEditingController();
  final List<XFile> _complaintEvidence = [];
  bool _complaintBusy = false;
  bool _complaintSubmitted = false;
  bool _thanksPopupShown = false;
  String? _lastOtpDialogKey;
  List<ProviderItem> _nearbyProviders = [];
  int _lastNearbyFetchAt = 0;
  bool _nearbyLoading = false;
  bool _payOptionsOpen = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final b = _booking;
      final searching = b != null && b.status == 'dispatched' && b.dispatchFailedAt == null;
      if (_startedAt != null || searching) setState(() {});
    });
    _saveActiveTrackingId();
    _init();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // Re-fetch after unlock/app switching; keep the last good booking visible.
      unawaited(_refresh());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    _ticker?.cancel();
    _reviewText.dispose();
    _upiRef.dispose();
    _customTipCtrl.dispose();
    _complaintText.dispose();
    super.dispose();
  }

  Future<void> _saveActiveTrackingId({bool active = true}) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final ids = prefs.getStringList('kaamdaar_active_tracking_bookings') ?? <String>[];
      if (active) {
        if (!ids.contains(widget.bookingId)) ids.add(widget.bookingId);
      } else {
        ids.remove(widget.bookingId);
      }
      await prefs.setStringList('kaamdaar_active_tracking_bookings', ids);
      // Keep the legacy key for older app versions during rollout.
      if (active) {
        await prefs.setString('kaamdaar_active_tracking_booking', widget.bookingId);
      } else if (prefs.getString('kaamdaar_active_tracking_booking') == widget.bookingId) {
        if (ids.isEmpty) {
          await prefs.remove('kaamdaar_active_tracking_booking');
        } else {
          await prefs.setString('kaamdaar_active_tracking_booking', ids.last);
        }
      }
    } catch (_) {
      // Tracking still works if local persistence is unavailable.
    }
  }

  Future<void> _init() async {
    final user = await Api.restoreSession();
    if (!mounted) return;
    setState(() => _user = user);
    await _refresh();
    // poll while the booking is still live so the Pro's actions appear here
    _poll = Timer.periodic(const Duration(seconds: 4), (_) {
      final b = _booking;
      if (b == null || b.isLive || (b.status == 'completed' && b.paidAt == null)) _refresh();
    });
  }

  Future<void> _refresh() async {
    if (_refreshing) return;
    _refreshing = true;
    final user = _user;
    if (user == null) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'Please log in again.';
        });
      }
      _refreshing = false;
      return;
    }
    try {
      final b = await Api.booking(user.id, widget.bookingId);
      Map<String, dynamic>? savedReview;
      if (b != null && b.status == 'completed' && b.paidAt != null) {
        try { savedReview = await Api.getReview(widget.bookingId); } catch (_) { /* allow booking details to remain visible */ }
      }
      if (!mounted) return;
      await _saveActiveTrackingId(active: b?.isLive == true);
      final previousStatus = _booking?.status;
      final previousPaidAt = _booking?.paidAt;
      final previouslyFailed = _booking?.dispatchFailedAt != null;
      setState(() {
        _booking = b;
        if (b != null) _tipAmount = b.tipAmount;
        _error = b == null ? 'Booking not found.' : null;
        if (savedReview != null) {
          _savedReview = savedReview;
          _rating = ((savedReview['providerRating'] ?? savedReview['rating'] ?? 0) as num).toInt();
          _serviceRating = ((savedReview['serviceRating'] ?? 0) as num).toInt();
          _reviewText.text = (savedReview['text'] ?? '').toString();
        }
        _startedAt = b?.startedAt == null
            ? null
            : DateTime.fromMillisecondsSinceEpoch(b!.startedAt!);
      });
      if (b != null && b.status == 'dispatched' && b.dispatchFailedAt == null) {
        // Show nearby providers on the searching map.
        unawaited(_loadNearbyProviders(b));
      }
      if (mounted && b != null) {
        final otp = b.status == 'arrived' ? b.startOtp : b.status == 'pending_confirm' ? b.completeOtp : null;
        final otpKey = otp == null ? null : b.id + ':' + b.status + ':' + otp;
        if (otpKey != null && otpKey != _lastOtpDialogKey) {
          _lastOtpDialogKey = otpKey;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!mounted) return;
            showDialog<void>(
              context: context,
              barrierDismissible: true,
              builder: (ctx) => AlertDialog(
                icon: Icon(Icons.verified_user_outlined, color: KColors.flame, size: 34),
                title: Text(b.status == 'arrived' ? 'Service start OTP' : 'Work completion OTP'),
                content: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(b.status == 'arrived' ? 'Provider ko service start karne se pehle ye OTP batayein.' : 'Kaam verify karne ke liye provider ko ye OTP batayein.'),
                    const SizedBox(height: 18),
                    SelectableText(otp!, style: TextStyle(fontSize: 30, fontWeight: FontWeight.w500, letterSpacing: 7, color: KColors.text)),
                    const SizedBox(height: 12),
                    Text('Ye OTP 5 minute tak valid hai. Expire hone par naya OTP automatically generate hoga.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: KColors.muted)),
                  ],
                ),
                actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
              ),
            );
          });
        }
      }
      if (mounted && ((previousStatus != null && previousStatus != b?.status) ||
          (!previouslyFailed && b?.dispatchFailedAt != null))) {
        final message = b?.dispatchFailedAt != null
            ? (b?.dispatchFailedMessage.isNotEmpty == true ? b!.dispatchFailedMessage : 'No Nearby Provider Found')
            : b?.status == 'accepted'
                ? 'Professional ne aapki booking accept kar li hai.'
                : b?.status == 'enroute'
                    ? 'Professional aapki location ki taraf aa raha hai. Live location map par dekhein.'
                    : b?.status == 'arrived'
                        ? 'Professional aapke location par pahunch gaya hai.'
                        : b?.status == 'pending_confirm'
                            ? 'Work completion OTP aa gaya hai. Provider ko OTP batayein.'
                            : b?.status == 'completed'
                                ? 'Completion OTP verify ho gaya. Work complete!'
                                : null;
        if (message != null) ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(message)));
      }
      if (!_thanksPopupShown && previousPaidAt == null && b?.paidAt != null && mounted) {
        _thanksPopupShown = true;
        final prefs = await SharedPreferences.getInstance();
        final popupKey = 'kaamdaar_thanks_popup_${widget.bookingId}';
        if (prefs.getBool(popupKey) != true) {
          await prefs.setBool(popupKey, true);
          WidgetsBinding.instance.addPostFrameCallback((_) async {
            if (!mounted) return;
            await showDialog<void>(
              context: context,
              barrierDismissible: false,
              builder: (ctx) => AlertDialog(
                title: const Text('Thanks for choosing Kaamdaar!'),
                content: const Text('Your payment has been verified. Please rate the provider and service.'),
                actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
              ),
            );
          });
        }
      }
    } catch (e) {
      // A temporary DNS/network drop must not replace a valid tracking screen
      // with a full-page error. The next poll/resume will retry automatically.
      if (mounted && _booking == null) setState(() => _error = e.toString());
    } finally {
      _refreshing = false;
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadNearbyProviders(BookingItem b) async {
    if (_nearbyLoading) return;
    final now = DateTime.now().millisecondsSinceEpoch;
    if (now - _lastNearbyFetchAt < 10000) return;
    final lat = b.originLat ?? b.address.lat;
    final lng = b.originLng ?? b.address.lng;
    if (lat == null || lng == null || lat.abs() > 90 || lng.abs() > 180) return;
    _nearbyLoading = true;
    _lastNearbyFetchAt = now;
    try {
      final rows = await Api.nearby(b.serviceId, lat, lng, radiusKm: 5);
      if (mounted) setState(() => _nearbyProviders = rows);
    } catch (_) {
      // Keep the map usable if the nearby lookup fails temporarily.
    } finally {
      _nearbyLoading = false;
    }
  }

  bool _isSearching(BookingItem b) =>
      b.status == 'dispatched' && b.dispatchFailedAt == null;

  Future<void> _patch(Map<String, dynamic> patch) async {
    final user = _user, b = _booking;
    if (user == null || b == null) return;
    setState(() => _busy = true);
    try {
      final updated = await Api.updateBooking(user.id, b.id, patch);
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

  DateTime? _scheduledStart(BookingItem booking) {
    final dateParts = booking.date.split('-').map(int.tryParse).toList();
    if (dateParts.length != 3 || dateParts.any((part) => part == null)) return null;
    final match = RegExp(r'(\\d{1,2})(?::(\\d{2}))?\\s*(AM|PM)?', caseSensitive: false).firstMatch(booking.slot);
    if (match == null) return null;
    var hour = int.tryParse(match.group(1) ?? '') ?? -1;
    final minute = int.tryParse(match.group(2) ?? '0') ?? 0;
    final suffix = (match.group(3) ?? '').toUpperCase();
    if (hour < 0 || hour > 23 || minute > 59) return null;
    if (suffix == 'AM' && hour == 12) hour = 0;
    if (suffix == 'PM' && hour != 12) hour += 12;
    if (suffix.isNotEmpty && (hour < 0 || hour > 23)) return null;
    return DateTime(dateParts[0]!, dateParts[1]!, dateParts[2]!, hour, minute);
  }

  bool _canChangeScheduled(BookingItem booking) {
    if (booking.mode != 'scheduled' ||
        !['scheduled', 'accepted', 'dispatched'].contains(booking.status)) return false;
    final start = _scheduledStart(booking);
    return start != null && DateTime.now().isBefore(start.subtract(const Duration(hours: 2)));
  }

  Future<void> _rescheduleScheduledBooking(BookingItem booking) async {
    final address = booking.address;
    if (address.lat == null || address.lng == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Booking address location is missing. Please contact Admin.')),
      );
      return;
    }
    final now = DateTime.now();
    final selectedDate = await showDatePicker(
      context: context,
      firstDate: DateTime(now.year, now.month, now.day),
      lastDate: DateTime(now.year + 1, 12, 31),
      initialDate: DateTime(now.year, now.month, now.day + 1),
      helpText: 'Choose new service date',
    );
    if (!mounted || selectedDate == null) return;
    final date = '${selectedDate.year.toString().padLeft(4, '0')}-${selectedDate.month.toString().padLeft(2, '0')}-${selectedDate.day.toString().padLeft(2, '0')}';
    setState(() => _busy = true);
    try {
      final params = Uri(queryParameters: {
        'serviceId': booking.serviceId,
        'date': date,
        'lat': address.lat.toString(),
        'lng': address.lng.toString(),
      });
      final data = await Api.get('/api/booking-slots${params.toString()}');
      final slots = (data['slots'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .toList();
      if (!mounted) return;
      if (slots.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No available provider slots for this date. Please choose another date.')),
        );
        return;
      }
      final chosen = await showModalBottomSheet<Map<String, dynamic>>(
        context: context,
        isScrollControlled: true,
        builder: (ctx) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                                 Text('Available time slots', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w500, color: KColors.text)),
                const SizedBox(height: 12),
                ...slots.map((slot) => ListTile(
                  leading: Icon(Icons.schedule, color: KColors.flame),
                  title: Text('${slot['start']} – ${slot['end']}'),
                  subtitle: Text('${slot['availableProviderCount'] ?? 0} providers available'),
                  onTap: () => Navigator.pop(ctx, slot),
                )),
              ],
            ),
          ),
        ),
      );
      if (!mounted || chosen == null) return;
      final updated = await Api.updateBooking(_user!.id, booking.id, {
        'date': date,
        'slot': chosen['start'].toString(),
      });
      if (!mounted) return;
      setState(() => _booking = updated);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Booking rescheduled. Provider assignment will restart 5 hours before the new slot.')),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error.toString())));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancelScheduledBooking(BookingItem booking) async {
    final reason = await _pickCancelReason(
      title: 'Cancel scheduled booking?',
      note: 'You can cancel only until 2 hours before the selected slot. This action cannot be undone.',
    );
    if (reason == null || !mounted || _user == null) return;
    await _patch({'status': 'cancelled', 'cancellationReason': reason});
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Your scheduled booking has been cancelled.')),
      );
    }
  }

  Widget _scheduledControlsCard(BookingItem booking) {
    final start = _scheduledStart(booking);
    final cutoff = start?.subtract(const Duration(hours: 2));
    final canChange = _canChangeScheduled(booking);
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
                     Text('Scheduled booking', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          const SizedBox(height: 6),
          Text('Selected slot: ${booking.date} · ${booking.slot}'),
          if (cutoff != null) Text(
            canChange
              ? 'Reschedule or cancel before ${cutoff.toString().substring(0, 16)}'
              : 'The 2-hour change window has closed. Please contact Admin.',
            style: TextStyle(fontSize: 12, color: canChange ? KColors.muted : KColors.red),
          ),
          if (canChange) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(child: OutlinedButton.icon(
                  onPressed: _busy ? null : () => _rescheduleScheduledBooking(booking),
                  icon: const Icon(Icons.event_repeat),
                  label: const Text('Reschedule'),
                )),
                const SizedBox(width: 10),
                Expanded(child: FilledButton.tonalIcon(
                  onPressed: _busy ? null : () => _cancelScheduledBooking(booking),
                  icon: const Icon(Icons.cancel_outlined),
                  label: const Text('Cancel booking'),
                )),
              ],
            ),
          ],
          if (_busy) const LinearProgressIndicator(),
        ],
      ),
    );
  }

  Future<bool> _confirm(String title, String body) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: KColors.flame),
            child: const Text('Yes'),
          ),
        ],
      ),
    );
    return ok == true;
  }

  Future<String?> _pickCancelReason({String title = 'Cancel booking?', String note = 'The Professional will be notified immediately.'}) async {
    final reasons = [
      'Changed my mind',
      'Found a better price',
      'Booked by mistake',
      'Provider taking too long',
      'Other',
    ];
    String selected = reasons.first;
    final controller = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSt) => AlertDialog(
          title: Text(title),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(note, style: TextStyle(color: KColors.muted, fontSize: 12.5)),
            const SizedBox(height: 10),
            Text(KaamdaarLanguage.text('Why are you cancelling?', 'Kyon cancel kar rahe hain?'), style: TextStyle(color: KColors.muted, fontSize: 12.5)),
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 6, children: reasons.map((r) => ChoiceChip(
              label: Text(r),
              selected: selected == r,
              selectedColor: KColors.flame.withOpacity(.2),
              onSelected: (_) => setSt(() => selected = r),
            )).toList()),
            const SizedBox(height: 10),
            TextField(controller: controller, maxLines: 2, decoration: InputDecoration(labelText: KaamdaarLanguage.text('Additional note (optional)', 'Aur kuch (optional)'))),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(KaamdaarLanguage.text('Keep booking', 'Booking rehne dein'))),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: KColors.red),
              onPressed: () => Navigator.pop(ctx, selected + (controller.text.trim().isEmpty ? '' : ' — ' + controller.text.trim())),
              child: Text(KaamdaarLanguage.text('Cancel booking', 'Booking cancel karein')),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    return reason;
  }

  Future<void> _cancel() async {
    final reason = await _pickCancelReason();
    if (reason == null) return;
    await _patch({'status': 'cancelled', 'cancellationReason': reason});
  }


  @override
  Widget build(BuildContext context) {
    final b = _booking;
    return Scaffold(
      appBar: AppBar(
        title: Text(b == null ? 'Track Booking' : b.serviceName),
        actions: [
          if (b != null) IconButton(tooltip: 'Share booking', onPressed: () => _shareBooking(b), icon: const Icon(Icons.share_outlined)),
          IconButton(onPressed: _refresh, icon: const Icon(Icons.refresh)),
        ],
      ),
      body: _loading
          ? Center(child: CircularProgressIndicator(color: KColors.flame))
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(_error!.toLowerCase().contains('not found') ? Icons.search_off_rounded : Icons.error_outline, size: 48, color: KColors.textDim),
                        const SizedBox(height: 10),
                        Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: KColors.muted)),
                        const SizedBox(height: 14),
                        if (_error!.toLowerCase().contains('not found'))
                          GhostBtn(label: 'Go back', onPressed: () => Navigator.of(context).maybePop(), color: KColors.flame)
                        else
                          GhostBtn(label: 'Retry', onPressed: _refresh, color: KColors.flame),
                      ],
                    ),
                  ),
                )
              : b == null
                  ? Center(child: Text(KaamdaarLanguage.text('Booking not found', 'Booking not found', 'बुकिंग नहीं मिली')))
                  : RefreshIndicator(
                      onRefresh: _refresh,
                      child: ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          _statusCard(b),
                          if (b.dispatchFailedAt != null) ...[
                            const SizedBox(height: 14),
                            _bookingDetailsCard(b),
                          ],
                          if (_startedAt != null && ['in_progress', 'pending_confirm'].contains(b.status)) ...[
                            const SizedBox(height: 14),
                            _serviceTimerCard(),
                          ],
                          if (b.mode == 'scheduled' && ['scheduled', 'accepted', 'dispatched'].contains(b.status)) ...[
                            const SizedBox(height: 14),
                            _scheduledControlsCard(b),
                          ],
                          const SizedBox(height: 14),
                          _providerCard(b),
                          if (b.providerProfile != null &&
                              ['arrived', 'in_progress', 'pending_confirm', 'completed'].contains(b.status)) ...[
                            const SizedBox(height: 14),
                            _providerIdCard(b),
                          ],
                          if (['accepted', 'scheduled', 'enroute', 'arrived'].contains(b.status)) ...[
                            const SizedBox(height: 14),
                            _providerCartCard(b),
                          ],
                          if (['accepted', 'enroute', 'arrived', 'in_progress'].contains(b.status) && b.liveLat != null && b.liveLng != null && b.liveLat!.abs() <= 90 && b.liveLng!.abs() <= 180) ...[
                            const SizedBox(height: 14),
                            _liveMap(b),
                          ],
                          const SizedBox(height: 14),
                          _stepper(b),
                          const SizedBox(height: 14),
                          _addressCard(b),
                          if (!_isSearching(b)) ...[
                            const SizedBox(height: 14),
                            _complaintCard(b),
                          ],
                          if (b.status == 'in_progress' && b.additionalWorkProposal?['status'] == 'pending' && ((b.additionalWorkProposal?['expiresAt'] as num?)?.toInt() ?? 0) > DateTime.now().millisecondsSinceEpoch) ...[
                            const SizedBox(height: 14),
                            _additionalWorkCard(b),
                          ],
                          if (b.status == 'in_progress') ...[
                            const SizedBox(height: 14),
                            _providerCartCard(b),
                          ],
                          if (b.status == 'completed' && b.paidAt == null) ...[
                            const SizedBox(height: 14),
                            _paymentSelectionCard(b),
                          ],
                          if (b.status == 'completed') ...[
                            const SizedBox(height: 14),
                            _invoiceCard(b),
                            if (b.paidAt != null) ...[
                              const SizedBox(height: 14),
                              _reviewCard(),
                            ],
                          ],
                          const SizedBox(height: 90),
                        ],
                      ),
                    ),
      bottomNavigationBar: b == null || _loading
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                child: _actions(b),
              ),
            ),
    );
  }

  Future<void> _setTip(int amount) async {
    setState(() => _tipAmount = amount);
    await _patch({'tipAmount': amount});
  }

  Future<void> _pickCustomTip() async {
    _customTipCtrl.clear();
    final value = await showDialog<int>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Custom tip'),
        content: TextField(
          controller: _customTipCtrl,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(labelText: 'Tip amount (₹)', hintText: 'Up to 2000'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, int.tryParse(_customTipCtrl.text.trim()) ?? 0), child: const Text('Add tip')),
        ],
      ),
    );
    if (value == null) return;
    final tip = value < 0 ? 0 : (value > 2000 ? 2000 : value);
    await _setTip(tip);
  }

  Future<void> _submitPayment(BookingItem b) async {
    final selected = b.paymentMethod;
    if (selected != 'cash' && selected != 'upi') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Pehle Cash ya UPI choose karein.')),
      );
      return;
    }
    final ref = _upiRef.text.trim();
    await _patch({
      'paymentSubmitted': true,
      'paymentMethod': selected,
      if (_tipAmount != b.tipAmount) 'tipAmount': _tipAmount,
      if (ref.isNotEmpty) 'paymentReference': ref,
    });
    if (mounted && _booking?.paymentStatus == 'reported') {
      _upiRef.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Payment submit ho gaya. Provider ko notification bhej di gayi hai — verify karte hi invoice download active ho jayegi.')),
      );
    }
  }

  Widget _paymentSelectionCard(BookingItem b) {
    if (b.paymentStatus == 'verified' || b.paidAt != null) return const SizedBox.shrink();
    final selected = b.paymentMethod;
    final reported = b.paymentStatus == 'reported' || b.paymentStatus == 'disputed';
    final payable = b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble();
    final subtotal = b.subtotal > 0 ? b.subtotal : payable / 1.05;
    final totalGst = b.totalGst > 0 ? b.totalGst : (payable - subtotal);
    final profile = b.providerProfile;
    final upiId = profile?.upiId ?? '';
    final qrCode = profile?.upiQrCode ?? '';
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Payment', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          const SizedBox(height: 4),
          Text('Total payable: ${rupees(payable.round())}', style: const TextStyle(fontWeight: FontWeight.normal)),
          if (!reported) ...[
            const SizedBox(height: 10),
            Text('Add a tip for your professional', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: KColors.text)),
            const SizedBox(height: 6),
            Wrap(spacing: 8, runSpacing: 6, children: [
              for (final amount in [0, 20, 50, 100]) ChoiceChip(
                label: Text(amount == 0 ? 'No tip' : '₹$amount'),
                selected: _tipAmount == amount,
                selectedColor: KColors.flame.withOpacity(.2),
                onSelected: _busy ? null : (_) => _setTip(amount),
              ),
              ActionChip(
                avatar: Icon(Icons.edit, size: 14, color: KColors.flame),
                label: Text(_tipAmount > 0 && ![20, 50, 100].contains(_tipAmount) ? '₹$_tipAmount' : 'Custom'),
                onPressed: _busy ? null : _pickCustomTip,
              ),
            ]),
            if (_tipAmount > 0) Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text('Tip ₹$_tipAmount is added to the payable amount.', style: TextStyle(fontSize: 11, color: KColors.muted)),
            ),
          ],
          if (reported) ...[
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: KColors.flame.withValues(alpha: .08),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                  b.paymentStatus == 'disputed'
                      ? 'Payment Admin review mein hai.'
                      : b.paymentReportedBy.isNotEmpty && b.paymentReportedBy == b.userId
                          ? 'Payment submit ho gaya — provider confirmation pending hai. Provider ke confirm karte hi invoice download active ho jayegi.'
                          : KaamdaarLanguage.text('Payment reported by provider. Admin verification is pending.', 'Payment reported by provider. Admin verification is pending.', 'प्रोफेशनल ने भुगतान की जानकारी दी है। एडमिन की जाँच बाकी है।'),
                  style: TextStyle(color: KColors.green, fontWeight: FontWeight.normal, fontSize: 12.5),
                ),
                const SizedBox(height: 4),
                Text('Method: ${(b.paymentMethod ?? '—').toUpperCase()}', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
                if (b.paymentReference.isNotEmpty)
                  Text('Reference: ${b.paymentReference}', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
              ]),
            ),
          ] else if (!_payOptionsOpen && (selected == null || selected.isEmpty)) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: _busy ? null : () => setState(() => _payOptionsOpen = true),
                icon: const Icon(Icons.payments_outlined),
                label: const Text('Make Payment'),
              ),
            ),
          ] else ...[
            const SizedBox(height: 10),
            Text('Cash ya UPI choose karein:', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _busy ? null : () => _patch({'paymentMethod': 'cash'}),
                    style: OutlinedButton.styleFrom(
                      backgroundColor: selected == 'cash' ? KColors.flame.withValues(alpha: .10) : null,
                      side: BorderSide(color: selected == 'cash' ? KColors.flame : KColors.muted.withValues(alpha: .35)),
                    ),
                    icon: const Icon(Icons.payments_outlined),
                    label: const Text('Cash'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton.icon(
                    onPressed: _busy ? null : () => _patch({'paymentMethod': 'upi'}),
                    style: FilledButton.styleFrom(
                      backgroundColor: selected == 'upi' ? KColors.flame : KColors.muted.withValues(alpha: .55),
                    ),
                    icon: const Icon(Icons.qr_code_2),
                    label: const Text('UPI'),
                  ),
                ),
              ],
            ),
            if (selected == 'upi') ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: KColors.flame.withOpacity(.06),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: KColors.flame.withOpacity(.3)),
                ),
                child: Column(children: [
                  Text('Scan & pay ${rupees(payable.round())}',
                      style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                  const SizedBox(height: 4),
                  Text('Amount QR mein pehle se bhara hua hai — ${profile?.name ?? b.providerName}',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 11.5, color: KColors.muted)),
                  if (upiId.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Image.network(
                        '${Api.baseUrl}/api/bookings/${b.id}/payment-qr?v=${payable.toStringAsFixed(2)}',
                        width: 200,
                        height: 200,
                        fit: BoxFit.contain,
                        errorBuilder: (_, __, ___) => Padding(
                          padding: const EdgeInsets.all(12),
                          child: Text('Amount QR load nahi hua. Provider QR scan karein ya UPI ID use karein.',
                              textAlign: TextAlign.center, style: TextStyle(fontSize: 11.5, color: KColors.red)),
                        ),
                      ),
                    ),
                  ],
                  if (qrCode.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text('Provider ka uploaded QR', style: TextStyle(fontSize: 11, color: KColors.muted)),
                    const SizedBox(height: 4),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: Image.network(
                        Api.assetUrl(qrCode),
                        width: 120,
                        height: 120,
                        fit: BoxFit.contain,
                        errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                      ),
                    ),
                  ],
                  if (upiId.isEmpty && qrCode.isEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text('Provider ka UPI QR upload pending hai. Cash choose karein ya support se sampark karein.',
                          style: TextStyle(fontSize: 12, color: KColors.red)),
                    ),
                  if (upiId.isNotEmpty || qrCode.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text('Payable amount: ${rupees(payable.round())}${upiId.isNotEmpty ? ' • UPI ID: $upiId' : ''}',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: KColors.text)),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _upiRef,
                      decoration: const InputDecoration(
                        labelText: 'UPI transaction / reference ID (optional)',
                        hintText: 'Payment ke baad UTR / reference ID',
                      ),
                    ),
                  ],
                ]),
              ),
            ] else if (selected == 'cash') ...[
              const SizedBox(height: 10),
              Text('Cash mein ${rupees(payable.round())} provider ko dein, phir neeche Payment dabayein.',
                  style: TextStyle(fontSize: 11.5, color: KColors.muted)),
            ],
            if (selected != null && selected.isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: KColors.bg,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: KColors.muted.withValues(alpha: .25)),
                ),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Payment Invoice', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                  const Divider(height: 18),
                  _row('Base amount', rupees(subtotal.round())),
                  if (totalGst > 0) _row('GST (5%)', rupees(totalGst.round())),
                  const Divider(height: 18),
                  _row('Total payable', rupees(payable.round()), bold: true),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: _busy ? null : () => _submitPayment(b),
                      icon: const Icon(Icons.check_circle_outline),
                      label: const Text('Payment'),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text('Payment dabate hi provider ko notification jayega ki customer ne payment kar diya hai. Provider verify karte hi invoice download/share active ho jayegi.',
                      style: TextStyle(fontSize: 10.5, color: KColors.muted)),
                ]),
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _bookingDetailsCard(BookingItem b) {
    final subtotal = b.subtotal > 0 ? b.subtotal : (b.grandTotal > 0 ? b.grandTotal / 1.05 : b.amount / 1.05);
    final gst = b.totalGst > 0 ? b.totalGst : ((b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble()) - subtotal);
    final total = b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble();
    return CardBox(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Booking details', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
        const Divider(height: 20),
        _row('Service', b.serviceName),
        _row('Date & slot', '${b.date} • ${b.slot}'),
        _row('Address', b.address.oneLine),
        _row('Base price', rupees(subtotal.round())),
        _row('GST (5%)', rupees(gst.round())),
        _row('Total', rupees(total.round()), bold: true),
      ]),
    );
  }

  Widget _actions(BookingItem b) {
    if (b.isLive && !['in_progress', 'pending_confirm'].contains(b.status)) {
      return Row(
        children: [
          Expanded(
            child: SizedBox(
              height: 50,
              child: OutlinedButton(
                onPressed: _busy ? null : _cancel,
                style: OutlinedButton.styleFrom(
                  foregroundColor: KColors.red,
                  side: BorderSide(color: KColors.red.withOpacity(.5)),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                child: const Text('Cancel Booking',
                    style: TextStyle(fontWeight: FontWeight.normal)),
              ),
            ),
          ),
        ],
      );
    }
    if (b.status == 'completed' || b.status == 'cancelled' || b.dispatchFailedAt != null) {
      return Row(children: [
        Expanded(
          child: SizedBox(
            height: 50,
            child: OutlinedButton(
              onPressed: () => Navigator.of(context).pop(),
              style: OutlinedButton.styleFrom(
                foregroundColor: KColors.text,
                side: BorderSide(color: KColors.border),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              child: const Text('Back to Home'),
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: SizedBox(
            height: 50,
            child: FilledButton.icon(
              onPressed: () => _bookAgain(b),
              style: FilledButton.styleFrom(
                backgroundColor: KColors.flame,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              icon: const Icon(Icons.replay_rounded, size: 18),
              label: const Text('Book Again'),
            ),
          ),
        ),
      ]);
    }
    return GhostBtn(
      label: 'Back to Home',
      onPressed: () => Navigator.of(context).pop(),
      color: KColors.text,
    );
  }

  Future<void> _bookAgain(BookingItem b) async {
    try {
      final catalogue = await Api.catalog();
      ServiceItem? service;
      for (final item in catalogue) {
        if (item.id == b.serviceId) { service = item; break; }
      }
      if (!mounted) return;
      if (service == null) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('This service is no longer available.')));
        return;
      }
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => BookingScreen(service: service!)));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  Future<void> _shareBooking(BookingItem b) async {
    final text = 'Kaamdaar booking ${b.id}\nService: ${b.serviceName}\nDate: ${b.date} • ${b.slot}\nStatus: ${b.status}\nAmount: ${rupees((b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble()).round())}\nAddress: ${b.address.oneLine}';
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Booking details copied. Paste in WhatsApp to share with family.')));
    }
  }

  Widget _serviceTimerCard() {
    final started = _startedAt;
    if (started == null) return const SizedBox.shrink();
    final diff = Api.serverNow.difference(started);
    final elapsed = diff.isNegative ? Duration.zero : diff;
    final h = elapsed.inHours.toString().padLeft(2, '0');
    final m = (elapsed.inMinutes % 60).toString().padLeft(2, '0');
    final s = (elapsed.inSeconds % 60).toString().padLeft(2, '0');
    return CardBox(
      child: Row(children: [
        IconBox(icon: Icons.timer_outlined, color: KColors.flame, size: 44, iconSize: 22, radius: 13, tint: 0.10),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                     Text('Service timer', style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          SizedBox(height: 2),
          Text('Synced with your professional\'s work start time',
            style: TextStyle(fontSize: 11, color: KColors.muted)),
        ])),
        Text('$h:$m:$s',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w500, color: KColors.flame, fontFeatures: [FontFeature.tabularFigures()])),
      ]),
    );
  }

  Widget _statusCard(BookingItem b) {
    final searching = b.status == 'dispatched' && b.dispatchFailedAt == null;
    if (b.dispatchFailedAt != null) {
      return Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: const Color(0xFF4A2B2E), borderRadius: BorderRadius.circular(20), border: Border.all(color: KColors.red.withOpacity(.3))),
        child: Column(children: [
          Icon(Icons.error_outline, color: KColors.red, size: 42),
          const SizedBox(height: 10),
          Text(b.dispatchFailedMessage == 'No Nearby Provider Found' ? 'No Nearby Provider Found' : 'We’re sorry — no professional accepted your booking', textAlign: TextAlign.center, style: TextStyle(color: KColors.red, fontSize: 16, fontWeight: FontWeight.normal)),
          const SizedBox(height: 8),
          Text(b.dispatchFailedMessage.isNotEmpty ? b.dispatchFailedMessage : 'Maaf kijiye, 5 minute tak koi professional aapki booking accept nahi kar saka. Kripya dobara booking karein ya support se sampark karein.', textAlign: TextAlign.center, style: TextStyle(color: KColors.muted, fontSize: 13)),
        ]),
      );
    }
    if (searching) {
      return Column(children: [
        _searchingMapCard(b),
        const SizedBox(height: 12),
        _searchingInfoCard(b),
      ]);
    }
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: searching
              ? [KColors.blue, const Color(0xFF1D4ED8)]
              : [KColors.navy, const Color(0xFF173A6B)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        children: [
          if (searching) ...[
            const _Pulse(),
            const SizedBox(height: 14),
            const Text('Searching for nearby providers…',
                style: TextStyle(
                    color: Colors.white, fontSize: 17, fontWeight: FontWeight.normal)),
            const SizedBox(height: 6),
            Text(
                b.dispatchRadiusKm > 0
                    ? '${b.dispatchRingKm.clamp(1, 5)} km ring ke providers ko request bheji ja rahi hai.'
                    : 'Nearby professionals are being contacted ring by ring.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white.withOpacity(.78), fontSize: 12.5)),
            const SizedBox(height: 10),
            Text('Search time left: ${_dispatchRemaining(b)}',
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.normal, fontSize: 14)),
            const SizedBox(height: 8),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              const Icon(Icons.radar, color: Colors.white70, size: 16),
              const SizedBox(width: 6),
              Text('Search radius: ${b.dispatchRingKm.clamp(1, 5)} / 5 km',
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.normal, fontSize: 12)),
              const SizedBox(width: 14),
              const Icon(Icons.notifications_active_outlined, color: Colors.white70, size: 16),
              const SizedBox(width: 5),
              Text('${b.dispatchNotifiedTotal} providers notified',
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.normal, fontSize: 12)),
            ]),
          ] else ...[
            Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(.12),
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white.withOpacity(.2), width: 1.5),
              ),
              child: Icon(
                b.status == 'completed'
                    ? Icons.check_circle
                    : b.status == 'cancelled'
                        ? Icons.cancel
                        : b.status == 'pending_confirm'
                            ? Icons.verified_user
                            : Icons.local_shipping,
                color: b.status == 'cancelled' ? KColors.red : KColors.flame,
                size: 38,
              ),
            ),
            const SizedBox(height: 10),
            Text(
              kStatusLabels[b.status] ?? b.status,
              style: const TextStyle(
                  color: Colors.white, fontSize: 17, fontWeight: FontWeight.normal),
            ),
            const SizedBox(height: 6),
            Text(
              kStatusActivity[b.status] ?? '',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white.withOpacity(.78), fontSize: 12.5),
            ),
            if (b.etaMinutes > 0 &&
                (b.status == 'accepted' || b.status == 'enroute')) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                decoration: BoxDecoration(color: KColors.card.withOpacity(.14),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text('Arriving in ~${b.etaMinutes} min',
                    style: const TextStyle(
                        color: Colors.white, fontWeight: FontWeight.normal, fontSize: 12.5)),
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _providerCard(BookingItem b) {
    final p = b.providerProfile;
    if (b.dispatchFailedAt != null && p == null) {
      return CardBox(
        child: Row(
          children: [
            IconBox(icon: Icons.location_off_outlined, color: KColors.red, size: 40, iconSize: 20, radius: 11),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'No provider was assigned to this booking. Your booking details and amount are shown above.',
                style: TextStyle(color: KColors.muted, fontSize: 12.5),
              ),
            ),
          ],
        ),
      );
    }
    if (p == null) {
      return CardBox(
        child: Row(
          children: [
            IconBox(icon: Icons.info_outline, color: KColors.blue, size: 40, iconSize: 20, radius: 11),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'We are notifying verified professionals near you. You will see your Pro here the moment one accepts.',
                style: TextStyle(color: KColors.muted, fontSize: 12.5),
              ),
            ),
          ],
        ),
      );
    }
    final photoUrl = Api.assetUrl(p.profilePhoto);
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
        children: [
          CircleAvatar(
            radius: 28,
            backgroundColor: KColors.cardAlt,
            backgroundImage: photoUrl.isNotEmpty ? NetworkImage(photoUrl) : null,
            child: photoUrl.isEmpty
                ? Text(p.name.isEmpty ? 'P' : p.name[0].toUpperCase(),
                    style: TextStyle(
                        fontWeight: FontWeight.w500, fontSize: 20, color: KColors.text))
                : null,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(p.name,
                    style: const TextStyle(fontWeight: FontWeight.normal, fontSize: 15)),
                const SizedBox(height: 2),
                Row(
                  children: [
                    Icon(Icons.star, size: 14, color: KColors.amber),
                    Text(' ${p.rating.toStringAsFixed(1)}',
                        style: const TextStyle(
                            fontWeight: FontWeight.normal, fontSize: 12.5)),
                    Text(' • ${p.jobs} jobs',
                        style: TextStyle(color: KColors.muted, fontSize: 12)),
                  ],
                ),
                if (p.verified)
                  Padding(
                    padding: EdgeInsets.only(top: 4),
                    child: Text(KaamdaarLanguage.text('Verified • Background checked', 'Verified • Background checked', 'सत्यापित • बैकग्राउंड जाँच पूरी'),
                        style: TextStyle(color: KColors.green, fontSize: 11.5)),
                  ),
              ],
            ),
          ),
          IconButton(
            onPressed: () => ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text(KaamdaarLanguage.text('Calling is enabled after assignment', 'Calling is enabled after assignment', 'बुकिंग मिलने के बाद कॉल कर सकते हैं'))),
            ),
            icon: Icon(Icons.call, color: KColors.green),
          ),
        ],
          ),
          if (p.policeVerified) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                Icon(Icons.verified_user_rounded, color: KColors.green, size: 18),
                const SizedBox(width: 6),
                Expanded(
                  child: Text('Police verified professional',
                      style: TextStyle(color: KColors.green, fontSize: 12.5, fontWeight: FontWeight.w500)),
                ),
                if (p.policeVerificationDoc.isNotEmpty)
                  TextButton.icon(
                    onPressed: () => _openPoliceCertificate(p.policeVerificationDoc),
                    icon: const Icon(Icons.badge_outlined, size: 16),
                    label: const Text('View certificate', style: TextStyle(fontSize: 12)),
                    style: TextButton.styleFrom(foregroundColor: KColors.flame, padding: const EdgeInsets.symmetric(horizontal: 8)),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  /// Provider ID card, shown to the customer once the Pro has arrived at the
  /// service location. Same details as the Pro's own ID card in the Pro app.
  Widget _providerIdCard(BookingItem b) {
    final p = b.providerProfile!;
    final tail = p.id.replaceAll(RegExp(r'[^A-Za-z0-9]'), '');
    final idNumber = 'KMD-PRO-${(tail.length > 6 ? tail.substring(tail.length - 6) : tail).toUpperCase()}';
    final photoUrl = Api.assetUrl(p.profilePhoto);
    return CardBox(
      padding: const EdgeInsets.all(0),
      child: Column(children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 18),
          decoration: const BoxDecoration(
            borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
            gradient: LinearGradient(
              colors: [Color(0xFF071B30), Color(0xFF0E2E52), Color(0xFF12406F)],
              begin: Alignment.centerLeft,
              end: Alignment.centerRight,
            ),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('KAAMDAAR', style: TextStyle(fontSize: 10, letterSpacing: 3, color: Color(0xFF6B9BD1))),
                  Text('PROFESSIONAL ID CARD', style: TextStyle(fontSize: 13, fontWeight: FontWeight.normal, color: Colors.white)),
                ]),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(999),
                  color: const Color(0x2EFBBF24),
                  border: Border.all(color: const Color(0x99FBBF24)),
                ),
                child: const Text('Verified Pro', style: TextStyle(fontSize: 9, color: Color(0xFFFCD34D))),
              ),
            ]),
            const SizedBox(height: 14),
            Row(children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: photoUrl.isNotEmpty
                    ? Image.network(photoUrl, width: 66, height: 66, fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => _idCardPhotoFallback(p.name))
                    : _idCardPhotoFallback(p.name),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(p.name, style: const TextStyle(fontSize: 17, color: Colors.white, fontWeight: FontWeight.normal), maxLines: 2, overflow: TextOverflow.ellipsis),
                  const SizedBox(height: 3),
                  Text(idNumber, style: const TextStyle(fontSize: 10.5, letterSpacing: 1.1, color: Color(0xFFFDE68A), fontFamily: 'monospace')),
                  const SizedBox(height: 6),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    _idBadge(p.verified ? 'ID Verified' : 'ID Pending', p.verified ? const Color(0xFF34D399) : Colors.white70),
                    _idBadge(p.policeVerified ? 'Police Verified' : 'Police Pending', p.policeVerified ? const Color(0xFF7DD3FC) : Colors.white70),
                  ]),
                ]),
              ),
            ]),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _idInfo('Mobile', p.phone.isEmpty ? '—' : p.phone),
                const SizedBox(height: 6),
                _idInfo('Email', p.email.isEmpty ? '—' : p.email),
                const SizedBox(height: 6),
                _idInfo('Emergency Contact', p.emergencyContact.isEmpty ? '—' : p.emergencyContact),
                const SizedBox(height: 6),
                _idInfo('Service', b.serviceName),
              ]),
            ),
            if (p.qrCode.isNotEmpty) ...[
              const SizedBox(width: 10),
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(color: KColors.cardAlt, borderRadius: BorderRadius.circular(12), border: Border.all(color: KColors.border)),
                child: Column(children: [
                  Image.network(
                    '${Api.baseUrl}/api/providers/qr/${Uri.encodeComponent(p.qrCode)}',
                    width: 84, height: 84, fit: BoxFit.contain,
                    errorBuilder: (_, __, ___) => const SizedBox(width: 84, height: 84, child: Center(child: Icon(Icons.qr_code_2, size: 48, color: Color(0xFF94A3B8)))),
                  ),
                  const SizedBox(height: 4),
                  Text('SCAN TO VERIFY', style: TextStyle(fontSize: 7.5, letterSpacing: 1, color: KColors.muted)),
                ]),
              ),
            ],
          ]),
        ),
      ]),
    );
  }

  Widget _idCardPhotoFallback(String name) => Container(
    width: 66, height: 66,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      color: const Color(0x26FFFFFF),
      borderRadius: BorderRadius.circular(14),
      border: Border.all(color: const Color(0xFF6B9BD1), width: 2),
    ),
    child: Text(name.isEmpty ? 'P' : name[0].toUpperCase(), style: const TextStyle(fontSize: 24, color: Color(0xFFFCD34D))),
  );

  Widget _idBadge(String label, Color color) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
    decoration: BoxDecoration(color: color.withValues(alpha: .18), borderRadius: BorderRadius.circular(999)),
    child: Text(label, style: TextStyle(fontSize: 9.5, color: color)),
  );

  Widget _idInfo(String label, String value) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text(label.toUpperCase(), style: TextStyle(fontSize: 8.5, letterSpacing: .8, color: KColors.muted)),
    const SizedBox(height: 1),
    Text(value, style: TextStyle(fontSize: 12, color: KColors.text)),
  ]);

  Future<void> _openPoliceCertificate(String url) async {
    final full = Api.assetUrl(url);
    if (full.isEmpty) return;
    try {
      final res = await http.get(Uri.parse(full), headers: await Api.authHeaders());
      if (res.statusCode != 200) throw Exception('Could not load certificate');
      if (!mounted) return;
      final isPdf = (res.headers['content-type'] ?? '').toLowerCase().contains('pdf') || full.toLowerCase().endsWith('.pdf');
      await showDialog<void>(
        context: context,
        builder: (ctx) => Dialog(
          insetPadding: const EdgeInsets.all(16),
          backgroundColor: KColors.card,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 6, 8),
                child: Row(
                  children: [
                    Icon(Icons.verified_user_rounded, color: KColors.flame, size: 20),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text('Police verification certificate',
                          style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500)),
                    ),
                    IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                  ],
                ),
              ),
              Flexible(
                child: isPdf
                    ? SizedBox(
                        height: 460,
                        child: PdfPreview(
                          build: (_) async => res.bodyBytes,
                          canDebug: false,
                          canChangePageFormat: false,
                          canChangeOrientation: false,
                          allowSharing: false,
                          allowPrinting: false,
                          pdfFileName: 'police-verification.pdf',
                        ),
                      )
                    : InteractiveViewer(
                        maxScale: 4,
                        child: Image.memory(res.bodyBytes, fit: BoxFit.contain),
                      ),
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
      );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not load the certificate. Please try again.')),
        );
      }
    }
  }

  String _dispatchRemaining(BookingItem b) {
    final deadline = b.dispatchDeadlineAt ?? (b.createdAt + 5 * 60 * 1000);
    final seconds = ((deadline - Api.serverNow.millisecondsSinceEpoch) / 1000).ceil().clamp(0, 300);
    return '${(seconds ~/ 60).toString().padLeft(2, '0')}:${(seconds % 60).toString().padLeft(2, '0')}';
  }

  Widget _searchingMapCard(BookingItem b) {
    final lat = b.originLat ?? b.address.lat;
    final lng = b.originLng ?? b.address.lng;
    final hasPoint = lat != null && lng != null && lat.isFinite && lng.isFinite && lat.abs() <= 90 && lng.abs() <= 180;
    final center = hasPoint ? LatLng(lat, lng) : const LatLng(26.9124, 75.7873);
    final providers = _nearbyProviders
        .where((p) => p.lat.isFinite && p.lng.isFinite && p.lat != 0 && p.lng != 0 && p.lat.abs() <= 90 && p.lng.abs() <= 180)
        .toList();
    return ClipRRect(
      borderRadius: BorderRadius.circular(22),
      child: Container(
        height: 310,
        decoration: BoxDecoration(
          color: KColors.cardAlt,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: KColors.border),
        ),
        child: Stack(children: [
          FlutterMap(
            options: MapOptions(
              initialCenter: center,
              initialZoom: 14,
              interactionOptions: const InteractionOptions(flags: InteractiveFlag.none),
            ),
            children: [
              TileLayer(
                urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                userAgentPackageName: 'com.kaamdaar.kaamdaar_customer',
              ),
              MarkerLayer(markers: [
                Marker(
                  point: center,
                  width: 96,
                  height: 96,
                  child: const _RadarPulse(),
                ),
                ...providers.map((p) => Marker(
                  point: LatLng(p.lat, p.lng),
                  width: 38,
                  height: 38,
                  child: Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      border: Border.all(color: KColors.green, width: 2),
                      boxShadow: [BoxShadow(color: Colors.black.withOpacity(.18), blurRadius: 8, offset: const Offset(0, 3))],
                    ),
                    child: Center(
                      child: Text(
                        p.name.trim().isEmpty ? 'P' : p.name.trim()[0].toUpperCase(),
                        style: const TextStyle(color: KColors.green, fontSize: 13, fontWeight: FontWeight.w800),
                      ),
                    ),
                  ),
                )),
              ]),
              const RichAttributionWidget(attributions: [TextSourceAttribution('© OpenStreetMap contributors')]),
            ],
          ),
          Positioned(
            top: 12, left: 12, right: 12,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: KColors.card.withOpacity(.96),
                borderRadius: BorderRadius.circular(14),
                boxShadow: [BoxShadow(color: Colors.black.withOpacity(.16), blurRadius: 12, offset: const Offset(0, 4))],
              ),
              child: Row(children: [
                const SizedBox(
                  width: 18, height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2.2, color: KColors.flame),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Searching nearby providers…',
                        style: TextStyle(color: KColors.text, fontSize: 13, fontWeight: FontWeight.w500)),
                    const SizedBox(height: 2),
                    Text(
                      providers.isNotEmpty
                          ? '${providers.length} provider${providers.length == 1 ? '' : 's'} nearby • map par dikh rahe hain'
                          : 'Aapke aas-paas ke providers dekhe ja rahe hain',
                      style: TextStyle(color: KColors.muted, fontSize: 10.5),
                    ),
                  ]),
                ),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _searchingInfoCard(BookingItem b) {
    return CardBox(
      child: Column(
        children: [
          Row(children: [
            Container(
              width: 42, height: 42,
              decoration: BoxDecoration(color: KColors.flame.withOpacity(.12), borderRadius: BorderRadius.circular(13)),
              child: const Icon(Icons.radar_rounded, color: KColors.flame, size: 23),
            ),
            const SizedBox(width: 11),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Searching for nearby providers…',
                    style: TextStyle(color: KColors.text, fontSize: 15, fontWeight: FontWeight.w500)),
                const SizedBox(height: 3),
                Text(
                  b.dispatchRadiusKm > 0
                      ? '${b.dispatchRingKm.clamp(1, 5)} km ring ke providers ko request bheji ja rahi hai.'
                      : 'Nearby professionals ko ring by ring request bheji ja rahi hai.',
                  style: TextStyle(color: KColors.muted, fontSize: 11.5, height: 1.35),
                ),
              ]),
            ),
          ]),
          const SizedBox(height: 14),
          Row(children: [
            _searchStat(Icons.timer_outlined, 'Time left', _dispatchRemaining(b)),
            const SizedBox(width: 8),
            _searchStat(Icons.radar_rounded, 'Radius', '${b.dispatchRingKm.clamp(1, 5)} / 5 km'),
            const SizedBox(width: 8),
            _searchStat(Icons.notifications_active_outlined, 'Notified', '${b.dispatchNotifiedTotal}'),
          ]),
        ],
      ),
    );
  }

  Widget _searchStat(IconData icon, String label, String value) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        decoration: BoxDecoration(color: KColors.cardAlt.withOpacity(.8), borderRadius: BorderRadius.circular(13)),
        child: Column(children: [
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            Icon(icon, size: 14, color: KColors.flame),
            const SizedBox(width: 4),
            Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 10, color: KColors.muted))),
          ]),
          const SizedBox(height: 4),
          Text(value, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: KColors.text)),
        ]),
      ),
    );
  }

  Widget _liveMap(BookingItem b) {
    final provider = LatLng(b.liveLat!, b.liveLng!);
    final customerLat = b.address.lat;
    final customerLng = b.address.lng;
    final hasDestination = customerLat != null && customerLng != null && customerLat.abs() <= 90 && customerLng.abs() <= 180;
    final destination = hasDestination ? LatLng(customerLat, customerLng) : provider;
    final center = LatLng((provider.latitude + destination.latitude) / 2, (provider.longitude + destination.longitude) / 2);
    final age = b.pingAt == null ? null : DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(b.pingAt!)).inSeconds.clamp(0, 9999);
    return CardBox(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Professional live location',                  style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
        const SizedBox(height: 4),
        Row(children: [
          Icon(Icons.my_location, color: KColors.green, size: 15),
          const SizedBox(width: 5),
          Expanded(child: Text(age == null ? 'Location received' : 'Updated $age sec ago', style: TextStyle(fontSize: 11.5, color: KColors.muted))),
          if (b.etaMinutes > 0 && (b.status == 'accepted' || b.status == 'enroute'))
            Text('ETA ~${b.etaMinutes} min', style: TextStyle(fontSize: 12, fontWeight: FontWeight.normal, color: KColors.green)),
        ]),
        const SizedBox(height: 10),
        SizedBox(height: 250, child: ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: FlutterMap(
            key: ValueKey('provider-live-${b.liveLat}-${b.liveLng}'),
            options: MapOptions(initialCenter: center, initialZoom: 14),
            children: [
              TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.kaamdaar.kaamdaar_customer'),
              MarkerLayer(markers: [
                Marker(point: provider, width: 46, height: 46, child: Icon(Icons.two_wheeler, color: KColors.blue, size: 34)),
                if (hasDestination) Marker(point: destination, width: 46, height: 46, child: Icon(Icons.location_on, color: KColors.red, size: 38)),
              ]),
              RichAttributionWidget(attributions: [TextSourceAttribution('© OpenStreetMap contributors')]),
            ],
          ),
        )),
      ]),
    );
  }

  Widget _stepper(BookingItem b) {
    const steps = ['Assigned', 'On Way', 'Arrived', 'Started', 'Completed'];
    int active = 0;
    if (b.status == 'accepted' || b.status == 'scheduled') active = 0;
    if (b.status == 'enroute') active = 1;
    if (b.status == 'arrived') active = 2;
    if (b.status == 'in_progress' || b.status == 'pending_confirm') active = 3;
    if (b.status == 'completed') active = 4;
    return CardBox(
      child: Row(
        children: steps.asMap().entries.map((e) {
          final done = e.key <= active;
          return Expanded(
            child: Column(
              children: [
                Row(
                  children: [
                    if (e.key > 0)
                      Expanded(
                          child: Container(
                              height: 2,
                              color: done ? KColors.flame : KColors.border)),
                    Container(
                      height: 14,
                      width: 14,
                      decoration: BoxDecoration(
                        color: done ? KColors.flame : Colors.white,
                        shape: BoxShape.circle,
                        border: Border.all(
                            color: done ? KColors.flame : KColors.border,
                            width: 2),
                      ),
                    ),
                    if (e.key < steps.length - 1)
                      Expanded(
                          child: Container(
                              height: 2,
                              color: e.key < active
                                  ? KColors.flame
                                  : KColors.border)),
                  ],
                ),
                const SizedBox(height: 6),
                Text(e.value,
                    style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: done ? FontWeight.normal : FontWeight.normal,
                        color: done ? KColors.accent : KColors.textDim)),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _addressCard(BookingItem b) {
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Service Address',
                               style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          const SizedBox(height: 6),
          Text(b.address.oneLine,
              style: TextStyle(color: KColors.muted, fontSize: 12.5)),
          const Divider(height: 22),
          Row(
            children: [
              Icon(Icons.event, size: 16, color: KColors.muted),
              const SizedBox(width: 6),
              Text('${b.date} • ${b.slot}',
                  style: TextStyle(fontSize: 12.5, color: KColors.muted)),
              const Spacer(),
              StatusChip(status: b.status),
            ],
          ),
          if (b.contactName.isNotEmpty || b.contactPhone.isNotEmpty) ...[
            const SizedBox(height: 8),
            Row(children: [
              Icon(Icons.contact_phone_outlined, size: 15, color: KColors.muted),
              const SizedBox(width: 6),
              Expanded(child: Text('Contact at address: ${b.contactName}${b.contactPhone.isNotEmpty ? ' • +91 ${b.contactPhone}' : ''}', style: TextStyle(fontSize: 12, color: KColors.muted))),
            ]),
          ],
          if (b.notes.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('Note: ${b.notes}',
                style: TextStyle(fontSize: 12, color: KColors.muted)),
          ],
        ],
      ),
    );
  }

  Widget _startOtpCard(BookingItem b) {
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Service Start OTP',
                               style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          const SizedBox(height: 6),
          Text('Professional ke pahunchne par ye OTP unhe batayein. Isse pehle service start nahi hogi.',
              style: TextStyle(color: KColors.muted, fontSize: 12.5)),
          const SizedBox(height: 12),
          Center(
            child: Text(b.startOtp ?? '------',
              style: const TextStyle(fontSize: 30, fontWeight: FontWeight.normal, letterSpacing: 8)),
          ),
        ],
      ),
    );
  }

  Widget _otpCard(BookingItem b) {
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Your work completion OTP',
                               style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          const SizedBox(height: 6),
          Text('Kaam poora hone ki tasdeek ke liye ye OTP Professional ko batayein.',
              style: TextStyle(color: KColors.muted, fontSize: 12.5)),
          const SizedBox(height: 12),
          Center(
            child: Text(b.completeOtp ?? '------',
              style: const TextStyle(fontSize: 30, fontWeight: FontWeight.normal, letterSpacing: 8)),
          ),
        ],
      ),
    );
  }

  Future<void> _addProviderServicesToCart(BookingItem booking) async {
    if (booking.providerId.isEmpty || booking.providerServices.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Provider service list is not available for this booking. Please refresh or contact support.'),
      ));
      return;
    }
    try {
      final catalogue = await Api.catalog();
      final alreadyAdded = <String>{};
      for (final item in booking.serviceItems) {
        final itemId = item['id']?.toString() ?? '';
        final serviceId = item['serviceId']?.toString() ?? '';
        if (itemId.isNotEmpty) alreadyAdded.add(itemId);
        if (serviceId.isNotEmpty) alreadyAdded.add(serviceId);
      }
      final available = catalogue.where((service) =>
        booking.providerServices.contains(service.id) && !alreadyAdded.contains(service.id)
      ).toList();
      if (available.isEmpty) {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('This provider does not have any other services available to add.'),
        ));
        return;
      }
      final selected = <String>{};
      final chosen = await showDialog<Set<String>>(
        context: context,
        builder: (ctx) => StatefulBuilder(builder: (ctx, setDialogState) {
          final total = available.where((service) => selected.contains(service.id))
              .fold<int>(0, (sum, service) => sum + service.price);
          return AlertDialog(
            title: const Text('Add services from your Provider'),
            content: SizedBox(
              width: 440,
              child: SingleChildScrollView(
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text('Only services offered by ${booking.providerName} are shown. All selected services will stay under this same booking and invoice.'),
                  const SizedBox(height: 10),
                  ...available.map((service) => CheckboxListTile(
                    value: selected.contains(service.id),
                    contentPadding: EdgeInsets.zero,
                    title: Text(service.name, style: const TextStyle(fontWeight: FontWeight.normal)),
                    subtitle: Text('${rupees(service.price)} · ${service.duration.isEmpty ? 'Time as required' : service.duration}'),
                    onChanged: (value) => setDialogState(() {
                      if (value == true) {
                        selected.add(service.id);
                      } else {
                        selected.remove(service.id);
                      }
                    }),
                  )),
                  const Divider(),
                  Row(children: [
                    const Expanded(child: Text('Added services total', style: TextStyle(fontWeight: FontWeight.normal))),
                    Text(rupees(total), style: TextStyle(fontWeight: FontWeight.normal, color: KColors.flame)),
                  ]),
                ]),
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
              FilledButton(
                onPressed: selected.isEmpty ? null : () => Navigator.pop(ctx, Set<String>.from(selected)),
                style: FilledButton.styleFrom(backgroundColor: KColors.flame),
                child: const Text('Add to this booking'),
              ),
            ],
          );
        }),
      );
      if (chosen == null || chosen.isEmpty || !mounted) return;
      setState(() => _busy = true);
      final running = booking.status == 'in_progress';
      await Api.post('/api/bookings/${booking.id}/cart', {'serviceIds': chosen.toList()});
      await _refresh();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(running
            ? 'Extra services sent for approval. Share the OTP shown on this screen with your provider to start the work.'
            : 'Selected services added to the same Provider booking.'),
      ));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _providerCartCard(BookingItem booking) {
    if (!['accepted', 'scheduled', 'enroute', 'arrived', 'in_progress'].contains(booking.status)) return const SizedBox.shrink();
    final running = booking.status == 'in_progress';
    return CardBox(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(running ? 'Add more services during service' : 'Add more services from this Provider',
                             style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
        const SizedBox(height: 5),
        Text(running
            ? 'You can add other services offered by ${booking.providerName}. Extra work starts only after the provider verifies your approval OTP; the bill, GST and work timer update after that.'
            : 'You can add other services offered by ${booking.providerName}. They will be added to this booking and the same final invoice.'),
        const SizedBox(height: 10),
        SizedBox(width: double.infinity, child: OutlinedButton.icon(
          onPressed: _busy ? null : () => _addProviderServicesToCart(booking),
          icon: const Icon(Icons.add_shopping_cart),
          label: Text(running ? 'Add Service During Work' : 'Add Service to Cart'),
        )),
      ]),
    );
  }

  Future<void> _downloadInvoice(BookingItem booking) async {
    try {
      final bytes = await Api.invoicePdf(booking.id);
      await Printing.sharePdf(bytes: bytes, filename: 'Kaamdaar-Invoice-${booking.id}.pdf');
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  Widget _additionalWorkCard(BookingItem booking) {
    final proposal = booking.additionalWorkProposal;
    if (proposal == null || proposal['status'] != 'pending' || ((proposal['expiresAt'] as num?)?.toInt() ?? 0) <= DateTime.now().millisecondsSinceEpoch) return const SizedBox.shrink();
    final items = (proposal['items'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
    return CardBox(
      borderColor: KColors.flame.withValues(alpha: .35),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Additional work approval',                  style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
        const SizedBox(height: 5),
        Text(proposal['requestedBy'] == 'customer'
            ? 'Aapne extra services add ki hain. Provider ko ye OTP batayein tabhi extra kaam start hoga; bill, GST aur timer uske baad update honge.'
            : 'Provider ne extra repair / parts ka quote diya hai. Details aur total check karein. OTP sirf tab provider ko batayein jab aap quote approve karte hain.'),
        const Divider(height: 18),
        ...items.map((row) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: _row('${row['name']} × ${row['quantity']}',
            rupees(((row['unitPrice'] as num? ?? 0) * (row['quantity'] as num? ?? 1)).round())),
        )),
        const Divider(height: 18),
        _row('Additional amount', rupees((proposal['total'] as num? ?? 0).round()), bold: true),
        const SizedBox(height: 10),
        const Text('Customer approval OTP', style: TextStyle(fontWeight: FontWeight.normal)),
        Center(child: Text(booking.additionalWorkOtp ?? '------',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.normal, letterSpacing: 7, color: KColors.flame))),
        Text('Provider ko OTP batane se quote approve hoga aur current service ka timer dobara start hoga.',
          style: TextStyle(fontSize: 11, color: KColors.muted)),
        Align(alignment: Alignment.centerRight, child: TextButton(
          onPressed: _busy ? null : () async {
            final yes = await _confirm('Reject additional work?', 'The provider will not add these items or charges to your booking.');
            if (yes) {
              try {
                await Api.patch('/api/bookings/${booking.id}/additional-work', {'action': 'reject'});
                await _refresh();
              } catch (e) {
                if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
              }
            }
          },
          child: Text(proposal['requestedBy'] == 'customer' ? 'Cancel request' : 'Reject quote', style: TextStyle(color: KColors.red)),
        )),
      ]),
    );
  }

  Widget _invoiceCard(BookingItem b) {
    final total = b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble();
    final subtotal = b.subtotal > 0
        ? b.subtotal
        : (b.taxableAmount > 0 ? b.taxableAmount + b.discount : total / 1.05);
    final taxable = b.taxableAmount > 0 ? b.taxableAmount : (b.subtotal > 0 ? subtotal - b.discount : total / 1.05);
    final totalGst = b.totalGst > 0 ? b.totalGst : (total - taxable > 0 ? total - taxable : 0.0);
    final cgst = b.cgst > 0 ? b.cgst : totalGst / 2;
    final sgst = b.sgst > 0 ? b.sgst : totalGst - cgst;
    final discount = b.discount > 0 ? b.discount : (subtotal - taxable > 0 ? subtotal - taxable : 0.0);
    final paid = b.paidAt != null || b.paymentStatus == 'verified';
    final statusLabel = paid
        ? 'PAID — VERIFIED'
        : b.paymentStatus == 'reported'
            ? 'PROVIDER VERIFICATION PENDING'
            : b.paymentStatus == 'disputed'
                ? 'PAYMENT UNDER REVIEW'
                : 'PAYMENT PENDING';
    return CardBox(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Text('Invoice',                  style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
        const Spacer(),
        Text(statusLabel, style: TextStyle(color: paid ? KColors.green : KColors.blue, fontSize: 10.5, fontWeight: FontWeight.w500)),
      ]),
      const SizedBox(height: 2),
      Text('#${b.id}', style: TextStyle(color: KColors.muted, fontSize: 11)),
      const Divider(height: 22),
      if (b.serviceItems.isNotEmpty)
        ...b.serviceItems.map((item) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: _row('${item['name'] ?? 'Service'}${item['quantity'] == null ? '' : ' × ${item['quantity']}'}',
            rupees((item['price'] as num? ?? 0).round())),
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
      _row('Grand total payable', rupees(total.round()), bold: true),
      if ((b.paymentMethod ?? '').isNotEmpty) ...[
        const SizedBox(height: 8),
        Text('Payment method: ${(b.paymentMethod ?? '—').toUpperCase()}', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
        Text('Payment status: ${b.paymentStatus.toUpperCase()}', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
        if (b.paymentReference.isNotEmpty)
          Text('Payment reference: ${b.paymentReference}', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
      ],
      const SizedBox(height: 12),
      if (paid)
        SizedBox(width: double.infinity, child: OutlinedButton.icon(
          onPressed: () => _downloadInvoice(b),
          icon: const Icon(Icons.picture_as_pdf_outlined),
          label: const Text('Download / Share Invoice PDF'),
        ))
      else
        Text('Provider payment receive confirm karega tabhi invoice download/share active hoga.',
            style: TextStyle(fontSize: 11.5, color: KColors.muted)),
    ]));
  }

  Widget _row(String label, String value, {bool bold = false}) {
    return Row(
      children: [
        Expanded(
            child: Text(label,
                style: TextStyle(
                    fontWeight: bold ? FontWeight.normal : FontWeight.normal, fontSize: 13))),
        Text(value,
            style: TextStyle(
                fontWeight: bold ? FontWeight.normal : FontWeight.normal,
                color: bold ? KColors.accent : KColors.text)),
      ],
    );
  }

  Widget _complaintCard(BookingItem booking) {
    if (_complaintSubmitted) {
      return CardBox(child: Text('Your complaint has been submitted. Kaamdaar Support will review it and reply in your notifications.',
          style: TextStyle(color: KColors.green, fontWeight: FontWeight.normal)));
    }
    // A completed service can be reported only for 3 days after completion.
    const complaintWindowMs = 3 * 24 * 60 * 60 * 1000;
    final completedAtMs = booking.completedAt ?? booking.paidAt;
    final windowClosed = booking.status == 'completed' &&
        completedAtMs != null &&
        Api.serverNow.millisecondsSinceEpoch - completedAtMs > complaintWindowMs;
    if (windowClosed) {
      return CardBox(
        child: Row(children: [
          Icon(Icons.lock_clock_outlined, color: KColors.muted, size: 22),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              KaamdaarLanguage.text(
                'Complaint window is closed. A complaint can be raised only within 3 days of service completion.',
                'Complaint window band ho gaya hai. Service complete hone ke 3 din ke andar hi complaint kar sakte hain.',
                'शिकायत विंडो बंद हो गई है। सेवा पूरी होने के 3 दिनों के भीतर ही शिकायत कर सकते हैं।',
              ),
              style: TextStyle(fontSize: 12, height: 1.4, color: KColors.muted),
            ),
          ),
        ]),
      );
    }
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Need help with this booking?',                  style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          const SizedBox(height: 5),
          Text('Raise a complaint and attach photos as evidence (up to 3 files).',
              style: TextStyle(fontSize: 11.5, color: KColors.muted)),
          const SizedBox(height: 10),
          TextField(
            controller: _complaintText,
            maxLines: 4,
            maxLength: 3000,
            decoration: const InputDecoration(
              hintText: 'Describe the issue in at least 10 characters…',
              border: OutlineInputBorder(),
            ),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: _complaintBusy ? null : () async {
                final files = await ImagePicker().pickMultiImage(imageQuality: 75, maxWidth: 1600);
                if (!mounted || files.isEmpty) return;
                setState(() {
                  _complaintEvidence
                    ..clear()
                    ..addAll(files.take(3));
                });
              },
              icon: const Icon(Icons.attach_file),
              label: Text(_complaintEvidence.isEmpty ? 'Attach evidence' : '${_complaintEvidence.length} file(s) attached'),
            ),
          ),
          if (_complaintEvidence.isNotEmpty)
            ..._complaintEvidence.map((file) => Padding(
              padding: const EdgeInsets.only(bottom: 3),
              child: Text(file.name, maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11, color: KColors.muted)),
            )),
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: _complaintBusy ? null : () async {
                final issue = _complaintText.text.trim();
                if (issue.length < 10) {
                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(KaamdaarLanguage.text('Please describe the issue in at least 10 characters.', 'Please describe the issue in at least 10 characters.', 'समस्या का विवरण कम से कम 10 अक्षरों में लिखें।'))));
                  return;
                }
                setState(() => _complaintBusy = true);
                try {
                  final attachments = <Map<String, String>>[];
                  for (final file in _complaintEvidence) {
                    final bytes = await file.readAsBytes();
                    if (bytes.length > 1500000) {
                      throw Exception('${file.name} is larger than 1.5 MB. Please choose a smaller file.');
                    }
                    final lower = file.name.toLowerCase();
                    final mime = lower.endsWith('.png') ? 'image/png'
                        : lower.endsWith('.webp') ? 'image/webp'
                        : lower.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';
                    attachments.add({
                      'name': file.name,
                      'dataUrl': 'data:$mime;base64,${base64Encode(bytes)}',
                    });
                  }
                  await Api.post('/api/complaints', {
                    'bookingId': booking.id,
                    'issue': issue,
                    'attachments': attachments,
                  });
                  if (mounted) setState(() => _complaintSubmitted = true);
                } catch (e) {
                  if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
                } finally {
                  if (mounted) setState(() => _complaintBusy = false);
                }
              },
              icon: const Icon(Icons.support_agent),
              label: Text(_complaintBusy ? 'Submitting…' : 'Submit complaint'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _reviewCard() {
    final b = _booking;
    if (b == null) return const SizedBox.shrink();
    final review = _savedReview;
    final editCount = ((review?['editCount'] ?? 0) as num).toInt();
    final canEdit = review != null && editCount < 1;
    if (review != null && !canEdit) {
      final providerRating = ((review['providerRating'] ?? review['rating'] ?? 0) as num).toInt();
      final serviceRating = ((review['serviceRating'] ?? 0) as num).toInt();
      return CardBox(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Your Review',                  style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
        const SizedBox(height: 8),
        Text('Professional: $providerRating/5  •  Service: $serviceRating/5', style: const TextStyle(fontWeight: FontWeight.normal)),
        if ((review['text'] ?? '').toString().trim().isNotEmpty) ...[
          const SizedBox(height: 6), Text(review['text'].toString()),
        ],
        const SizedBox(height: 6),
        Text('You have used your one allowed edit. This review is now locked.', style: TextStyle(fontSize: 11.5, color: KColors.green, fontWeight: FontWeight.normal)),
      ]));
    }
    Widget stars(int value, ValueChanged<int> onChanged) => Row(
      children: List.generate(5, (i) => IconButton(
        onPressed: () => onChanged(i + 1),
        icon: Icon(i < value ? Icons.star_rounded : Icons.star_outline_rounded,
            color: i < value ? const Color(0xFFF59E0B) : KColors.textDim, size: 30),
      )),
    );
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(review == null ? 'Rate Your Experience' : 'Edit Your Review',
                               style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
          const SizedBox(height: 5),
          Text(review == null ? 'Share feedback for your professional and the service.' : 'One edit remaining. After saving, this review will be locked.',
              style: TextStyle(fontSize: 11.5, color: KColors.muted)),
          const SizedBox(height: 8),
          const Text('Professional rating', style: TextStyle(fontSize: 12, fontWeight: FontWeight.normal)),
          stars(_rating, (v) => setState(() => _rating = v)),
          const Text('Service rating', style: TextStyle(fontSize: 12, fontWeight: FontWeight.normal)),
          stars(_serviceRating, (v) => setState(() => _serviceRating = v)),
          TextField(
            controller: _reviewText, maxLines: 3, maxLength: 1000,
            decoration: const InputDecoration(hintText: 'Share your experience (optional)', border: OutlineInputBorder()),
          ),
          PrimaryBtn(
            label: _busy ? 'Saving…' : (review == null ? 'Submit Review' : 'Save One-Time Edit'),
            onPressed: _busy ? null : () async {
              if (_rating == 0 || _serviceRating == 0) {
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Select stars for the professional and the service.')));
                return;
              }
              setState(() => _busy = true);
              try {
                if (review == null) {
                  await Api.submitReview(bookingId: b.id, providerRating: _rating, serviceRating: _serviceRating, text: _reviewText.text.trim());
                } else {
                  await Api.editReview(bookingId: b.id, providerRating: _rating, serviceRating: _serviceRating, text: _reviewText.text.trim());
                }
                final saved = await Api.getReview(b.id);
                if (mounted) setState(() { _savedReview = saved; });
              } catch (e) {
                if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
              } finally {
                if (mounted) setState(() => _busy = false);
              }
            },
          ),
        ],
      ),
    );
  }

}

const kStatusActivity = <String, String>{
  'accepted': 'Your Professional has accepted the job and will start shortly.',
  'scheduled': 'Your booking is scheduled. We will remind you before the slot.',
  'enroute': 'Your Professional is on the way to your location.',
  'arrived': 'Your Professional has arrived at your location.',
  'in_progress': 'Work is in progress at your location.',
  'pending_confirm': 'Work finished — verify the OTP to close the job.',
  'completed': 'Your service has been completed successfully.',
  'cancelled': 'This booking was cancelled.',
};

/// Pulsing radar marker shown on the map while nearby providers are searched.
class _RadarPulse extends StatefulWidget {
  const _RadarPulse();

  @override
  State<_RadarPulse> createState() => _RadarPulseState();
}

class _RadarPulseState extends State<_RadarPulse> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1800))
        ..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) {
        final v1 = _c.value;
        final v2 = (v1 + 0.5) % 1.0;
        Widget ring(double p) => Container(
          width: 86 * p,
          height: 86 * p,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: KColors.blue.withOpacity((1 - p) * .20),
            border: Border.all(color: KColors.blue.withOpacity((1 - p) * .85), width: 2),
          ),
        );
        return Stack(
          alignment: Alignment.center,
          children: [
            ring(v1),
            ring(v2),
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: KColors.blue,
                border: Border.all(color: Colors.white, width: 3),
                boxShadow: [BoxShadow(color: KColors.blue.withOpacity(.4), blurRadius: 10, spreadRadius: 2)],
              ),
              child: const Icon(Icons.my_location_rounded, color: Colors.white, size: 16),
            ),
          ],
        );
      },
    );
  }
}

/// Expanding ring used while the request is being dispatched.
class _Pulse extends StatefulWidget {
  const _Pulse();

  @override
  State<_Pulse> createState() => _PulseState();
}

class _PulseState extends State<_Pulse> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1400))
        ..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 76,
      width: 76,
      child: AnimatedBuilder(
        animation: _c,
        builder: (context, _) {
          return Stack(
            alignment: Alignment.center,
            children: [
              Container(
                height: 76 * _c.value,
                width: 76 * _c.value,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                      color: Colors.white.withOpacity(1 - _c.value), width: 2),
                ),
              ),
              Container(
                height: 40,
                width: 40,
                decoration: BoxDecoration(color: KColors.cardAlt, shape: BoxShape.circle),
                child: const Icon(Icons.search, color: Colors.white, size: 22),
              ),
            ],
          );
        },
      ),
    );
  }
}
