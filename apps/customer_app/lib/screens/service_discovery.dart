import 'dart:async';

import 'package:flutter/material.dart';

import '../core/api.dart';

import '../core/models.dart';
import '../core/theme.dart';

Color _catalogAccent(String category) => KColors.flame;

IconData _catalogIconFor(String key) {
  final value = key.toLowerCase().trim().replaceAll('_', '-');
  // Accept the icon keys stored by the catalogue/admin as well as legacy
  // descriptive keywords, so the same service icon renders consistently.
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
    'clock': Icons.access_time_rounded,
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
  };
  if (named.containsKey(value)) return named[value]!;
  if (value.contains('ac') || value.contains('air')) return Icons.ac_unit;
  if (value.contains('plumb') || value.contains('pipe') || value.contains('tap')) return Icons.plumbing;
  if (value.contains('electric') || value.contains('wiring') || value.contains('light')) return Icons.bolt;
  if (value.contains('clean') || value.contains('sweep')) return Icons.cleaning_services;
  if (value.contains('paint')) return Icons.format_paint;
  if (value.contains('carp') || value.contains('wood')) return Icons.chair;
  if (value.contains('appliance') || value.contains('washer')) return Icons.local_laundry_service;
  if (value.contains('pest')) return Icons.pest_control;
  if (value.contains('beaut') || value.contains('salon')) return Icons.content_cut;
  if (value.contains('mason') || value.contains('wall')) return Icons.foundation;
  if (value.contains('garden') || value.contains('lawn')) return Icons.grass;
  if (value.contains('water') || value.contains('tank')) return Icons.water_drop;
  if (value.contains('install')) return Icons.build;
  return Icons.home_repair_service;
}

/// Fast, category-led discovery with Kaamdaar's own brand identity.
class BlinkitStyleServiceCatalog extends StatefulWidget {
  final List<ServiceItem> services;
  final List<String> categories;
  final Map<String, int> providerCounts;
  final double? latitude;
  final double? longitude;
  final ValueChanged<ServiceItem> onServiceTap;

  const BlinkitStyleServiceCatalog({
    super.key, required this.services, required this.categories,
    required this.providerCounts, this.latitude, this.longitude,
    required this.onServiceTap,
  });

  @override
  State<BlinkitStyleServiceCatalog> createState() => _BlinkitStyleServiceCatalogState();
}

class _BlinkitStyleServiceCatalogState extends State<BlinkitStyleServiceCatalog> {
  String _selectedCategory = 'All';
  final ScrollController _categoryScrollController = ScrollController();
  final Map<String, GlobalKey> _categoryKeys = {};
  late Map<String, int> _counts = Map<String, int>.from(widget.providerCounts);
  Timer? _countTimer;
  bool _refreshingCounts = false;

  @override
  void initState() {
    super.initState();
    if (widget.latitude != null && widget.longitude != null) {
      _countTimer = Timer.periodic(const Duration(seconds: 30), (_) => _refreshCounts());
    }
  }

  @override
  void didUpdateWidget(covariant BlinkitStyleServiceCatalog oldWidget) {
    super.didUpdateWidget(oldWidget);
    _counts = Map<String, int>.from(widget.providerCounts);
  }

  Future<void> _refreshCounts() async {
    if (_refreshingCounts || widget.latitude == null || widget.longitude == null) return;
    _refreshingCounts = true;
    try {
      final counts = await Api.providerCounts(
        widget.services.map((service) => service.id).where((id) => id.isNotEmpty).toList(),
        widget.latitude!, widget.longitude!,
      );
      if (mounted) setState(() => _counts = counts);
    } catch (_) {
      // Retain the last successful provider-count snapshot.
    } finally {
      _refreshingCounts = false;
    }
  }

  @override
  void dispose() {
    _countTimer?.cancel();
    _categoryScrollController.dispose();
    super.dispose();
  }

  void _selectCategory(String category) {
    setState(() => _selectedCategory = category);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final key = _categoryKeys[category];
      final targetContext = key?.currentContext;
      if (targetContext != null) {
        Scrollable.ensureVisible(
          targetContext,
          duration: const Duration(milliseconds: 360),
          curve: Curves.easeInOutCubic,
          alignment: 0.5,
        );
      }
    });
  }

  void _swipeCategory(DragEndDetails details) {
    final categories = ['All', ...widget.categories];
    if (details.primaryVelocity == null || details.primaryVelocity == 0) return;
    final current = categories.indexOf(_selectedCategory);
    final next = details.primaryVelocity! < 0
        ? (current + 1 < categories.length ? current + 1 : current)
        : (current > 0 ? current - 1 : current);
    if (next != current) _selectCategory(categories[next]);
  }

  List<ServiceItem> _children(String parentId) =>
      widget.services.where((s) => s.parent == parentId).toList()
        ..sort((a, b) => a.name.compareTo(b.name));

  List<ServiceItem> _leaves(ServiceItem root) {
    final children = _children(root.id);
    if (children.isEmpty) return [root];
    return children.expand(_leaves).toList();
  }

  @override
  Widget build(BuildContext context) {
    final categories = widget.categories;
    final selectedCategory = _selectedCategory == 'All' ? null : _selectedCategory;
    final roots = widget.services.where((s) => s.parent.isEmpty).toList();
    final visibleCategories = selectedCategory == null ? categories : [selectedCategory];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SizedBox(
        height: 86,
        child: ListView.separated(
          controller: _categoryScrollController,
          physics: const BouncingScrollPhysics(),
          scrollDirection: Axis.horizontal,
          itemCount: categories.length + 1,
          separatorBuilder: (_, __) => const SizedBox(width: 12),
          itemBuilder: (context, index) {
            final category = index == 0 ? 'All' : categories[index - 1];
            final active = category == _selectedCategory;
            final key = _categoryKeys.putIfAbsent(category, () => GlobalKey());
            return InkWell(
              key: key,
              borderRadius: BorderRadius.circular(16),
              onTap: () => _selectCategory(category),
              child: SizedBox(
                width: 72,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 240),
                  curve: Curves.easeInOutCubic,
                  padding: const EdgeInsets.only(top: 3),
                  decoration: BoxDecoration(
                    border: Border(bottom: BorderSide(
                      color: active ? KColors.flame : Colors.transparent, width: 3)),
                  ),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 240),
                      width: 48, height: 48,
                      decoration: BoxDecoration(
                        color: active ? KColors.navy : const Color(0xFFFFF3E8),
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: active ? KColors.navy : const Color(0xFFFFE2C7)),
                      ),
                      child: Icon(category == 'All' ? Icons.grid_view_rounded : _catalogIconFor(Api.categoryIconKeys[category]?.isNotEmpty == true ? Api.categoryIconKeys[category]! : category), size: 22,
                        color: active ? Colors.white : _catalogAccent(category)),
                    ),
                    const SizedBox(height: 5),
                    Text(category, maxLines: 1, overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: active ? KColors.flame : KColors.navy,
                        fontSize: 10.5, fontWeight: active ? FontWeight.normal : FontWeight.normal)),
                  ]),
                ),
              ),
            );
          },
        ),
      ),
      const SizedBox(height: 18),
      GestureDetector(
        onHorizontalDragEnd: _swipeCategory,
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 280),
          switchInCurve: Curves.easeOutCubic,
          switchOutCurve: Curves.easeInCubic,
          transitionBuilder: (child, animation) => FadeTransition(
            opacity: animation,
            child: SlideTransition(
              position: Tween<Offset>(begin: const Offset(.035, 0), end: Offset.zero).animate(animation),
              child: child,
            ),
          ),
          child: Column(
            key: ValueKey<String>(_selectedCategory),
            crossAxisAlignment: CrossAxisAlignment.start,
            children: visibleCategories.map((category) {
        final categoryRoots = roots.where((root) => root.category.trim() == category).toList();
        final bundles = categoryRoots.expand((root) {
          final children = _children(root.id);
          return children.isEmpty ? [root] : children;
        }).toList();
        if (bundles.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(bottom: 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(category, style: const TextStyle(
                color: KColors.navy, fontSize: 17, fontWeight: FontWeight.normal,
              ))),
              if (selectedCategory != null)
                TextButton(onPressed: () => setState(() => _selectedCategory = 'All'), child: const Text('View all')),
              if (selectedCategory == null)
                Text('${bundles.length} collections', style: const TextStyle(color: Colors.black45, fontSize: 11)),
            ]),
            const SizedBox(height: 10),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: bundles.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 3, mainAxisSpacing: 10, crossAxisSpacing: 10,
                childAspectRatio: .58,
              ),
              itemBuilder: (context, index) {
                final bundle = bundles[index];
                final leaves = _leaves(bundle);
                final count = leaves.fold<int>(0, (sum, item) => sum + (_counts[item.id] ?? 0));
                return InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => _CategoryBrowseScreen(
                      title: bundle.name, services: widget.services, bundle: bundle,
                      providerCounts: _counts, latitude: widget.latitude, longitude: widget.longitude,
                      onServiceTap: widget.onServiceTap,
                    ),
                  )),
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(7, 11, 7, 9),
                    decoration: BoxDecoration(
                      color: Colors.white, borderRadius: BorderRadius.circular(17),
                      border: Border.all(color: const Color(0xFFE8EDF4)),
                      boxShadow: [BoxShadow(color: KColors.navy.withOpacity(.045), blurRadius: 14, offset: const Offset(0, 5))],
                    ),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Container(
                        width: 48, height: 48,
                        decoration: BoxDecoration(color: const Color(0xFFFFF3E8), borderRadius: BorderRadius.circular(15)),
                        child: Icon(_catalogIconFor(bundle.icon.isEmpty ? bundle.name : bundle.icon),
                          size: 25, color: KColors.flame),
                      ),
                      const SizedBox(height: 7),
                      Text(bundle.name, maxLines: 2, textAlign: TextAlign.center,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 10, height: 1.2, fontWeight: FontWeight.normal, color: KColors.navy)),
                      const SizedBox(height: 4),
                                      Wrap(
                        alignment: WrapAlignment.center,
                        spacing: 3,
                        runSpacing: 3,
                        children: [
                          _CatalogCountBadge(
                            label: '${leaves.length} service${leaves.length == 1 ? '' : 's'}',
                            background: const Color(0xFFEAF1FF),
                            foreground: const Color(0xFF315DB5),
                          ),
                          _CatalogCountBadge(
                            label: '$count online',
                            background: const Color(0xFFE6F7EF),
                            foreground: const Color(0xFF138653),
                          ),
                        ],
                      ),
                    ]),
                  ),
                );
              },
            ),
          ]),
        );
            }).toList(),
          ),
        ),
      ),
    ]);
  }
}

class _CategoryBrowseScreen extends StatefulWidget {
  final String title;
  final List<ServiceItem> services;
  final ServiceItem bundle;
  final Map<String, int> providerCounts;
  final double? latitude;
  final double? longitude;
  final ValueChanged<ServiceItem> onServiceTap;

  const _CategoryBrowseScreen({
    required this.title, required this.services, required this.bundle,
    required this.providerCounts, this.latitude, this.longitude,
    required this.onServiceTap,
  });

  @override
  State<_CategoryBrowseScreen> createState() => _CategoryBrowseScreenState();
}

class _CategoryBrowseScreenState extends State<_CategoryBrowseScreen> {
  String? _selectedId;

  final ScrollController _leftNavController = ScrollController();
  final Map<String, GlobalKey> _leftNavKeys = {};
  late Map<String, int> _counts = Map<String, int>.from(widget.providerCounts);
  Timer? _countTimer;
  bool _refreshingCounts = false;

  @override
  void initState() {
    super.initState();
    _selectedId = widget.bundle.id;
    if (widget.latitude != null && widget.longitude != null) {
      _countTimer = Timer.periodic(const Duration(seconds: 30), (_) => _refreshCounts());
    }
  }

  @override
  void didUpdateWidget(covariant _CategoryBrowseScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    _counts = Map<String, int>.from(widget.providerCounts);
  }

  Future<void> _refreshCounts() async {
    if (_refreshingCounts || widget.latitude == null || widget.longitude == null) return;
    _refreshingCounts = true;
    try {
      final counts = await Api.providerCounts(
        widget.services.map((service) => service.id).where((id) => id.isNotEmpty).toList(),
        widget.latitude!, widget.longitude!,
      );
      if (mounted) setState(() => _counts = counts);
    } catch (_) {
      // Retain the last successful provider-count snapshot.
    } finally {
      _refreshingCounts = false;
    }
  }

  @override
  void dispose() {
    _countTimer?.cancel();
    _leftNavController.dispose();
    super.dispose();
  }

  void _selectLeftItem(String id) {
    setState(() => _selectedId = id);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final targetContext = _leftNavKeys[id]?.currentContext;
      if (targetContext != null) {
        Scrollable.ensureVisible(
          targetContext,
          duration: const Duration(milliseconds: 340),
          curve: Curves.easeInOutCubic,
          alignment: 0.45,
        );
      }
    });
  }

  List<ServiceItem> _children(String id) =>
      widget.services.where((service) => service.parent == id).toList()
        ..sort((a, b) => a.name.compareTo(b.name));

  @override
  Widget build(BuildContext context) {
    // Show every sibling subcategory in the same parent group. The tapped
    // subcategory remains selected on entry, so users can switch without Back.
    final categoryRoots = widget.services.where((item) =>
      item.parent.isEmpty && item.category.trim() == widget.bundle.category.trim()).toList();
    final allSubcategories = categoryRoots.expand((root) {
      final children = _children(root.id);
      return children.isEmpty ? [root] : children;
    }).toList();
    final leftItems = allSubcategories.isNotEmpty ? allSubcategories : [widget.bundle];
    ServiceItem selected = leftItems.first;
    for (final item in leftItems) {
      if (item.id == _selectedId) { selected = item; break; }
    }
    final children = _children(selected.id);
    final shownServices = children.isEmpty ? [selected] : children;
    return Scaffold(
      backgroundColor: const Color(0xFFF5F7FB),
      appBar: AppBar(
        backgroundColor: Colors.white, elevation: 0,
        leading: IconButton(
          tooltip: 'Close', onPressed: () => Navigator.of(context).pop(),
          icon: const Icon(Icons.close_rounded, color: KColors.navy),
        ),
        title: Text(widget.title, style: const TextStyle(color: KColors.navy, fontWeight: FontWeight.normal)),
      ),
      body: Row(children: [
        SizedBox(
          width: 112,
          child: ListView.builder(
            controller: _leftNavController,
            physics: const BouncingScrollPhysics(),
            itemCount: leftItems.length,
            itemBuilder: (context, index) {
              final item = leftItems[index];
              final active = selected.id == item.id;
              final itemKey = _leftNavKeys.putIfAbsent(item.id, () => GlobalKey());
              return InkWell(
                key: itemKey,
                onTap: () => _selectLeftItem(item.id),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 240),
                  curve: Curves.easeInOutCubic,
                  padding: const EdgeInsets.fromLTRB(8, 16, 8, 16),
                  decoration: BoxDecoration(
                    color: active ? Colors.white : const Color(0xFFF5F7FB),
                    border: Border(left: BorderSide(color: active ? KColors.flame : Colors.transparent, width: 4)),
                  ),
                  child: Column(children: [
                    Icon(_catalogIconFor(item.icon.isEmpty ? item.name : item.icon),
                      color: active ? KColors.flame : Colors.black54, size: 24),
                    const SizedBox(height: 7),
                    Text(item.name, textAlign: TextAlign.center, maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 10, fontWeight: active ? FontWeight.normal : FontWeight.normal,
                        color: active ? KColors.navy : Colors.black54)),
                  ]),
                ),
              );
            },
          ),
        ),
        Expanded(
          child: Container(
            color: Colors.white,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(10, 12, 12, 24),
              itemCount: shownServices.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (context, index) {
                final service = shownServices[index];
                return Card(
                  margin: EdgeInsets.zero, elevation: 0, color: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18),
                    side: const BorderSide(color: Color(0xFFE8EDF4))),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: () => widget.onServiceTap(service),
                    child: Padding(padding: const EdgeInsets.all(13),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(13),
                        child: Container(
                          width: 54, height: 54,
                          color: KColors.flame.withOpacity(.09),
                          child: service.image.trim().isNotEmpty
                              ? Image.network(
                                  service.image,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => Icon(
                                    _catalogIconFor(service.icon.isEmpty ? service.category : service.icon),
                                    color: KColors.flame, size: 27,
                                  ),
                                )
                              : Icon(
                                  _catalogIconFor(service.icon.isEmpty ? service.category : service.icon),
                                  color: KColors.flame, size: 27,
                                ),
                        ),
                      ),
                      const SizedBox(width: 9),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(service.name, maxLines: 2, overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.normal, color: KColors.navy)),
                        const SizedBox(height: 4),
                        Text(service.price == 0 ? 'Price on request' : 'Starting ₹${service.price}',
                          style: const TextStyle(fontSize: 10, color: Colors.black54)),
                      ])),
                      const Icon(Icons.chevron_right, color: Colors.black38),
                    ]),
                    const SizedBox(height: 7),
                    ProviderCountLabel(count: _counts[service.id]),
                      ]),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
      ]),
    );
  }
}

class _CatalogCountBadge extends StatelessWidget {
  final String label;
  final Color background;
  final Color foreground;

  const _CatalogCountBadge({
    required this.label,
    required this.background,
    required this.foreground,
  });

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
    decoration: BoxDecoration(
      color: background,
      borderRadius: BorderRadius.circular(20),
    ),
    child: Text(
      label,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(
        fontSize: 8,
        fontWeight: FontWeight.normal,
        color: foreground,
      ),
    ),
  );
}

class ProviderCountLabel extends StatelessWidget {
  final int? count;
  const ProviderCountLabel({super.key, required this.count});

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
    Icon(Icons.circle, size: 7, color: count == null ? Colors.black26 : (count! > 0 ? const Color(0xFF159B62) : Colors.redAccent)),
    const SizedBox(width: 5),
    Text(count == null ? 'Availability checking' : '$count providers online',
      style: TextStyle(fontSize: 10, fontWeight: FontWeight.normal,
        color: count == null ? Colors.black45 : (count! > 0 ? const Color(0xFF159B62) : Colors.redAccent))),
  ]);
}
