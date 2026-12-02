/// Home shell: bottom nav (Home / Bookings / Profile) with the mockup's
library;
/// home screen — location header, search, banner, categories, recent bookings.
import 'package:flutter/material.dart';
import 'dart:ui' show ImageFilter;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;
import 'package:speech_to_text/speech_to_text.dart' as stt;
import 'dart:convert';
import 'dart:async';

import '../core/api.dart';
import '../core/app_language.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'bookings.dart';
import 'notifications.dart';
import 'profile.dart';
import 'service.dart';
import 'service_discovery.dart';
import 'tracking.dart';
import '../widgets/kaamdaar_bot.dart';

ImageProvider? _homeProfileImage(String source) {
  if (source.isEmpty) return null;
  try {
    if (source.startsWith('data:image/')) {
      final comma = source.indexOf(',');
      if (comma < 0) return null;
      return MemoryImage(base64Decode(source.substring(comma + 1)));
    }
    final uri = Uri.tryParse(source);
    if (uri != null && (uri.scheme == 'https' || uri.scheme == 'http')) {
      return NetworkImage(source);
    }
  } catch (_) {
    return null;
  }
  return null;
}

/// Category / service icon lookup (admin chooses lucide names on the web;
/// the app maps by keyword so any admin-added service still gets a glyph).
IconData iconFor(String key) {
  final k = key.toLowerCase();
  if (k.contains('ac') || k.contains('air')) return Icons.ac_unit;
  if (k.contains('plumb') || k.contains('pipe') || k.contains('tap')) {
    return Icons.plumbing;
  }
  if (k.contains('electric') || k.contains('wiring')) return Icons.bolt;
  if (k.contains('clean') || k.contains('sweep')) return Icons.cleaning_services;
  if (k.contains('paint')) return Icons.format_paint;
  if (k.contains('carp') || k.contains('wood')) return Icons.chair;
  if (k.contains('appliance') || k.contains('washer')) return Icons.local_laundry_service;
  if (k.contains('pest')) return Icons.bug_report;
  if (k.contains('beaut') || k.contains('salon')) return Icons.content_cut;
  if (k.contains('mason') || k.contains('wall')) return Icons.foundation;
  if (k.contains('garden') || k.contains('lawn')) return Icons.grass;
  if (k.contains('water') || k.contains('tank')) return Icons.water_drop;
  if (k.contains('install')) return Icons.build;
  return Icons.home_repair_service;
}

class HomeScreen extends StatefulWidget {
  final int homeTab;
  const HomeScreen({super.key, this.homeTab = 0});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _tab = 0;
  final Set<int> _visitedTabs = {0};

  @override
  void initState() {
    super.initState();
    _tab = widget.homeTab;
    _restoreHomeTab();
    _restoreActiveBooking();
  }

  Future<void> _restoreActiveBooking() async {
    try {
      final user = await Api.restoreSession();
      if (user == null) return;
      final bookings = await Api.userBookings(user.id);
      final active = bookings.where((booking) => booking.isLive).toList()
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(
        'kaamdaar_active_tracking_bookings',
        active.map((booking) => booking.id).toList(),
      );
      if (active.isEmpty || !mounted) return;
      // Restore the most recently active booking; all other simultaneous
      // provider bookings remain available in the Bookings tab.
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        if (!mounted) return;
        await Navigator.of(context).push(MaterialPageRoute(
          builder: (_) => TrackScreen(bookingId: active.first.id),
        ));
      });
    } catch (_) {
      // If network is temporarily unavailable, keep the Home screen usable.
    }
  }

  Future<void> _restoreHomeTab() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getInt('kaamdaar_customer_home_tab');
      if (!mounted || saved == null || saved < 0 || saved > 2) return;
      setState(() {
        _tab = saved;
        _visitedTabs.add(saved);
      });
    } catch (_) {
      // Keep the default Home tab if local preference storage is unavailable.
    }
  }

  Future<void> _saveHomeTab(int index) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setInt('kaamdaar_customer_home_tab', index);
    } catch (_) {
      // Tab navigation must remain usable even if persistence fails.
    }
  }

  Widget _navItem(int index, IconData icon, String label) {
    final active = _tab == index;
    return Expanded(child: InkWell(
      borderRadius: BorderRadius.circular(18),
      onTap: () => setState(() {
        _tab = index;
        _visitedTabs.add(index);
        _saveHomeTab(index);
      }),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 280),
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: BoxDecoration(color: active ? KColors.flame : Colors.transparent, borderRadius: BorderRadius.circular(18)),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, color: active ? Colors.white : KColors.navy.withOpacity(.62), size: 29),
          const SizedBox(height: 3),
          Text(label, style: TextStyle(color: active ? Colors.white : KColors.navy.withOpacity(.72), fontSize: 11, fontWeight: FontWeight.w900)),
        ]),
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      _HomeTab(onOpenProfile: () => setState(() {
        _tab = 2;
        _visitedTabs.add(2);
        _saveHomeTab(2);
      })),
      const BookingsScreen(),
      const ProfileScreen(),
    ];
    return Scaffold(
      body: Stack(children: [
        IndexedStack(
          index: _tab,
          children: [
            for (var i = 0; i < pages.length; i++)
              if (_visitedTabs.contains(i)) pages[i] else const SizedBox.shrink(),
          ],
        ),
        const KaamdaarBotLauncher(),
      ]),
      bottomNavigationBar: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(30),
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 7),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(.78),
                  borderRadius: BorderRadius.circular(30),
                  border: Border.all(color: Colors.white.withOpacity(.72), width: 1.2),
                  boxShadow: [BoxShadow(color: KColors.navy.withOpacity(.16), blurRadius: 26, offset: const Offset(0, 9))],
                ),
                child: Row(children: [
              _navItem(0, Icons.home_rounded, KaamdaarLanguage.text('Home', 'Home')),
              _navItem(1, Icons.receipt_long_rounded, KaamdaarLanguage.text('Bookings', 'Bookings')),
              _navItem(2, Icons.person_rounded, KaamdaarLanguage.text('Profile', 'Profile')),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HomeTab extends StatefulWidget {
  final VoidCallback onOpenProfile;
  const _HomeTab({required this.onOpenProfile});

  @override
  State<_HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<_HomeTab> {
  final _search = TextEditingController();
  final ScrollController _categoryScrollController = ScrollController();
  final stt.SpeechToText _speech = stt.SpeechToText();
  bool _listening = false;
  int _searchHintIndex = 0;
  Timer? _searchHintTimer;
  Timer? _providerCountTimer;
  Timer? _adTimer;
  final PageController _adPageController = PageController();
  int _adPage = 0;
  bool _refreshingProviderCounts = false;
  Map<String, int> _providerCounts = {};
  List<ServiceItem> _services = [];
  List<String> _categories = [];
  List<BookingItem> _recent = [];
  SessionUser? _user;
  bool _loading = true;
  String? _error;
  String? _selectedCategory;
  String _locationLabel = 'Detecting your location…';
  double? _latitude;
  double? _longitude;

  @override
  void initState() {
    super.initState();
    _searchHintTimer = Timer.periodic(const Duration(milliseconds: 2600), (_) {
      if (mounted && _search.text.isEmpty) {
        setState(() => _searchHintIndex = (_searchHintIndex + 1) % _searchHints.length);
      }
    });
    _providerCountTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      _refreshProviderCounts();
    });
    _adTimer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!mounted || !_adPageController.hasClients) return;
      _adPage = (_adPage + 1) % 3;
      _adPageController.animateToPage(_adPage, duration: const Duration(milliseconds: 450), curve: Curves.easeInOutCubic);
    });
    _detectLocation();
  }

  static const List<String> _fallbackSearchHints = [
    'Search AC repair', 'Search plumbing', 'Search home cleaning',
    'Search electrician', 'Search appliance repair',
  ];

  List<String> get _searchHints => _categories.isEmpty
      ? _fallbackSearchHints
      : _categories.map((category) => 'Search $category').toList();

  Future<void> _refreshProviderCounts() async {
    if (_refreshingProviderCounts || _latitude == null || _longitude == null || _services.isEmpty) return;
    _refreshingProviderCounts = true;
    try {
      final counts = await Api.providerCounts(
        _services.map((service) => service.id).where((id) => id.isNotEmpty).toList(),
        _latitude!, _longitude!,
      );
      if (mounted) setState(() => _providerCounts = counts);
    } catch (_) {
      // Keep the last successful snapshot if the network is intermittent.
    } finally {
      _refreshingProviderCounts = false;
    }
  }

  Future<void> _detectLocation() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        if (mounted) setState(() => _locationLabel = 'Turn on phone Location to continue');
        await Geolocator.openLocationSettings();
        return;
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        if (mounted) setState(() => _locationLabel = 'Enable location to find nearby services');
        await _load();
        return;
      }
      var position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.bestForNavigation, timeLimit: Duration(seconds: 15)),
      );
      // A second GPS sample often improves the first fix on phones that have
      // just enabled location or are moving from indoors to open sky.
      if (position.accuracy > 60) {
        try {
          final retry = await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(accuracy: LocationAccuracy.bestForNavigation, timeLimit: Duration(seconds: 12)),
          );
          if (retry.accuracy < position.accuracy) position = retry;
        } catch (_) {}
      }
      final locationIsPrecise = position.accuracy <= 100;
      var label = locationIsPrecise
          ? 'Current location'
          : 'GPS accuracy low (±${position.accuracy.round()} m) — tap to retry';
      if (locationIsPrecise) try {
        final uri = Uri.https('nominatim.openstreetmap.org', '/reverse', {
          'format': 'jsonv2', 'lat': '${position.latitude}', 'lon': '${position.longitude}',
          'zoom': '18', 'addressdetails': '1', 'accept-language': 'en',
        });
        final response = await http.get(uri, headers: {'User-Agent': 'Kaamdaar/1.0 (location lookup)'});
        if (response.statusCode == 200) {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          final a = (data['address'] as Map?)?.cast<String, dynamic>() ?? {};
          final street = [a['house_number'], a['road']].where((v) => v != null && '$v'.isNotEmpty).join(' ');
          final locality = a['suburb'] ?? a['neighbourhood'] ?? a['quarter'] ?? a['village'] ?? a['town'] ?? a['city_district'] ?? a['city'] ?? '';
          final city = a['city'] ?? a['town'] ?? a['village'] ?? a['state_district'] ?? '';
          final pin = a['postcode'] ?? '';
          label = [street, locality, city, pin].where((v) => '$v'.isNotEmpty).toSet().join(', ');
          if (label.isEmpty) label = (data['display_name'] ?? 'Current location').toString();
        }
      } catch (_) {}
      if (mounted) setState(() {
        _latitude = locationIsPrecise ? position.latitude : null;
        _longitude = locationIsPrecise ? position.longitude : null;
        _locationLabel = label;
      });
      if (locationIsPrecise) {
        try {
          await Api.post('/api/location', {
            'latitude': position.latitude,
            'longitude': position.longitude,
            'accuracy': position.accuracy,
            'address': label,
          });
        } catch (_) {
          // Location remains available locally; server sync retries on next detection.
        }
      }
      await _load();
    } catch (_) {
      if (mounted) setState(() => _locationLabel = 'Could not detect location — tap to retry');
      await _load();
    }
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      // Start independent network requests together so home-screen startup is
      // bounded by the slowest request rather than the sum of each request.
      final userFuture = Api.restoreSession();
      final servicesFuture = Api.catalog(lat: _latitude, lng: _longitude);
      final user = await userFuture;
      final services = await servicesFuture;
      Map<String, int> providerCounts = {};
      if (_latitude != null && _longitude != null) {
        try {
          providerCounts = await Api.providerCounts(
            services.map((service) => service.id).where((id) => id.isNotEmpty).toList(),
            _latitude!, _longitude!,
          );
        } catch (_) {
          // Catalogue remains usable if availability is temporarily unreachable.
        }
      }
      List<BookingItem> recent = [];
      if (user != null) {
        final bookingsFuture = Api.userBookings(user.id);
        final all = await bookingsFuture;
        recent = all.where((b) => b.isLive).toList()
          ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      }
      if (!mounted) return;
      setState(() {
        _user = user;
        // Root catalogue records define the main categories; keep the full catalogue
        // so selecting a main category shows every service beneath it.
        _services = services;
        _providerCounts = providerCounts;
        _categories = services.where((s) => s.parent.isEmpty && s.category.trim().isNotEmpty)
            .map((s) => s.category.trim()).toSet().toList()..sort();
        _recent = recent;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<ServiceItem> get _filtered {
    final q = _search.text.trim().toLowerCase();
    final categoryIds = <String>{};
    if (_selectedCategory != null) {
      // A category may contain nested services/sub-services. Include every
      // descendant of its root service, not only records with the same label.
      final roots = _services.where((s) => s.parent.isEmpty && s.category.trim() == _selectedCategory);
      categoryIds.addAll(roots.map((s) => s.id));
      var changed = true;
      while (changed) {
        changed = false;
        for (final service in _services) {
          if (service.parent.isNotEmpty && categoryIds.contains(service.parent) && categoryIds.add(service.id)) {
            changed = true;
          }
        }
      }
    }
    return _services.where((s) {
      final matchesCategory = _selectedCategory == null ||
          s.category.trim() == _selectedCategory || categoryIds.contains(s.id);
      final matchesQuery = q.isEmpty || s.name.toLowerCase().contains(q) ||
          s.category.toLowerCase().contains(q) || s.tagline.toLowerCase().contains(q);
      return matchesCategory && matchesQuery;
    }).toList();
  }

  Future<void> _toggleVoiceSearch() async {
    if (_listening) {
      await _speech.stop();
      if (mounted) setState(() => _listening = false);
      return;
    }
    try {
      final available = await _speech.initialize(
        onStatus: (status) {
          if (mounted && (status == 'done' || status == 'notListening')) {
            setState(() => _listening = false);
          }
        },
        onError: (_) {
          if (mounted) setState(() => _listening = false);
        },
      );
      if (!available || !mounted) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(KaamdaarLanguage.text('Voice search is not available on this device', 'Voice search is not available on this device', 'इस डिवाइस पर आवाज़ से खोज उपलब्ध नहीं है'))),
          );
        }
        return;
      }
      setState(() => _listening = true);
      await _speech.listen(
        localeId: 'hi_IN',
        listenFor: const Duration(seconds: 12),
        pauseFor: const Duration(seconds: 3),
        onResult: (result) {
          if (!mounted) return;
          setState(() {
            _search.text = result.recognizedWords;
            _search.selection = TextSelection.collapsed(offset: _search.text.length);
          });
        },
      );
    } catch (_) {
      if (mounted) setState(() => _listening = false);
    }
  }

  @override
  void dispose() {
    _searchHintTimer?.cancel();
    _providerCountTimer?.cancel();
    _adTimer?.cancel();
    _adPageController.dispose();
    _search.dispose();
    _categoryScrollController.dispose();
    _speech.stop();
    super.dispose();
  }

  void _open(ServiceItem s) {
    showModalBottomSheet<void>(
      context: context, isScrollControlled: true, backgroundColor: Colors.transparent,
      builder: (sheetContext) => SafeArea(top: false,
        child: Container(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
          decoration: const BoxDecoration(color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Center(child: Container(width: 42, height: 4,
              decoration: BoxDecoration(color: const Color(0xFFD9DEE7), borderRadius: BorderRadius.circular(8)))),
            const SizedBox(height: 18),
            Row(children: [
              Container(width: 64, height: 64, clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(color: KColors.flame.withOpacity(.10), borderRadius: BorderRadius.circular(16)),
                child: s.image.trim().isNotEmpty
                  ? Image.network(s.image, fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => Icon(iconFor(s.icon.isEmpty ? s.category : s.icon), color: KColors.flame, size: 30))
                  : Icon(iconFor(s.icon.isEmpty ? s.category : s.icon), color: KColors.flame, size: 30)),
              const SizedBox(width: 13),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(s.name, style: const TextStyle(color: KColors.navy, fontSize: 18, fontWeight: FontWeight.w900)),
                const SizedBox(height: 5),
                Text(s.price == 0 ? 'Price on request' : 'Starting ${rupees(s.price)}',
                  style: const TextStyle(color: KColors.flame, fontWeight: FontWeight.w900, fontSize: 14)),
              ])),
            ]),
            const SizedBox(height: 14),
            Text(s.tagline.trim().isEmpty ? 'Professional home service at your doorstep.' : s.tagline,
              style: const TextStyle(color: Colors.black54, fontSize: 13, height: 1.45)),
            const SizedBox(height: 12),
            ProviderCountLabel(count: _providerCounts[s.id]),
            const SizedBox(height: 18),
            SizedBox(width: double.infinity, height: 52,
              child: ElevatedButton.icon(
                onPressed: () {
                  Navigator.of(sheetContext).pop();
                  if (_providerCounts.containsKey(s.id) && (_providerCounts[s.id] ?? 0) == 0) {
                    showDialog<void>(context: context, builder: (dialogContext) => AlertDialog(
                      icon: const Icon(Icons.info_outline_rounded, color: KColors.flame, size: 34),
                      title: const Text('No provider available'),
                      content: const Text('No provider is available right now. Please try again later.'),
                      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('OK'))],
                    ));
                    return;
                  }
                  Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => ServiceDetailScreen(service: s))).then((_) => _load());
                },
                icon: const Icon(Icons.arrow_forward_rounded),
                label: const Text('Book Now', style: TextStyle(fontWeight: FontWeight.w900)),
                style: ElevatedButton.styleFrom(backgroundColor: KColors.flame, foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)), elevation: 0))),
          ]),
        )),
    );
  }


  Widget _demoAdSlide({
    required String label,
    required String title,
    required String subtitle,
    required IconData icon,
    required List<Color> colors,
  }) => Container(
    margin: const EdgeInsets.symmetric(horizontal: 1),
    clipBehavior: Clip.antiAlias,
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(20),
      gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight),
      boxShadow: [BoxShadow(color: KColors.navy.withOpacity(.13), blurRadius: 16, offset: const Offset(0, 7))],
    ),
    child: Stack(children: [
      Positioned(right: -12, bottom: -30, child: Icon(icon, size: 150, color: Colors.white.withOpacity(.10))),
      Padding(
        padding: const EdgeInsets.fromLTRB(17, 13, 17, 13),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(color: Colors.white.withOpacity(.18), borderRadius: BorderRadius.circular(7)),
              child: Text(label, style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: .6))),
            const Spacer(),
            const Text('Kaamdaar Ads', style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w700)),
          ]),
          const Spacer(),
          Row(children: [
            Container(width: 48, height: 48,
              decoration: BoxDecoration(color: Colors.white.withOpacity(.16), borderRadius: BorderRadius.circular(14)),
              child: Icon(icon, color: Colors.white, size: 30)),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, maxLines: 2, overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: Colors.white, fontSize: 15, height: 1.15, fontWeight: FontWeight.w900)),
              const SizedBox(height: 4),
              Text(subtitle, maxLines: 2, overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: Colors.white70, fontSize: 10.5, height: 1.2)),
            ])),
          ]),
        ]),
      ),
    ]),
  );

  @override
  Widget build(BuildContext context) {
    final filtering = _search.text.trim().isNotEmpty;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 112),
          children: [
            /* Kaamdaar brand + saved location + profile */
            Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              Container(
                width: 43, height: 43, padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(color: KColors.navy, borderRadius: BorderRadius.circular(14)),
                child: Image.asset('assets/kaamdaar-logo-white.png', fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) => const Icon(Icons.home_repair_service, color: KColors.flame, size: 27)),
              ),
              const SizedBox(width: 10),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('KAAMDAAR', style: TextStyle(color: KColors.navy, fontSize: 15, fontWeight: FontWeight.w900, letterSpacing: 1.2)),
                const SizedBox(height: 3),
                InkWell(onTap: _detectLocation, child: Row(children: [
                  const Icon(Icons.location_on, color: KColors.flame, size: 14),
                  const SizedBox(width: 3),
                  Expanded(child: Text(_locationLabel, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w700, color: KColors.navy, fontSize: 10.5))),
                  const Icon(Icons.keyboard_arrow_down, color: KColors.navy, size: 15),
                ])),
              ])),
              const SizedBox(width: 6),
              IconButton(
                tooltip: 'Notifications',
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen())),
                icon: const Icon(Icons.notifications_none_rounded, color: KColors.navy, size: 25),
              ),
              InkWell(
                customBorder: const CircleBorder(),
                onTap: widget.onOpenProfile,
                child: CircleAvatar(radius: 22, backgroundColor: const Color(0xFFEAF0F7),
                  backgroundImage: _homeProfileImage(_user?.photo ?? ''),
                  child: (_user?.photo.isNotEmpty ?? false) ? null : const Icon(Icons.person_rounded, color: KColors.navy, size: 25)),
              ),
            ]),
            const SizedBox(height: 16),
            Text('Hi ${_user?.name ?? 'there'} 👋', style: const TextStyle(color: KColors.navy, fontSize: 16, fontWeight: FontWeight.w900, letterSpacing: -.2)),
            const SizedBox(height: 8),

            /* search bar */
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _search,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                      hintText: _searchHints[_searchHintIndex],
                      hintStyle: const TextStyle(color: Colors.black45, fontSize: 13.5),
                      prefixIcon: const Icon(Icons.search_rounded, color: KColors.navy),
                      suffixIcon: _search.text.isEmpty ? null : IconButton(
                        icon: const Icon(Icons.close, color: Colors.black45),
                        onPressed: () { _search.clear(); setState(() {}); },
                      ),
                      isDense: true,
                      contentPadding: const EdgeInsets.symmetric(vertical: 15, horizontal: 12),
                      filled: true, fillColor: const Color(0xFFF7F8FA),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16),
                        borderSide: const BorderSide(color: Color(0xFFE7EAF0))),
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16),
                        borderSide: const BorderSide(color: Color(0xFFE7EAF0))),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                const SizedBox(width: 8),
                GestureDetector(
                  onTap: _toggleVoiceSearch,
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    height: 50,
                    width: 50,
                    decoration: BoxDecoration(
                      color: _listening ? KColors.navy : KColors.flame,
                      borderRadius: BorderRadius.circular(17),
                      boxShadow: [BoxShadow(color: (_listening ? KColors.navy : KColors.flame).withOpacity(.22), blurRadius: 13, offset: const Offset(0, 5))],
                    ),
                    child: AnimatedSwitcher(
                      duration: const Duration(milliseconds: 180),
                      child: Icon(_listening ? Icons.graphic_eq_rounded : Icons.mic_rounded,
                        key: ValueKey(_listening), color: Colors.white, size: 25),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            if (!filtering && _recent.isNotEmpty) ...[
              const Text('Your active booking', style: TextStyle(
                fontWeight: FontWeight.w900, fontSize: 16, color: KColors.navy)),
              const SizedBox(height: 9),
              ..._recent.take(2).map((b) => Padding(
                padding: const EdgeInsets.only(bottom: 9),
                child: CardBox(
                  onTap: () async {
                    await Navigator.of(context).push(MaterialPageRoute(
                      builder: (_) => TrackScreen(bookingId: b.id)));
                    _load();
                  },
                  child: Row(children: [
                    Container(width: 44, height: 44,
                      decoration: BoxDecoration(color: KColors.flame.withOpacity(.10),
                        borderRadius: BorderRadius.circular(13)),
                      child: const Icon(Icons.home_repair_service_rounded, color: KColors.flame)),
                    const SizedBox(width: 11),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(b.serviceName, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w900, color: KColors.navy)),
                      const SizedBox(height: 3),
                      Text('Track your service • ${b.date} • ${b.slot}',
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, color: Colors.black54)),
                    ])),
                    StatusChip(status: b.status),
                    const Icon(Icons.chevron_right, color: KColors.flame),
                  ]),
                ),
              )),
              const SizedBox(height: 7),
            ],
            if (!filtering) ...[
              // Demo ad inventory carousel. Replace these sample creatives with
              // approved advertiser campaigns when the ad server is connected.
              Column(children: [
                SizedBox(
                  height: 166,
                  child: PageView(
                    controller: _adPageController,
                    onPageChanged: (index) => setState(() => _adPage = index),
                    children: [
                      _demoAdSlide(
                        label: 'IMAGE AD · DEMO',
                        title: 'Book trusted home services',
                        subtitle: 'Fast • Reliable • Nearby professionals',
                        icon: Icons.home_repair_service_rounded,
                        colors: const [Color(0xFF0B2240), Color(0xFF237A72)],
                      ),
                      _demoAdSlide(
                        label: 'VIDEO AD PREVIEW · DEMO',
                        title: 'A better home, one tap away',
                        subtitle: 'Sample video placement — advertiser video player slot',
                        icon: Icons.play_circle_fill_rounded,
                        colors: const [Color(0xFF45206B), Color(0xFFB33D72)],
                      ),
                      _demoAdSlide(
                        label: 'SPONSORED · DEMO',
                        title: 'Grow your business with technology',
                        subtitle: 'Unique IT Solutions • Websites • Apps • Automation',
                        icon: Icons.campaign_rounded,
                        colors: const [Color(0xFF154B7A), Color(0xFFEA7B24)],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: List.generate(3, (index) =>
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    margin: const EdgeInsets.symmetric(horizontal: 3),
                    width: _adPage == index ? 18 : 6,
                    height: 6,
                    decoration: BoxDecoration(
                      color: _adPage == index ? KColors.flame : KColors.navy.withOpacity(.20),
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                )),
                const SizedBox(height: 14),
              ]),
              if (_loading)
                const Padding(padding: EdgeInsets.symmetric(vertical: 40),
                  child: Center(child: CircularProgressIndicator(color: KColors.flame)))
              else if (_error != null)
                CardBox(child: Column(children: [
                  Text(KaamdaarLanguage.text('Could not load services: $_error', 'Could not load services: $_error', 'सेवाएँ लोड नहीं हो सकीं: $_error'), textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.black54, fontSize: 13)),
                  const SizedBox(height: 10),
                  GhostBtn(label: 'Retry', onPressed: _load, color: KColors.flame),
                ]))
              else
                BlinkitStyleServiceCatalog(
                  services: _services, categories: _categories,
                  providerCounts: _providerCounts,
                  latitude: _latitude, longitude: _longitude,
                  onServiceTap: _open,
                ),
            ] else ...[
              if (_filtered.isEmpty)
                Padding(padding: const EdgeInsets.symmetric(vertical: 40),
                  child: Center(child: Text(KaamdaarLanguage.text('No services match your search', 'No services match your search', 'आपकी खोज से मेल खाती कोई सेवा नहीं मिली'), style: const TextStyle(color: Colors.black45))))
              else
                ..._filtered.map((service) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: CardBox(onTap: () => _open(service), child: Row(children: [
                    Icon(iconFor(service.icon.isEmpty ? service.category : service.icon), color: KColors.flame),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(service.name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5)),
                      Text(service.tagline.isEmpty ? service.category : service.tagline,
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.black54, fontSize: 12)),
                      const SizedBox(height: 4),
                      ProviderCountLabel(count: _providerCounts[service.id]),
                    ])),
                    Text(rupees(service.price), style: const TextStyle(fontWeight: FontWeight.w900, color: KColors.flame)),
                    const Icon(Icons.chevron_right, color: Colors.black38),
                  ])),
                )),
            ],


          ],
        ),
      ),
    );
  }
}

