/// Provider shell — dashboard (live request inbox), jobs, wallet, profile.
library;

import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart' hide Text;
import 'package:flutter/services.dart';
import '../core/tr_text.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'dart:ui' show ImageFilter;
import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';
import 'dart:convert';

import '../core/api.dart';
import '../core/app_language.dart';
import '../core/job_alerts.dart';
import '../core/push_notifications.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'auth.dart';
import 'job.dart';
import 'id_card.dart';
import 'feedback.dart';

class ProviderShell extends StatefulWidget {
  const ProviderShell({super.key});

  @override
  State<ProviderShell> createState() => _ProviderShellState();
}

class _ProviderShellState extends State<ProviderShell> with WidgetsBindingObserver {
  int _tab = 0;
  final Set<int> _visitedTabs = {0};
  bool _watchingOffers = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _watchOffers();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Re-attempt FCM setup after the user returns from Android notification
    // settings or after a temporary network/service interruption.
    if (state == AppLifecycleState.resumed) {
      unawaited(_watchOffers());
      unawaited(ProviderPushNotifications.instance.consumePendingAction());
      unawaited(JobAlertCenter.instance.loadMissed());
    }
  }

  /// Start in-app dispatch polling independently from optional FCM setup.
  /// A Firebase permission/token error must never disable the 40-second
  /// in-app offer watcher.
  Future<void> _watchOffers() async {
    if (_watchingOffers) return;
    _watchingOffers = true;
    try {
      final user = await Api.restoreSession();
      if (user == null) return;
      final me = await Api.me(user.phone);
      if (me == null) return;

      // Start polling first: it is the fallback path if push notifications
      // are disabled, delayed, or temporarily unavailable.
      await JobAlertCenter.instance.start(user: user, me: me);
      try {
        await ProviderPushNotifications.instance.initialize(me.id);
      } catch (_) {
        // FCM can be retried when the app resumes; polling remains active.
      }
    } catch (_) {
      // The dashboard's own retry will surface API connectivity problems.
    } finally {
      _watchingOffers = false;
    }
  }

  Widget _providerNavItem(int index, IconData icon, String label) {
    final active = _tab == index;
    const inactive = Color(0xFF8A94A6);
    final color = active ? PColors.blue : inactive;
    return Expanded(
      child: Tooltip(
        message: label,
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => setState(() {
            _tab = index;
            _visitedTabs.add(index);
          }),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 1),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Icon(icon, color: color, size: 24),
              const SizedBox(height: 3),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: TextStyle(color: color, fontSize: 10, fontWeight: active ? FontWeight.w600 : FontWeight.w500)),
            ]),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    const pages = <Widget>[
      DashboardTab(),
      JobsTab(),
      MissedBookingsTab(),
      WalletTab(),
      IdCardTab(),
      ProfileTab(),
    ];
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (_tab != 0) {
          setState(() => _tab = 0);
          return;
        }
        final exit = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Are you sure to Exit'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yes')),
            ],
          ),
        );
        if (exit == true) SystemNavigator.pop();
      },
      child: Scaffold(
        body: IndexedStack(
        index: _tab,
        children: [
          for (var i = 0; i < pages.length; i++)
            if (_visitedTabs.contains(i)) pages[i] else const SizedBox.shrink(),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: PColors.card,
          border: const Border(top: BorderSide(color: PColors.border)),
          boxShadow: [BoxShadow(color: Colors.black.withOpacity(.07), blurRadius: 18, offset: const Offset(0, -4))],
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(4, 6, 4, 4),
            child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              _providerNavItem(0, Icons.home_rounded, KaamdaarLanguage.text('Home', 'Home')),
              _providerNavItem(1, Icons.work_rounded, KaamdaarLanguage.text('Jobs', 'Kaam')),
              _providerNavItem(2, Icons.event_busy_rounded, KaamdaarLanguage.text('Cancelled', 'Cancel')),
              _providerNavItem(3, Icons.account_balance_wallet_rounded, KaamdaarLanguage.text('Wallet', 'Wallet')),
              _providerNavItem(4, Icons.badge_rounded, KaamdaarLanguage.text('ID Card', 'ID Card')),
              _providerNavItem(5, Icons.person_rounded, KaamdaarLanguage.text('Profile', 'Profile')),
                        ]),
          ),
        ),
      ),
    ),
  );
  }
}


/// Shared state for the signed-in Pro (loaded once, refreshed by each tab).
class ProviderState {
  static ProviderItem? provider;
  static SessionUser? user;
}

/* ------------------------------ dashboard ------------------------------ */

class DashboardTab extends StatefulWidget {
  const DashboardTab({super.key});

  @override
  State<DashboardTab> createState() => _DashboardTabState();
}

class _DashboardTabState extends State<DashboardTab> with WidgetsBindingObserver {
  ProviderItem? _me;
  SessionUser? _user;
  List<BookingItem> _offers = [];
  List<BookingItem> _active = [];
  List<BookingItem> _all = [];
  WalletInfo? _wallet;
  bool _walletLowShown = false;
  bool _available = false;
  bool _savingAvailability = false;
  bool _busy = false;
  bool _loading = true;
  bool _refreshing = false;
  String? _error;
  String _locationLabel = 'Detecting your location…';
  String? _serviceAreaMessage;
  Map<String, String> _photoHeaders = const {};
  Timer? _ticker;
  Timer? _poll;
  Timer? _locationPoll;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
    _detectProviderLocation();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && (_offers.isNotEmpty || _active.any((b) => ['in_progress', 'pending_confirm'].contains(b.status)))) setState(() {});
    });
    _poll = Timer.periodic(const Duration(seconds: 5), (_) => _load(silent: true));
    // Keep the server-side provider GPS fresh so progressive dispatch only
    // targets Pros who are genuinely online and recently located.
    _locationPoll = Timer.periodic(const Duration(seconds: 30), (_) {
      if (_available) _detectProviderLocation(reverseGeocode: false);
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Android may briefly lose DNS/network after screen unlock. Refresh silently
    // when the app resumes; keep the last good dashboard visible meanwhile.
    if (state == AppLifecycleState.resumed) {
      unawaited(_load(silent: true));
      unawaited(_detectProviderLocation(reverseGeocode: false));
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _ticker?.cancel();
    _poll?.cancel();
    _locationPoll?.cancel();
    super.dispose();
  }

  Future<void> _detectProviderLocation({bool reverseGeocode = true}) async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        if (mounted) setState(() => _locationLabel = 'Turn on phone Location to continue');
        await Geolocator.openLocationSettings();
        return;
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        if (mounted) setState(() => _locationLabel = 'Enable location to share your service area');
        return;
      }
      var position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.bestForNavigation, timeLimit: Duration(seconds: 15)),
      );
      // Retry a coarse first fix before updating the provider's dispatch point.
      if (position.accuracy > 60) {
        try {
          final retry = await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(accuracy: LocationAccuracy.bestForNavigation, timeLimit: Duration(seconds: 12)),
          );
          if (retry.accuracy < position.accuracy) position = retry;
        } catch (_) {}
      }
      final locationIsPrecise = position.accuracy <= 100;
      final savedCity = _me?.city.trim() ?? '';
      var label = locationIsPrecise
          ? (savedCity.isNotEmpty ? savedCity : 'Location detected')
          : 'GPS accuracy low (±${position.accuracy.round()} m) — move outdoors and tap to retry';
      if (locationIsPrecise && reverseGeocode) try {
        final uri = Uri.https('nominatim.openstreetmap.org', '/reverse', {
          'format': 'jsonv2', 'lat': '${position.latitude}', 'lon': '${position.longitude}',
          'zoom': '18', 'addressdetails': '1', 'accept-language': 'en',
        });
        final response = await http.get(uri, headers: {
          'User-Agent': 'Kaamdaar/1.0 (location lookup)',
          'Accept-Language': 'en-IN,en;q=0.9',
        }).timeout(const Duration(seconds: 6));
        if (response.statusCode == 200) {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          final a = (data['address'] as Map?)?.cast<String, dynamic>() ?? {};
          final street = [a['house_number'], a['road']].where((v) => v != null && '$v'.isNotEmpty).join(' ');
          final locality = a['suburb'] ?? a['neighbourhood'] ?? a['quarter'] ?? a['village'] ?? a['town'] ?? a['city_district'] ?? a['city'] ?? '';
          final city = a['city'] ?? a['town'] ?? a['village'] ?? a['state_district'] ?? '';
          final pin = a['postcode'] ?? '';
          label = [street, locality, city, pin].where((v) => '$v'.isNotEmpty).toSet().join(', ');
          if (label.isEmpty) {
            label = (data['display_name'] ?? '').toString();
          }
        }
      } catch (_) {}
      // Never leave the header saying only “Current location” when reverse
      // geocoding is temporarily unavailable. Use the provider's saved city;
      // GPS coordinates are still synced independently below.
      if (locationIsPrecise &&
          (label.isEmpty || label == 'Current location' || label == 'Location detected') &&
          savedCity.isNotEmpty) {
        label = savedCity;
      }
      if (mounted) setState(() => _locationLabel = label);
      if (locationIsPrecise) {
        try {
          final area = await Api.get(
            '/api/service-areas?lat=${position.latitude}&lng=${position.longitude}',
          );
          if (mounted) {
            setState(() => _serviceAreaMessage = area['available'] == true
                ? null
                : (area['message'] ?? 'Our Services are not available in your Area right now. Sorry, we will be back here soon.').toString());
          }
        } catch (_) {
          // Keep the last known area status on a transient lookup failure.
        }
        try {
          await Api.post('/api/location', {
            'latitude': position.latitude,
            'longitude': position.longitude,
            'accuracy': position.accuracy,
            'address': label,
          });
        } catch (_) {
          // Keep the local GPS fix; next dashboard refresh can sync it again.
        }
      }
    } catch (_) {
      if (mounted) setState(() => _locationLabel = 'Could not detect location');
    }
  }

  Future<void> _load({bool silent = false}) async {
    // The periodic poll must never start a second inbox refresh while the
    // previous network round-trip is still running.
    if (_refreshing) return;
    _refreshing = true;
    if (!silent) setState(() => _loading = true);
    try {
      final user = await Api.restoreSession();
      if (user == null) {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Please log in again.';
        });
        return;
      }
      final me = await Api.me(user.phone);
      if (me == null) {
        if (!mounted) return;
        Navigator.of(context).pushAndRemoveUntil(
            MaterialPageRoute(builder: (_) => RegistrationScreen(user: user)),
            (route) => false);
        return;
      }
      final jobsFuture = Api.inbox(me.id);
      final walletFuture = Api.wallet(me.id);
      final jobs = await jobsFuture;
      WalletInfo? wallet;
      try {
        wallet = await walletFuture;
      } catch (_) {}
      if (!mounted) return;
      _photoHeaders = await Api.authHeaders();
      ProviderState.provider = me;
      ProviderState.user = user;
      setState(() {
        _user = user;
        _me = me;
        _all = jobs;
        final nowMs = DateTime.now().millisecondsSinceEpoch;
        _offers = jobs
            .where((b) =>
                b.status == 'dispatched' &&
                b.notifiedIds.contains(me.id) &&
                !b.missedProviderIds.contains(me.id) &&
                !b.rejectedProviderIds.contains(me.id) &&
                (b.offerExpiresAt ?? (b.createdAt + 60000)) > nowMs)
            .toList();
        _active = jobs.where((b) => b.providerId == me.id && b.isLive).toList();
        _wallet = wallet;
        _available = me.availabilityStatus == "available";
        _busy = me.availabilityStatus == "busy";
        _error = null;
      });
      if (mounted && (wallet?.balance ?? 0) < 200 && !_walletLowShown) {
        _walletLowShown = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          showDialog<void>(
            context: context,
            builder: (ctx) => AlertDialog(
              title: Text(KaamdaarLanguage.text('Low wallet balance', 'Wallet balance kam hai')),
              content: Text(KaamdaarLanguage.text(
                'Your wallet balance is below ₹200. You will not receive new job notifications until you recharge. Recharge later to start receiving jobs.',
                'Aapka wallet balance ₹200 se kam hai. Recharge hone tak aapko naye job notifications nahi milenge. Jobs receive karne ke liye baad mein recharge karein.')),
              actions: [
                TextButton(onPressed: () => Navigator.pop(ctx), child: Text(KaamdaarLanguage.text('OK', 'OK'))),
              ],
            ),
          );
        });
      }
    } catch (e) {
      // A transient DNS/socket failure must not replace a previously loaded
      // dashboard with a full-screen error. The 5-second poll and resume hook
      // retry automatically; only show the retry state before first data load.
      if (mounted && _me == null) {
        setState(() => _error = e.toString());
      }
    } finally {
      _refreshing = false;
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _setAvailability(bool value) async {
    // Ignore extra taps while the previous toggle request is still running.
    if (_savingAvailability) return;
    final previous = _available;
    setState(() {
      _available = value;
      _savingAvailability = true;
    });
    try {
      final updated = await Api.setAvailability(value);
      if (!mounted) return;
      setState(() {
        if (updated != null) {
          _available = updated.availabilityStatus == "available";
          _busy = updated.availabilityStatus == "busy";
          _me = updated;
          ProviderState.provider = updated;
        } else {
          _available = value;
        }
      });
    } catch (e) {
      if (mounted) {
        setState(() => _available = previous);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _savingAvailability = false);
    }
  }

  String _greeting() {
    final hour = DateTime.now().hour;
    if (hour < 12) return KaamdaarLanguage.text('Good Morning', 'Namaste');
    if (hour < 17) return KaamdaarLanguage.text('Good Afternoon', 'Namaste');
    if (hour < 21) return KaamdaarLanguage.text('Good Evening', 'Shubh Sandhya');
    return KaamdaarLanguage.text('Good Night', 'Shubh Ratri');
  }

  Future<void> _accept(BookingItem b) async {
    final me = _me;
    if (me == null) return;
    try {
      final updated = await Api.accept(b, me);
      if (!mounted) return;
      await Navigator.of(context).push(MaterialPageRoute(
          builder: (_) => JobDetailScreen(bookingId: updated.id, provider: me)));
      _load();
    } catch (e) {
      if (!mounted) return;
      final msg = e.toString().contains('already accepted')
          ? 'Someone else accepted this job first'
          : e.toString();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      // the server withdrew the offer — refresh so it leaves Offers at once
      _load(silent: true);
    }
  }

  Future<void> _decline(BookingItem b) async {
    final me = _me;
    if (me == null) return;
    try {
      await Api.decline(b, me.id);
      if (mounted) setState(() => _offers.removeWhere((o) => o.id == b.id));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  bool _completedOn(BookingItem b, DateTime day) {
    // Completion time is the source of truth; older rows may only have acceptedAt.
    final ts = b.completedAt ?? b.acceptedAt ?? b.createdAt;
    if (ts <= 0) return false;
    final d = DateTime.fromMillisecondsSinceEpoch(ts);
    return d.year == day.year && d.month == day.month && d.day == day.day;
  }

  int get _todayJobs {
    final now = DateTime.now();
    return _all
        .where((b) =>
            b.providerId == _me?.id &&
            b.status == 'completed' &&
            _completedOn(b, now))
        .length;
  }

  int get _todayEarnings {
    final now = DateTime.now();
    return _all
        .where((b) =>
            b.providerId == _me?.id &&
            b.status == 'completed' &&
            _completedOn(b, now))
        .fold<int>(0, (sum, b) => sum + ((b.grandTotal > 0 ? b.grandTotal : b.amount.toDouble()) - b.commission).round());
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(color: PColors.green));
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.wifi_off, size: 40, color: PColors.textDim),
              const SizedBox(height: 10),
              Text(_error!, textAlign: TextAlign.center),
              const SizedBox(height: 14),
              GhostBtn(label: 'Retry', onPressed: _load, color: PColors.flame),
            ],
          ),
        ),
      );
    }
    final me = _me!;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 26),
          children: [
            /* Partner dashboard hero — availability logic remains unchanged */
            Container(
              padding: const EdgeInsets.fromLTRB(18, 18, 16, 16),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF0B2240), Color(0xFF12304F), Color(0xFFB94D00)],
                  begin: Alignment.topLeft, end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(20),
                boxShadow: [BoxShadow(color: PColors.text.withValues(alpha: .14), blurRadius: 14, offset: const Offset(0, 6))],
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${_greeting()}, ${_user?.firstName.isNotEmpty == true ? _user!.firstName : me.name.split(' ').first}!',
                      style: const TextStyle(fontSize: 19, fontWeight: FontWeight.normal, color: Colors.white)),
                    const SizedBox(height: 5),
                    InkWell(onTap: _detectProviderLocation, child: Row(children: [
                      const Icon(Icons.location_on_outlined, color: Color(0xFF69D5B0), size: 15),
                      const SizedBox(width: 4),
                      Expanded(child: Text(_locationLabel == 'Detecting your location…' && me.city.isNotEmpty ? me.city : _locationLabel,
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11.5, color: Colors.white.withValues(alpha: .70)))),
                    ])),
                  ])),
                  Container(width: 46, height: 46, clipBehavior: Clip.antiAlias, decoration: BoxDecoration(color: PColors.card.withValues(alpha: .12), borderRadius: BorderRadius.circular(15),
                    border: Border.all(color: Colors.white.withValues(alpha: .18))),
                    child: (me.profilePhoto.trim().isNotEmpty)
                        ? Image.network(Api.assetUrl(me.profilePhoto), headers: _photoHeaders, fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => const Icon(Icons.handyman_rounded, color: Color(0xFFFFB15C), size: 25))
                        : const Icon(Icons.handyman_rounded, color: Color(0xFFFFB15C), size: 25)),
                ]),
                const SizedBox(height: 18),
                Container(
                  padding: const EdgeInsets.fromLTRB(13, 10, 8, 10),
                  decoration: BoxDecoration(color: PColors.card.withValues(alpha: .10), borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.white.withValues(alpha: .14))),
                  child: Row(children: [
                    Container(width: 9, height: 9, decoration: BoxDecoration(
                      color: _busy ? const Color(0xFFFFCD38) : (_available ? const Color(0xFF4ADE80) : Colors.white54), shape: BoxShape.circle)),
                    const SizedBox(width: 9),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(_busy ? KaamdaarLanguage.text('On a job — Busy', 'Kaam par vyast hain') : (_available ? KaamdaarLanguage.text('You are Online', 'Aap Online hain') : KaamdaarLanguage.text('You are Offline', 'Aap Offline hain')),
                        style: const TextStyle(color: Colors.white,                         fontWeight: FontWeight.w500, fontSize: 13)),
                      Text(_busy ? KaamdaarLanguage.text('New requests are paused until this job is completed', 'Naye requests tab tak ruke hain jab tak ye kaam poora na ho') : (_available ? KaamdaarLanguage.text('New service requests are enabled', 'Naye service requests milenge') : KaamdaarLanguage.text('Turn on to receive nearby jobs', 'Nearby jobs ke liye Online karein')),
                        style: TextStyle(color: Colors.white.withValues(alpha: .65), fontSize: 10.5)),
                    ])),
                    Switch(value: _busy ? false : _available, activeThumbColor: const Color(0xFF4ADE80),
                      onChanged: _busy || _savingAvailability ? null : _setAvailability),
                  ]),
                ),
              ]),
            ),
            if (me.status == 'suspended') ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: PColors.red.withValues(alpha: .10),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: PColors.red.withValues(alpha: .35)),
                ),
                child: Row(children: [
                  const Icon(Icons.pause_circle_outline_rounded, color: PColors.red, size: 20),
                  const SizedBox(width: 8),
                  Expanded(child: Text(KaamdaarLanguage.text(
                    'Account temporarily suspended: no service completed in the last 60 days. Contact Kaamdaar Admin to reactivate.',
                    'Account अस्थायी रूप से suspended है: पिछले 60 दिनों में कोई सेवा पूरी नहीं हुई। दोबारा चालू करने के लिए Kaamdaar Admin से संपर्क करें।'), style: const TextStyle(color: PColors.red, fontSize: 12.5))),
                ]),
              ),
            ],
            if (_serviceAreaMessage != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: PColors.red.withValues(alpha: .10),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: PColors.red.withValues(alpha: .35)),
                ),
                child: Row(children: [
                  const Icon(Icons.location_off_rounded, color: PColors.red, size: 20),
                  const SizedBox(width: 8),
                  Expanded(child: Text(_serviceAreaMessage!, style: const TextStyle(color: PColors.red, fontSize: 12.5))),
                ]),
              ),
            ],
            const SizedBox(height: 14),

            /* today stats */
            CardBox(
              child: Row(
                children: [
                  _stat(KaamdaarLanguage.text('Today', 'Aaj'), '$_todayJobs', KaamdaarLanguage.text('Jobs', 'Kaam')),
                  _divider(),
                  _stat(KaamdaarLanguage.text('Earnings', 'Kamai'), rupees(_todayEarnings), KaamdaarLanguage.text('Today', 'Aaj')),
                  _divider(),
                  _stat(KaamdaarLanguage.text('Rating', 'Rating'), me.rating.toStringAsFixed(1), '${me.reviewCount} ${KaamdaarLanguage.text('reviews', 'reviews')}'),
                  _divider(),
                  _stat(KaamdaarLanguage.text('Wallet', 'Wallet'), rupees(_wallet?.balance ?? 0), KaamdaarLanguage.text('Balance', 'Balance')),
                ],
              ),
            ),
            const SizedBox(height: 18),

            /* jobs this Pro let go today */
            ValueListenableBuilder<List<MissedJob>>(
              valueListenable: JobAlertCenter.instance.missed,
              builder: (context, history, _) {
                final today = history.where((m) => m.isToday).toList();
                return Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: CardBox(
                    borderColor: today.isEmpty
                        ? PColors.ink.withValues(alpha: .06)
                        : PColors.red.withValues(alpha: .35),
                    child: Row(
                      children: [
                        IconBox(
                          icon: Icons.notifications_off_outlined,
                          color: today.isEmpty ? PColors.textDim : PColors.red,
                          size: 38,
                          iconSize: 19,
                          radius: 10,
                          tint: 0.08,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  const Text("Today's Missed Bookings",
                                      style: TextStyle(
                                          fontWeight: FontWeight.w600,
                                          fontSize: 13.5,
                                          color: PColors.red)),
                                  const SizedBox(width: 6),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 7, vertical: 1),
                                    decoration: BoxDecoration(
                                      color: (today.isEmpty
                                              ? PColors.border
                                              : PColors.red)
                                          .withValues(alpha: .12),
                                      borderRadius: BorderRadius.circular(999),
                                    ),
                                    child: Text('${today.length}',
                                        style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w600,
                                            color: today.isEmpty
                                                ? PColors.muted
                                                : PColors.red)),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 2),
                              Text(
                                today.isEmpty
                                    ? 'Sab offers par reply kiya — aise hi chalte rahein.'
                                    : 'You lost ${rupees(today.fold<double>(0, (s, m) => s + m.amount).round())} across ${today.length} missed booking${today.length == 1 ? '' : 's'}.',
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                    fontSize: 11.5, color: PColors.muted),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),

            if (!me.verified)
              Container(
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: PColors.amber.withValues(alpha: .16),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.verified_user_outlined,
                        color: PColors.amber, size: 18),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'KYC ${me.kycStatus} — admin approval ke baad profile par verified badge aayega.',
                        style: const TextStyle(fontSize: 11.5, color: PColors.amber),
                      ),
                    ),
                  ],
                ),
              ),

            Row(
              children: [
                Text(KaamdaarLanguage.text('New Service Requests', 'Naye Service Requests'),
                    style: TextStyle(
                        fontWeight: FontWeight.w500, fontSize: 16, color: PColors.text)),
                const SizedBox(width: 8),
                if (_offers.isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                        color: PColors.red, borderRadius: BorderRadius.circular(999)),
                    child: Text('${_offers.length}',
                        style: const TextStyle(
                            color: Colors.white,
                            fontSize: 11,
                            fontWeight: FontWeight.normal)),
                  ),
                const Spacer(),
                TextButton(onPressed: () => _load(), child: Text(KaamdaarLanguage.text('Refresh', 'Refresh karein'))),
              ],
            ),
            const SizedBox(height: 4),
            if (_offers.isEmpty)
              CardBox(
                child: Row(
                  children: [
                    const Icon(Icons.notifications_none, color: PColors.textDim),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Abhi koi request nahi. Online rahein — aapke 3 km radius me booking aate hi yahan aa jayegi.',
                        style: TextStyle(fontSize: 12, color: PColors.muted),
                      ),
                    ),
                  ],
                ),
              )
            else
              ..._offers.map((b) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: _OfferCard(
                      booking: b,
                      onAccept: () => _accept(b),
                      onDecline: () => _decline(b),
                    ),
                  )),

            if (_active.isNotEmpty) ...[
              const SizedBox(height: 14),
              Text(KaamdaarLanguage.text('Ongoing Job', 'Chalta Hua Kaam'),
                  style: TextStyle(
                      fontWeight: FontWeight.normal, fontSize: 15, color: PColors.text)),
              const SizedBox(height: 8),
              ..._active.map((b) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: CardBox(
                      onTap: () async {
                        await Navigator.of(context).push(MaterialPageRoute(
                            builder: (_) =>
                                JobDetailScreen(bookingId: b.id, provider: me)));
                        _load();
                      },
                      borderColor: PColors.green.withValues(alpha: .4),
                      child: Row(
                        children: [
                          const Icon(Icons.work_history, color: PColors.green),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(b.serviceName,
                                    style: const TextStyle(
                                        fontWeight: FontWeight.normal, fontSize: 13.5)),
                                Text(b.address.oneLine,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        fontSize: 11.5, color: PColors.muted)),
                                if (['in_progress', 'pending_confirm'].contains(b.status) && b.startedAt != null)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 3),
                                    child: Text('Timer ${_timerText(b.startedAt)}',
                                        style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w500, color: PColors.green)),
                                  ),
                              ],
                            ),
                          ),
                          StatusChip(status: b.status),
                        ],
                      ),
                    ),
                  )),
            ],
          ],
        ),
      ),
    );
  }

  String _timerText(int? startedAt) {
    if (startedAt == null) return '00:00:00';
    var diff = Api.serverNow.difference(DateTime.fromMillisecondsSinceEpoch(startedAt));
    if (diff.isNegative) diff = Duration.zero;
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(diff.inHours)}:${two(diff.inMinutes % 60)}:${two(diff.inSeconds % 60)}';
  }

  /// "2 reject · 1 no-reply — last: AC Repair"
  String _missedLine(List<MissedJob> today) {
    final rejected = today.where((m) => !m.expired).length;
    final expired = today.length - rejected;
    final parts = [
      if (rejected > 0) '$rejected reject',
      if (expired > 0) '$expired no-reply',
    ];
    return '${parts.join(' · ')} — last: ${today.last.service}';
  }

  Widget _divider() => Container(
      height: 34,
      width: 1,
      margin: const EdgeInsets.symmetric(horizontal: 6),
      color: PColors.card);

  Widget _stat(String label, String value, String sub) {
    final icon = switch (label) {
      'Today' => Icons.work_history_rounded,
      'Earnings' => Icons.currency_rupee_rounded,
      'Rating' => Icons.star_rounded,
      _ => Icons.account_balance_wallet_rounded,
    };
    final accent = label == 'Earnings' ? PColors.green : label == 'Rating' ? const Color(0xFFF59E0B) : PColors.flame;
    return Expanded(
      child: Column(
        children: [
          IconBox(icon: icon, color: accent, size: 31, iconSize: 16, radius: 10, tint: 0.11),
          const SizedBox(height: 6),
          Text(value, maxLines: 1, overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.normal, color: PColors.text)),
          const SizedBox(height: 2),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, color: PColors.muted, fontWeight: FontWeight.normal)),
          Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 9, color: PColors.textDim)),
        ],
      ),
    );
  }
}

/// Offer with the mockup's accept/decline + countdown.
class _OfferCard extends StatelessWidget {
  final BookingItem booking;
  final VoidCallback onAccept;
  final VoidCallback onDecline;

  const _OfferCard({
    required this.booking,
    required this.onAccept,
    required this.onDecline,
  });

  @override
  Widget build(BuildContext context) {
    final seconds = (((booking.offerExpiresAt ?? (booking.createdAt + 60000)) - DateTime.now().millisecondsSinceEpoch) /
            1000)
        .clamp(0, 300)
        .round();
    final jobValue = booking.grandTotal > 0 ? booking.grandTotal : booking.amount.toDouble();
    final fee = booking.commission > 0
        ? booking.commission
        : (booking.taxableAmount > 0 ? booking.taxableAmount : jobValue / 1.05) * 0.10;
    final earn = (jobValue - fee).clamp(0, double.infinity);
    return CardBox(
      borderColor: PColors.flame.withValues(alpha: .4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                height: 40,
                width: 40,
                decoration: BoxDecoration(
                  color: PColors.flame.withValues(alpha: .12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.home_repair_service,
                    color: PColors.flame, size: 20),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(booking.serviceName,
                        style: const TextStyle(
                            fontWeight: FontWeight.normal, fontSize: 14)),
                    Text(booking.phone.isEmpty ? '' : '+91 ${booking.phone}',
                        style: const TextStyle(fontSize: 11.5, color: PColors.muted)),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: seconds <= 15
                      ? PColors.red.withValues(alpha: .12)
                      : Colors.black.withValues(alpha: .06),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Row(
                  children: [
                    Icon(Icons.timer_outlined,
                        size: 12,
                        color: seconds <= 15 ? PColors.red : PColors.muted),
                    const SizedBox(width: 3),
                    Text('${seconds}s',
                        style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.normal,
                            color: seconds <= 15 ? PColors.red : PColors.muted)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              const Icon(Icons.location_on_outlined, size: 14, color: PColors.muted),
              const SizedBox(width: 4),
              Expanded(
                child: Text(booking.address.oneLine,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11.5, color: PColors.muted)),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              const Icon(Icons.event_outlined, size: 14, color: PColors.muted),
              const SizedBox(width: 4),
              Text('${booking.date} • ${booking.slot}',
                  style: const TextStyle(fontSize: 11.5, color: PColors.muted)),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Text(KaamdaarLanguage.text('You earn', 'Aapki kamai'),
                  style: TextStyle(fontSize: 11.5, color: PColors.muted)),
              const SizedBox(width: 6),
              Text(rupees(earn.round()),
                  style: const TextStyle(
                      fontWeight: FontWeight.normal,
                      fontSize: 15,
                      color: PColors.green)),
              const SizedBox(width: 4),
              Text('(${rupees(jobValue.round())} − ${rupees(fee.round())})',
                  style: const TextStyle(fontSize: 10.5, color: PColors.textDim)),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 44,
                  child: OutlinedButton(
                    onPressed: onDecline,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: PColors.red,
                      side: BorderSide(color: PColors.red.withValues(alpha: .5)),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text(KaamdaarLanguage.text('Decline', 'Mana karein'),
                        style: TextStyle(fontWeight: FontWeight.normal)),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                flex: 2,
                child: SizedBox(
                  height: 44,
                  child: ElevatedButton(
                    onPressed: onAccept,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: PColors.flame,
                      foregroundColor: PColors.ink,
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text(KaamdaarLanguage.text('Accept', 'Accept karein'),
                        style: TextStyle(fontWeight: FontWeight.normal)),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/* -------------------------------- jobs -------------------------------- */

class JobsTab extends StatefulWidget {
  const JobsTab({super.key});

  @override
  State<JobsTab> createState() => _JobsTabState();
}

class _JobsTabState extends State<JobsTab> {
  int _filter = 0;
  List<BookingItem> _jobs = [];
  ProviderItem? _me;
  bool _loading = true;
  Timer? _walletRefresh;

  @override
  void initState() {
    super.initState();
    _load();
    _walletRefresh = Timer.periodic(const Duration(seconds: 10), (_) => _load(silent: true));
  }

  @override
  void dispose() {
    _walletRefresh?.cancel();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent && mounted) setState(() => _loading = true);
    try {
      final user = await Api.restoreSession();
      if (user == null) return;
      final me = await Api.me(user.phone);
      if (me == null) return;
      final jobs = await Api.inbox(me.id);
      if (!mounted) return;
      setState(() {
        _me = me;
        _jobs = jobs.where((b) => b.providerId == me.id).toList();
      });
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final view = _filter == 0 ? _jobs.where((b) => b.isLive).toList() : _jobs.where((b) => !b.isLive).toList();
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onHorizontalDragEnd: (details) {
        final velocity = details.primaryVelocity ?? 0;
        // Swipe left for Completed, swipe right for Ongoing.
        if (velocity < -200 && _filter == 0) setState(() => _filter = 1);
        if (velocity > 200 && _filter == 1) setState(() => _filter = 0);
      },
      child: SafeArea(
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(KaamdaarLanguage.text('My Jobs', 'Mere Kaam'),
                  style: TextStyle(
                      fontSize: 18, fontWeight: FontWeight.normal, color: PColors.text)),
            ),
          ),
          Row(
            children: [
              KaamdaarLanguage.text('Ongoing', 'Chalu'),
              KaamdaarLanguage.text('Completed', 'Complete'),
            ].asMap().entries.map((e) {
              final active = _filter == e.key;
              return Padding(
                padding: const EdgeInsets.only(right: 8, left: 8),
                child: ChoiceChip(
                  label: Text(e.value),
                  selected: active,
                  selectedColor: PColors.flame,
                  labelStyle: TextStyle(
                      color: active ? Colors.white : PColors.muted,
                      fontWeight: FontWeight.normal,
                      fontSize: 12),
                  onSelected: (_) => setState(() => _filter = e.key),
                ),
              );
            }).toList(),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _loading
                  ? const Center(child: CircularProgressIndicator(color: PColors.green))
                  : view.isEmpty
                      ? ListView(
                          padding: const EdgeInsets.all(30),
                          children: [
                            const SizedBox(height: 60),
                            Icon(Icons.work_off_outlined, size: 44, color: PColors.textDim),
                            SizedBox(height: 8),
                            Center(
                                child: Text(KaamdaarLanguage.text('No jobs here yet', 'Abhi koi kaam nahi hai'),
                                    style: TextStyle(color: PColors.muted))),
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
                                                builder: (_) => JobDetailScreen(
                                                    bookingId: b.id,
                                                    provider: _me)));
                                        _load();
                                      },
                                      child: Row(
                                        children: [
                                          IconBox(
                                            icon: Icons.handyman,
                                            color: jobStatusColor(b.status),
                                            size: 40,
                                            iconSize: 20,
                                            radius: 10,
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Text(b.serviceName,
                                                    style: const TextStyle(
                                                        fontWeight: FontWeight.w500,
                                                        fontSize: 13.5)),
                                                Text('${b.date} • ${b.slot}',
                                                    style: const TextStyle(
                                                        fontSize: 11.5,
                                                        color: PColors.muted)),
                                              ],
                                            ),
                                          ),
                                          Column(
                                            crossAxisAlignment: CrossAxisAlignment.end,
                                            children: [
                                              Text(rupees(b.amount),
                                                  style: const TextStyle(
                                                      fontWeight: FontWeight.w500,
                                                      fontSize: 14,
                                                      color: PColors.text)),
                                              const SizedBox(height: 3),
                                              StatusChip(status: b.status),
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

/* ------------------------------- wallet -------------------------------- */

/// Server-backed missed/rejected history. Unlike the dashboard's quick
/// local counter, this page survives reinstall/sign-in and syncs across devices.
class MissedBookingsTab extends StatefulWidget {
  const MissedBookingsTab({super.key});

  @override
  State<MissedBookingsTab> createState() => _MissedBookingsTabState();
}

class _MissedBookingsTabState extends State<MissedBookingsTab> {
  List<BookingItem> _rows = [];
  bool _loading = true;
  String? _error;
  String _period = 'today';
  String _outcome = 'all';
  String _service = 'all';
  String _query = '';
  String? _providerId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) setState(() => _loading = true);
    try {
      final user = await Api.restoreSession();
      if (user == null) throw Exception('Please sign in again.');
      final me = await Api.me(user.phone);
      if (me == null) throw Exception('Provider profile not found.');
      final all = await Api.inbox(me.id);
      if (!mounted) return;
      setState(() {
        _providerId = me.id;
        _rows = all.where((b) => b.missedProviderIds.contains(me.id) || b.rejectedProviderIds.contains(me.id)).toList();
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  ProviderOfferOutcome? _historyFor(BookingItem b) {
    final id = _providerId;
    if (id == null) return null;
    for (final row in b.providerOfferHistory) {
      if (row.providerId == id) return row;
    }
    return null;
  }

  bool _isMissed(BookingItem b) {
    final history = _historyFor(b);
    if (history != null) return history.outcome == 'missed';
    final id = _providerId;
    return id != null && b.missedProviderIds.contains(id);
  }

  int _outcomeAt(BookingItem b) => _historyFor(b)?.at ?? b.createdAt;

  List<BookingItem> get _filtered {
    final now = DateTime.now();
    final start = _period == 'today'
        ? DateTime(now.year, now.month, now.day)
        : _period == '7days'
            ? now.subtract(const Duration(days: 7))
            : _period == '30days'
                ? now.subtract(const Duration(days: 30))
                : DateTime.fromMillisecondsSinceEpoch(0);
    final q = _query.trim().toLowerCase();
    return _rows.where((b) {
      final mineMissed = _isMissed(b);
      final occurred = DateTime.fromMillisecondsSinceEpoch(_outcomeAt(b));
      final periodOk = !occurred.isBefore(start);
      final outcomeOk = _outcome == 'all' || (_outcome == 'missed' && mineMissed) || (_outcome == 'rejected' && !mineMissed);
      final serviceOk = _service == 'all' || b.serviceName == _service;
      final searchOk = q.isEmpty || [b.id, b.serviceName, b.phone, b.address.oneLine].any((v) => v.toLowerCase().contains(q));
      return periodOk && outcomeOk && serviceOk && searchOk;
    }).toList()..sort((a, b) => _outcomeAt(b).compareTo(_outcomeAt(a)));
  }

  @override
  Widget build(BuildContext context) {
    final today = _rows.where((b) => _isMissed(b) && DateTime.fromMillisecondsSinceEpoch(_outcomeAt(b)).year == DateTime.now().year &&
      DateTime.fromMillisecondsSinceEpoch(_outcomeAt(b)).month == DateTime.now().month &&
      DateTime.fromMillisecondsSinceEpoch(_outcomeAt(b)).day == DateTime.now().day).length;
    final week = _rows.where((b) => _isMissed(b) && _outcomeAt(b) >= DateTime.now().subtract(const Duration(days: 7)).millisecondsSinceEpoch).length;
    final month = _rows.where((b) => _isMissed(b) && _outcomeAt(b) >= DateTime.now().subtract(const Duration(days: 30)).millisecondsSinceEpoch).length;
    final services = _rows.map((b) => b.serviceName).toSet().toList()..sort();
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator(color: PColors.green))
            : _error != null
                ? ListView(padding: const EdgeInsets.all(24), children: [
                    const SizedBox(height: 70), Text(_error!, textAlign: TextAlign.center),
                    const SizedBox(height: 12), GhostBtn(label: 'Retry', onPressed: _load, color: PColors.flame),
                  ])
                : ListView(padding: const EdgeInsets.all(16), children: [
                    Text(KaamdaarLanguage.text('Cancelled Bookings & Missed', 'Cancelled aur Missed Bookings'), style: TextStyle(fontSize: 21, fontWeight: FontWeight.normal, color: PColors.text)),
                    const SizedBox(height: 4),
                    Text(KaamdaarLanguage.text('Offers you cancelled or declined, plus requests you missed', 'Aapke cancel/decline kiye gaye aur miss hue requests'), style: TextStyle(fontSize: 12, color: PColors.muted)),
                    const SizedBox(height: 14),
                    Row(children: [
                      Expanded(child: _missedStat('Today', '$today')),
                      const SizedBox(width: 8), Expanded(child: _missedStat('7 days', '$week')),
                      const SizedBox(width: 8), Expanded(child: _missedStat('30 days', '$month')),
                    ]),
                    const SizedBox(height: 14),
                    CardBox(child: Column(children: [
                      DropdownButtonFormField<String>(
                        value: _period, decoration: const InputDecoration(labelText: 'Date range'),
                        items: [
                          DropdownMenuItem(value: 'today', child: Text(KaamdaarLanguage.text('Today', 'Today', 'आज'))),
                          DropdownMenuItem(value: '7days', child: Text(KaamdaarLanguage.text('Last 7 days', 'Last 7 days', 'पिछले 7 दिन'))),
                          DropdownMenuItem(value: '30days', child: Text(KaamdaarLanguage.text('Last 30 days', 'Last 30 days', 'पिछले 30 दिन'))),
                          DropdownMenuItem(value: 'all', child: Text(KaamdaarLanguage.text('All time', 'All time', 'अब तक'))),
                        ],
                        onChanged: (v) => setState(() => _period = v ?? 'today'),
                      ),
                      const SizedBox(height: 8),
                      DropdownButtonFormField<String>(
                        value: _outcome, decoration: const InputDecoration(labelText: 'Outcome'),
                        items: [
                          DropdownMenuItem(value: 'all', child: Text(KaamdaarLanguage.text('All', 'All', 'सभी'))),
                          DropdownMenuItem(value: 'missed', child: Text(KaamdaarLanguage.text('Missed — no response', 'Missed — no response', 'छूटी हुई — जवाब नहीं दिया'))),
                          DropdownMenuItem(value: 'rejected', child: Text(KaamdaarLanguage.text('Cancelled by Provider', 'Cancelled by Provider', 'प्रोफेशनल द्वारा रद्द'))),
                        ],
                        onChanged: (v) => setState(() => _outcome = v ?? 'all'),
                      ),
                      const SizedBox(height: 8),
                      DropdownButtonFormField<String>(
                        value: _service, decoration: const InputDecoration(labelText: 'Service'),
                        items: [DropdownMenuItem(value: 'all', child: Text(KaamdaarLanguage.text('All services', 'All services', 'सभी सेवाएँ'))),
                          ...services.map((s) => DropdownMenuItem(value: s, child: Text(s)))],
                        onChanged: (v) => setState(() => _service = v ?? 'all'),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        decoration: const InputDecoration(prefixIcon: Icon(Icons.search), labelText: 'Search booking, service or customer'),
                        onChanged: (v) => setState(() => _query = v),
                      ),
                    ])),
                    const SizedBox(height: 12),
                    if (_filtered.isEmpty)
                      CardBox(child: Padding(padding: EdgeInsets.all(18), child: Center(child: Text(KaamdaarLanguage.text('No missed bookings match these filters.', 'No missed bookings match these filters.', 'इन फ़िल्टर में कोई छूटी हुई बुकिंग नहीं मिली।')))))
                    else
                      ..._filtered.map((b) {
                        final missed = _isMissed(b);
                        final d = DateTime.fromMillisecondsSinceEpoch(_outcomeAt(b));
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 9),
                          child: CardBox(child: Row(children: [
                            Icon(missed ? Icons.timer_off : Icons.block, color: missed ? PColors.red : PColors.amber),
                            const SizedBox(width: 10),
                            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(b.serviceName, style: const TextStyle(fontWeight: FontWeight.normal)),
                              Text('${b.id} · ${b.phone}', style: const TextStyle(fontSize: 11, color: PColors.muted)),
                              Text('${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year} · ${d.hour.toString().padLeft(2,'0')}:${d.minute.toString().padLeft(2,'0')}', style: const TextStyle(fontSize: 11, color: PColors.muted)),
                            ])),
                            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                              StatusChip(status: missed ? 'missed' : 'rejected'),
                              Text(rupees(b.amount), style: const TextStyle(fontWeight: FontWeight.normal)),
                            ]),
                          ])),
                        );
                      }),
                  ]),
      ),
    );
  }

  Widget _missedStat(String label, String value) => CardBox(
    child: Column(children: [
      Text(label, style: const TextStyle(fontSize: 10, color: PColors.muted)),
      const SizedBox(height: 4),
      Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.normal, color: PColors.red)),
    ]),
  );
}

class WalletTab extends StatefulWidget {
  const WalletTab({super.key});

  @override
  State<WalletTab> createState() => _WalletTabState();
}

class _WalletTabState extends State<WalletTab> {

  WalletInfo? _wallet;
  bool _walletLowShown = false;
  List<WalletTxn> _txns = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final user = await Api.restoreSession();
      if (user == null) return;
      final me = await Api.me(user.phone);
      if (me == null) return;
      final wallet = await Api.wallet(me.id);
      final txns = await Api.walletTxns(me.id);
      if (!mounted) return;
      setState(() {

        _wallet = wallet;
        _txns = txns;
      });
    } catch (_) {
    } finally {
      if (mounted && _loading) setState(() => _loading = false);
    }
  }

  static const int _recentWindowMs = 30 * 24 * 60 * 60 * 1000;
  int _tab = 0;
  bool _exporting = false;

  List<WalletTxn> get _recentTxns {
    final cutoff = DateTime.now().millisecondsSinceEpoch - _recentWindowMs;
    return _txns.where((t) => t.createdAt >= cutoff).toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }

  List<WalletTxn> get _previousTxns {
    final cutoff = DateTime.now().millisecondsSinceEpoch - _recentWindowMs;
    return _txns.where((t) => t.createdAt < cutoff).toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }

  String _two(int n) => n.toString().padLeft(2, '0');

  String _csvDate(int ms) {
    final d = DateTime.fromMillisecondsSinceEpoch(ms);
    return '${d.year}-${_two(d.month)}-${_two(d.day)} ${_two(d.hour)}:${_two(d.minute)}';
  }

  String _csvEscape(String value) => '"${value.replaceAll('"', '""')}"';

  String _buildCsv() {
    final rows = <String>['Date,Type,Description,Amount (INR),Balance after (INR)'];
    for (final t in _txns) {
      rows.add([
        _csvEscape(_csvDate(t.createdAt)),
        _csvEscape(t.kind),
        _csvEscape(t.note.isEmpty ? t.kind : t.note),
        t.amount.toString(),
        t.balanceAfter.toString(),
      ].join(','));
    }
    return rows.join('\r\n');
  }

  Future<void> _exportCsv({required bool share}) async {
    if (_txns.isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No transactions to export yet.')),
        );
      }
      return;
    }
    setState(() => _exporting = true);
    try {
      Directory dir;
      try {
        dir = await getDownloadsDirectory() ?? await getApplicationDocumentsDirectory();
      } catch (_) {
        dir = await getApplicationDocumentsDirectory();
      }
      if (!await dir.exists()) await dir.create(recursive: true);
      final now = DateTime.now();
      final stamp = '${now.year}${_two(now.month)}${_two(now.day)}-${_two(now.hour)}${_two(now.minute)}';
      final file = File('${dir.path}/kaamdaar-wallet-transactions-$stamp.csv');
      await file.writeAsString(_buildCsv(), flush: true);
      if (share) {
        await SharePlus.instance.share(ShareParams(
          files: [XFile(file.path, mimeType: 'text/csv')],
          subject: 'Kaamdaar wallet transactions',
          text: 'Kaamdaar wallet transactions (${_txns.length} entries)',
        ));
      } else if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('CSV downloaded: ${file.path}')),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not export CSV: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  Widget _txnTab(int index, String title, String subtitle) {
    final active = _tab == index;
    final count = index == 0 ? _recentTxns.length : _previousTxns.length;
    return GestureDetector(
      onTap: () => setState(() => _tab = index),
      behavior: HitTestBehavior.opaque,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        decoration: BoxDecoration(
          color: active ? PColors.green : Colors.transparent,
          borderRadius: BorderRadius.circular(13),
          boxShadow: active
              ? [BoxShadow(color: PColors.green.withValues(alpha: .28), blurRadius: 10, offset: const Offset(0, 4))]
              : const [],
        ),
        child: Column(children: [
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            Flexible(
              child: Text(title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                      fontSize: 12, fontWeight: FontWeight.w500,
                      color: active ? Colors.white : PColors.text)),
            ),
            const SizedBox(width: 5),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(
                color: active ? Colors.white.withValues(alpha: .24) : PColors.border.withValues(alpha: .7),
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text('$count',
                  style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w500,
                      color: active ? Colors.white : PColors.text)),
            ),
          ]),
          const SizedBox(height: 2),
          Text(subtitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 9.5,
                  color: active ? Colors.white.withValues(alpha: .86) : PColors.muted)),
        ]),
      ),
    );
  }

  Widget _txnTile(WalletTxn t) {
    final credit = t.amount >= 0;
    final d = DateTime.fromMillisecondsSinceEpoch(t.createdAt);
    final date = '${_two(d.day)}/${_two(d.month)}/${d.year} · ${_two(d.hour)}:${_two(d.minute)}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: CardBox(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12),
        child: Row(children: [
          IconBox(
            icon: credit ? Icons.south_west_rounded : Icons.north_east_rounded,
            color: credit ? PColors.green : PColors.red,
            size: 38,
            iconSize: 19,
            radius: 12,
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t.note.isEmpty ? t.kind : t.note,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 12.5, color: PColors.text)),
              const SizedBox(height: 3),
              Text('$date · ${t.kind}',
                  style: const TextStyle(fontSize: 10.5, color: PColors.textDim)),
            ]),
          ),
          const SizedBox(width: 8),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text('${credit ? '+' : '−'}${rupees(t.amount.abs())}',
                style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13,
                    color: credit ? PColors.green : PColors.red)),
            const SizedBox(height: 2),
            Text('Bal ${rupees(t.balanceAfter)}',
                style: const TextStyle(fontSize: 9.5, color: PColors.textDim)),
          ]),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(color: PColors.green));
    }
    final balance = _wallet?.balance ?? 0;
    final current = _tab == 0 ? _recentTxns : _previousTxns;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 26),
          children: [
            Text(KaamdaarLanguage.text('My Wallet', 'Mera Wallet'),
                style: TextStyle(
                    fontSize: 18, fontWeight: FontWeight.w500, color: PColors.text)),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                    colors: [PColors.greenDark, PColors.flame],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(KaamdaarLanguage.text('Current Balance', 'Current Balance'),
                      style: TextStyle(color: Colors.white70, fontSize: 12, fontWeight: FontWeight.w500, letterSpacing: .3)),
                  const SizedBox(height: 4),
                  Text(rupees(balance),
                      style: const TextStyle(
                          color: Colors.white, fontSize: 30, fontWeight: FontWeight.w500)),
                  const SizedBox(height: 12),
                  const Text(
                    'Wallet top-ups are processed by Admin after payment verification.',
                    style: TextStyle(color: Colors.white70, fontSize: 11.5),
                  ),
                  const SizedBox(height: 8),
                  Text(KaamdaarLanguage.text('Minimum balance ₹200 — 10% commission is debited after every paid job.', 'Minimum balance ₹200 — 10% commission is debited after every paid job.', 'न्यूनतम बैलेंस ₹200 — हर भुगतान वाले काम के बाद 10% कमीशन कटेगा।'),
                      style: TextStyle(
                          color: Colors.white.withValues(alpha: .8), fontSize: 10.5)),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(color: PColors.cardAlt, borderRadius: BorderRadius.circular(17)),
              child: Row(children: [
                Expanded(child: _txnTab(0,
                    KaamdaarLanguage.text('Recent Transactions', 'Recent Transactions'),
                    KaamdaarLanguage.text('Last 30 days', 'Last 30 days'))),
                Expanded(child: _txnTab(1,
                    KaamdaarLanguage.text('Previous Transactions', 'Previous Transactions'),
                    KaamdaarLanguage.text('Older than 30 days', 'Older than 30 days'))),
              ]),
            ),
            const SizedBox(height: 12),
            if (current.isEmpty)
              CardBox(
                child: Row(children: [
                  const Icon(Icons.receipt_long_outlined, color: PColors.muted),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      _tab == 0
                          ? KaamdaarLanguage.text('No recent transactions', 'Abhi koi recent transaction nahi hai')
                          : KaamdaarLanguage.text('No previous transactions', 'Koi purani transaction nahi hai'),
                      style: const TextStyle(color: PColors.muted, fontSize: 12.5),
                    ),
                  ),
                ]),
              )
            else
              ...current.map(_txnTile),
            const SizedBox(height: 12),
            CardBox(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    const Icon(Icons.description_outlined, size: 18, color: PColors.greenDark),
                    const SizedBox(width: 8),
                    Text(KaamdaarLanguage.text('Export & Share', 'Export aur Share'),
                        style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13.5, color: PColors.text)),
                  ]),
                  const SizedBox(height: 4),
                  Text(
                    KaamdaarLanguage.text(
                      'Download all transactions as CSV or share the CSV file.',
                      'Saari transactions CSV mein download karein ya CSV file share karein.',
                    ),
                    style: const TextStyle(fontSize: 11.5, color: PColors.muted),
                  ),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _exporting || _txns.isEmpty ? null : () => _exportCsv(share: false),
                        icon: const Icon(Icons.download_rounded, size: 18),
                        label: Text(KaamdaarLanguage.text('Export CSV', 'Export CSV'),
                            style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 12.5)),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: PColors.greenDark,
                          side: const BorderSide(color: PColors.border),
                          minimumSize: const Size.fromHeight(46),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(13)),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _exporting || _txns.isEmpty ? null : () => _exportCsv(share: true),
                        icon: _exporting
                            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : const Icon(Icons.share_rounded, size: 18),
                        label: Text(KaamdaarLanguage.text('Share CSV', 'Share CSV'),
                            style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 12.5)),
                        style: FilledButton.styleFrom(
                          backgroundColor: PColors.green,
                          foregroundColor: Colors.white,
                          minimumSize: const Size.fromHeight(46),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(13)),
                        ),
                      ),
                    ),
                  ]),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/* ------------------------------- profile -------------------------------- */

class ProfileTab extends StatefulWidget {
  const ProfileTab({super.key});

  @override
  State<ProfileTab> createState() => _ProfileTabState();
}

class _ProfileTabState extends State<ProfileTab> {
  ProviderItem? _me;
  SessionUser? _user;
  bool _loading = true;
  String? _error;
  Map<String, String> _photoHeaders = const {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) setState(() { _loading = _me == null; _error = null; });
    try {
      final user = await Api.restoreSession();
      _photoHeaders = await Api.authHeaders();
      if (user == null) {
        if (mounted) setState(() => _error = 'Session expired. Please log in again.');
        return;
      }
      final me = await Api.me(user.phone);
      if (!mounted) return;
      setState(() {
        _user = user;
        _me = me;
        if (me == null) _error = 'Provider profile not found for this mobile number.';
      });
    } catch (e) {
      if (mounted) {
        setState(() => _error = e is ApiException
            ? e.message
            : 'Could not load profile. Please check your connection and try again.');
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Widget _initials(ProviderItem? me) => Center(
        child: Text(
          (me?.name.isNotEmpty ?? false) ? me!.name[0].toUpperCase() : 'P',
          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w500, color: PColors.greenDark),
        ),
      );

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
            child: Row(children: [const Icon(Icons.language), const SizedBox(width: 12), const Text('English'), if (current == 'en') const Spacer(), if (current == 'en') const Icon(Icons.check, color: PColors.green)])),
          SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'hinglish'),
            child: Row(children: [const Icon(Icons.chat_bubble_outline), const SizedBox(width: 12), const Text('Hinglish'), if (current == 'hinglish') const Spacer(), if (current == 'hinglish') const Icon(Icons.check, color: PColors.green)])),
        ],
      ),
    );
    if (selected == null) return;
    await KaamdaarLanguage.save(selected);
    if (mounted) setState(() {});
  }

  Future<void> _logout() async {
    // Stop ringing offers and polling once the Pro is signed out.
    JobAlertCenter.instance.stop();
    await Api.clearSession();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const LoginScreen()), (route) => false);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _me == null) {
      return const Center(child: CircularProgressIndicator(color: PColors.green));
    }
    final me = _me;
    if (me == null) {
      return SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            CardBox(
              child: Column(
                children: [
                  const Icon(Icons.cloud_off_rounded, size: 34, color: PColors.flame),
                  const SizedBox(height: 10),
                  Text(_error ?? 'Could not load profile.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 13, color: PColors.muted)),
                  const SizedBox(height: 12),
                  PrimaryBtn(label: 'Retry', icon: Icons.refresh, onPressed: _load),
                ],
              ),
            ),
          ],
        ),
      );
    }
    return SafeArea(
      child: RefreshIndicator(
        color: PColors.flame,
        onRefresh: _load,
        child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 26),
        children: [
          if (_error != null) Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: CardBox(
              child: Row(
                children: [
                  const Icon(Icons.error_outline, color: PColors.red, size: 18),
                  const SizedBox(width: 8),
                  Expanded(child: Text(_error!, style: const TextStyle(fontSize: 12, color: PColors.muted))),
                  TextButton(onPressed: _load, child: const Text('Retry', style: TextStyle(color: PColors.flame, fontWeight: FontWeight.w500))),
                ],
              ),
            ),
          ),
          CardBox(
            child: Row(
              children: [
                Container(
                  width: 56,
                  height: 56,
                  clipBehavior: Clip.antiAlias,
                  decoration: BoxDecoration(
                    color: PColors.green.withValues(alpha: .14),
                    shape: BoxShape.circle,
                  ),
                  child: (me != null && me.profilePhoto.trim().isNotEmpty)
                      ? Image.network(
                          Api.assetUrl(me.profilePhoto),
                          key: ValueKey(me.profilePhoto),
                          width: 56,
                          height: 56,
                          fit: BoxFit.cover,
                          cacheWidth: 240,
                          headers: _photoHeaders,
                          errorBuilder: (_, __, ___) => _initials(me),
                        )
                      : _initials(me),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(me?.name ?? 'Professional',
                          style: const TextStyle(
                              fontWeight: FontWeight.w500, fontSize: 16)),
                      const SizedBox(height: 2),
                      Text('+91 ${_user?.phone ?? ''}',
                          style:
                              const TextStyle(fontSize: 12, color: PColors.muted)),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          const Icon(Icons.star, size: 14, color: PColors.amber),
                          Text(' ${me?.rating.toStringAsFixed(1) ?? '0.0'}',
                              style: const TextStyle(
                                  fontSize: 12, fontWeight: FontWeight.w500)),
                          Text(' • ${me?.jobs ?? 0} jobs',
                              style: const TextStyle(
                                  fontSize: 11.5, color: PColors.muted)),
                        ],
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: (me?.verified ?? false)
                        ? PColors.green.withValues(alpha: .14)
                        : PColors.amber.withValues(alpha: .2),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    (me?.verified ?? false) ? 'Verified' : 'KYC ${me?.kycStatus ?? ''}',
                    style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w500,
                        color: (me?.verified ?? false)
                            ? PColors.green
                            : PColors.amber),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          CardBox(
            borderColor: PColors.green.withValues(alpha: .35),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  const Icon(Icons.qr_code_2, size: 18, color: PColors.green),
                  const SizedBox(width: 6),
                  Text(KaamdaarLanguage.text('My UPI QR (for customer payments)', 'Mera UPI QR (customer payment ke liye)'),
                      style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
                ]),
                const SizedBox(height: 6),
                Text((me?.upiId ?? '').isNotEmpty
                    ? 'UPI ID: ${me!.upiId}'
                    : 'UPI ID Admin dwara set kiya jayega.',
                    style: const TextStyle(fontSize: 12, color: PColors.muted)),
                const SizedBox(height: 10),
                if ((me?.upiQrCode ?? '').trim().isNotEmpty)
                  Center(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        color: Colors.white,
                        padding: const EdgeInsets.all(8),
                        child: Image.network(
                          Api.assetUrl(me!.upiQrCode),
                          width: 190,
                          height: 190,
                          fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) => const SizedBox(
                            height: 80,
                            child: Center(child: Text('QR load nahi hua', style: TextStyle(fontSize: 12, color: PColors.red))),
                          ),
                        ),
                      ),
                    ),
                  )
                else
                  const Text('QR upload pending — Admin se sampark karein.',
                      style: TextStyle(fontSize: 12, color: PColors.amber)),
                const SizedBox(height: 8),
                const Text('Customer UPI choose karega to yahi QR + payable amount dikhega. Poora amount aapko milta hai; 10% commission sirf wallet se debit hota hai.',
                    style: TextStyle(fontSize: 11, color: PColors.muted)),
              ],
            ),
          ),
          const SizedBox(height: 14),
          CardBox(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(KaamdaarLanguage.text('Services you provide', 'Aapki Services'),
                    style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: (me?.services ?? [])
                      .map((s) => Chip(
                            label: Text(s, style: const TextStyle(fontSize: 11)),
                            backgroundColor: PColors.green.withValues(alpha: .1),
                            side: BorderSide.none,
                          ))
                      .toList(),
                ),
                const Divider(height: 22),
                Row(
                  children: [
                    const Icon(Icons.location_on_outlined, size: 16, color: PColors.muted),
                    const SizedBox(width: 6),
                    Expanded(
                        child: Text(me?.city ?? '—',
                            style: const TextStyle(fontSize: 12.5))),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    const Icon(Icons.workspace_premium_outlined,
                        size: 16, color: PColors.muted),
                    const SizedBox(width: 6),
                    Text('${me?.experience ?? 0} years experience',
                        style: const TextStyle(fontSize: 12.5)),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          CardBox(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(Icons.folder_shared_outlined, size: 18, color: PColors.flame),
                    SizedBox(width: 8),
                    Text('My documents',
                        style: TextStyle(fontWeight: FontWeight.w500, fontSize: 14)),
                  ],
                ),
                const SizedBox(height: 4),
                const Text('Uploaded by Kaamdaar Admin. Tap a document to view it.',
                    style: TextStyle(fontSize: 11.5, color: PColors.muted)),
                const SizedBox(height: 8),
                _documentTile('Aadhaar card', Icons.badge_outlined, me?.docAadhaar ?? ''),
                _documentTile('Driving licence', Icons.directions_car_outlined, me?.docDrivingLicence ?? ''),
                _documentTile('Police verification certificate', Icons.verified_user_outlined, me?.docPoliceVerification ?? ''),
                _documentTile('Address proof', Icons.home_work_outlined, me?.docAddressProof ?? ''),
              ],
            ),
          ),
          const SizedBox(height: 14),
          _tile(Icons.support_agent_rounded, 'Complaints & Reviews', () {
            Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ProviderFeedbackScreen()));
          }),
          _tile(Icons.translate_rounded, 'Language / Bhasha', _chooseLanguage),
          _tile(Icons.devices, 'Pair Web Browser', _pairBrowser),
          _tile(Icons.help_outline, KaamdaarLanguage.text('Help & Support', 'Help aur Support'), () {
            showDialog<void>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: Text(KaamdaarLanguage.text('Help & Support', 'Help aur Support')),
                content: const Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('• Accept before the active ring timer ends'),
                    SizedBox(height: 6),
                    Text('• Start OTP customer se lein'),
                    SizedBox(height: 6),
                    Text('• Commission 10% har paid job par'),
                    SizedBox(height: 10),
                    Text('support@kaamdaar.in',
                        style: TextStyle(fontWeight: FontWeight.normal)),
                  ],
                ),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
                ],
              ),
            );
          }),
          _tile(Icons.logout, 'Logout', _logout, danger: true),
        ],
      ),
      ),
    );
  }

  Widget _documentTile(String label, IconData icon, String url) {
    final hasDoc = url.trim().isNotEmpty;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: hasDoc ? () => _openDocument(label, url) : null,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: PColors.cardAlt,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: PColors.border),
          ),
          child: Row(
            children: [
              if (hasDoc && url.trim().toLowerCase().contains(RegExp(r'\.(png|jpe?g|webp|gif)(\?|$)')))
                ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: Image.network(Api.assetUrl(url), headers: _photoHeaders, width: 34, height: 34, fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => Icon(icon, size: 19, color: PColors.flame)),
                )
              else
                Icon(icon, size: 19, color: hasDoc ? PColors.flame : PColors.textDim),
              const SizedBox(width: 10),
              Expanded(
                child: Text(label,
                    style: TextStyle(fontSize: 13, color: hasDoc ? PColors.text : PColors.textDim)),
              ),
              if (hasDoc)
                const Row(
                  children: [
                    Text('View', style: TextStyle(fontSize: 12, color: PColors.flame, fontWeight: FontWeight.w500)),
                    Icon(Icons.chevron_right, size: 18, color: PColors.flame),
                  ],
                )
              else
                const Text('Not uploaded', style: TextStyle(fontSize: 11, color: PColors.textDim)),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openDocument(String label, String url) async {
    final full = Api.assetUrl(url);
    if (full.isEmpty) return;
    final isPdf = full.toLowerCase().endsWith('.pdf');
    // Documents are private: images load with the provider's session headers.
    final headers = await Api.authHeaders();
    if (!mounted) return;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: PColors.card,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(child: Text(label, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500))),
                  IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                ],
              ),
              const SizedBox(height: 8),
              if (isPdf)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Column(
                    children: [
                      const Icon(Icons.picture_as_pdf_outlined, size: 46, color: PColors.flame),
                      const SizedBox(height: 8),
                      const Text('PDF document', style: TextStyle(fontSize: 13, color: PColors.muted)),
                      const SizedBox(height: 12),
                      PrimaryBtn(
                        label: 'Open PDF',
                        icon: Icons.open_in_new,
                        onPressed: () async {
                          try {
                            final uploadId = Uri.parse(full).pathSegments.last;
                            final data = await Api.post('/api/uploads/$uploadId/link', const {});
                            final link = Api.assetUrl((data['url'] ?? '').toString());
                            if (link.isEmpty) throw Exception('Missing link');
                            await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication);
                          } catch (_) {
                            if (ctx.mounted) {
                              ScaffoldMessenger.of(ctx).showSnackBar(
                                const SnackBar(content: Text('Could not open this document. Please try again.')),
                              );
                            }
                          }
                        },
                      ),
                    ],
                  ),
                )
              else
                Flexible(
                  child: InteractiveViewer(
                    maxScale: 4,
                    child: Image.network(full, headers: headers, fit: BoxFit.contain,
                        loadingBuilder: (context, child, progress) => progress == null
                            ? child
                            : const Padding(
                                padding: EdgeInsets.all(24),
                                child: CircularProgressIndicator(color: PColors.flame),
                              ),
                        errorBuilder: (_, __, ___) => const Padding(
                              padding: EdgeInsets.all(24),
                              child: Text('Could not load this document.', style: TextStyle(color: PColors.muted)),
                            )),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tile(IconData icon, String label, VoidCallback onTap,
      {bool danger = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: CardBox(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
        onTap: onTap,
        child: ListTile(
          contentPadding: EdgeInsets.zero,
          leading: Icon(icon, color: danger ? PColors.red : PColors.ink, size: 21),
          title: Text(label,
              style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.normal,
                  color: danger ? PColors.red : PColors.text)),
          trailing: const Icon(Icons.chevron_right, size: 20, color: PColors.textDim),
        ),
      ),
    );
  }
}
