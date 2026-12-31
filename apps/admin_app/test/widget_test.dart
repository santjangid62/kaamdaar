import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:kaamdaar_admin/core/theme.dart';

void main() {
  testWidgets('Admin theme builds', (WidgetTester tester) async {
    await tester.pumpWidget(MaterialApp(theme: kamTheme(), home: const Scaffold(body: Text('Kaamdaar Admin'))));
    expect(find.text('Kaamdaar Admin'), findsOneWidget);
  });
}
