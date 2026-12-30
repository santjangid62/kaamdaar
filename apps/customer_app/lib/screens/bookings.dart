/// Booking history — All / Upcoming / Completed, from the backend.
/// Swipe left or right between the tabs, or tap a tab chip.
library;
import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';

import '../core/api.dart';
import '../core/models.dart';
import '../core/app_language.dart';
import '../core/theme.dart';
import 'service.dart' show BookingScreen;
import 'tracking.dart';

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  int _tab = 0;
  final PageController _pager = PageController();
  List<BookingItem> _all = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _pager.dispose();
    super.dispose();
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
          title: Text(KaamdaarLanguage.text('Cancel booking?', 'Booking cancel karein?')),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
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
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => BookingScreen(service: service!)));
      _load();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  List<BookingItem> _viewFor(int tab) {
    if (tab == 1) return _all.where((b) => b.isLive).toList();
    if (tab == 2) return _all.where((b) => !b.isLive).toList();
    return _all;
  }

  Widget _listFor(int tab) {
    final view = _viewFor(tab);
    return RefreshIndicator(
      onRefresh: _load,
      child: _loading
          ? Center(child: CircularProgressIndicator(color: KColors.flame))
          : _error != null
              ? ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    const SizedBox(height: 60),
                    IconBox(icon: Icons.receipt_long, color: KColors.textDim, size: 64, iconSize: 30, radius: 20, tint: 0.08),
                    const SizedBox(height: 10),
                    Text(_error!, textAlign: TextAlign.center),
                    const SizedBox(height: 14),
                    GhostBtn(label: KaamdaarLanguage.text('Retry', 'Dobara koshish karein'), onPressed: _load, color: KColors.flame),
                  ],
                )
              : view.isEmpty
                  ? ListView(
                      padding: const EdgeInsets.all(24),
                      children: [
                        const SizedBox(height: 70),
                        IconBox(icon: Icons.inbox_outlined, color: KColors.textDim, size: 64, iconSize: 30, radius: 20, tint: 0.08),
                        const SizedBox(height: 10),
                        Center(
                            child: Text(KaamdaarLanguage.text('No bookings here yet', 'Abhi koi booking nahi hai'),
                                style: TextStyle(color: KColors.muted))),
                      ],
                    )
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
                      children: view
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
                                          IconBox(
                                            icon: Icons.receipt_long,
                                            color: KColors.text,
                                            size: 44,
                                            iconSize: 20,
                                            radius: 12,
                                            tint: 0.08,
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
                                                            FontWeight.w500,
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
                                                  fontWeight: FontWeight.w500,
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
                                          if (!b.isLive)
                                            Padding(
                                              padding: const EdgeInsets.only(right: 4),
                                              child: TextButton.icon(
                                                style: TextButton.styleFrom(
                                                  minimumSize: const Size(0, 32),
                                                  padding: const EdgeInsets.symmetric(horizontal: 8),
                                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                                  backgroundColor: KColors.flame.withOpacity(.12),
                                                ),
                                                onPressed: () => _bookAgain(b),
                                                icon: const Icon(Icons.replay_rounded, size: 14, color: KColors.flame),
                                                label: const Text('Book Again', style: TextStyle(color: KColors.flame, fontSize: 11.5, fontWeight: FontWeight.w500)),
                                              ),
                                            ),
                                          Flexible(
                                            child: Text('View details',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                  color: KColors.blue,
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w500)),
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
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: KColors.bg,
      appBar: AppBar(
        title: Text(KaamdaarLanguage.text('Booking History', 'Booking History'),
            style: const TextStyle(fontWeight: FontWeight.w500)),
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
                  children: [KaamdaarLanguage.text('All', 'Sabhi'), KaamdaarLanguage.text('Upcoming', 'Aane Wali'), KaamdaarLanguage.text('Completed', 'Complete')]
                      .asMap()
                      .entries
                      .map((e) {
                    final active = _tab == e.key;
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(e.value),
                        selected: active,
                        selectedColor: KColors.navy,
                        labelStyle: TextStyle(
                            color: active ? Colors.white : KColors.muted,
                            fontWeight: FontWeight.w500,
                            fontSize: 12.5),
                        onSelected: (_) {
                          setState(() => _tab = e.key);
                          _pager.animateToPage(e.key,
                              duration: const Duration(milliseconds: 250),
                              curve: Curves.easeOut);
                        },
                      ),
                    );
                  }).toList(),
                ),
              ),
            ),
            Expanded(
              child: PageView(
                controller: _pager,
                onPageChanged: (index) => setState(() => _tab = index),
                children: [0, 1, 2].map(_listFor).toList(),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
