import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import '../core/api.dart';
import '../core/app_language.dart';
import '../core/models.dart';
import '../core/theme.dart';

/// Authenticated, server-backed booking flow embedded in the customer app Bot.
class KaamdaarMobileBookingFlow extends StatefulWidget {
  const KaamdaarMobileBookingFlow({super.key});
  @override
  State<KaamdaarMobileBookingFlow> createState() => _KaamdaarMobileBookingFlowState();
}

class _KaamdaarMobileBookingFlowState extends State<KaamdaarMobileBookingFlow> {
  int _step = 0;
  bool _busy = false;
  String? _error;
  String _mode = 'instant';
  String _date = _today();
  String _slot = 'ASAP';
  String? _bookingId;
  List<ServiceItem> _services = [];
  List<AddressItem> _addresses = [];
  List<Map<String, dynamic>> _slots = [];
  ServiceItem? _service;
  AddressItem? _address;

  /// Follow the app language: English for English, Hindi for Hindi/Hinglish.
  String _t(String en, String hi) => KaamdaarLanguage.language.value == 'en' ? en : hi;

  static String _today() {
    final d = DateTime.now();
    return '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  Future<void> _loadServices() async {
    setState(() { _busy = true; _error = null; });
    try {
      final user = await Api.restoreSession();
      if (user == null) throw Exception(_t('Please log in first to book.', 'बुकिंग के लिए पहले लॉगिन करें।'));
      final all = await Api.catalog();
      if (!mounted) return;
      setState(() {
        _services = all.where((s) => s.parent.isEmpty).toList();
        _step = 1;
      });
    } catch (e) { if (mounted) setState(() => _error = e.toString()); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _loadAddresses() async {
    setState(() { _busy = true; _error = null; });
    try {
      final user = await Api.restoreSession();
      if (user == null) throw Exception(_t('Please log in first to book.', 'बुकिंग के लिए पहले लॉगिन करें।'));
      final list = await Api.addresses(user.id);
      if (!mounted) return;
      setState(() {
        _addresses = list;
        _address = list.isEmpty ? null : (list.any((a) => a.isDefault) ? list.firstWhere((a) => a.isDefault) : list.first);
        _step = 3;
      });
      if (list.isEmpty) setState(() => _error = _t('Add a saved address in Profile first.', 'पहले Profile में अपना saved address जोड़ें।'));
    } catch (e) { if (mounted) setState(() => _error = e.toString()); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _loadSlots() async {
    final a = _address;
    final s = _service;
    if (a == null || a.lat == null || a.lng == null || s == null) {
      setState(() => _error = _t('This saved address has no map pin. Update the address location in Profile.', 'इस saved address में map pin नहीं है। Profile में address location update करें।'));
      return;
    }
    setState(() { _busy = true; _error = null; });
    try {
      final q = Uri(queryParameters: {'serviceId': s.id, 'date': _date, 'lat': '${a.lat}', 'lng': '${a.lng}'});
      final data = await Api.get('/api/booking-slots?${q.query}');
      final rows = (data['slots'] as List? ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      if (!mounted) return;
      setState(() { _slots = rows; _step = 4; if (rows.isEmpty) _error = _t('No provider slot is available on this date. Choose another date.', 'इस तारीख को provider slot उपलब्ध नहीं है। दूसरी तारीख चुनें।'); });
    } catch (e) { if (mounted) setState(() => _error = e.toString()); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _confirmBooking() async {
    final s = _service; final a = _address;
    if (s == null || a == null || a.lat == null || a.lng == null) return;
    setState(() { _busy = true; _error = null; });
    try {
      final booking = await Api.createBooking({
        'serviceId': s.id,
        'address': a.toJson(),
        'mode': _mode,
        'date': _date,
        'slot': _slot,
        'originPoint': {'lat': a.lat, 'lng': a.lng},
      });
      if (mounted) setState(() { _bookingId = booking.id; _step = 6; });
    } catch (e) { if (mounted) setState(() => _error = e.toString()); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  Widget _action(String text, VoidCallback? onTap) => SizedBox(
    width: double.infinity, child: ElevatedButton(
      style: ElevatedButton.styleFrom(backgroundColor: KColors.flame, foregroundColor: KColors.navy),
      onPressed: _busy ? null : onTap, child: Text(text, style: const TextStyle(fontWeight: FontWeight.normal)),
    ),
  );

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 8, 12, 4),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: KColors.cardAlt, borderRadius: BorderRadius.circular(14), border: Border.all(color: KColors.flame.withValues(alpha: .5))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(_t('Kaamdaar Bot · Booking', 'Kaamdaar Bot · Booking'), style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
        const SizedBox(height: 8),
        if (_step == 0) _action(_t('Book a service', 'सेवा बुक करें'), _loadServices),
        if (_step == 1) ...[
          Text(_t('Which service do you need?', 'कौन-सी सेवा चाहिए?')),
          ..._services.map((s) => ListTile(dense: true, contentPadding: EdgeInsets.zero, title: Text(s.name), subtitle: Text('${_t('Starting price', 'शुरुआती कीमत')} ₹${s.price}'), trailing: const Icon(Icons.chevron_right), onTap: () => setState(() { _service = s; _step = 2; }))),
        ],
        if (_step == 2) ...[
          Text(_t('When do you need the service?', 'सेवा कब चाहिए?')),
          _action(_t('Book now', 'अभी बुक करें'), () { _mode = 'instant'; _date = _today(); _slot = 'ASAP'; _loadAddresses(); }),
          _action(_t('Schedule', 'Schedule करें'), () { _mode = 'scheduled'; _loadAddresses(); }),
        ],
        if (_step == 3) ...[
          Text(_t('Choose the service address', 'सेवा का पता चुनें')),
          ..._addresses.map((a) => RadioListTile<String>(dense: true, contentPadding: EdgeInsets.zero, value: a.id, groupValue: _address?.id, title: Text(a.label), subtitle: Text(a.oneLine), onChanged: (v) => setState(() => _address = _addresses.firstWhere((x) => x.id == v)))),
          if (_mode == 'scheduled') ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(onPressed: _busy ? null : () async {
              final picked = await showDatePicker(context: context, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 60)), initialDate: DateTime.now());
              if (picked != null) setState(() => _date = '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}');
            }, icon: const Icon(Icons.calendar_month), label: Text('${_t('Date', 'तारीख')}: $_date')),
            _action(_t('View real provider slots', 'वास्तविक provider slots देखें'), _loadSlots),
          ] else _action(_t('Continue', 'आगे बढ़ें'), () {
            if (_address?.lat == null || _address?.lng == null) { setState(() => _error = _t('This address has no map pin. Add the location in Profile.', 'इस address में map pin नहीं है। Profile में location जोड़ें।')); return; }
            setState(() => _step = 5);
          }),
        ],
        if (_step == 4) ...[
          Text(_t('Choose an available time', 'उपलब्ध समय चुनें')),
          ..._slots.map((s) => ListTile(dense: true, title: Text('${s['start']} – ${s['end']}'), subtitle: Text('${_t('Available providers', 'उपलब्ध provider')}: ${s['availableProviderCount']}'), onTap: () => setState(() { _slot = '${s['start']}'; _step = 5; }))),
        ],
        if (_step == 5) ...[
          Text(_t('Check booking details', 'Booking details जाँचें')),
          Text('${_service?.name ?? ''}\n${_mode == 'instant' ? _t('Now', 'अभी') : '$_date · $_slot'}\n${_address?.oneLine ?? ''}\n${_t('Starting price', 'शुरुआती कीमत')}: ₹${_service?.price ?? 0}'),
          const SizedBox(height: 8),
          Text(_t('The server confirms the final price. Confirming sends a dispatch request to providers.', 'अंतिम कीमत server तय करेगा। Confirm करने पर provider dispatch request जाएगी।'), style: TextStyle(fontSize: 12, color: KColors.muted)),
          _action(_t('Yes, confirm booking', 'हाँ, booking confirm करें'), _confirmBooking),
        ],
        if (_step == 6) ...[
          const Icon(Icons.check_circle, color: Colors.green, size: 28),
          Text(_t('Your booking request is sent. Wait for a provider response.', 'आपकी booking request भेज दी गई है। Provider response का इंतज़ार करें।')),
          SelectableText('${_t('Booking ID', 'Booking ID')}: $_bookingId'),
          _action(_t('New booking', 'नई booking'), () => setState(() { _step = 0; _service = null; _address = null; _error = null; })),
        ],
        if (_busy) const LinearProgressIndicator(),
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 12))),
      ]),
    );
  }
}
