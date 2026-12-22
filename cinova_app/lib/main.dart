import 'package:flutter/material.dart';

/// Phase 0 bootstrap entry point.
/// Phase 1 will introduce ProviderScope, CinovaTheme, go_router, and core services.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const CinovaBootstrapApp());
}

class CinovaBootstrapApp extends StatelessWidget {
  const CinovaBootstrapApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CINOVA SyncWorld',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: const Color(0xFF070B14),
      ),
      home: const Scaffold(
        body: Center(
          child: Text(
            'CINOVA SyncWorld — Phase 0 Ready',
            style: TextStyle(color: Colors.white, fontSize: 16),
          ),
        ),
      ),
    );
  }
}
