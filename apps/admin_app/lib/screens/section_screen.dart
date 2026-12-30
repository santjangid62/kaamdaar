import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/theme.dart';

class SectionScreen extends StatefulWidget {
  final String slug;
  final void Function(String slug)? onNavigate;
  const SectionScreen({super.key, required this.slug, this.onNavigate});

  @override
  State<SectionScreen> createState() => _SectionScreenState();
}

class _SectionScreenState extends State<SectionScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant SectionScreen old) {
    super.didUpdateWidget(old);
    if (old.slug != widget.slug) _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final d = await Api.section(widget.slug);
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
    final title = (_data!['title'] ?? widget.slug).toString();
    final desc = (_data!['description'] ?? '').toString();
    final columns = (_data!['columns'] as List?) ?? [];
    final rows = (_data!['rows'] as List?) ?? [];
    final kpis = (_data!['kpis'] as List?) ?? [];
    final total = _data!['total'];

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          if (desc.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(desc, style: const TextStyle(fontSize: 12, color: KColors.muted)),
          ],
          if (total != null) ...[
            const SizedBox(height: 4),
            Text('Total: $total', style: const TextStyle(fontSize: 12, color: KColors.muted)),
          ],
          if (kpis.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final k in kpis)
                  _kpiChip(k as Map<String, dynamic>),
              ],
            ),
          ],
          const SizedBox(height: 12),
          if (rows.isEmpty)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('No rows.', style: TextStyle(color: KColors.muted))))
          else
            _table(columns, rows),
        ],
      ),
    );
  }

  Widget _kpiChip(Map<String, dynamic> k) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: KColors.cardAlt,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: KColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text((k['label'] ?? '').toString(), style: const TextStyle(fontSize: 10, color: KColors.muted)),
          Text((k['value'] ?? '').toString(), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: KColors.navy)),
        ],
      ),
    );
  }

  Widget _table(List columns, List rows) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: DataTable(
        columns: [
          for (final c in columns)
            DataColumn(label: Text((c as Map)['label']?.toString() ?? (c['key']?.toString() ?? ''))),
        ],
        rows: [
          for (final r in rows)
            DataRow(cells: [
              for (final c in columns)
                DataCell(Text(_cellValue(r, c).toString(), style: const TextStyle(fontSize: 12))),
            ]),
        ],
      ),
    );
  }

  dynamic _cellValue(dynamic row, dynamic col) {
    if (row is! Map) return '';
    final key = (col as Map)['key']?.toString() ?? '';
    return row[key] ?? '';
  }
}