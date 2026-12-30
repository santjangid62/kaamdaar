import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/nav.dart';
import '../core/theme.dart';
import 'bookings_screen.dart';
import 'customers_screen.dart';
import 'dashboard.dart';
import 'providers_screen.dart';
import 'section_screen.dart';

class AdminShell extends StatefulWidget {
  final VoidCallback? onLogout;
  const AdminShell({super.key, this.onLogout});

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  String _slug = '';
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();

  void _navigate(String slug) {
    setState(() => _slug = slug);
    _scaffoldKey.currentState?.closeDrawer();
  }

  Future<void> _logout() async {
    await Api.logout();
    widget.onLogout?.call();
  }

  @override
  Widget build(BuildContext context) {
    Widget body;
    if (_slug == '') {
      body = DashboardScreen(onNavigate: _navigate);
    } else if (_slug == 'all-bookings') {
      body = const BookingsScreen();
    } else if (_slug == 'customers') {
      body = const CustomersScreen();
    } else if (_slug == 'service-providers') {
      body = const ProvidersScreen();
    } else {
      body = SectionScreen(slug: _slug, onNavigate: _navigate);
    }
    return Scaffold(
      key: _scaffoldKey,
      appBar: AppBar(
        title: Text(_slug == '' ? 'Dashboard' : _labelFor(_slug)),
        leading: IconButton(
          icon: const Icon(Icons.menu),
          onPressed: () => _scaffoldKey.currentState?.openDrawer(),
        ),
        actions: [
          IconButton(icon: const Icon(Icons.logout), onPressed: _logout),
        ],
      ),
      drawer: Drawer(
        child: SafeArea(
          child: ListView(
            padding: EdgeInsets.zero,
            children: [
              DrawerHeader(
                decoration: const BoxDecoration(color: KColors.navy),
                child: const Align(
                  alignment: Alignment.bottomLeft,
                  child: Text('Kaamdaar Admin', style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
                ),
              ),
              for (final g in adminNav) ...[
                if (g.section != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                    child: Text(g.section!.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: KColors.muted)),
                  ),
                for (final it in g.items)
                  ListTile(
                    leading: Icon(iconFor(it.slug), color: _slug == it.slug ? KColors.navy : KColors.text),
                    title: Text(it.label, style: TextStyle(fontWeight: _slug == it.slug ? FontWeight.w700 : FontWeight.w500, color: _slug == it.slug ? KColors.navy : KColors.text)),
                    selected: _slug == it.slug,
                    onTap: () => _navigate(it.slug),
                  ),
              ],
            ],
          ),
        ),
      ),
      body: body,
    );
  }

  String _labelFor(String slug) {
    for (final g in adminNav) {
      for (final it in g.items) {
        if (it.slug == slug) return it.label;
      }
    }
    return slug;
  }
}