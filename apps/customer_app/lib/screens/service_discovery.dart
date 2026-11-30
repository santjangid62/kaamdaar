import 'dart:async';

import 'package:flutter/material.dart';

import '../core/api.dart';

import '../core/models.dart';
import '../core/theme.dart';

IconData _catalogIconFor(String key) {
  final value = key.toLowerCase();
  if (value.contains('ac') || value.contains('air')) return Icons.ac_unit;
  if (value.contains('plumb') || value.contains('pipe') || value.contains('tap')) return Icons.plumbing;
  if (value.contains('electric') || value.contains('wiring')) return Icons.bolt;
  if (value.contains('clean') || value.contains('sweep')) return Icons.cleaning_services;
  if (value.contains('paint')) return Icons.format_paint;
  if (value.contains('carp') || value.contains('wood')) return Icons.chair;
  if (value.contains('appliance') || value.contains('washer')) return Icons.local_laundry_service;
  if (value.contains('pest')) return Icons.bug_report;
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
  String? _selectedCategory;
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
    super.dispose();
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
    final selectedCategory = categories.contains(_selectedCategory) ? _selectedCategory : null;
    final roots = widget.services.where((s) => s.parent.isEmpty).toList();
    final visibleCategories = selectedCategory == null ? categories : [selectedCategory];
    return GestureDetector(
      onHorizontalDragEnd: (details) {
        if (categories.isEmpty || details.primaryVelocity == null || details.primaryVelocity == 0) return;
        final current = selectedCategory == null ? 0 : categories.indexOf(selectedCategory);
        final next = details.primaryVelocity! < 0
            ? (current + 1 < categories.length ? current + 1 : categories.length - 1)
            : (current - 1 >= 0 ? current - 1 : 0);
        setState(() => _selectedCategory = categories[next]);
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SizedBox(
        height: 46,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          itemCount: categories.length,
          separatorBuilder: (_, __) => const SizedBox(width: 8),
          itemBuilder: (context, index) {
            final category = categories[index];
            final active = category == selectedCategory;
            return InkWell(
              borderRadius: BorderRadius.circular(13),
              onTap: () => setState(() => _selectedCategory = active ? null : category),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                alignment: Alignment.center,
                padding: const EdgeInsets.symmetric(horizontal: 15),
                decoration: BoxDecoration(
                  color: active ? KColors.navy : Colors.white,
                  borderRadius: BorderRadius.circular(13),
                  border: Border.all(color: active ? KColors.navy : const Color(0xFFE8ECF2)),
                ),
                child: Text(category, style: TextStyle(
                  color: active ? Colors.white : KColors.navy,
                  fontSize: 12, fontWeight: FontWeight.w800,
                )),
              ),
            );
          },
        ),
      ),
      const SizedBox(height: 18),
      ...visibleCategories.map((category) {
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
                color: KColors.navy, fontSize: 17, fontWeight: FontWeight.w900,
              ))),
              if (selectedCategory != null)
                TextButton(onPressed: () => setState(() => _selectedCategory = null), child: const Text('View all')),
              if (selectedCategory == null)
                Text('${bundles.length} collections', style: const TextStyle(color: Colors.black45, fontSize: 11)),
            ]),
            const SizedBox(height: 10),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: bundles.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 3, mainAxisSpacing: 9, crossAxisSpacing: 9,
                childAspectRatio: .91,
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
                    padding: const EdgeInsets.fromLTRB(7, 10, 7, 8),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8F9FB), borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: const Color(0xFFE9EDF2)),
                    ),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Expanded(child: Icon(_catalogIconFor(bundle.icon.isEmpty ? bundle.name : bundle.icon),
                        size: 35, color: KColors.flame)),
                      const SizedBox(height: 4),
                      Text(bundle.name, maxLines: 2, textAlign: TextAlign.center,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: KColors.navy)),
                      const SizedBox(height: 4),
                      Text('${leaves.length} services • $count online', maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 8.5, color: Colors.black54)),
                    ]),
                  ),
                );
              },
            ),
          ]),
        );
      }),
    ]));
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
    super.dispose();
  }

  List<ServiceItem> _children(String id) =>
      widget.services.where((service) => service.parent == id).toList()
        ..sort((a, b) => a.name.compareTo(b.name));

  @override
  Widget build(BuildContext context) {
    final direct = _children(widget.bundle.id);
    final groups = direct.where((item) => _children(item.id).isNotEmpty).toList();
    final leftItems = groups.isNotEmpty ? groups : (direct.isNotEmpty ? direct : [widget.bundle]);
    ServiceItem selected = leftItems.first;
    for (final item in leftItems) {
      if (item.id == _selectedId) { selected = item; break; }
    }
    final children = _children(selected.id);
    final shownServices = children.isEmpty ? [selected] : children;
    return Scaffold(
      backgroundColor: const Color(0xFFF7F8FA),
      appBar: AppBar(
        backgroundColor: Colors.white, elevation: 0,
        leading: IconButton(
          tooltip: 'Close', onPressed: () => Navigator.of(context).pop(),
          icon: const Icon(Icons.close_rounded, color: KColors.navy),
        ),
        title: Text(widget.title, style: const TextStyle(color: KColors.navy, fontWeight: FontWeight.w900)),
      ),
      body: Row(children: [
        SizedBox(
          width: 116,
          child: ListView.builder(
            itemCount: leftItems.length,
            itemBuilder: (context, index) {
              final item = leftItems[index];
              final active = selected.id == item.id;
              return InkWell(
                onTap: () => setState(() => _selectedId = item.id),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  padding: const EdgeInsets.fromLTRB(8, 16, 8, 16),
                  decoration: BoxDecoration(
                    color: active ? Colors.white : const Color(0xFFF1F3F6),
                    border: Border(left: BorderSide(color: active ? KColors.flame : Colors.transparent, width: 4)),
                  ),
                  child: Column(children: [
                    Icon(_catalogIconFor(item.icon.isEmpty ? item.name : item.icon),
                      color: active ? KColors.flame : Colors.black54, size: 24),
                    const SizedBox(height: 7),
                    Text(item.name, textAlign: TextAlign.center, maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 10, fontWeight: active ? FontWeight.w900 : FontWeight.w600,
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
              padding: const EdgeInsets.all(12),
              itemCount: shownServices.length,
              separatorBuilder: (_, __) => const Divider(height: 18),
              itemBuilder: (context, index) {
                final service = shownServices[index];
                return Card(
                  margin: EdgeInsets.zero, elevation: 1, color: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15),
                    side: const BorderSide(color: Color(0xFFE9EDF2))),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(15),
                    onTap: () => widget.onServiceTap(service),
                    child: Padding(padding: const EdgeInsets.all(11),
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
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: KColors.navy)),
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

class ProviderCountLabel extends StatelessWidget {
  final int? count;
  const ProviderCountLabel({super.key, required this.count});

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
    Icon(Icons.circle, size: 7, color: count == null ? Colors.black26 : (count! > 0 ? const Color(0xFF159B62) : Colors.redAccent)),
    const SizedBox(width: 5),
    Text(count == null ? 'Availability checking' : '$count providers online',
      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800,
        color: count == null ? Colors.black45 : (count! > 0 ? const Color(0xFF159B62) : Colors.redAccent))),
  ]);
}
