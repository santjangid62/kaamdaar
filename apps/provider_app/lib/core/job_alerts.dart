/// Live job offers, the way a Rapido driver sees one.
///
/// The Pro app polls its dispatch inbox; when a fresh offer that carries this
/// Pro's id in `notifiedIds` shows up, a full-screen alert rings for 60 seconds
/// on top of whatever screen is open (sound loops until it is answered) with
/// Accept / Reject. Accept allots the job server-side and opens it; Reject
/// withdraws only this Pro's offer. Every declined or ignored offer is kept
/// locally so the dashboard can show "aaj accept nahi kiye" counts.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart' hide Text;
import './tr_text.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../screens/job.dart';
import '../screens/job_alert.dart';
import 'api.dart';
import 'models.dart';

/// Root navigator so an incoming offer can interrupt any screen.
final GlobalKey<NavigatorState> jobAlertNavigatorKey =
    GlobalKey<NavigatorState>();

/// One offer the Pro did not take (rejected, or the 60s window ran out).
class MissedJob {
  final String id;
  final String service;
  final String reason; // "declined" | "expired"
  final int at;
  final double amount;

  const MissedJob({
    required this.id,
    required this.service,
    required this.reason,
    required this.at,
    this.amount = 0,
  });

  bool get isToday {
    final d = DateTime.fromMillisecondsSinceEpoch(at);
    final n = DateTime.now();
    return d.year == n.year && d.month == n.month && d.day == n.day;
  }

  bool get expired => reason == "expired";

  String get reasonLabel => expired ? "1 minute me reply nahi kiya" : "Cancelled by Provider";

  Map<String, dynamic> toJson() =>
      {"id": id, "service": service, "reason": reason, "at": at, "amount": amount};

  factory MissedJob.fromJson(Map<String, dynamic> j) => MissedJob(
        id: (j["id"] ?? "").toString(),
        service: (j["service"] ?? "").toString(),
        reason: (j["reason"] ?? "declined").toString(),
        at: (j["at"] as num?)?.toInt() ?? 0,
        amount: (j["amount"] as num?)?.toDouble() ?? 0,
      );
}

class JobAlertCenter {
  JobAlertCenter._();
  static final JobAlertCenter instance = JobAlertCenter._();

  static const _kMissed = "kaamdaar.provider.missed";
  static const _kHandled = "kaamdaar.provider.handled";

  /// How long the offer rings before it gives up on its own.
  static const int alertSeconds = 60;
  static const Duration _tick = Duration(seconds: 3);

  final ValueNotifier<List<MissedJob>> missed =
      ValueNotifier<List<MissedJob>>(const []);

  /// Native repeating ToneGenerator alert, independent of bundled audio assets.
  static const MethodChannel _alarm = MethodChannel('kaamdaar/alerts');
  Timer? _poll;
  ProviderItem? _me;
  String? _ringing;
  bool _checking = false;
  bool _started = false;
  final Set<String> _handled = <String>{};
  final Set<String> _actionInFlight = <String>{};

  List<MissedJob> get missedToday =>
      missed.value.where((m) => m.isToday).toList();

  /// Loads the persisted history (call once at app start).
  Future<void> loadMissed() async {
    final p = await SharedPreferences.getInstance();
    final raw = p.getString(_kMissed);
    if (raw != null) {
      try {
        final list = (jsonDecode(raw) as List)
            .whereType<Map<String, dynamic>>()
            .map(MissedJob.fromJson)
            .toList();
        missed.value = _prune(list);
      } catch (_) {
        missed.value = const [];
      }
    }
    _handled
      ..clear()
      ..addAll(p.getStringList(_kHandled) ?? const []);
  }

  Future<void> start({
    required SessionUser user, // kept in the signature so callers pass the session
    required ProviderItem me,
  }) async {
    _me = me;
    if (!_started) await loadMissed();
    if (_started) return;
    _started = true;
    _poll?.cancel();
    _poll = Timer.periodic(_tick, (_) => _check());
    _check();
  }

  void stop() {
    _poll?.cancel();
    _poll = null;
    _started = false;
    _ringing = null;
    _silence();
  }

  /// Accept or decline an offer from a notification action.
  /// Returns true when the action is finished (or no longer applies), and
  /// false when the caller should keep the pending action and retry later.
  Future<bool> handleNotificationAction(String action, String bookingId) async {
    if (bookingId.isEmpty || !const {'ACCEPT', 'CANCEL'}.contains(action)) return true;
    if (_actionInFlight.contains(bookingId)) return false;
    _actionInFlight.add(bookingId);
    try {
      var me = _me;
      if (me == null) {
        final user = await Api.restoreSession();
        if (user == null) return false;
        me = await Api.me(user.phone);
        if (me == null) return false;
        _me = me;
      }
      final List<BookingItem> offers;
      try {
        offers = await Api.inbox(me.id);
      } catch (_) {
        return false;
      }
      BookingItem? booking;
      for (final row in offers) {
        if (row.id == bookingId && row.status == 'dispatched' &&
            row.notifiedIds.contains(me.id) &&
            !row.missedProviderIds.contains(me.id) &&
            !row.rejectedProviderIds.contains(me.id)) {
          booking = row;
          break;
        }
      }
      // The offer already expired or was taken: nothing left to do.
      if (booking == null) return true;
      await cancelOffer(bookingId);
      _handled.add(bookingId);
      await _persistHandled();
      if (action == 'ACCEPT') return await _accept(booking, me);
      await _decline(booking, me, 'declined');
      return true;
    } finally {
      _actionInFlight.remove(bookingId);
    }
  }

  /// Record a missed booking pushed by the server after the 60s offer window.
  Future<void> recordMissedFromPush(
    String bookingId,
    String serviceName, {
    double amount = 0,
  }) async {
    if (bookingId.isEmpty) return;
    _handled.add(bookingId);
    await _persistHandled();
    if (missed.value.any((m) => m.id == bookingId)) return;
    final next = [
      ...missed.value,
      MissedJob(
        id: bookingId,
        service: serviceName,
        reason: 'expired',
        at: DateTime.now().millisecondsSinceEpoch,
        amount: amount,
      ),
    ];
    missed.value = _prune(next);
    await _persistMissed();
  }

  /// Public wake-up hook used by FCM when a push arrives in the foreground.

  Future<void> checkNow() => _check();

  /// Close an offer screen immediately when another provider wins the claim.
  Future<void> cancelOffer(String bookingId) async {
    if (_ringing != bookingId) return;
    await _siren(false);
    final nav = jobAlertNavigatorKey.currentState;
    if (nav != null && nav.canPop()) nav.pop<String>("taken");
  }

  /* ------------------------------ polling ------------------------------ */

  Future<void> _check() async {
    final me = _me;
    if (me == null || _ringing != null || _checking) return;
    _checking = true;
    try {
      final jobs = await Api.inbox(me.id);
      final now = DateTime.now().millisecondsSinceEpoch;
      final fresh = jobs
          .where((b) =>
              b.status == "dispatched" &&
              b.notifiedIds.contains(me.id) &&
              !b.missedProviderIds.contains(me.id) &&
              !b.rejectedProviderIds.contains(me.id) &&
              !_actionInFlight.contains(b.id) &&
              !_handled.contains(b.id) &&
              now - b.createdAt >= -5000 &&
              (b.offerExpiresAt ?? (b.createdAt + alertSeconds * 1000)) > now)
          .toList()
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      if (fresh.isEmpty) return;
      await _ring(fresh.first, me);
    } catch (_) {
      // Network hiccup — the next tick retries.
    } finally {
      _checking = false;
    }
  }

  Future<void> _ring(BookingItem booking, ProviderItem me) async {
    final nav = jobAlertNavigatorKey.currentState;
    if (nav == null) return;
    _ringing = booking.id;
    await _siren(true);
    final decision = await nav.push<String>(
      PageRouteBuilder<String>(
        opaque: true,
        transitionDuration: const Duration(milliseconds: 200),
        pageBuilder: (_, _, _) => JobAlertScreen(booking: booking),
        transitionsBuilder: (_, anim, _, child) =>
            FadeTransition(opacity: anim, child: child),
      ),
    );
    await _siren(false);
    _ringing = null;
    _handled.add(booking.id);
    await _persistHandled();

    if (decision == "taken") {
      // Another Pro accepted first; the cancellation push already silenced us.
      return;
    }
    if (decision == "accepted") {
      await _accept(booking, me);
    } else {
      await _decline(booking, me, decision == "expired" ? "expired" : "declined");
    }
  }

  /// Returns true when the job is accepted (or was already taken), and false
  /// on a temporary failure such as a network error.
  Future<bool> _accept(BookingItem booking, ProviderItem me) async {
    final nav = jobAlertNavigatorKey.currentState;
    final messenger =
        nav == null ? null : ScaffoldMessenger.maybeOf(nav.context);
    try {
      final updated = await Api.accept(booking, me);
      // Refresh the inbox so the dashboard stops showing this booking as
      // an unaccepted offer and lists it as an active job.
      unawaited(checkNow());
      var navState = jobAlertNavigatorKey.currentState;
      for (var i = 0; i < 120 && navState == null; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
        navState = jobAlertNavigatorKey.currentState;
      }
      if (navState == null) return true;
      navState.push(MaterialPageRoute(
          builder: (_) => JobDetailScreen(bookingId: updated.id, provider: me)));
      // Kept on top of the shell (not replacing it) so the watcher and the
      // missed counter keep working when the Pro comes back.
      return true;
    } catch (e) {
      if (e.toString().contains("already accepted")) {
        messenger?.showSnackBar(const SnackBar(
            content: Text("Kisi aur Pro ne pehle accept kar liya")));
        return true;
      }
      messenger?.showSnackBar(SnackBar(content: Text(e.toString())));
      return false;
    }
  }

  Future<void> _decline(
      BookingItem booking, ProviderItem me, String reason) async {
    if (reason != "expired") {
      try {
        await Api.decline(booking, me.id);
      } catch (_) {
        // The 60s window already closed server-side; still count it locally.
      }
    }
    final now = DateTime.now().millisecondsSinceEpoch;
    final jobValue = booking.grandTotal > 0 ? booking.grandTotal : booking.amount.toDouble();
    final next = [
      ...missed.value.where((m) => m.id != booking.id),
      MissedJob(
          id: booking.id,
          service: booking.serviceName,
          reason: reason,
          at: now,
          amount: jobValue),
    ];
    missed.value = _prune(next);
    await _persistMissed();
  }

  /* ---------------------------- sound + disk ---------------------------- */

  Future<void> _siren(bool on) async {
    try {
      await _alarm.invokeMethod<void>(on ? 'startAlarm' : 'stopAlarm');
    } catch (_) {
      // A device with no audio route must still show the alert.
    }
  }

  void _silence() {
    _alarm.invokeMethod<void>('stopAlarm').catchError((_) {});
  }

  Future<void> _persistMissed() async {
    final p = await SharedPreferences.getInstance();
    await p.setString(_kMissed, jsonEncode(missed.value.map((m) => m.toJson()).toList()));
  }

  Future<void> _persistHandled() async {
    final p = await SharedPreferences.getInstance();
    final list = _handled.toList();
    if (list.length > 120) list.removeRange(0, list.length - 120);
    await p.setStringList(_kHandled, list);
  }

  /// Keeps a week of history; anything older is noise.
  List<MissedJob> _prune(List<MissedJob> list) {
    final cutoff = DateTime.now()
        .subtract(const Duration(days: 7))
        .millisecondsSinceEpoch;
    final kept = list.where((m) => m.at >= cutoff).toList()
      ..sort((a, b) => a.at.compareTo(b.at));
    return List<MissedJob>.unmodifiable(kept);
  }
}
