import 'package:flutter/material.dart';

import 'core/api.dart';
import 'core/theme.dart';
import 'screens/login.dart';
import 'screens/permissions_gate.dart';
import 'screens/shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AdminApp());
}

class AdminApp extends StatelessWidget {
  const AdminApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Kaamdaar Admin',
      debugShowCheckedModeBanner: false,
      theme: kamTheme(),
      home: const PermissionsGate(child: _Root()),
    );
  }
}

class _Root extends StatefulWidget {
  const _Root();
  @override
  State<_Root> createState() => _RootState();
}

class _RootState extends State<_Root> {
  bool? _authed;
  @override
  void initState() {
    super.initState();
    Api.isLoggedIn().then((v) {
      if (mounted) setState(() => _authed = v);
    });
  }

  void refresh() {
    setState(() => _authed = null);
    Api.isLoggedIn().then((v) {
      if (mounted) setState(() => _authed = v);
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_authed == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    return _authed! ? AdminShell(onLogout: refresh) : LoginScreen(onLogin: refresh);
  }
}
