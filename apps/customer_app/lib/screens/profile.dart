/// Profile — account, saved addresses (Indian PIN validated), help, logout.
library;
import 'dart:convert';
import 'package:image_picker/image_picker.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/app_language.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'auth.dart';
import 'bookings.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  SessionUser? _user;
  List<BookingItem> _bookings = [];
  bool _loading = true;
  bool _notificationsEnabled = true;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _loadError = null;
      });
    }
    SessionUser? user;
    try {
      user = await Api.restoreSession();
      if (user != null) {
        try {
          final refreshed = await Api.refreshProfile(user.phone);
          if (refreshed != null) user = refreshed;
        } catch (_) {}
        final current = user;
        if (current != null) {
          try {
            final profile = await Api.userProfile(current.id);
            _notificationsEnabled = profile['notificationsEnabled'] != false;
          } catch (_) {}
        }
      }
      final bookings = user == null
          ? <BookingItem>[]
          : await Api.userBookings(user.id);
      if (!mounted) return;
      setState(() {
        _user = user;
        _bookings = bookings;
        _loadError = null;
      });
    } catch (error) {
      if (mounted) {
        setState(() {
          _user = user;
          _loadError = error.toString();
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickProfilePhoto() async {
    final current = _user;
    if (current == null) return;
    try {
      final picked = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 640,
        maxHeight: 640,
        imageQuality: 78,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      final encoded = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      final updated = await Api.updateProfile(current.id, {'photo': encoded});
      if (!mounted) return;
      setState(() => _user = updated);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(KaamdaarLanguage.text('Profile photo saved successfully', 'Profile photo saved successfully', 'प्रोफ़ाइल फ़ोटो सफलतापूर्वक सेव हुई'))),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(KaamdaarLanguage.text('Could not save profile photo: $e', 'Could not save profile photo: $e', 'प्रोफ़ाइल फ़ोटो सेव नहीं हो सकी: $e'))),
      );
    }
  }

  Future<void> _pairBrowser() async {
    try {
      final result = await Api.createPairingCode();
      final code = (result['code'] ?? '').toString();
      if (!mounted || code.isEmpty) return;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Pair this browser'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('Enter this one-time code on the Kaamdaar website. It expires in 3 minutes.'),
              const SizedBox(height: 18),
              SelectableText(code, style: const TextStyle(fontSize: 32, fontWeight: FontWeight.normal, letterSpacing: 8)),
            ],
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  Future<void> _chooseLanguage() async {
    final current = await KaamdaarLanguage.load();
    if (!mounted) return;
    final selected = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Choose language / Language select karein'),
        children: [
          SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'en'),
            child: Row(children: [const Icon(Icons.language), const SizedBox(width: 12), const Text('English'), if (current == 'en') const Spacer(), if (current == 'en') Icon(Icons.check, color: KColors.green)])),
          SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'hinglish'),
            child: Row(children: [const Icon(Icons.chat_bubble_outline), const SizedBox(width: 12), const Text('Hinglish'), if (current == 'hinglish') const Spacer(), if (current == 'hinglish') Icon(Icons.check, color: KColors.green)])),
          SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'hi'),
            child: Row(children: [const Icon(Icons.translate_rounded), const SizedBox(width: 12), const Text('हिन्दी (Hindi)'), if (current == 'hi') const Spacer(), if (current == 'hi') Icon(Icons.check, color: KColors.green)])),
        ],
      ),
    );
    if (selected == null) return;
    await KaamdaarLanguage.save(selected);
    if (mounted) setState(() {});
  }

  Future<void> _logout() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Log out?'),
        content: const Text('You will need to verify your mobile number again.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: KColors.red),
            child: const Text('Log out'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    await Api.clearSession();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
      (route) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return Center(child: CircularProgressIndicator(color: KColors.flame));
    }
    final u = _user;
    final done = _bookings.where((b) => b.status == 'completed').length;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 30),
          children: [
            if (_user?.suspended == true) ...[
              CardBox(
                borderColor: Colors.red.shade200,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Account suspended', style: TextStyle(fontWeight: FontWeight.w500, color: Colors.red)),
                    const SizedBox(height: 6),
                    Text('Your account is temporarily suspended. You can request reactivation below.', style: TextStyle(fontSize: 12, color: KColors.muted)),
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        onPressed: () async {
                          try {
                            await Api.requestUnsuspend(_user!.id);
                            if (!mounted) return;
                            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Unsuspend request sent to admin.')));
                          } catch (e) {
                            if (!mounted) return;
                            ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
                          }
                        },
                        icon: const Icon(Icons.support_agent),
                        label: const Text('Request unsuspend'),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (_loadError != null)
              CardBox(
                borderColor: Colors.red.shade200,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Profile / My Bookings could not be refreshed',
                      style: TextStyle(fontWeight: FontWeight.w500, color: Colors.red),
                    ),
                    const SizedBox(height: 6),
                    Text(_loadError!, style: TextStyle(fontSize: 12, color: KColors.muted)),
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        onPressed: _load,
                        icon: const Icon(Icons.refresh),
                        label: const Text('Retry'),
                      ),
                    ),
                  ],
                ),
              ),
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                    colors: [KColors.navy, Color(0xFF173A6B)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: _pickProfilePhoto,
                    child: Stack(
                      children: [
                        CircleAvatar(
                          radius: 30,
                          backgroundColor: KColors.cardAlt,
                          backgroundImage: _profileImage(u?.photo ?? ''),
                          child: (u?.photo.isNotEmpty ?? false)
                              ? null
                              : Text(
                                  (u?.name.isNotEmpty ?? false)
                                      ? u!.name[0].toUpperCase()
                                      : 'K',
                                  style: TextStyle(
                                      color: KColors.text,
                                      fontSize: 24,
                                      fontWeight: FontWeight.w500),
                                ),
                        ),
                        Positioned(
                          right: 0,
                          bottom: 0,
                          child: Container(
                            padding: const EdgeInsets.all(4),
                            decoration: BoxDecoration(
                              color: KColors.flame,
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(Icons.camera_alt,
                                color: Colors.white, size: 13),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(u?.name ?? 'Guest',
                            style: const TextStyle(
                                color: Colors.white,
                                fontSize: 18,
                                fontWeight: FontWeight.w500)),
                        const SizedBox(height: 3),
                        Text('+91 ${u?.phone ?? ''}',
                            style: TextStyle(
                                color: Colors.white.withOpacity(.8), fontSize: 12.5)),
                        const SizedBox(height: 6),
                        Container(
                          padding:
                              const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                              color: KColors.green.withOpacity(.22),
                              borderRadius: BorderRadius.circular(999)),
                          child: Text('Verified account',
                                                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w500)),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                _stat('Bookings', '${_bookings.length}', Icons.receipt_long),
                const SizedBox(width: 10),
                _stat('Completed', '$done', Icons.check_circle),
                const SizedBox(width: 10),
                _stat('Rating', '4.8', Icons.star),
              ],
            ),
            const SizedBox(height: 18),
            _tile(Icons.receipt_long, 'My Bookings', () {
              Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const BookingsScreen()));
            }),
            _tile(Icons.location_on_outlined, 'Saved Addresses', () async {
              await Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const AddressesScreen()));
              _load();
            }),
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: CardBox(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                child: SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  secondary: Icon(Icons.notifications_active_outlined, color: KColors.navy, size: 22),
                  title: Text('Notifications', style: TextStyle(fontSize: 14, fontWeight: FontWeight.normal, color: KColors.text)),
                  subtitle: Text(_notificationsEnabled ? 'On — booking and offer alerts' : 'Off — only essential booking updates', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
                  value: _notificationsEnabled,
                  activeThumbColor: KColors.flame,
                  onChanged: _setNotifications,
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: CardBox(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                child: SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  secondary: Icon(Icons.dark_mode_outlined, color: KColors.isDark ? KColors.flame : KColors.navy, size: 22),
                  title: Text('Dark mode', style: TextStyle(fontSize: 14, fontWeight: FontWeight.normal, color: KColors.text)),
                  subtitle: Text(KColors.isDark ? 'On — dark theme' : 'Off — light theme', style: TextStyle(fontSize: 11.5, color: KColors.muted)),
                  value: KColors.isDark,
                  activeThumbColor: KColors.flame,
                  onChanged: (value) async {
                    await ThemeController.setDark(value);
                    if (mounted) setState(() {});
                  },
                ),
              ),
            ),
            _tile(Icons.payment, 'Payment Methods', () {
              _soon();
            }),
            _tile(Icons.translate_rounded, 'Language / Bhasha', _chooseLanguage),
            _tile(Icons.devices, 'Pair Web Browser', _pairBrowser),
            _tile(Icons.help_outline, 'Help & Support', () async {
              await showDialog<void>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: const Text('Help & Support'),
                  content: const Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('• Track any booking from Bookings tab'),
                      SizedBox(height: 6),
                      Text('• Need a Pro urgently? Book with ASAP slot'),
                      SizedBox(height: 6),
                      Text('• Cancellations are free before the Pro starts'),
                      SizedBox(height: 10),
                      Text('support@kaamdaar.in',
                          style: TextStyle(fontWeight: FontWeight.w500)),
                    ],
                  ),
                  actions: [
                    TextButton(
                        onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
                  ],
                ),
              );
            }),
            _tile(Icons.description_outlined, 'Terms & Privacy', () {
              _soon();
            }),
            const SizedBox(height: 8),
            _tile(Icons.logout, 'Logout', _logout, danger: true),
          ],
        ),
      ),
    );
  }

  Future<void> _setNotifications(bool value) async {
    final user = _user;
    if (user == null) return;
    setState(() => _notificationsEnabled = value);
    try {
      await Api.updateProfile(user.id, {'notificationsEnabled': value});
    } catch (e) {
      if (!mounted) return;
      setState(() => _notificationsEnabled = !value);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  void _soon() => ScaffoldMessenger.of(context)
      .showSnackBar(const SnackBar(content: Text('Coming soon')));

  Widget _stat(String label, String value, IconData icon) {
    return Expanded(
      child: CardBox(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Column(
          children: [
            IconBox(icon: icon, color: KColors.flame, size: 36, iconSize: 18, radius: 10),
            const SizedBox(height: 8),
            Text(value,
                style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 16)),
            const SizedBox(height: 2),
            Text(label,
                style: TextStyle(fontSize: 11, color: KColors.muted)),
          ],
        ),
      ),
    );
  }

  Widget _tile(IconData icon, String label, VoidCallback onTap,
      {bool danger = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
              child: CardBox(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        onTap: onTap,
        child: Row(
          children: [
            IconBox(icon: icon, color: danger ? KColors.red : KColors.navy, size: 38, iconSize: 20, radius: 11, tint: 0.10),
            const SizedBox(width: 12),
            Expanded(
              child: Text(label,
                  style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                      color: danger ? KColors.red : KColors.text)),
            ),
            Icon(Icons.chevron_right, color: KColors.textDim, size: 20),
          ],
        ),
      ),
    );
  }
}

/* ----------------------- saved addresses ----------------------- */

/// Indian PIN: 6 digits, never starting with 0.
String? validatePincode(String? v) {
  final p = (v ?? '').trim();
  if (p.isEmpty) return 'PIN code is required';
  if (!RegExp(r'^[1-9][0-9]{5}$').hasMatch(p)) return 'Enter a valid 6-digit Indian PIN';
  return null;
}

class AddressesScreen extends StatefulWidget {
  const AddressesScreen({super.key});

  @override
  State<AddressesScreen> createState() => _AddressesScreenState();
}

class _AddressesScreenState extends State<AddressesScreen> {
  List<AddressItem> _list = [];
  SessionUser? _user;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final user = await Api.restoreSession();
    if (user == null) {
      setState(() {
        _loading = false;
        _user = null;
      });
      return;
    }
    try {
      final list = await Api.addresses(user.id);
      if (!mounted) return;
      setState(() {
        _user = user;
        _list = list;
      });
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _add() async {
    final user = _user;
    if (user == null) return;
    final added = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
        child: AddressForm(
          onSave: (body) async {
            await Api.addAddress(user.id, body);
            return true;
          },
        ),
      ),
    );
    if (added == true) _load();
  }

  Future<void> _delete(AddressItem a) async {
    final user = _user;
    if (user == null) return;
    try {
      await Api.deleteAddress(user.id, a.id);
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Saved Addresses')),
      body: _loading
          ? Center(child: CircularProgressIndicator(color: KColors.flame))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_list.isEmpty)
                  Padding(
                    padding: EdgeInsets.symmetric(vertical: 50),
                    child: Column(
                      children: [
                        IconBox(
                          icon: Icons.location_off_outlined,
                          color: KColors.textDim,
                          size: 72,
                          iconSize: 34,
                          radius: 36,
                          backgroundColor: KColors.cardAlt,
                        ),
                        const SizedBox(height: 14),
                        Text(KaamdaarLanguage.text('No saved addresses yet', 'No saved addresses yet', 'अभी कोई पता सेव नहीं है'),
                            style: TextStyle(color: KColors.text, fontWeight: FontWeight.w500, fontSize: 15)),
                        const SizedBox(height: 6),
                        Text(KaamdaarLanguage.text('Add an address to book services faster.', 'Add an address to book services faster.', 'सेवा बुक करने के लिए पता जोड़ें।'),
                            style: TextStyle(color: KColors.muted, fontSize: 12.5)),
                      ],
                    ),
                  )
                else
                  ..._list.map((a) => Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: CardBox(
                          child: Row(
                            children: [
                              IconBox(
                                icon: a.label.toLowerCase() == 'office' ? Icons.work_outline : Icons.home_outlined,
                                color: KColors.flame,
                                size: 40,
                                iconSize: 20,
                                radius: 11,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Text(a.label,
                                            style: const TextStyle(
                                                fontWeight: FontWeight.w500,
                                                fontSize: 14)),
                                        if (a.isDefault)
                                          Padding(
                                            padding: EdgeInsets.only(left: 6),
                                            child: Text('• Default',
                                                style: TextStyle(
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.w500,
                                                    color: KColors.green)),
                                          ),
                                      ],
                                    ),
                                    const SizedBox(height: 2),
                                    Text(a.oneLine,
                                        style: TextStyle(
                                            color: KColors.muted, fontSize: 12.5)),
                                  ],
                                ),
                              ),
                              IconButton(
                                onPressed: () => _delete(a),
                                icon: Icon(Icons.delete_outline,
                                    color: KColors.red, size: 20),
                              ),
                            ],
                          ),
                        ),
                      )),
                const SizedBox(height: 10),
                PrimaryBtn(label: 'Add New Address', icon: Icons.add, onPressed: _add),
              ],
            ),
    );
  }
}

/// Address form with Indian PIN validation and optional map coordinates.
class AddressForm extends StatefulWidget {
  final Future<bool> Function(Map<String, dynamic>) onSave;
  const AddressForm({super.key, required this.onSave});

  @override
  State<AddressForm> createState() => _AddressFormState();
}

class _AddressFormState extends State<AddressForm> {
  final _form = GlobalKey<FormState>();
  final _label = TextEditingController(text: 'Home');
  final _line1 = TextEditingController();
  final _line2 = TextEditingController();
  final _city = TextEditingController(text: 'Jaipur');
  final _pincode = TextEditingController();
  bool _busy = false;
  bool _detecting = false;
  double? _lat;
  double? _lng;
  String? _locationStatus;

  Future<void> _detectLocation() async {
    setState(() {
      _detecting = true;
      _locationStatus = 'Detecting your location…';
    });
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        throw Exception('Location services are OFF. Turn on GPS/location first.');
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        throw Exception('Allow location permission to auto-detect your address.');
      }
      final fix = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 15),
        ),
      );
      if (fix.accuracy > 150) {
        throw Exception('GPS signal is weak. Move outdoors and retry.');
      }
      _lat = fix.latitude;
      _lng = fix.longitude;
      String line = '';
      String city = '';
      String pincode = '';
      try {
        final data = await Api.reverseGeocode(fix.latitude, fix.longitude);
        line = (data['label'] ?? data['area'] ?? '').toString();
        city = (data['city'] ?? '').toString();
        pincode = (data['pincode'] ?? '').toString();
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        if (line.trim().isNotEmpty) _line1.text = line.trim();
        if (city.trim().isNotEmpty) _city.text = city.trim();
        if (pincode.trim().isNotEmpty) _pincode.text = pincode.trim();
        _locationStatus = 'Location detected: ${fix.latitude.toStringAsFixed(5)}, ${fix.longitude.toStringAsFixed(5)}. Check the fields and save.';
      });
    } catch (e) {
      if (mounted) setState(() => _locationStatus = e.toString());
    } finally {
      if (mounted) setState(() => _detecting = false);
    }
  }

  @override
  void dispose() {
    for (final c in [_label, _line1, _line2, _city, _pincode]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      final ok = await widget.onSave({
        'label': _label.text.trim(),
        'line1': _line1.text.trim(),
        if (_line2.text.trim().isNotEmpty) 'line2': _line2.text.trim(),
        'city': _city.text.trim(),
        'pincode': _pincode.text.trim(),
        'lat': _lat ?? 26.9124,
        'lng': _lng ?? 75.7873,
        'area': _line2.text.trim().isEmpty ? null : _line2.text.trim(),
        'isDefault': false,
      });
      if (ok && mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 24),
      child: Form(
        key: _form,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              const Expanded(child: Text('Add Address',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.normal))),
              TextButton.icon(
                onPressed: _detecting ? null : _detectLocation,
                icon: _detecting
                    ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.my_location_rounded, size: 16),
                label: const Text('Auto Detect Location'),
              ),
            ]),
            if (_locationStatus != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(_locationStatus!, style: TextStyle(fontSize: 11.5, color: _lat != null ? KColors.green : KColors.muted)),
              ),
            const SizedBox(height: 6),
            DropdownButtonFormField<String>(
              initialValue: 'Home',
              items: const ['Home', 'Office', 'Other']
                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                  .toList(),
              onChanged: (v) => _label.text = v ?? 'Home',
              decoration: const InputDecoration(labelText: 'Address type'),
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _line1,
              decoration: const InputDecoration(
                  labelText: 'House / Flat / Street',
                  hintText: 'e.g. 125, Malviya Nagar'),
              validator: (v) =>
                  (v ?? '').trim().length < 4 ? 'Enter your street address' : null,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _line2,
              decoration: const InputDecoration(
                  labelText: 'Area / Landmark (optional)'),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextFormField(
                    controller: _city,
                    decoration: const InputDecoration(labelText: 'City'),
                    validator: (v) =>
                        (v ?? '').trim().isEmpty ? 'City is required' : null,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextFormField(
                    controller: _pincode,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    decoration: const InputDecoration(
                        labelText: 'PIN code', counterText: ''),
                    validator: validatePincode,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text('Only valid 6-digit Indian PIN codes are accepted.',
                style: TextStyle(fontSize: 11, color: KColors.muted)),
            const SizedBox(height: 14),
            PrimaryBtn(label: 'Save Address', busy: _busy, onPressed: _submit),
          ],
        ),
      ),
    );
  }
}


/// Supports both uploaded data URLs (web FileReader) and hosted image URLs.
ImageProvider<Object>? _profileImage(String value) {
  if (value.isEmpty) return null;
  try {
    if (value.startsWith('data:image/')) {
      final comma = value.indexOf(',');
      if (comma < 0) return null;
      return MemoryImage(base64Decode(value.substring(comma + 1)));
    }
    if (value.startsWith('https://') || value.startsWith('http://')) {
      return NetworkImage(value);
    }
  } catch (_) {
    return null;
  }
  return null;
}
