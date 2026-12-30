/// Home shell: bottom nav (Home / Bookings / Profile) with the mockup's
library;
/// home screen — location header, search, banner, categories, recent bookings.
import 'package:flutter/material.dart' hide Text;
import 'package:flutter/services.dart';
import '../core/tr_text.dart';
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
import '../widgets/ad_placeholder.dart';
import '../widgets/ad_card.dart';
import '../core/push_notifications.dart';
import '../core/theme.dart';
import 'bookings.dart';
import 'notifications.dart';
import 'location_picker.dart';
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
  final k = key.toLowerCase().trim().replaceAll('_', '-');
  const named = <String, IconData>{
    'sparkles': Icons.auto_awesome_rounded,
    'zap': Icons.bolt_rounded,
    'air-vent': Icons.ac_unit_rounded,
    'paintbrush': Icons.brush_rounded,
    'paint-roller': Icons.format_paint_rounded,
    'shield-check': Icons.verified_user_rounded,
    'cooking-pot': Icons.soup_kitchen_rounded,
    'house': Icons.home_rounded,
    'microwave': Icons.microwave_rounded,
    'hammer': Icons.hardware_rounded,
    'bath': Icons.bathtub_rounded,
    'faucet': Icons.water_damage_rounded,
    'plug-zap': Icons.electrical_services_rounded,
    'washing-machine': Icons.local_laundry_service_rounded,
    'blender': Icons.blender_rounded,
    'shower-head': Icons.shower_rounded,
    'battery-charging': Icons.battery_charging_full_rounded,
    'gauge': Icons.speed_rounded,
    'ventilation': Icons.air_rounded,
    'cable': Icons.cable_rounded,
    'water-heater': Icons.hot_tub_rounded,
    'bookshelf': Icons.chair_rounded,
    'circuit-board': Icons.developer_board_rounded,
    'door-open': Icons.door_front_door_rounded,
    'lock': Icons.lock_rounded,
    'toilet': Icons.wc_rounded,
    'toggle-right': Icons.toggle_on_rounded,
    'pipe': Icons.plumbing_rounded,
    'waves': Icons.waves_rounded,
    'curtains': Icons.window_rounded,
    'home': Icons.home_rounded,
    'grid': Icons.grid_view_rounded,
    'ac-unit': Icons.ac_unit,
    'air-conditioner': Icons.ac_unit,
    'plumbing': Icons.plumbing,
    'wrench': Icons.build_rounded,
    'bolt': Icons.bolt,
    'cleaning': Icons.cleaning_services_rounded,
    'broom': Icons.cleaning_services_rounded,
    'paint': Icons.format_paint_rounded,
    'carpentry': Icons.chair_rounded,
    'chair': Icons.chair_rounded,
    'washer': Icons.local_laundry_service_rounded,
    'pest': Icons.pest_control_rounded,
    'bug': Icons.pest_control_rounded,
    'salon': Icons.content_cut_rounded,
    'scissors': Icons.content_cut_rounded,
    'wall': Icons.foundation_rounded,
    'garden': Icons.grass_rounded,
    'water': Icons.water_drop_rounded,
    'install': Icons.handyman_rounded,
    'toolbox': Icons.home_repair_service_rounded,
    'briefcase-business': Icons.home_repair_service_rounded,
    'fan': Icons.toys_rounded,
    'lightbulb': Icons.lightbulb_rounded,
    'switch': Icons.toggle_on_rounded,
    'socket': Icons.power_rounded,
    'camera': Icons.camera_alt_rounded,
    'airvent': Icons.ac_unit_rounded,
    'baby': Icons.child_care_rounded,
    'car': Icons.directions_car_rounded,
    'chefhat': Icons.restaurant_rounded,
    'droplets': Icons.water_drop_rounded,
    'feather': Icons.cleaning_services_rounded,
    'file': Icons.description_rounded,
    'flower': Icons.local_florist_rounded,
    'gem': Icons.diamond_rounded,
    'graduation': Icons.school_rounded,
    'music': Icons.music_note_rounded,
    'package': Icons.inventory_2_rounded,
    'party': Icons.celebration_rounded,
    'plug': Icons.electrical_services_rounded,
    'sprout': Icons.eco_rounded,
    'star': Icons.auto_awesome_rounded,
    'tv': Icons.tv_rounded,
    'clock': Icons.access_time_rounded,
    // Web parity: admin-chosen icon keys from src/lib/service-icons.ts
    'hourly-bookings': Icons.access_time_rounded,
    'kitchen-cleaning': Icons.kitchen_rounded,
    'kitchen-prep': Icons.restaurant_rounded,
    'utensils': Icons.restaurant_rounded,
    'bathroom-cleaning': Icons.bathtub_rounded,
    'sweeping-mopping': Icons.cleaning_services_rounded,
    'dusting-wiping': Icons.cleaning_services_rounded,
    'window-cleaning': Icons.window_rounded,
    'balcony-cleaning': Icons.home_rounded,
    'fan-cleaning': Icons.toys_rounded,
    'ironing-folding': Icons.air_rounded,
    'wardrobe-cleaning': Icons.checkroom_rounded,
    'fridge-cleaning': Icons.kitchen_rounded,
    'kitchen-cabinet-cleaning': Icons.kitchen_rounded,
    'car-surface-cleaning': Icons.directions_car_rounded,
    'pre-party-express-clean': Icons.celebration_rounded,
    'after-party-express-clean': Icons.cleaning_services_rounded,
    'packing-unpacking': Icons.inventory_2_rounded,
    'plant-care': Icons.eco_rounded,
    'hair-styling': Icons.content_cut_rounded,
    'beauty-services': Icons.auto_awesome_rounded,
    'baby-care': Icons.child_care_rounded,
    'child-care': Icons.child_care_rounded,
    'tutoring': Icons.school_rounded,
    'document-services': Icons.description_rounded,
    'tv-repair': Icons.tv_rounded,
    'cctv-installation': Icons.camera_alt_rounded,
    'puja-services': Icons.local_florist_rounded,
    'jewellery-repair': Icons.diamond_rounded,
    'music-classes': Icons.music_note_rounded,
  };
  if (named.containsKey(k)) return named[k]!;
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
      if (!mounted || saved == null || saved < 0 || saved > 4) return;
      // Never restore the blank placeholder index (2). Migrate old saved values.
      int restored = saved;
      if (saved == 2) restored = 4;
      if (restored == 2 || restored < 0 || restored > 4) restored = 0;
      setState(() {
        _tab = restored;
        _visitedTabs.add(restored);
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
    const inactive = Color(0xFF8A94A6);
    final color = active ? KColors.accent : inactive;
    return Expanded(
      child: Tooltip(
        message: label,
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => setState(() {
            _tab = index;
            _visitedTabs.add(index);
            _saveHomeTab(index);
          }),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 2),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Icon(icon, color: color, size: 25),
              const SizedBox(height: 3),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: TextStyle(color: color, fontSize: 10.5, fontWeight: active ? FontWeight.w600 : FontWeight.w500)),
            ]),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      _HomeTab(onOpenProfile: () => setState(() {
        _tab = 4;
        _visitedTabs.add(4);
        _saveHomeTab(4);
      })),
      const BookingsScreen(),
      const SizedBox.shrink(),
      const CustomerReviewsScreen(),
      const ProfileScreen(),
    ];
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (_tab != 0) {
          setState(() {
            _tab = 0;
            _visitedTabs.add(0);
            _saveHomeTab(0);
          });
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
      body: Stack(children: [
        IndexedStack(
                        index: (_tab == 2 ? 0 : _tab).clamp(0, pages.length - 1),
          children: pages,
        ),
      ]),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: KColors.card,
          border: Border(top: BorderSide(color: KColors.border)),
          boxShadow: [BoxShadow(color: Colors.black.withOpacity(.07), blurRadius: 18, offset: const Offset(0, -4))],
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(6, 8, 6, 4),
            child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              _navItem(0, Icons.home_rounded, KaamdaarLanguage.text('Home', 'Home')),
              _navItem(1, Icons.calendar_month_rounded, KaamdaarLanguage.text('Bookings', 'Bookings')),
              ValueListenableBuilder<String>(
                valueListenable: KaamdaarLanguage.language,
                builder: (_, lang, __) => _AnimatedBookNowButton(
                  onTap: () => showKaamdaarBotSheet(context),
                  label: lang == 'en' ? 'Book Now' : 'अभी बुक करें',
                ),
              ),
              _navItem(3, Icons.star_rounded, KaamdaarLanguage.text('Reviews', 'Reviews')),
              _navItem(4, Icons.person_rounded, KaamdaarLanguage.text('Profile', 'Profile')),
            ]),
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
  bool _refreshingProviderCounts = false;
  Map<String, int> _providerCounts = {};
  Set<String> _wishlist = {};
  List<ServiceItem> _services = [];
  List<String> _categories = [];
  List<Map<String, dynamic>> _subcategories = [];
  List<Map<String, dynamic>> _homeAds = [];
  List<BookingItem> _recent = [];
  double _minRating = 0;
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
    Api.wishlistChanges.addListener(_onWishlistChanged);
    _detectLocation();
  }

  /// Keep the heart markers in sync when the wishlist changes on another
  /// screen (for example when a service is removed on the Wishlist page).
  void _onWishlistChanged() {
    if (!mounted) return;
    setState(() => _wishlist = Set<String>.from(Api.wishlistChanges.value));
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
      if (permission == LocationPermission.denied) {
        final allow = await _askLocationPermission();
        if (!allow) {
          if (mounted) setState(() => _locationLabel = 'Location permission needed for nearby services');
          await _load();
          return;
        }
        permission = await Geolocator.requestPermission();
      }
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

  /// First-run location permission popup (shown before the system prompt).
  Future<bool> _askLocationPermission() async {
    final prefs = await SharedPreferences.getInstance();
    if (prefs.getBool('kaamdaar.location.prompted') == true) return true;
    if (!mounted) return false;
    final allow = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        icon: const Icon(Icons.location_on_rounded, color: KColors.flame, size: 36),
        title: const Text('Allow location access?'),
        content: const Text('Kaamdaar uses your location to show services and verified professionals near you and to track your booking.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Not now')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Allow')),
        ],
      ),
    );
    if (allow != true) return false;
    await prefs.setBool('kaamdaar.location.prompted', true);
    return true;
  }

  /// Open the full location details page (map + place search + saved area).
  Future<void> _openLocationPicker() async {
    final result = await Navigator.of(context).push<LocationChoice>(
      MaterialPageRoute(builder: (_) => LocationPickerScreen(lat: _latitude, lng: _longitude, label: _locationLabel)),
    );
    if (result == null || !mounted) return;
    setState(() {
      _latitude = result.lat;
      _longitude = result.lng;
      _locationLabel = result.label;
    });
    try {
      await Api.post('/api/location', {
        'latitude': result.lat, 'longitude': result.lng, 'accuracy': 50, 'address': result.label,
      });
    } catch (_) {}
    await _load();
  }

  Future<void> _toggleWishlist(ServiceItem s) async {
    final user = _user;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please log in to save services to your wishlist.')));
      return;
    }
    try {
      final list = await Api.toggleWishlist(user.id, s.id);
      if (!mounted) return;
      setState(() => _wishlist = list.toSet());
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(_wishlist.contains(s.id) ? 'Saved to wishlist' : 'Removed from wishlist'),
      ));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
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
      if (user != null) {
        // First login shows the notification permission popup and registers the token.
        CustomerPushNotifications.instance.initialize();
      }
      final services = await servicesFuture;
      List<String> wishlist = const [];
      if (user != null) {
        try { wishlist = await Api.wishlist(user.id); } catch (_) {}
      }
      List<String> categoryNames = const [];
      // Categories come from the catalogue response already loaded above, so no
      // second /api/catalog request is made.
      try { categoryNames = await Api.categories(); } catch (_) {}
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
      List<Map<String, dynamic>> ads = [];
      try { ads = await Api.ads('customer-home'); } catch (_) {}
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
        _wishlist = wishlist.toSet();
        // Root catalogue records define the main categories; keep the full catalogue
        // so selecting a main category shows every service beneath it.
        _services = services;
        _providerCounts = providerCounts;
        // Mirror the web: use the admin-managed category list (ordered, active)
        // so the app shows the same categories, in the same order, as the web.
        _categories = categoryNames.isNotEmpty
            ? categoryNames
            : (services.where((s) => s.parent.isEmpty && s.category.trim().isNotEmpty)
                .map((s) => s.category.trim()).toSet().toList()..sort());
        _subcategories = List<Map<String, dynamic>>.from(Api.subcategoryRecords);
        _homeAds = ads;
        _recent = recent;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<ServiceItem> get _visibleServices => _minRating <= 0
      ? _services
      : _services.where((s) => s.rating > 0 && s.rating >= _minRating).toList();

  List<ServiceItem> get _filtered {
    // Search is global: it ignores hidden category/rating filters and matches
    // service names, sub-services (children), Hindi names, category, tagline,
    // description and slug. Every word of the query must match.
    final q = _search.text.trim().toLowerCase();
    if (q.isEmpty) return const [];
    final words = q.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    bool matches(ServiceItem s) {
      final hay = [
        s.name,
        s.category,
        s.tagline,
        s.description,
        s.id.replaceAll(RegExp(r'[-_]'), ' '),
      ].join(' ').toLowerCase();
      return words.every(hay.contains);
    }

    final childrenByParent = <String, List<ServiceItem>>{};
    for (final s in _services) {
      if (s.parent.isNotEmpty) {
        childrenByParent.putIfAbsent(s.parent, () => []).add(s);
      }
    }
    final roots = <ServiceItem>[];
    for (final s in _services) {
      if (s.parent.isNotEmpty) continue;
      final childMatch = (childrenByParent[s.id] ?? const <ServiceItem>[]).any(matches);
      if (matches(s) || childMatch) roots.add(s);
    }
    if (roots.isNotEmpty) return roots;
    // Fallback for records without parent links (e.g. old catalog rows).
    return _services.where(matches).toList();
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
    Api.wishlistChanges.removeListener(_onWishlistChanged);
    _searchHintTimer?.cancel();
    _providerCountTimer?.cancel();
    _search.dispose();
    _categoryScrollController.dispose();
    _speech.stop();
    super.dispose();
  }

  void _open(ServiceItem s) {
    showModalBottomSheet<void>(
      context: context, isScrollControlled: true, backgroundColor: Colors.transparent,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => SafeArea(top: false,
          child: Container(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
            constraints: BoxConstraints(maxHeight: MediaQuery.of(sheetContext).size.height * 0.82),
            decoration: BoxDecoration(color: KColors.card,
              borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
            child: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                Center(child: Container(width: 42, height: 4,
                  decoration: BoxDecoration(color: KColors.border, borderRadius: BorderRadius.circular(8)))),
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
                    Text(s.name, style: TextStyle(color: KColors.text, fontSize: 18, fontWeight: FontWeight.normal)),
                    const SizedBox(height: 5),
                    Text(s.price == 0 ? 'Price on request' : 'Starting ${rupees(s.price)}',
                      style: TextStyle(color: KColors.flame, fontWeight: FontWeight.normal, fontSize: 14)),
                  ])),
                  IconButton(
                    tooltip: 'Save to wishlist',
                    onPressed: () async {
                      await _toggleWishlist(s);
                      setSheetState(() {});
                    },
                    icon: Icon(_wishlist.contains(s.id) ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                      color: _wishlist.contains(s.id) ? KColors.red : KColors.muted),
                  ),
                ]),
                const SizedBox(height: 14),
                Text(s.tagline.trim().isEmpty ? 'Professional home service at your doorstep.' : s.tagline,
                  style: TextStyle(color: KColors.muted, fontSize: 13, height: 1.45)),
                if (s.description.trim().isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(s.description, style: TextStyle(color: KColors.text, fontSize: 13, height: 1.45)),
                ],
                const SizedBox(height: 10),
                Row(children: [
                  Icon(Icons.schedule, size: 15, color: KColors.muted),
                  const SizedBox(width: 5),
                  Text(s.duration.isEmpty ? 'Duration as per work' : s.duration,
                    style: TextStyle(color: KColors.muted, fontSize: 12.5)),
                  const SizedBox(width: 12),
                  Icon(Icons.star_rounded, size: 16, color: KColors.amber),
                  const SizedBox(width: 2),
                  Text(s.rating > 0 ? s.rating.toStringAsFixed(1) : 'New',
                    style: TextStyle(color: KColors.text, fontSize: 12.5, fontWeight: FontWeight.w500)),
                ]),
                if (s.includes.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text('What\'s included', style: TextStyle(color: KColors.text, fontSize: 13, fontWeight: FontWeight.w500)),
                  const SizedBox(height: 6),
                  ...s.includes.take(5).map((item) => Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Icon(Icons.check_circle, color: KColors.green, size: 15),
                      const SizedBox(width: 6),
                      Expanded(child: Text(item, style: TextStyle(color: KColors.muted, fontSize: 12.5))),
                    ]),
                  )),
                ],
                const SizedBox(height: 12),
                ProviderCountLabel(count: _providerCounts[s.id]),
                const SizedBox(height: 18),
                SizedBox(width: double.infinity, height: 52,
                  child: ElevatedButton.icon(
                    onPressed: () {
                      Navigator.of(sheetContext).pop();
                      if (_providerCounts.containsKey(s.id) && (_providerCounts[s.id] ?? 0) == 0) {
                        showDialog<void>(context: context, builder: (dialogContext) => AlertDialog(
                          icon: Icon(Icons.info_outline_rounded, color: KColors.flame, size: 34),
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
                    label: const Text('View full details & book', style: TextStyle(fontWeight: FontWeight.normal)),
                    style: ElevatedButton.styleFrom(backgroundColor: KColors.flame, foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)), elevation: 0))),
              ]),
            ),
          ),
        ),
      ),
    );
  }

  Widget _ratingFilterBar() {
    const options = <double>[0, 3.5, 4.0, 4.5];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(children: [
          Container(
            width: 30, height: 30,
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [KColors.amber, KColors.flame]),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(Icons.star_rounded, color: Colors.white, size: 18),
          ),
          const SizedBox(width: 9),
          Text('Top rated near you',
              style: TextStyle(color: KColors.text, fontSize: 15, fontWeight: FontWeight.w500)),
          const Spacer(),
          if (_minRating > 0)
            GestureDetector(
              onTap: () => setState(() => _minRating = 0),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                child: Text('Clear',
                    style: TextStyle(color: KColors.flame, fontSize: 12, fontWeight: FontWeight.w500)),
              ),
            ),
        ]),
        const SizedBox(height: 10),
        SizedBox(
          height: 42,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            physics: const BouncingScrollPhysics(),
            itemCount: options.length,
            separatorBuilder: (_, __) => const SizedBox(width: 8),
            itemBuilder: (context, index) {
              final r = options[index];
              final selected = _minRating == r;
              return GestureDetector(
                onTap: () => setState(() => _minRating = r),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  curve: Curves.easeOutCubic,
                  padding: const EdgeInsets.symmetric(horizontal: 15),
                  decoration: BoxDecoration(
                    gradient: selected
                        ? const LinearGradient(colors: [Color(0xFF4A7DC9), KColors.flame])
                        : null,
                    color: selected ? null : KColors.card,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: selected ? KColors.flame : KColors.border),
                    boxShadow: selected
                        ? [BoxShadow(color: KColors.flame.withOpacity(.3), blurRadius: 12, offset: const Offset(0, 5))]
                        : [BoxShadow(color: Colors.black.withOpacity(.04), blurRadius: 8, offset: const Offset(0, 3))],
                  ),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(
                      r == 0 ? Icons.auto_awesome_rounded : Icons.star_rounded,
                      size: 17,
                      color: selected ? Colors.white : KColors.amber,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      r == 0 ? 'All ratings' : '${r.toStringAsFixed(1)} & above',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w500,
                        color: selected ? Colors.white : KColors.text,
                      ),
                    ),
                  ]),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final filtering = _search.text.trim().isNotEmpty;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 112),
          children: [
            const AdPlaceholder(),
            /* Kaamdaar brand + saved location + profile */
            Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              Container(
                width: 46, height: 46, padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(color: KColors.text, borderRadius: BorderRadius.circular(14),
                  boxShadow: [BoxShadow(color: KColors.text.withOpacity(.12), blurRadius: 10, offset: const Offset(0, 4))]),
                child: Image.asset('assets/kaamdaar-logo-white.png', fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) => Icon(Icons.home_repair_service, color: KColors.flame, size: 27)),
              ),
              const SizedBox(width: 10),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('KAAMDAAR', style: TextStyle(color: KColors.text, fontSize: 15, fontWeight: FontWeight.w500, letterSpacing: 1.2)),
                const SizedBox(height: 3),
                InkWell(onTap: _openLocationPicker, child: Row(children: [
                  Icon(Icons.location_on, color: KColors.flame, size: 14),
                  const SizedBox(width: 3),
                  Expanded(child: Text(_locationLabel, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontWeight: FontWeight.w500, color: KColors.muted, fontSize: 12))),
                  Icon(Icons.keyboard_arrow_down, color: KColors.text, size: 15),
                ])),
              ])),
              const SizedBox(width: 6),
              Material(
                color: Colors.transparent,
                borderRadius: BorderRadius.circular(11),
                child: InkWell(
                  borderRadius: BorderRadius.circular(11),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen())),
                  child: IconBox(
                    icon: Icons.notifications_none_rounded,
                    color: KColors.text,
                    size: 40,
                    iconSize: 22,
                    radius: 11,
                    tint: 0.08,
                  ),
                ),
              ),
              const SizedBox(width: 6),
              InkWell(
                customBorder: const CircleBorder(),
                onTap: widget.onOpenProfile,
                child: CircleAvatar(radius: 22, backgroundColor: KColors.border,
                  backgroundImage: _homeProfileImage(_user?.photo ?? ''),
                  child: (_user?.photo.isNotEmpty ?? false) ? null : Icon(Icons.person_rounded, color: KColors.text, size: 25)),
              ),
            ]),
            const SizedBox(height: 16),
            Text('Hi ${_user?.name ?? 'there'} 👋', style: TextStyle(color: KColors.text, fontSize: 22, fontWeight: FontWeight.w500, letterSpacing: -.4)),
            const SizedBox(height: 8),

            /* search bar */
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _search,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                      hintText: _searchHints.isEmpty ? '' : _searchHints[_searchHintIndex % _searchHints.length],
                      hintStyle: TextStyle(color: KColors.muted, fontSize: 13),
                      prefixIcon: Icon(Icons.search_rounded, color: KColors.text),
                      suffixIcon: _search.text.isEmpty ? null : IconButton(
                        icon: Icon(Icons.close, color: KColors.muted),
                        onPressed: () { _search.clear(); setState(() {}); },
                      ),
                      isDense: true,
                      contentPadding: const EdgeInsets.symmetric(vertical: 16, horizontal: 14),
                      filled: true, fillColor: KColors.card,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: KColors.border)),
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: KColors.border)),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: KColors.flame, width: 1.5)),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                const SizedBox(width: 8),
                GestureDetector(
                  onTap: _toggleVoiceSearch,
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    height: 54,
                    width: 54,
                    decoration: BoxDecoration(
                      color: _listening ? KColors.navy : KColors.flame,
                      borderRadius: BorderRadius.circular(12),
                      boxShadow: [BoxShadow(color: (_listening ? KColors.navy : KColors.flame).withOpacity(.20), blurRadius: 10, offset: const Offset(0, 4))],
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
            const SizedBox(height: 12),

            if (!filtering && _recent.isNotEmpty) ...[
              Text('Your active booking', style: TextStyle(
                fontWeight: FontWeight.normal, fontSize: 16, color: KColors.text)),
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
                    IconBox(icon: Icons.home_repair_service_rounded, color: KColors.flame, size: 44, iconSize: 22, radius: 12, tint: 0.10),
                    const SizedBox(width: 11),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(b.serviceName, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                      const SizedBox(height: 3),
                      Text('Track your service • ${b.date} • ${b.slot}',
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11, color: KColors.muted)),
                    ])),
                    StatusChip(status: b.status),
                    Icon(Icons.chevron_right, color: KColors.flame),
                  ]),
                ),
              )),
              const SizedBox(height: 7),
            ],
            if (!filtering) ...[
              // Admin-managed advertisements for the app home placement.
              ..._homeAds.map((ad) => AdCard(ad: ad)),
              _ratingFilterBar(),
              const SizedBox(height: 16),
              if (_loading)
                Padding(padding: EdgeInsets.symmetric(vertical: 40),
                  child: Center(child: CircularProgressIndicator(color: KColors.flame)))
              else if (_error != null)
                CardBox(child: Column(children: [
                  Text(KaamdaarLanguage.text('Could not load services: $_error', 'Could not load services: $_error', 'सेवाएँ लोड नहीं हो सकीं: $_error'), textAlign: TextAlign.center,
                    style: TextStyle(color: KColors.muted, fontSize: 13)),
                  const SizedBox(height: 10),
                  GhostBtn(label: 'Retry', onPressed: _load, color: KColors.flame),
                ]))
              else
                BlinkitStyleServiceCatalog(
                  services: _visibleServices, categories: _categories,
                  subcategories: _subcategories,
                  providerCounts: _providerCounts,
                  latitude: _latitude, longitude: _longitude,
                  onServiceTap: _open,
                ),
            ] else ...[
              if (_filtered.isEmpty)
                Padding(padding: const EdgeInsets.symmetric(vertical: 40),
                  child: Center(child: Text(KaamdaarLanguage.text('No services match your search', 'No services match your search', 'आपकी खोज से मेल खाती कोई सेवा नहीं मिली'), style: TextStyle(color: KColors.muted))))
              else
                ..._filtered.map((service) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: CardBox(onTap: () => _open(service), child: Row(children: [
                    Icon(iconFor(service.icon.isEmpty ? service.category : service.icon), color: KColors.flame),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(service.name, style: const TextStyle(fontWeight: FontWeight.normal, fontSize: 14.5)),
                      Text(service.tagline.isEmpty ? service.category : service.tagline,
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: KColors.muted, fontSize: 12)),
                      const SizedBox(height: 4),
                      ProviderCountLabel(count: _providerCounts[service.id]),
                    ])),
                    Text(rupees(service.price), style: TextStyle(fontWeight: FontWeight.normal, color: KColors.flame)),
                    Icon(Icons.chevron_right, color: KColors.textDim),
                  ])),
                )),
            ],


          ],
        ),
      ),
    );
  }
}



class CustomerReviewsScreen extends StatefulWidget {
  const CustomerReviewsScreen({super.key});

  @override
  State<CustomerReviewsScreen> createState() => _CustomerReviewsScreenState();
}

class _CustomerReviewsScreenState extends State<CustomerReviewsScreen> {
  late Future<List<BookingItem>> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<List<BookingItem>> _load() async {
    final user = await Api.restoreSession();
    if (user == null) return [];
    final bookings = await Api.userBookings(user.id);
    return bookings.where((b) => b.status == 'completed').toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: KColors.bg,
    appBar: AppBar(title: const Text('Your Reviews')),
    body: FutureBuilder<List<BookingItem>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return Center(child: CircularProgressIndicator(color: KColors.flame));
        }
        if (snapshot.hasError) {
          return Center(child: Text('Could not load reviews. Pull down to retry.'));
        }
        final rows = snapshot.data ?? [];
        if (rows.isEmpty) {
          return Center(child: Padding(
            padding: EdgeInsets.all(28),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.rate_review_outlined, size: 54, color: KColors.flame),
              SizedBox(height: 14),
              Text('Your reviews will appear here', style: TextStyle(fontSize: 17, fontWeight: FontWeight.normal, color: KColors.text)),
              SizedBox(height: 7),
              Text('After a service is completed, you can rate your professional and share feedback from the booking details.',
                textAlign: TextAlign.center, style: TextStyle(color: KColors.muted, height: 1.45)),
            ]),
          ));
        }
        return ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: rows.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, index) {
            final booking = rows[index];
            return FutureBuilder<Map<String, dynamic>?>(
              future: Api.getReview(booking.id),
              builder: (context, reviewSnapshot) {
                final review = reviewSnapshot.data;
                return CardBox(
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => TrackScreen(bookingId: booking.id),
                  )),
                  child: Row(children: [
                    IconBox(icon: Icons.star_rounded, color: KColors.flame, size: 46, iconSize: 27, radius: 14, tint: 0.10),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(booking.serviceName, style: TextStyle(fontWeight: FontWeight.normal, color: KColors.text)),
                      const SizedBox(height: 3),
                      Text(review == null ? 'Tap to rate your experience' : 'Your rating: ${review['providerRating'] ?? review['rating'] ?? '-'} / 5',
                        style: TextStyle(fontSize: 12, color: KColors.muted)),
                    ])),
                    Icon(Icons.chevron_right_rounded, color: KColors.muted),
                  ]),
                );
              },
            );
          },
        );
      },
    ),
  );
}

class _AnimatedBookNowButton extends StatefulWidget {
  final VoidCallback onTap;
  final String label;
  const _AnimatedBookNowButton({required this.onTap, required this.label});

  @override
  State<_AnimatedBookNowButton> createState() => _AnimatedBookNowButtonState();
}

class _AnimatedBookNowButtonState extends State<_AnimatedBookNowButton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: widget.onTap,
        child: SizedBox(
          height: 68,
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.topCenter,
            children: [
              Positioned(
                top: -24,
                child: ScaleTransition(
                  scale: Tween<double>(begin: 0.92, end: 1.08).animate(
                    CurvedAnimation(parent: _controller, curve: Curves.easeInOut),
                  ),
                  child: Container(
                    width: 58,
                    height: 58,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: KColors.navy,
                      border: Border.all(color: Colors.white, width: 3),
                      boxShadow: [
                        BoxShadow(
                          color: KColors.navy.withOpacity(.30),
                          blurRadius: 14,
                          offset: const Offset(0, 6),
                        ),
                      ],
                    ),
                    child: ClipOval(child: Image.asset('assets/bot-avatar.jpg', width: 44, height: 44, fit: BoxFit.cover)),
                  ),
                ),
              ),
              Positioned(
                bottom: 8,
                child: Text(
                  widget.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: KColors.accent,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
