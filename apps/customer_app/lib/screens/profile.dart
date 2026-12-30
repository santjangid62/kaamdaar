/// Profile — account, saved addresses (Indian PIN validated), help, logout.
library;
import 'dart:convert';
import 'package:image_picker/image_picker.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';

import '../core/api.dart';
import '../core/app_language.dart';
import '../core/india_locations.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'auth.dart';
import 'bookings.dart';
import 'service.dart' show ServiceDetailScreen;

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

  Future<bool> _confirmWithOtp() async {
    final current = _user;
    if (current == null) return false;
    String devCode = '';
    try {
      devCode = await Api.sendOtp(current.phone);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      return false;
    }
    if (!mounted) return false;
    final controller = TextEditingController();
    String? error;
    bool busy = false;
    final verified = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Verify OTP to update profile'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            Text('Enter the 6-digit OTP sent to +91 ${current.phone.replaceAll('+91', '')}.'),
            const SizedBox(height: 10),
            TextField(
              controller: controller,
              keyboardType: TextInputType.number,
              maxLength: 6,
              autofocus: true,
              decoration: const InputDecoration(hintText: '6-digit OTP', counterText: ''),
            ),
            if (devCode.isNotEmpty) Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text('Test OTP: $devCode', style: const TextStyle(color: KColors.green, fontSize: 12, fontWeight: FontWeight.w500)),
            ),
            if (error != null) Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(error!, style: const TextStyle(color: KColors.red, fontSize: 12)),
            ),
          ]),
          actions: [
            TextButton(onPressed: busy ? null : () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: busy ? null : () async {
                final code = controller.text.replaceAll(RegExp(r'\D'), '');
                if (code.length != 6) {
                  setLocal(() => error = 'Enter the 6-digit OTP sent to your mobile');
                  return;
                }
                setLocal(() { busy = true; error = null; });
                try {
                  await Api.verifyProfileOtp(current.phone, code);
                  if (ctx.mounted) Navigator.pop(ctx, true);
                } catch (e) {
                  setLocal(() { busy = false; error = e.toString(); });
                }
              },
              child: Text(busy ? 'Verifying…' : 'Verify'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    return verified == true;
  }

  Future<void> _pickProfilePhoto() async {
    final current = _user;
    if (current == null) return;
    if (!await _confirmWithOtp()) return;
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
        ],
      ),
    );
    if (selected == null) return;
    await KaamdaarLanguage.save(selected);
    if (mounted) setState(() {});
  }

  Future<void> _editProfile() async {
    final current = _user;
    if (current == null) return;
    if (!await _confirmWithOtp()) return;
    final first = TextEditingController(text: current.firstName);
    final last = TextEditingController(text: current.lastName);
    final email = TextEditingController(text: current.email);
    final save = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit profile'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: first, decoration: const InputDecoration(labelText: 'First name')),
            const SizedBox(height: 10),
            TextField(controller: last, decoration: const InputDecoration(labelText: 'Last name (optional)')),
            const SizedBox(height: 10),
            TextField(controller: email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email (optional)')),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save')),
        ],
      ),
    );
    if (save == true) {
      try {
        final updated = await Api.updateProfile(current.id, {
          'firstName': first.text.trim(),
          'lastName': last.text.trim(),
          'email': email.text.trim(),
        });
        if (!mounted) return;
        setState(() => _user = updated);
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Profile updated')));
      } catch (e) {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
    first.dispose();
    last.dispose();
    email.dispose();
  }

  Future<void> _manageSubscription() async {
    final current = _user;
    if (current == null) return;
    final active = current.subscriptionActive;
    final expiry = current.subscriptionExpiresAt == null
        ? ''
        : DateTime.fromMillisecondsSinceEpoch(current.subscriptionExpiresAt!).toLocal().toString().split(' ').first;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        icon: Icon(Icons.workspace_premium_rounded, color: KColors.flame, size: 36),
        title: const Text('Kaamdaar Plus'),
        content: Text(active
            ? 'Your subscription is active till $expiry. You get 10% off all bookings.'
            : 'Subscribe for ₹99 and get 10% off all bookings for 30 days.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: active ? KColors.red : KColors.flame),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(active ? 'Cancel subscription' : 'Subscribe ₹99'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    if (!active) {
      // Dummy payment screen: choose a method, then complete a fake payment.
      final method = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Payment method'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            ListTile(leading: const Icon(Icons.account_balance_wallet), title: const Text('UPI'), onTap: () => Navigator.pop(ctx, 'UPI')),
            ListTile(leading: const Icon(Icons.credit_card), title: const Text('Card'), onTap: () => Navigator.pop(ctx, 'Card')),
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel'))],
        ),
      );
      if (method == null) return;
      // Dummy processing delay.
      await Future<void>.delayed(const Duration(seconds: 1));
    }
    try {
      await Api.setSubscription(current.id, !active);
      final refreshed = await Api.refreshProfile(current.phone);
      if (!mounted) return;
      setState(() => _user = refreshed);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(active ? 'Subscription cancelled' : 'Kaamdaar Plus active — 10% off all bookings'),
      ));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  void _showRewards() {
    final points = _user?.rewardsPoints ?? 0;
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        icon: Icon(Icons.card_giftcard_rounded, color: KColors.flame, size: 36),
        title: Text('$points reward points'),
        content: const Text('You earn 1 reward point for every ₹100 of a completed booking. 1 point = ₹1. Turn on "Use reward points" on the booking screen to use points up to 20% of the bill.'),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
      ),
    );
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
                _stat('Rewards', '${_user?.rewardsPoints ?? 0}', Icons.card_giftcard),
              ],
            ),
            const SizedBox(height: 18),
            _tile(Icons.edit_outlined, 'Edit Profile', _editProfile),
            _tile(Icons.receipt_long, 'My Bookings', () {
              Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const BookingsScreen()));
            }),
            _tile(Icons.favorite_border_rounded, 'My Wishlist', () async {
              await Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const WishlistScreen()));
              _load();
            }),
            _tile(Icons.card_giftcard_rounded, 'Reward points (${_user?.rewardsPoints ?? 0})', _showRewards),
            _tile(Icons.workspace_premium_outlined, 'Kaamdaar Plus${_user?.subscriptionActive == true ? ' • Active' : ''}', _manageSubscription),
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
                  secondary: Icon(Icons.notifications_active_outlined, color: KColors.accent, size: 22),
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
                  secondary: Icon(Icons.dark_mode_outlined, color: KColors.accent, size: 22),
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
            IconBox(icon: icon, color: danger ? KColors.red : KColors.accent, size: 38, iconSize: 20, radius: 11, tint: 0.10),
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

  Future<void> _add({AddressItem? existing}) async {
    final user = _user;
    if (user == null) return;
    final added = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
        child: AddressForm(
          initial: existing,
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
                                tooltip: 'Edit address',
                                onPressed: () => _add(existing: a),
                                icon: Icon(Icons.edit_outlined,
                                    color: KColors.blue, size: 20),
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

/// Address form: State -> City -> Area -> PIN (auto) + location detection.
/// The user only types building and landmark details.
class AddressForm extends StatefulWidget {
  final Future<bool> Function(Map<String, dynamic>) onSave;
  final AddressItem? initial;
  const AddressForm({super.key, required this.onSave, this.initial});

  @override
  State<AddressForm> createState() => _AddressFormState();
}

class _AddressFormState extends State<AddressForm> {
  final _form = GlobalKey<FormState>();
  final _line1 = TextEditingController();
  final _line2 = TextEditingController();
  String _label = 'Home';
  String _state = '';
  String _city = '';
  String _area = '';
  String _pincode = '';
  List<IndianState> _states = [];
  List<IndianDistrict> _districts = [];
  List<IndianArea> _areas = [];
  bool _loadingStates = true;
  bool _loadingDistricts = false;
  bool _loadingAreas = false;
  bool _busy = false;
  bool _detecting = false;
  double? _lat;
  double? _lng;
  String? _locationStatus;
  bool _locationError = false;

  @override
  void initState() {
    super.initState();
    final a = widget.initial;
    if (a != null) {
      _line1.text = a.line1;
      _line2.text = a.line2;
      _label = ['Home', 'Office', 'Other'].contains(a.label) ? a.label : 'Other';
      _state = a.state;
      _city = a.city;
      _area = a.area;
      _pincode = a.pincode;
      _lat = a.lat;
      _lng = a.lng;
    }
    _loadStates();
  }

  Future<void> _loadStates() async {
    try {
      final list = await IndiaLocations.states();
      if (!mounted) return;
      setState(() {
        _states = list;
        _loadingStates = false;
      });
      if (widget.initial != null && _state.isNotEmpty) await _applyInitialLocation();
    } catch (_) {
      if (mounted) setState(() => _loadingStates = false);
    }
  }

  Future<void> _applyInitialLocation() async {
    final st = IndiaLocations.matchByName(_states, _state, (s) => s.name);
    if (st == null) return;
    try {
      final ds = await IndiaLocations.districts(st.slug);
      final d = _city.isEmpty ? null : IndiaLocations.matchByName(ds, _city, (x) => x.name);
      var ar = <IndianArea>[];
      if (d != null) {
        try { ar = await IndiaLocations.areas(st.slug, d.slug); } catch (_) {}
        if (_area.isNotEmpty && !ar.any((x) => x.name.toLowerCase() == _area.toLowerCase())) {
          ar = [...ar, IndianArea(_area, _pincode)];
        }
      }
      if (!mounted) return;
      setState(() {
        _state = st.name;
        _districts = ds;
        if (d != null) {
          _city = d.name;
          _areas = ar;
        }
      });
    } catch (_) {}
  }

  Future<void> _changeState(String? name) async {
    if (name == null) return;
    final st = IndiaLocations.matchByName(_states, name, (s) => s.name);
    setState(() {
      _state = st?.name ?? name;
      _city = '';
      _area = '';
      _pincode = '';
      _lat = null;
      _lng = null;
      _districts = [];
      _areas = [];
      _loadingDistricts = true;
      _loadingAreas = false;
    });
    if (st == null) {
      setState(() => _loadingDistricts = false);
      return;
    }
    try {
      final ds = await IndiaLocations.districts(st.slug);
      if (!mounted) return;
      setState(() {
        _districts = ds;
        _loadingDistricts = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingDistricts = false);
    }
  }

  Future<void> _changeCity(String? name) async {
    if (name == null) return;
    final st = IndiaLocations.matchByName(_states, _state, (s) => s.name);
    final d = IndiaLocations.matchByName(_districts, name, (x) => x.name);
    setState(() {
      _city = d?.name ?? name;
      _area = '';
      _pincode = '';
      _lat = null;
      _lng = null;
      _areas = [];
      _loadingAreas = true;
    });
    if (st == null || d == null) {
      if (mounted) setState(() => _loadingAreas = false);
      return;
    }
    try {
      final ar = await IndiaLocations.areas(st.slug, d.slug);
      if (!mounted) return;
      setState(() {
        _areas = ar;
        _loadingAreas = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingAreas = false);
    }
  }

  void _changeArea(String? name) {
    if (name == null) return;
    final a = IndiaLocations.matchByName(_areas, name, (x) => x.name);
    setState(() {
      _area = a?.name ?? name;
      _pincode = a?.pincode ?? '';
      _lat = a?.lat ?? _lat;
      _lng = a?.lng ?? _lng;
    });
  }

  Future<void> _detectLocation() async {
    setState(() {
      _detecting = true;
      _locationStatus = 'Detecting your location…';
      _locationError = false;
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
      final data = await Api.reverseGeocode(fix.latitude, fix.longitude);
      final rawState = (data['state'] ?? '').toString().trim();
      final rawCity = ((data['district'] ?? '') .toString().trim().isNotEmpty
              ? (data['district'] ?? '')
              : (data['city'] ?? ''))
          .toString()
          .trim();
      var rawArea = (data['locality'] ?? data['area'] ?? '').toString().trim();
      if (rawArea.isEmpty) {
        rawArea = (data['label'] ?? '').toString().split(',').first.trim();
      }
      var rawPin = (data['pincode'] ?? '').toString().replaceAll(RegExp(r'\D'), '');
      if (rawPin.length > 6) rawPin = rawPin.substring(0, 6);

      final stList = _states.isNotEmpty ? _states : await IndiaLocations.states();
      final st = IndiaLocations.matchByName(stList, rawState, (s) => s.name);
      if (st == null) {
        if (!mounted) return;
        setState(() {
          _states = stList;
          _loadingStates = false;
          _locationError = true;
          _locationStatus = 'Could not match your state. Select State, City and Area manually.';
        });
        return;
      }
      final ds = await IndiaLocations.districts(st.slug);
      final d = IndiaLocations.matchByName(ds, rawCity, (x) => x.name);
      var ar = <IndianArea>[];
      IndianArea? matchedArea;
      if (d != null) {
        final loaded = await IndiaLocations.areas(st.slug, d.slug);
        matchedArea = IndiaLocations.matchByName(loaded, rawArea, (x) => x.name);
        if (matchedArea != null) {
          ar = loaded;
        } else if (rawArea.isNotEmpty) {
          matchedArea = IndianArea(rawArea, rawPin);
          ar = [...loaded, matchedArea];
        } else {
          ar = loaded;
        }
      }
      if (!mounted) return;
      setState(() {
        _states = stList;
        _loadingStates = false;
        _state = st.name;
        _districts = ds;
        _city = d?.name ?? '';
        _areas = ar;
        _area = matchedArea?.name ?? '';
        _pincode = matchedArea?.pincode.isNotEmpty == true ? matchedArea!.pincode : rawPin;
        _lat = matchedArea?.lat ?? fix.latitude;
        _lng = matchedArea?.lng ?? fix.longitude;
        _locationError = d == null;
        _locationStatus = d == null
            ? 'District not found for this location. Select City and Area manually.'
            : 'Location detected. Check area and add building details.';
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _locationError = true;
          _locationStatus = e.toString().replaceFirst('Exception: ', '');
        });
      }
    } finally {
      if (mounted) setState(() => _detecting = false);
    }
  }

  @override
  void dispose() {
    _line1.dispose();
    _line2.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (validatePincode(_pincode) != null) return;
    setState(() => _busy = true);
    try {
      final ok = await widget.onSave({
        if (widget.initial != null) 'id': widget.initial!.id,
        'label': _label,
        'line1': _line1.text.trim(),
        if (_line2.text.trim().isNotEmpty) 'line2': _line2.text.trim(),
        'state': _state,
        'city': _city,
        'area': _area,
        'pincode': _pincode,
        if (_lat != null) 'lat': _lat,
        if (_lng != null) 'lng': _lng,
        'isDefault': widget.initial?.isDefault ?? false,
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
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 24),
      child: Form(
        key: _form,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Expanded(child: Text(widget.initial == null ? 'Add Address' : 'Edit Address',
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.normal))),
              TextButton.icon(
                onPressed: _detecting ? null : _detectLocation,
                icon: _detecting
                    ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.my_location_rounded, size: 16),
                label: const Text('Auto Detect'),
              ),
            ]),
            if (_locationStatus != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(_locationStatus!,
                    style: TextStyle(
                        fontSize: 11.5,
                        color: _locationError ? KColors.red : KColors.green)),
              ),
            Text(
              'Select state, city and area. PIN code fills automatically. Enter only building and landmark details.',
              style: TextStyle(fontSize: 11.5, color: KColors.muted),
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              key: const ValueKey('label'),
              initialValue: _label,
              items: const ['Home', 'Office', 'Other']
                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                  .toList(),
              onChanged: (v) => setState(() => _label = v ?? 'Home'),
              decoration: const InputDecoration(labelText: 'Address type'),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              key: ValueKey('state-$_state'),
              initialValue: _state.isEmpty ? null : _state,
              isExpanded: true,
              items: _states
                  .map((s) => DropdownMenuItem(value: s.name, child: Text(s.name)))
                  .toList(),
              onChanged: _loadingStates ? null : (v) => _changeState(v),
              decoration: InputDecoration(
                  labelText: _loadingStates ? 'Loading states…' : 'State'),
              validator: (v) => (v ?? '').isEmpty ? 'Select state' : null,
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              key: ValueKey('city-${_districts.length}-$_city'),
              initialValue: _city.isEmpty ? null : _city,
              isExpanded: true,
              items: _districts
                  .map((d) => DropdownMenuItem(value: d.name, child: Text(d.name)))
                  .toList(),
              onChanged: (_state.isEmpty || _loadingDistricts)
                  ? null
                  : (v) => _changeCity(v),
              decoration: InputDecoration(
                  labelText: _loadingDistricts
                      ? 'Loading cities…'
                      : (_state.isEmpty ? 'Select state first' : 'City / district')),
              validator: (v) => (v ?? '').isEmpty ? 'Select city' : null,
            ),
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    key: ValueKey('area-${_areas.length}-$_area'),
                    initialValue: _area.isEmpty ? null : _area,
                    isExpanded: true,
                    items: _areas
                        .map((a) => DropdownMenuItem(value: a.name, child: Text(a.name)))
                        .toList(),
                    onChanged: (_city.isEmpty || _loadingAreas)
                        ? null
                        : (v) => _changeArea(v),
                    decoration: InputDecoration(
                        labelText: _loadingAreas
                            ? 'Loading areas…'
                            : (_city.isEmpty ? 'Select city first' : 'Area / locality')),
                    validator: (v) => (v ?? '').isEmpty ? 'Select area' : null,
                  ),
                ),
                const SizedBox(width: 10),
                SizedBox(
                  width: 118,
                  child: TextFormField(
                    key: ValueKey('pin-$_pincode'),
                    initialValue: _pincode,
                    readOnly: true,
                    decoration: const InputDecoration(
                      labelText: 'PIN code',
                      hintText: 'Auto',
                      suffixIcon: Icon(Icons.lock_outline, size: 15),
                    ),
                    validator: validatePincode,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _line1,
              decoration: const InputDecoration(
                  labelText: 'Building / Flat / Street',
                  hintText: 'e.g. 125, Shanti Nagar'),
              validator: (v) =>
                  (v ?? '').trim().length < 3 ? 'Enter building / street details' : null,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _line2,
              decoration: const InputDecoration(
                  labelText: 'Landmark / other details (optional)'),
            ),
            const SizedBox(height: 14),
            PrimaryBtn(label: 'Save Address', busy: _busy, onPressed: _submit),
          ],
        ),
      ),
    );
  }
}


class WishlistScreen extends StatefulWidget {
  const WishlistScreen({super.key});

  @override
  State<WishlistScreen> createState() => _WishlistScreenState();
}

class _WishlistScreenState extends State<WishlistScreen> {
  List<ServiceItem> _items = [];
  SessionUser? _user;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final user = await Api.restoreSession();
      if (user == null) {
        if (mounted) setState(() => _loading = false);
        return;
      }
      final ids = await Api.wishlist(user.id);
      final catalogue = await Api.catalog();
      if (!mounted) return;
      setState(() {
        _user = user;
        _items = catalogue.where((s) => ids.contains(s.id) && s.parent.isEmpty).toList();
      });
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _remove(ServiceItem s) async {
    final user = _user;
    if (user == null) return;
    try {
      await Api.toggleWishlist(user.id, s.id, save: false);
      if (mounted) setState(() => _items.removeWhere((item) => item.id == s.id));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Wishlist')),
      body: _loading
          ? Center(child: CircularProgressIndicator(color: KColors.flame))
          : _items.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.favorite_border_rounded, size: 54, color: KColors.textDim),
                      const SizedBox(height: 10),
                      Text('No saved services yet', style: TextStyle(color: KColors.muted, fontWeight: FontWeight.w500)),
                      const SizedBox(height: 4),
                      Text('Tap the heart icon on any service to save it here.', textAlign: TextAlign.center, style: TextStyle(color: KColors.muted, fontSize: 12.5)),
                    ]),
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: _items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (context, index) {
                    final s = _items[index];
                    return CardBox(
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => ServiceDetailScreen(service: s)),
                      ),
                      child: Row(children: [
                        IconBox(icon: Icons.handyman_rounded, color: KColors.flame, size: 42, iconSize: 20, radius: 12),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(s.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14)),
                            const SizedBox(height: 2),
                            Text('${s.category} • Starting ${rupees(s.price)}', style: TextStyle(fontSize: 12, color: KColors.muted)),
                          ]),
                        ),
                        IconButton(
                          tooltip: 'Remove from wishlist',
                          onPressed: () => _remove(s),
                          icon: const Icon(Icons.favorite_rounded, color: KColors.red),
                        ),
                      ]),
                    );
                  },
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
