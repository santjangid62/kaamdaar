// Admin-managed advertisement card for the customer app home screen.
// Renders the ad type chosen in the Admin panel: image, GIF, carousel or video.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../core/api.dart';
import '../core/theme.dart';

class AdCard extends StatefulWidget {
  final Map<String, dynamic> ad;
  const AdCard({super.key, required this.ad});

  @override
  State<AdCard> createState() => _AdCardState();
}

class _AdCardState extends State<AdCard> {
  final PageController _pages = PageController();
  Timer? _timer;
  VideoPlayerController? _video;
  int _index = 0;

  String _text(String key) => (widget.ad[key] ?? '').toString().trim();

  String get _type {
    final declared = _text('adType').toLowerCase();
    if (declared == 'image' || declared == 'gif' || declared == 'carousel' || declared == 'video') return declared;
    if (_text('video').isNotEmpty) return 'video';
    if (_slides.length > 1) return 'carousel';
    if (_text('image').toLowerCase().endsWith('.gif')) return 'gif';
    return 'image';
  }

  List<String> get _slides {
    final list = (widget.ad['images'] as List?)?.map((v) => v.toString().trim()).where((v) => v.isNotEmpty).toList() ?? <String>[];
    if (list.isNotEmpty) return list;
    final single = _text('image');
    return single.isEmpty ? const <String>[] : <String>[single];
  }

  @override
  void initState() {
    super.initState();
    final type = _type;
    if (type == 'video') {
      final url = Api.assetUrl(_text('video'));
      if (url.isNotEmpty) _initVideo(url);
    } else if (type == 'carousel' && _slides.length > 1) {
      _timer = Timer.periodic(const Duration(seconds: 4), (_) {
        if (!mounted || !_pages.hasClients) return;
        final next = (_index + 1) % _slides.length;
        _pages.animateToPage(next, duration: const Duration(milliseconds: 420), curve: Curves.easeOut);
      });
    }
  }

  Future<void> _initVideo(String url) async {
    final controller = VideoPlayerController.networkUrl(Uri.parse(url));
    try {
      await controller.initialize();
      await controller.setLooping(true);
      await controller.setVolume(0);
      await controller.play();
      if (!mounted) {
        await controller.dispose();
        return;
      }
      setState(() => _video = controller);
    } catch (_) {
      await controller.dispose();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pages.dispose();
    _video?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final type = _type;
    final title = _text('title');
    final description = _text('description');
    final coupon = _text('couponCode');
    final hasText = title.isNotEmpty || coupon.isNotEmpty || description.isNotEmpty;

    Widget body;
    if (type == 'video' && _video != null && _video!.value.isInitialized) {
      body = Center(
        child: AspectRatio(
          aspectRatio: _video!.value.aspectRatio == 0 ? 16 / 9 : _video!.value.aspectRatio,
          child: VideoPlayer(_video!),
        ),
      );
    } else if (type == 'carousel' && _slides.length > 1) {
      body = Stack(
        alignment: Alignment.bottomCenter,
        children: [
          SizedBox(
            height: 170,
            child: PageView.builder(
              controller: _pages,
              itemCount: _slides.length,
              onPageChanged: (value) => setState(() => _index = value),
              itemBuilder: (_, index) => Image.network(
                Api.assetUrl(_slides[index]),
                fit: BoxFit.cover,
                width: double.infinity,
                errorBuilder: (_, __, ___) => const ColoredBox(color: Color(0xFF0E9F6E)),
              ),
            ),
          ),
          Positioned(
            bottom: 8,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: List.generate(
                _slides.length,
                (i) => Container(
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  width: i == _index ? 16 : 6,
                  height: 6,
                  decoration: BoxDecoration(
                    color: i == _index ? Colors.white : Colors.white60,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
            ),
          ),
        ],
      );
    } else if ((type == 'image' || type == 'gif' || type == 'carousel') && _slides.isNotEmpty) {
      body = Image.network(
        Api.assetUrl(_slides.first),
        fit: BoxFit.cover,
        width: double.infinity,
        errorBuilder: (_, __, ___) => const SizedBox(height: 120),
      );
    } else if (_text('image').isNotEmpty) {
      // Video not ready (or failed) — show the cover image if one exists.
      body = Image.network(
        Api.assetUrl(_text('image')),
        fit: BoxFit.cover,
        width: double.infinity,
        errorBuilder: (_, __, ___) => const SizedBox(height: 120),
      );
    } else if (type == 'video') {
      body = const SizedBox(
        height: 160,
        child: Center(child: Icon(Icons.play_circle_fill_rounded, color: Colors.white, size: 46)),
      );
    } else {
      body = const SizedBox.shrink();
    }

    final gradient = const LinearGradient(
      colors: [Color(0xFF045B3A), Color(0xFF0E9F6E), Color(0xFFFFCD38)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    );

    // Text-only admin ads keep the old gradient coupon card style.
    final mediaBacked = type == 'video' || _slides.isNotEmpty || _text('image').isNotEmpty;
    if (!mediaBacked) {
      return Container(
        margin: const EdgeInsets.only(bottom: 12),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          gradient: gradient,
          boxShadow: [BoxShadow(color: KColors.text.withOpacity(.12), blurRadius: 16, offset: const Offset(0, 7))],
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 13, 16, 15),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(color: KColors.card.withOpacity(.18), borderRadius: BorderRadius.circular(7)),
                child: const Text('OFFER', style: TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.normal, letterSpacing: .8))),
              const Spacer(),
              if (coupon.isNotEmpty)
                Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8)),
                  child: Text(coupon, style: const TextStyle(color: Color(0xFF045B3A), fontSize: 11, fontWeight: FontWeight.w500))),
            ]),
            const SizedBox(height: 10),
            Text(title, maxLines: 2, style: const TextStyle(color: Colors.white, fontSize: 15, height: 1.2, fontWeight: FontWeight.normal)),
            if (description.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(description, maxLines: 2, style: const TextStyle(color: Colors.white70, fontSize: 11, height: 1.3)),
            ],
          ]),
        ),
      );
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        color: const Color(0xFF0E9F6E),
        boxShadow: [BoxShadow(color: KColors.text.withOpacity(.12), blurRadius: 16, offset: const Offset(0, 7))],
      ),
      child: Stack(children: [
        body,
        if (hasText)
          Positioned(
            left: 0, right: 0, bottom: 0,
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 18, 12, 10),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [Colors.transparent, Color(0xCC000000)],
                  begin: Alignment.topCenter, end: Alignment.bottomCenter,
                ),
              ),
              child: Row(children: [
                Expanded(
                  child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (title.isNotEmpty)
                      Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600)),
                    if (description.isNotEmpty)
                      Text(description, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white70, fontSize: 11)),
                  ]),
                ),
                if (coupon.isNotEmpty)
                  Container(
                    margin: const EdgeInsets.only(left: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8)),
                    child: Text(coupon, style: const TextStyle(color: Color(0xFF045B3A), fontSize: 11, fontWeight: FontWeight.w600)),
                  ),
              ]),
            ),
          ),
      ]),
    );
  }
}
