import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/nav.dart';
import '../core/theme.dart';

/// Colourful live dashboard: KPI cards, charts and quick links, all from
/// real data returned by GET /api/admin/overview.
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
    setState(() { _error = null; if (_data == null) _loading = true; });
    try {
      final d = await Api.overview();
      if (mounted) setState(() { _data = d; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  static List<double> _numbers(dynamic raw) {
    if (raw is! List) return const [];
    return raw.map((e) => double.tryParse(e.toString()) ?? 0).toList();
  }

  static List<String> _strings(dynamic raw) {
    if (raw is! List) return const [];
    return raw.map((e) => e.toString()).toList();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _data == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null && _data == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.wifi_off_rounded, size: 48, color: KColors.red),
            const SizedBox(height: 12),
            Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: KColors.red)),
            const SizedBox(height: 12),
            ElevatedButton(onPressed: _load, child: const Text('Retry')),
          ]),
        ),
      );
    }

    final d = _data ?? const <String, dynamic>{};
    final metrics = (d['metrics'] as Map<String, dynamic>?) ?? const {};
    final cards = (metrics['cards'] as List?) ?? const [];
    final revenue = metrics['revenue']?.toString() ?? '₹0';
    final commission = metrics['commission']?.toString() ?? '₹0';
    final revenueDelta = metrics['revenueDelta']?.toString();
    final today = (d['today'] as Map<String, dynamic>?) ?? const {};
    final running = (d['running'] as List?) ?? const [];
    final pending = (d['pending'] as List?) ?? const [];
    final bookingsSeries = (d['bookingsSeries'] as Map<String, dynamic>?) ?? const {};
    final revenueSeries = (d['revenueSeries'] as Map<String, dynamic>?) ?? const {};
    final categories = (d['categories'] as Map<String, dynamic>?) ?? const {};
    final slices = (categories['slices'] as List?) ?? const [];
    final topServices = (d['topServices'] as List?) ?? const [];
    final topProviders = (d['topProviders'] as List?) ?? const [];
    final labels = _strings(bookingsSeries['labels']);
    final totalSeries = _numbers(bookingsSeries['total']);
    final completedSeries = _numbers(bookingsSeries['completed']);
    final cancelledSeries = _numbers(bookingsSeries['cancelled']);
    final commSeries = _numbers(revenueSeries['commission']);
    final payoutSeries = _numbers(revenueSeries['payout']);

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: EdgeInsets.zero,
        children: [
          _heroHeader(revenue, revenueDelta, today, running.length, pending.length),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _sectionTitle('Key numbers'),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    for (var i = 0; i < cards.length; i++)
                      _metricCard(cards[i] as Map<String, dynamic>, i),
                    _statTile('Commission', commission, KColors.purple, Icons.savings_rounded),
                    _statTile('Today services', '${today['total'] ?? 0}', KColors.flame, Icons.today_rounded),
                    _statTile('Running now', '${running.length}', KColors.blue, Icons.bolt_rounded),
                    _statTile('Waiting for Pro', '${pending.length}', KColors.amber, Icons.hourglass_top_rounded),
                  ],
                ),
                const SizedBox(height: 20),
                _sectionTitle('Bookings · last 30 days'),
                const SizedBox(height: 10),
                _chartCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _chartLegend([
                        _LegendDot(KColors.navy, 'Total'),
                        _LegendDot(KColors.green, 'Completed'),
                        _LegendDot(KColors.red, 'Cancelled'),
                      ]),
                      const SizedBox(height: 12),
                      SizedBox(
                        height: 170,
                        width: double.infinity,
                        child: CustomPaint(
                          painter: _LineChartPainter(
                            series: [
                              _Series(totalSeries, KColors.navy),
                              _Series(completedSeries, KColors.green),
                              _Series(cancelledSeries, KColors.red),
                            ],
                            labels: labels,
                          ),
                        ),
                      ),
                      if (labels.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(labels.first, style: const TextStyle(fontSize: 10, color: KColors.muted)),
                              Text(labels.last, style: const TextStyle(fontSize: 10, color: KColors.muted)),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                _sectionTitle('Revenue · commission vs payout'),
                const SizedBox(height: 10),
                _chartCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _chartLegend([
                        _LegendDot(KColors.amber, 'Commission'),
                        _LegendDot(KColors.blue, 'Provider payout'),
                      ]),
                      const SizedBox(height: 12),
                      SizedBox(
                        height: 160,
                        width: double.infinity,
                        child: CustomPaint(
                          painter: _BarChartPainter(
                            values: commSeries,
                            secondary: payoutSeries,
                            primaryColor: KColors.amber,
                            secondaryColor: KColors.blue,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                _sectionTitle('Services mix'),
                const SizedBox(height: 10),
                _chartCard(
                  child: slices.isEmpty
                      ? const Padding(
                          padding: EdgeInsets.symmetric(vertical: 20),
                          child: Center(child: Text('No bookings yet.', style: TextStyle(color: KColors.muted, fontSize: 12))),
                        )
                      : Row(
                          children: [
                            SizedBox(
                              width: 130,
                              height: 130,
                              child: CustomPaint(
                                painter: _DonutPainter(
                                  slices: slices.map((s) => _Slice(
                                    label: (s as Map)['name']?.toString() ?? '',
                                    value: double.tryParse('${s['count'] ?? 0}') ?? 0,
                                    color: _parseColor(s['color']?.toString()),
                                  )).toList(),
                                ),
                                child: Center(
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text('${categories['total'] ?? 0}',
                                          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: KColors.text)),
                                      const Text('bookings', style: TextStyle(fontSize: 10, color: KColors.muted)),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  for (final raw in slices.take(6))
                                    Padding(
                                      padding: const EdgeInsets.symmetric(vertical: 3),
                                      child: Row(
                                        children: [
                                          Container(
                                            width: 10,
                                            height: 10,
                                            decoration: BoxDecoration(
                                              color: _parseColor((raw as Map)['color']?.toString()),
                                              shape: BoxShape.circle,
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: Text(
                                              raw['name']?.toString() ?? '',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(fontSize: 12, color: KColors.text),
                                            ),
                                          ),
                                          Text('${raw['pct'] ?? 0}%',
                                              style: const TextStyle(fontSize: 11, color: KColors.muted, fontWeight: FontWeight.w600)),
                                        ],
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ],
                        ),
                ),
                if (topServices.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  _sectionTitle('Top services'),
                  const SizedBox(height: 10),
                  _chartCard(child: _rankedList(topServices, KColors.green)),
                ],
                if (topProviders.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  _sectionTitle('Top providers'),
                  const SizedBox(height: 10),
                  _chartCard(child: _rankedList(topProviders, KColors.orange, valueKey: 'revenue')),
                ],
                const SizedBox(height: 20),
                _sectionTitle('Live now'),
                const SizedBox(height: 10),
                _sectionCard('Currently running (${running.length})', running, KColors.green),
                const SizedBox(height: 12),
                _sectionCard('Pending · waiting for Pro (${pending.length})', pending, KColors.amber),
                const SizedBox(height: 20),
                _sectionTitle('Quick links'),
                const SizedBox(height: 10),
                _quickLinks(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Color _parseColor(String? hex) {
    if (hex == null || hex.isEmpty) return KColors.blue;
    final cleaned = hex.replaceAll('#', '');
    final value = int.tryParse(cleaned.length == 6 ? 'FF$cleaned' : cleaned, radix: 16);
    return value == null ? KColors.blue : Color(value);
  }

  Widget _sectionTitle(String text) => Text(
        text,
        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: KColors.text, letterSpacing: 0.1),
      );

  Widget _heroHeader(String revenue, String? delta, Map<String, dynamic> today, int running, int pending) {
    final now = DateTime.now();
    final hour = now.hour;
    final greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [Color(0xFF0F2244), Color(0xFF1B3B6F), Color(0xFF2B5CA8)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text('Kaamdaar Admin',
                    style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800)),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(20)),
                child: const Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.circle, size: 8, color: Color(0xFF4ADE80)),
                  SizedBox(width: 6),
                  Text('Live', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600)),
                ]),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(greet, style: const TextStyle(color: Color(0xFFBFD8F7), fontSize: 13)),
          const SizedBox(height: 16),
          Text('Total revenue', style: const TextStyle(color: Color(0xFFBFD8F7), fontSize: 12)),
          const SizedBox(height: 4),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(revenue, style: const TextStyle(color: Colors.white, fontSize: 32, fontWeight: FontWeight.w900, height: 1)),
              if (delta != null && delta.isNotEmpty) ...[
                const SizedBox(width: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: const Color(0xFF4ADE80).withValues(alpha: 0.18), borderRadius: BorderRadius.circular(12)),
                  child: Text(delta, style: const TextStyle(color: Color(0xFF4ADE80), fontSize: 12, fontWeight: FontWeight.w700)),
                ),
              ],
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              _heroChip(Icons.today_rounded, 'Today', '${today['total'] ?? 0}', const Color(0xFFFFB347)),
              const SizedBox(width: 8),
              _heroChip(Icons.bolt_rounded, 'Running', '$running', const Color(0xFF5EEAD4)),
              const SizedBox(width: 8),
              _heroChip(Icons.hourglass_top_rounded, 'Waiting', '$pending', const Color(0xFFFCA5A5)),
            ],
          ),
        ],
      ),
    );
  }

  Widget _heroChip(IconData icon, String label, String value, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.10),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Colors.white.withValues(alpha: 0.12)),
        ),
        child: Row(
          children: [
            Icon(icon, color: color, size: 18),
            const SizedBox(width: 6),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: const TextStyle(color: Color(0xFFBFD8F7), fontSize: 10)),
                  Text(value, style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w800)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _metricCard(Map<String, dynamic> c, int index) {
    const accents = [KColors.blue, KColors.green, KColors.purple, KColors.flame, KColors.red];
    const icons = [Icons.people_alt_rounded, Icons.handyman_rounded, Icons.list_alt_rounded, Icons.task_alt_rounded, Icons.cancel_rounded];
    final accent = accents[index % accents.length];
    final delta = c['delta']?.toString();
    final up = c['deltaUp'] == true;
    return Container(
      width: 165,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: KColors.card,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: KColors.border),
        boxShadow: const [BoxShadow(color: Color(0x0F001C3C), blurRadius: 12, offset: Offset(0, 4))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(color: accent.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(10)),
                child: Icon(icons[index % icons.length], size: 18, color: accent),
              ),
              const Spacer(),
              if (delta != null && delta.isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: (up ? KColors.green : KColors.red).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(delta,
                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: up ? KColors.green : KColors.red)),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Text((c['value'] ?? '').toString(),
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: KColors.text, height: 1.1)),
          const SizedBox(height: 2),
          Text((c['label'] ?? '').toString(), style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: KColors.muted)),
          if (c['note'] != null) ...[
            const SizedBox(height: 3),
            Text((c['note'] ?? '').toString(),
                maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, color: KColors.textDim)),
          ],
        ],
      ),
    );
  }

  Widget _statTile(String label, String value, Color color, IconData icon) {
    return Container(
      width: 165,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [color.withValues(alpha: 0.14), color.withValues(alpha: 0.04)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: color.withValues(alpha: 0.25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 20, color: color),
          const SizedBox(height: 10),
          Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: color, height: 1.1)),
          const SizedBox(height: 2),
          Text(label, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: KColors.muted)),
        ],
      ),
    );
  }

  Widget _chartCard({required Widget child}) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: KColors.card,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: KColors.border),
        boxShadow: const [BoxShadow(color: Color(0x0F001C3C), blurRadius: 12, offset: Offset(0, 4))],
      ),
      child: child,
    );
  }

  Widget _chartLegend(List<Widget> dots) {
    return Wrap(spacing: 14, runSpacing: 6, children: dots);
  }

  Widget _rankedList(List rows, Color color, {String valueKey = 'bookings'}) {
    final maxValue = rows.fold<double>(0, (m, r) {
      final v = double.tryParse('${(r as Map)[valueKey] ?? 0}') ?? 0;
      return math.max(m, v);
    });
    return Column(
      children: [
        for (final raw in rows.take(6))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text((raw as Map)['name']?.toString() ?? '',
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: KColors.text)),
                    ),
                    Text('${raw[valueKey] ?? 0}',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: color)),
                  ],
                ),
                const SizedBox(height: 4),
                ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: LinearProgressIndicator(
                    value: maxValue <= 0 ? 0 : (double.tryParse('${raw[valueKey] ?? 0}') ?? 0) / maxValue,
                    minHeight: 6,
                    backgroundColor: KColors.border,
                    valueColor: AlwaysStoppedAnimation<Color>(color),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _sectionCard(String title, List rows, Color accent) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: KColors.card,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: KColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Container(width: 4, height: 16, decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(2))),
            const SizedBox(width: 8),
            Expanded(child: Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: KColors.text))),
          ]),
          const SizedBox(height: 8),
          if (rows.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 6),
              child: Text('None right now.', style: TextStyle(color: KColors.muted, fontSize: 12)),
            )
          else
            for (final r in rows.take(8))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(
                  children: [
                    Container(
                      width: 32,
                      height: 32,
                      decoration: BoxDecoration(color: accent.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(10)),
                      child: Icon(Icons.miscellaneous_services_rounded, size: 16, color: accent),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (r is Map) ? (r['service']?.toString() ?? r['id']?.toString() ?? '') : r.toString(),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: KColors.text),
                          ),
                          if (r is Map && r['customer'] != null)
                            Text(r['customer'].toString(),
                                maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: KColors.muted)),
                        ],
                      ),
                    ),
                    if (r is Map && r['status'] != null)
                      Text(r['status'].toString(),
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: accent)),
                  ],
                ),
              ),
        ],
      ),
    );
  }

  Widget _quickLinks() {
    final links = ['all-bookings', 'live-bookings', 'customers', 'service-providers', 'services', 'payments', 'coupons', 'reports'];
    return Wrap(
      spacing: 10,
      runSpacing: 10,
      children: [
        for (final slug in links)
          InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => widget.onNavigate?.call(slug),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: KColors.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: KColors.border),
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(iconFor(slug), size: 17, color: KColors.navy),
                const SizedBox(width: 7),
                Text(_label(slug), style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: KColors.text)),
              ]),
            ),
          ),
      ],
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

class _LegendDot extends StatelessWidget {
  final Color color;
  final String label;
  const _LegendDot(this.color, this.label);

  @override
  Widget build(BuildContext context) {
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
      const SizedBox(width: 6),
      Text(label, style: const TextStyle(fontSize: 11, color: KColors.muted, fontWeight: FontWeight.w600)),
    ]);
  }
}

class _Series {
  final List<double> values;
  final Color color;
  const _Series(this.values, this.color);
}

class _Slice {
  final String label;
  final double value;
  final Color color;
  const _Slice({required this.label, required this.value, required this.color});
}

class _LineChartPainter extends CustomPainter {
  final List<_Series> series;
  final List<String> labels;
  const _LineChartPainter({required this.series, required this.labels});

  @override
  void paint(Canvas canvas, Size size) {
    final grid = Paint()..color = const Color(0xFFE2E8F2)..strokeWidth = 1;
    for (var i = 0; i <= 3; i++) {
      final y = size.height * i / 3;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), grid);
    }
    double maxValue = 0;
    for (final s in series) {
      for (final v in s.values) {
        if (v > maxValue) maxValue = v;
      }
    }
    if (maxValue <= 0) maxValue = 1;
    for (final s in series) {
      if (s.values.isEmpty) continue;
      final path = Path();
      final fill = Path();
      final stepX = s.values.length > 1 ? size.width / (s.values.length - 1) : size.width;
      for (var i = 0; i < s.values.length; i++) {
        final x = i * stepX;
        final y = size.height - (s.values[i] / maxValue) * (size.height - 8) - 4;
        if (i == 0) {
          path.moveTo(x, y);
          fill.moveTo(x, size.height);
          fill.lineTo(x, y);
        } else {
          path.lineTo(x, y);
          fill.lineTo(x, y);
        }
      }
      fill
        ..lineTo(size.width, size.height)
        ..close();
      canvas.drawPath(fill, Paint()..color = s.color.withValues(alpha: 0.10));
      canvas.drawPath(
        path,
        Paint()
          ..color = s.color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.4
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _LineChartPainter oldDelegate) => oldDelegate.series != series || oldDelegate.labels != labels;
}

class _BarChartPainter extends CustomPainter {
  final List<double> values;
  final List<double> secondary;
  final Color primaryColor;
  final Color secondaryColor;
  const _BarChartPainter({
    required this.values,
    required this.secondary,
    required this.primaryColor,
    required this.secondaryColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final grid = Paint()..color = const Color(0xFFE2E8F2)..strokeWidth = 1;
    for (var i = 0; i <= 3; i++) {
      final y = size.height * i / 3;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), grid);
    }
    final count = math.max(values.length, secondary.length);
    if (count == 0) return;
    double maxValue = 0;
    for (final v in [...values, ...secondary]) {
      if (v > maxValue) maxValue = v;
    }
    if (maxValue <= 0) maxValue = 1;
    final groupWidth = size.width / count;
    final barWidth = math.max(2.0, (groupWidth - 4) / 2);
    for (var i = 0; i < count; i++) {
      final x = i * groupWidth + 2;
      if (i < values.length) {
        final h = (values[i] / maxValue) * (size.height - 6);
        canvas.drawRRect(
          RRect.fromRectAndRadius(Rect.fromLTWH(x, size.height - h, barWidth, h), const Radius.circular(3)),
          Paint()..color = primaryColor,
        );
      }
      if (i < secondary.length) {
        final h = (secondary[i] / maxValue) * (size.height - 6);
        canvas.drawRRect(
          RRect.fromRectAndRadius(Rect.fromLTWH(x + barWidth + 1, size.height - h, barWidth, h), const Radius.circular(3)),
          Paint()..color = secondaryColor,
        );
      }
    }
  }

  @override
  bool shouldRepaint(covariant _BarChartPainter oldDelegate) =>
      oldDelegate.values != values || oldDelegate.secondary != secondary;
}

class _DonutPainter extends CustomPainter {
  final List<_Slice> slices;
  const _DonutPainter({required this.slices});

  @override
  void paint(Canvas canvas, Size size) {
    final total = slices.fold<double>(0, (s, x) => s + x.value);
    if (total <= 0) {
      canvas.drawCircle(
        Offset(size.width / 2, size.height / 2),
        size.width / 2 - 12,
        Paint()
          ..color = const Color(0xFFE2E8F2)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 20,
      );
      return;
    }
    final rect = Rect.fromLTWH(12, 12, size.width - 24, size.height - 24);
    var start = -math.pi / 2;
    for (final slice in slices) {
      final sweep = (slice.value / total) * math.pi * 2;
      canvas.drawArc(
        rect,
        start,
        sweep - 0.03,
        false,
        Paint()
          ..color = slice.color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 20
          ..strokeCap = StrokeCap.butt,
      );
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DonutPainter oldDelegate) => oldDelegate.slices != slices;
}
