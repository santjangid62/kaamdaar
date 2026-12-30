import 'package:flutter/material.dart' hide Text;
import '../core/tr_text.dart';
import '../core/api.dart';
import '../core/app_language.dart';
import '../core/theme.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _rows = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final data = await Api.get('/api/notifications');
      if (!mounted) return;
      setState(() => _rows = (data['notifications'] as List? ?? [])
          .whereType<Map<String, dynamic>>().toList());
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(KaamdaarLanguage.text('Notifications', 'Notifications')), actions: [
        IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
      ]),
      body: SafeArea(
        top: false,
        child: _loading
            ? Center(child: CircularProgressIndicator(color: KColors.flame))
            : _error != null
                ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
                : _rows.isEmpty
                    ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                        IconBox(icon: Icons.notifications_none_rounded, color: KColors.textDim, size: 64, iconSize: 30, radius: 20, tint: 0.08),
                        SizedBox(height: 10),
                        Text(KaamdaarLanguage.text('You are all caught up', 'You are all caught up', 'आपने सभी सूचनाएँ देख ली हैं'), style: TextStyle(fontWeight: FontWeight.w500, color: KColors.text)),
                        SizedBox(height: 4),
                        Text(KaamdaarLanguage.text('Booking and support updates will appear here.', 'Booking and support updates will appear here.', 'बुकिंग और सहायता से जुड़े अपडेट यहाँ दिखाई देंगे।'), style: TextStyle(color: KColors.muted, fontSize: 12)),
                      ]))
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          // Bottom padding keeps the last notification fully
                          // readable above the system navigation bar.
                          padding: const EdgeInsets.fromLTRB(16, 16, 16, 36),
                          itemCount: _rows.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 9),
                          itemBuilder: (context, index) {
                            final row = _rows[index];
                            final title = (row['title'] ?? 'Kaamdaar update').toString();
                            final message = (row['message'] ?? '').toString();
                            final complaintId = (row['complaintId'] ?? '').toString();
                            final unread = row['readAt'] == null;
                            final created = DateTime.fromMillisecondsSinceEpoch(
                                (row['createdAt'] as num?)?.toInt() ?? 0);
                            return Container(
                              padding: const EdgeInsets.all(15),
                              decoration: BoxDecoration(color: KColors.card,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: unread ? KColors.flame.withOpacity(.35) : KColors.border),
                                boxShadow: [BoxShadow(color: Colors.black.withOpacity(KColors.isDark ? .32 : .10), blurRadius: 12, offset: const Offset(0, 4))],
                              ),
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Row(children: [
                                  IconBox(icon: complaintId.isNotEmpty ? Icons.support_agent_rounded : Icons.notifications_active_rounded,
                                      color: KColors.flame, size: 38, iconSize: 19, radius: 11),
                                  const SizedBox(width: 10),
                                  Expanded(child: Text(title, style: TextStyle(fontWeight: FontWeight.w500, fontSize: 14, height: 1.3, color: KColors.text))),
                                  if (unread) Container(width: 8, height: 8, decoration: BoxDecoration(color: KColors.flame, shape: BoxShape.circle)),
                                ]),
                                const SizedBox(height: 8),
                                Text(message, softWrap: true, style: TextStyle(fontSize: 13.5, height: 1.45, color: KColors.text)),
                                if (complaintId.isNotEmpty) ...[
                                  const SizedBox(height: 7),
                                  Text('${KaamdaarLanguage.text('Complaint ID', 'Complaint ID')}: $complaintId', style: TextStyle(fontSize: 12, color: KColors.green, fontWeight: FontWeight.w500)),
                                ],
                                const SizedBox(height: 8),
                                Text('${created.day.toString().padLeft(2, '0')}/${created.month.toString().padLeft(2, '0')}/${created.year}  •  ${TimeOfDay.fromDateTime(created).format(context)}',
                                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: KColors.muted)),
                              ]),
                            );
                          },
                        ),
                      ),
      ),
    );
  }
}
