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
  bool _saving = false;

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

  String get _collection => (_data?['collection'] ?? '').toString();
  List get _fields => (_data?['fields'] as List?) ?? [];
  bool get _readOnly => _data?['readOnly'] == true;
  bool get _noAdd => _data?['noAdd'] == true;
  bool get _noDelete => _data?['noDelete'] == true;
  bool get _canCrud => _collection.isNotEmpty && !_readOnly;

  Future<void> _openForm({Map<String, dynamic>? row}) async {
    if (_fields.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No editable fields for this section.')));
      return;
    }
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => _FieldFormDialog(fields: _fields, initial: row),
    );
    if (result == null) return;
    setState(() => _saving = true);
    try {
      if (row == null) {
        await Api.dataCreate(_collection, result);
      } else {
        final id = (row['id'] ?? '').toString();
        await Api.dataUpdate(_collection, id, result);
      }
      await _load();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(row == null ? 'Created' : 'Updated')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _delete(String id) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete this record?'),
        content: const Text('This cannot be undone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _saving = true);
    try {
      await Api.dataDelete(_collection, id);
      await _load();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Deleted')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _saving = false);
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

    return Scaffold(
      floatingActionButton: (_canCrud && !_noAdd && _fields.isNotEmpty)
          ? FloatingActionButton(
              onPressed: _saving ? null : () => _openForm(),
              child: const Icon(Icons.add),
            )
          : null,
      body: RefreshIndicator(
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
                children: [for (final k in kpis) _kpiChip(k as Map<String, dynamic>)],
              ),
            ],
            const SizedBox(height: 12),
            if (rows.isEmpty)
              const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('No rows.', style: TextStyle(color: KColors.muted))))
            else
              for (final r in rows) _rowCard(r as Map<String, dynamic>, columns),
          ],
        ),
      ),
    );
  }

  Widget _rowCard(Map<String, dynamic> row, List columns) {
    final id = (row['id'] ?? '').toString();
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final c in columns)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(width: 110, child: Text((c as Map)['label']?.toString() ?? '', style: const TextStyle(fontSize: 11, color: KColors.muted, fontWeight: FontWeight.w600))),
                    Expanded(child: Text(_cellValue(row, c).toString(), style: const TextStyle(fontSize: 12))),
                  ],
                ),
              ),
            if (_canCrud && (!_noDelete || _fields.isNotEmpty))
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    if (_fields.isNotEmpty)
                      TextButton.icon(onPressed: _saving ? null : () => _openForm(row: row), icon: const Icon(Icons.edit, size: 16), label: const Text('Edit')),
                    if (!_noDelete)
                      TextButton.icon(onPressed: _saving ? null : () => _delete(id), icon: const Icon(Icons.delete, size: 16, color: Colors.red), label: const Text('Delete', style: TextStyle(color: Colors.red))),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _kpiChip(Map<String, dynamic> k) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: KColors.cardAlt, borderRadius: BorderRadius.circular(10), border: Border.all(color: KColors.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text((k['label'] ?? '').toString(), style: const TextStyle(fontSize: 10, color: KColors.muted)),
          Text((k['value'] ?? '').toString(), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: KColors.navy)),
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

/* ---------------- form dialog ---------------- */

class _FieldFormDialog extends StatefulWidget {
  final List fields;
  final Map<String, dynamic>? initial;
  const _FieldFormDialog({required this.fields, this.initial});

  @override
  State<_FieldFormDialog> createState() => _FieldFormDialogState();
}

class _FieldFormDialogState extends State<_FieldFormDialog> {
  final Map<String, TextEditingController> _controllers = {};
  final Map<String, dynamic> _values = {};
  final Map<String, bool> _toggles = {};

  @override
  void initState() {
    super.initState();
    for (final f in widget.fields) {
      final m = f as Map<String, dynamic>;
      final key = (m['key'] ?? '').toString();
      final type = (m['type'] ?? 'text').toString();
      final init = widget.initial?[key];
      if (type == 'toggle') {
        _toggles[key] = (init == true || init == 'true' || init == 1);
      } else if (type == 'list') {
        _controllers[key] = TextEditingController(text: init is List ? init.join('\n') : (init?.toString() ?? ''));
      } else {
        _controllers[key] = TextEditingController(text: init?.toString() ?? (m['default']?.toString() ?? ''));
      }
      _values[key] = init;
    }
  }

  @override
  void dispose() {
    for (final c in _controllers.values) c.dispose();
    super.dispose();
  }

  Map<String, dynamic> _collect() {
    final out = <String, dynamic>{};
    for (final f in widget.fields) {
      final m = f as Map<String, dynamic>;
      final key = (m['key'] ?? '').toString();
      final type = (m['type'] ?? 'text').toString();
      final readonly = m['readonly'] == true;
      if (readonly) continue;
      if (type == 'toggle') {
        out[key] = _toggles[key] ?? false;
      } else if (type == 'number') {
        final txt = _controllers[key]!.text.trim();
        if (txt.isEmpty) continue;
        out[key] = num.tryParse(txt) ?? txt;
      } else if (type == 'list') {
        final lines = _controllers[key]!.text.split('\n').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
        out[key] = lines;
      } else if (type == 'multiselect') {
        final txt = _controllers[key]!.text.trim();
        out[key] = txt.isEmpty ? <String>[] : txt.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
      } else {
        final txt = _controllers[key]!.text.trim();
        if (txt.isNotEmpty) out[key] = txt;
      }
    }
    return out;
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.initial == null ? 'Add record' : 'Edit record'),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final f in widget.fields) _fieldWidget(f as Map<String, dynamic>),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(context, _collect()), child: const Text('Save')),
      ],
    );
  }

  Widget _fieldWidget(Map<String, dynamic> m) {
    final key = (m['key'] ?? '').toString();
    final label = (m['label'] ?? key).toString();
    final type = (m['type'] ?? 'text').toString();
    final readonly = m['readonly'] == true;
    final help = m['help']?.toString();
    final required = m['required'] == true;

    if (type == 'toggle') {
      return SwitchListTile(
        title: Text(label + (required ? ' *' : '')),
        subtitle: help != null ? Text(help, style: const TextStyle(fontSize: 11)) : null,
        value: _toggles[key] ?? false,
        onChanged: readonly ? null : (v) => setState(() => _toggles[key] = v),
      );
    }

    if (type == 'select') {
      final opts = (m['options'] as List?) ?? [];
      final items = opts.map<DropdownMenuItem<String>>((o) {
        if (o is Map) {
          return DropdownMenuItem(value: o['value']?.toString() ?? o['label']?.toString(), child: Text((o['label'] ?? o['value'] ?? '').toString()));
        }
        return DropdownMenuItem(value: o.toString(), child: Text(o.toString()));
      }).toList();
      final current = _controllers[key]!.text;
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: DropdownButtonFormField<String>(
          value: items.any((i) => i.value == current) ? current : null,
          decoration: InputDecoration(labelText: label + (required ? ' *' : ''), helperText: help),
          items: items,
          onChanged: readonly ? null : (v) {
            _controllers[key]!.text = v ?? '';
            setState(() {});
          },
        ),
      );
    }

    final multiline = type == 'textarea' || type == 'list';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: TextField(
        controller: _controllers[key],
        enabled: !readonly,
        maxLines: multiline ? 4 : 1,
        keyboardType: type == 'number' ? TextInputType.number : TextInputType.text,
        decoration: InputDecoration(
          labelText: label + (required ? ' *' : ''),
          helperText: help,
          hintText: type == 'image' || type == 'file' ? 'URL or upload separately' : null,
        ),
      ),
    );
  }
}