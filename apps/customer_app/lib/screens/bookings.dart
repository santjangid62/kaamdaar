/// Booking history — All / Upcoming / Completed, from the backend.
library;
import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/models.dart';
import '../core/app_language.dart';
import '../core/theme.dart';
import 'tracking.dart';

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  int _tab = 0;
  List<BookingItem> _all = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final user = await Api.restoreSession();
      if (user == null) {
        if (!mounted) return;
        setState(() {
          _error = KaamdaarLanguage.text('Please log in to see your bookings.', 'Bookings dekhne ke liye login karein.');
        });
        return;
      }
      final list = await Api.userBookings(user.id);
      if (!mounted) return;
      setState(() {
        _all = list;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _cancelBooking(BookingItem booking) async {
    final controller = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(KaamdaarLanguage.text('Cancel booking?', 'Booking cancel karein?')),
        content: TextField(controller: controller, maxLines: 3, decoration: InputDecoration(labelText: KaamdaarLanguage.text('Reason (optional)', 'Reason (optional)'))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(KaamdaarLanguage.text('Keep booking', 'Booking rehne dein'))),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: KColors.red),
            onPressed: () => Navigator.pop(ctx, controller.text.trim()),
            child: Text(KaamdaarLanguage.text('Cancel booking', 'Booking cancel karein')),
          ),
        ],
      ),
    );
    controller.dispose();
    if (reason == null) return;
    try {
      await Api.updateBooking(booking.userId, booking.id, {
        'status': 'cancelled',
        'cancellationReason': reason.isEmpty ? 'Cancelled by customer' : reason,
      });
      await _load();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  List<BookingItem> get _view {
    if (_tab == 1) return _all.where((b) => b.isLive).toList();
    if (_tab == 2) return _all.where((b) => !b.isLive).toList();
    return _all;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: KColors.bg,
      appBar: AppBar(
        title: Text(KaamdaarLanguage.text('Booking History', 'Booking History'),
            style: const TextStyle(fontWeight: FontWeight.w700)),
        automaticallyImplyLeading: true,
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
              children: [KaamdaarLanguage.text('All', 'Sabhi'), KaamdaarLanguage.text('Upcoming', 'Aane Wali'), KaamdaarLanguage.text('Completed', 'Complete')].asMap().entries.map((e) {
                final active = _tab == e.key;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(e.value),
                    selected: active,
                    selectedColor: KColors.navy,
                    labelStyle: TextStyle(
                        color: active ? Colors.white : KColors.muted,
                        fontWeight: FontWeight.w600,
                        fontSize: 12.5),
                    onSelected: (_) => setState(() => _tab = e.key),
                  ),
                );
              }).toList(),
              ),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _loading
                  ? Center(child: CircularProgressIndicator(color: KColors.flame))
                  : _error != null
                      ? ListView(
                          padding: const EdgeInsets.all(24),
                          children: [
                            const SizedBox(height: 60),
                            Icon(Icons.receipt_long, size: 44, color: KColors.textDim),
                            const SizedBox(height: 10),
                            Text(_error!, textAlign: TextAlign.center),
                            const SizedBox(height: 14),
                            GhostBtn(label: KaamdaarLanguage.text('Retry', 'Dobara koshish karein'), onPressed: _load, color: KColors.flame),
                          ],
                        )
                      : _view.isEmpty
                          ? ListView(
                              padding: const EdgeInsets.all(24),
                              children: [
                                const SizedBox(height: 70),
                                Icon(Icons.inbox_outlined, size: 48, color: KColors.textDim),
                                const SizedBox(height: 10),
                                Center(
                                    child: Text(KaamdaarLanguage.text('No bookings here yet', 'Abhi koi booking nahi hai'),
                                        style: TextStyle(color: KColors.muted))),
                              ],
                            )
                          : ListView(
                              padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
                              children: _view
                                  .map((b) => Padding(
                                        padding: const EdgeInsets.only(bottom: 10),
                                        child: CardBox(
                                          onTap: () async {
                                            await Navigator.of(context).push(
                                                MaterialPageRoute(
                                                    builder: (_) =>
                                                        TrackScreen(bookingId: b.id)));
                                            _load();
                                          },
                                          child: Column(
                                            children: [
                                              Row(
                                                children: [
                                                  Container(
                                                    height: 44,
                                                    width: 44,
                                                    decoration: BoxDecoration(
                                                      color: KColors.text.withOpacity(.08),
                                                      borderRadius:
                                                          BorderRadius.circular(12),
                                                    ),
                                                    child: Icon(Icons.receipt_long,
                                                        color: KColors.text, size: 20),
                                                  ),
                                                  const SizedBox(width: 12),
                                                  Expanded(
                                                    child: Column(
                                                      crossAxisAlignment:
                                                          CrossAxisAlignment.start,
                                                      children: [
                                                        Text(b.serviceName,
                                                            maxLines: 1,
                                                            overflow: TextOverflow.ellipsis,
                                                            style: const TextStyle(
                                                                fontWeight:
                                                                    FontWeight.w600,
                                                                fontSize: 14.5)),
                                                        Text(
                                                            '${b.date} • ${b.slot}',
                                                            maxLines: 1,
                                                            overflow: TextOverflow.ellipsis,
                                                            style: TextStyle(
                                                                color: KColors.muted,
                                                                fontSize: 12)),
                                                      ],
                                                    ),
                                                  ),
                                                  const SizedBox(width: 8),
                                                  Text(rupees((b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble()).round()),
                                                      style: TextStyle(
                                                          fontWeight: FontWeight.w700,
                                                          color: KColors.text)),
                                                ],
                                              ),
                                              if (b.totalGst > 0) ...[
                                                const SizedBox(height: 6),
                                                Text(
                                                    'Base ${rupees((b.subtotal > 0 ? b.subtotal : b.taxableAmount).round())} + GST ${rupees(b.totalGst.round())}',
                                                    style: TextStyle(fontSize: 11.5, color: KColors.muted)),
                                              ],
                                              const SizedBox(height: 10),
                                              Row(
                                                children: [
                                                  StatusChip(status: b.status),
                                                  const SizedBox(width: 6),
                                                  const Spacer(),
                                                  if (['dispatched', 'accepted', 'scheduled', 'enroute', 'arrived'].contains(b.status))
                                                    TextButton(
                                                      style: TextButton.styleFrom(
                                                        minimumSize: const Size(0, 32),
                                                        padding: const EdgeInsets.symmetric(horizontal: 8),
                                                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                                      ),
                                                      onPressed: () => _cancelBooking(b),
                                                      child: Text('Cancel', style: TextStyle(color: KColors.red, fontSize: 12)),
                                                    ),
                                                  Flexible(
                                                    child: Text('View details',
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: TextStyle(
                                                          color: KColors.blue,
                                                          fontSize: 12,
                                                          fontWeight: FontWeight.w600)),
                                                  ),
                                                  Icon(Icons.chevron_right,
                                                      size: 16, color: KColors.blue),
                                                ],
                                              ),
                                            ],
                                          ),
                                        ),
                                      ))
                                  .toList(),
                            ),
            ),
          ),
        ],
      ),
      ),
    );
  }
}
