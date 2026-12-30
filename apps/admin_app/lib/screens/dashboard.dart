import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/nav.dart';
import '../core/theme.dart';

class DashboardScreen extends StatefulWidget {
  final void Function(String slug)? onNavigate;
  const DashboardScreen({super.key, this.onNavigate});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final d = await Api.overview();
      if (mounted) setState(() { _data = d; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(_error!, style: const TextStyle(color: Colors.red)),
        const SizedBox(height: 12),
        ElevatedButton(onPressed: _load, child: const Text('Retry')),
      ]));
    }
    final metrics = _data!['metrics'] as Map<String, dynamic>? ?? {};
    final cards = (metrics['cards'] as List?) ?? [];
    final revenue = metrics['revenue']?.toString() ?? '';
    final commission = metrics['commission']?.toString() ?? '';
    final running = (_data!['running'] as List?) ?? [];
    final pending = (_data!['pending'] as List?) ?? [];
    final today = _data!['today'] as Map<String, dynamic>? ?? {};

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              for (final c in cards)
                _metricCard(c as Map<String, dynamic>),
              _statTile('Revenue', revenue, KColors.green),
              _statTile('Commission', commission, KColors.navy),
              _statTile('Today services', '${today['total'] ?? 0}', KColors.flame),
              _statTile('Running now', '${running.length}', KColors.blue),
              _statTile('Waiting for Pro', '${pending.length}', KColors.amber),
            ],
          ),
          const SizedBox(height: 16),
          _sectionCard('Currently Running (${running.length})', running),
          const SizedBox(height: 12),
          _sectionCard('Pending - Waiting for Pro (${pending.length})', pending),
          const SizedBox(height: 12),
          _quickLinks(),
        ],
      ),
    );
  }

  Widget _metricCard(Map<String, dynamic> c) {
    return SizedBox(
      width: 160,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text((c['label'] ?? '').toString(), style: const TextStyle(fontSize: 12, color: KColors.muted)),
              const SizedBox(height: 6),
              Text((c['value'] ?? '').toString(), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: KColors.text)),
              if (c['delta'] != null)
                Text((c['delta'] ?? '').toString(), style: TextStyle(fontSize: 11, color: (c['deltaUp'] == true) ? KColors.green : KColors.red)),
              if (c['note'] != null)
                Text((c['note'] ?? '').toString(), style: const TextStyle(fontSize: 10, color: KColors.muted)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _statTile(String label, String value, Color color) {
    return SizedBox(
      width: 160,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: const TextStyle(fontSize: 12, color: KColors.muted)),
              const SizedBox(height: 6),
              Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: color)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _sectionCard(String title, List rows) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
            const SizedBox(height: 8),
            if (rows.isEmpty)
              const Text('None right now.', style: TextStyle(color: KColors.muted, fontSize: 12))
            else
              for (final r in rows.take(8))
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Text((r is Map) ? (r['service']?.toString() ?? r['id']?.toString() ?? '') : r.toString(), style: const TextStyle(fontSize: 12)),
                ),
          ],
        ),
      ),
    );
  }

  Widget _quickLinks() {
    final links = ['all-bookings', 'customers', 'service-providers', 'services', 'payments'];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final s in links)
              OutlinedButton(
                onPressed: () => widget.onNavigate?.call(s),
                child: Text(_label(s)),
              ),
          ],
        ),
      ),
    );
  }

  String _label(String slug) {
    for (final g in adminNav) {
      for (final it in g.items) {
        if (it.slug == slug) return it.label;
      }
    }
    return slug;
  }
}