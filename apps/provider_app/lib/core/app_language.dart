import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Device-local language preference shared by the app's screens.
class KaamdaarLanguage {
  KaamdaarLanguage._();
  static const _key = 'kaamdaar.app.language';
  static final ValueNotifier<String> language = ValueNotifier<String>('en');

  static Future<String> load() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_key) ?? '';
    final normalized = saved == 'hi' ? 'hinglish' : saved;
    language.value = normalized;
    if (saved == 'hi') await prefs.setString(_key, 'hinglish');
    return normalized;
  }

  static Future<void> save(String value) async {
    final normalized = const {'en', 'hinglish', 'hi'}.contains(value) ? value : 'en';
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, normalized);
    language.value = normalized;
  }

  static const Map<String, String> _hindiLabels = {
    'Home': 'होम', 'Bookings': 'बुकिंग', 'Profile': 'प्रोफ़ाइल',
    'Jobs': 'काम', 'Cancelled': 'रद्द बुकिंग', 'Wallet': 'वॉलेट',
    'Choose your language': 'अपनी भाषा चुनें', 'Continue': 'आगे बढ़ें',
    'Language / Bhasha': 'भाषा', 'Notifications': 'सूचनाएँ',
    'Search': 'खोजें', 'View all': 'सभी देखें', 'Refresh': 'रीफ्रेश करें',
    'My Jobs': 'मेरे काम', 'New Service Requests': 'नए सर्विस अनुरोध',
    'Ongoing Job': 'चल रहा काम', 'You are Online': 'आप ऑनलाइन हैं',
    'You are Offline': 'आप ऑफलाइन हैं', 'Today': 'आज',
    'Earnings': 'कमाई', 'Rating': 'रेटिंग', 'reviews': 'रिव्यू',
    'Balance': 'बैलेंस', 'Accept': 'स्वीकार करें', 'Decline': 'मना करें',
    'No jobs here yet': 'अभी कोई काम नहीं है', 'My Wallet': 'मेरा वॉलेट',
    'Total Balance': 'कुल बैलेंस', 'Current Balance': 'वर्तमान बैलेंस',
    'Recent Transactions': 'हाल के लेन-देन', 'Previous Transactions': 'पिछले लेन-देन',
    'Export CSV': 'CSV एक्सपोर्ट करें', 'Share CSV': 'CSV शेयर करें',
    'Export & Share': 'एक्सपोर्ट और शेयर', 'Last 30 days': 'पिछले 30 दिन',
    'Older than 30 days': '30 दिन से पुराने',
    'No recent transactions': 'अभी कोई हाल की लेन-देन नहीं है',
    'No previous transactions': 'कोई पुरानी लेन-देन नहीं है',
    'Help & Support': 'मदद और सहायता', 'Payment Methods': 'भुगतान के तरीके',
  };

  static const Map<String, String> _extendedHindiLabels = {
    "Customer login": "ग्राहक लॉगिन",
    "Partner login": "पार्टनर लॉगिन",
    "Continue with OTP": "OTP के साथ आगे बढ़ें",
    "Verify your number": "अपना नंबर सत्यापित करें",
    "Verify & Continue": "सत्यापित करें और आगे बढ़ें",
    "Send OTP": "OTP भेजें",
    "Change mobile number": "मोबाइल नंबर बदलें",
    "By continuing you agree to our Terms & Privacy Policy.": "आगे बढ़ने पर आप हमारी शर्तों और गोपनीयता नीति से सहमत होते हैं।",
    "Enter your 10-digit Indian mobile number.": "अपना 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।",
    "Secure OTP authentication": "सुरक्षित OTP सत्यापन",
    "Create Your Profile": "अपनी प्रोफ़ाइल बनाएँ",
    "Basic details to get started": "शुरू करने के लिए बुनियादी जानकारी",
    "Complete your profile": "अपनी प्रोफ़ाइल पूरी करें",
    "Select service categories": "सेवा की कैटेगरी चुनें",
    "No services in the catalogue yet. Ask the admin to add services.": "कैटलॉग में अभी सेवाएँ नहीं हैं। एडमिन से सेवाएँ जोड़ने को कहें।",
    "Booking History": "बुकिंग इतिहास",
    "Upcoming": "आने वाली",
    "Completed": "पूरी हुई",
    "No bookings here yet": "अभी कोई बुकिंग नहीं है",
    "Please log in to see your bookings.": "अपनी बुकिंग देखने के लिए लॉगिन करें।",
    "Cancel booking?": "बुकिंग रद्द करें?",
    "Reason (optional)": "कारण (वैकल्पिक)",
    "Keep booking": "बुकिंग जारी रखें",
    "Cancel booking": "बुकिंग रद्द करें",
    "You are all caught up": "आपने सभी सूचनाएँ देख ली हैं",
    "Booking and support updates will appear here.": "बुकिंग और सहायता से जुड़े अपडेट यहाँ दिखाई देंगे।",
    "Profile photo saved successfully": "प्रोफ़ाइल फ़ोटो सफलतापूर्वक सेव हुई",
    "Pair this browser": "इस ब्राउज़र को जोड़ें",
    "Enter this one-time code on the Kaamdaar website. It expires in 3 minutes.": "यह एक बार का कोड Kaamdaar वेबसाइट पर डालें। यह 3 मिनट में समाप्त हो जाएगा।",
    "Close": "बंद करें",
    "Choose language / Language select karein": "अपनी भाषा चुनें",
    "Log out?": "लॉग आउट करें?",
    "You will need to verify your mobile number again.": "आपको अपना मोबाइल नंबर फिर से सत्यापित करना होगा।",
    "Log out": "लॉग आउट",
    "Profile / My Bookings could not be refreshed": "प्रोफ़ाइल / मेरी बुकिंग रीफ़्रेश नहीं हो सकी",
    "Verified account": "सत्यापित अकाउंट",
    "Saved Addresses": "सेव किए गए पते",
    "No saved addresses yet": "अभी कोई पता सेव नहीं है",
    "Add Address": "पता जोड़ें",
    "Only valid 6-digit Indian PIN codes are accepted.": "केवल 6 अंकों के मान्य भारतीय पिन कोड स्वीकार किए जाते हैं।",
    "What’s included": "इस सेवा में शामिल",
    "Not included": "इसमें शामिल नहीं",
    "Standard service as per category norms": "कैटेगरी के मानकों के अनुसार सामान्य सेवा",
    "Final price is confirmed by the Professional before work begins.": "काम शुरू होने से पहले प्रोफेशनल अंतिम कीमत की पुष्टि करेंगे।",
    "Save this address while you are physically at the service location so we can pin it accurately.": "सही लोकेशन पिन करने के लिए सेवा वाले पते पर मौजूद रहते हुए इसे सेव करें।",
    "Review Your Booking": "अपनी बुकिंग जाँचें",
    "Add related services to this booking": "इस बुकिंग में संबंधित सेवाएँ जोड़ें",
    "Estimated time": "अनुमानित समय",
    "Date & Time": "तारीख और समय",
    "Schedule": "शेड्यूल करें",
    "Address": "पता",
    "No saved addresses. Tap “+ Add New” to add one.": "कोई पता सेव नहीं है। जोड़ने के लिए “+ Add New” दबाएँ।",
    "Notes for provider": "प्रोफेशनल के लिए नोट",
    "Total Amount": "कुल राशि",
    "Booking not found": "बुकिंग नहीं मिली",
    "Choose Payment Method": "भुगतान का तरीका चुनें",
    "Payment reported by provider. Admin verification is pending.": "प्रोफेशनल ने भुगतान की जानकारी दी है। एडमिन की जाँच बाकी है।",
    "Cash": "नकद",
    "UPI": "UPI",
    "Choose how you will pay the professional. The professional will confirm collection in their app.": "चुनें कि आप प्रोफेशनल को कैसे भुगतान करेंगे। प्रोफेशनल अपने ऐप में भुगतान की पुष्टि करेंगे।",
    "Cancel Booking": "बुकिंग रद्द करें",
    "Searching for nearby providers…": "आस-पास प्रोफेशनल खोजे जा रहे हैं…",
    "Verified • Background checked": "सत्यापित • बैकग्राउंड जाँच पूरी",
    "Calling is enabled after assignment": "बुकिंग मिलने के बाद कॉल कर सकते हैं",
    "Professional live location": "प्रोफेशनल की लाइव लोकेशन",
    "Service Address": "सेवा का पता",
    "Service Start OTP": "सेवा शुरू करने का OTP",
    "Your work completion OTP": "काम पूरा होने का OTP",
    "Invoice": "इनवॉइस",
    "Need help with this booking?": "इस बुकिंग में मदद चाहिए?",
    "Raise a complaint and attach photos as evidence (up to 3 files).": "शिकायत दर्ज करें और सबूत के तौर पर फ़ोटो जोड़ें (अधिकतम 3 फ़ाइलें)।",
    "Please describe the issue in at least 10 characters.": "समस्या का विवरण कम से कम 10 अक्षरों में लिखें।",
    "Your Review": "आपकी समीक्षा",
    "Professional rating": "प्रोफेशनल की रेटिंग",
    "Service rating": "सेवा की रेटिंग",
    "Complaints & Reviews": "शिकायतें और समीक्षाएँ",
    "No complaints linked to your bookings.": "आपकी बुकिंग से जुड़ी कोई शिकायत नहीं है।",
    "Admin response": "एडमिन का जवाब",
    "Edit customer review": "ग्राहक की समीक्षा संपादित करें",
    "You can edit this review only once.": "आप इस समीक्षा को केवल एक बार संपादित कर सकते हैं।",
    "Save edit": "बदलाव सेव करें",
    "Review updated. No further edits are allowed.": "समीक्षा अपडेट हो गई। अब और बदलाव नहीं किए जा सकते।",
    "You have not rated any customers yet.": "आपने अभी तक किसी ग्राहक को रेटिंग नहीं दी है।",
    "Edit once": "एक बार संपादित करें",
    "Editing used • Locked": "संपादन हो चुका • लॉक",
    "No customer reviews yet.": "अभी कोई ग्राहक समीक्षा नहीं है।",
    "Request job cancellation?": "काम रद्द करने का अनुरोध करें?",
    "Keep job": "काम जारी रखें",
    "Send to Admin": "एडमिन को भेजें",
    "Please enter a genuine reason (at least 10 characters).": "कृपया सही कारण लिखें (कम से कम 10 अक्षर)।",
    "Cancellation request sent to Kaamdaar Admin. Your booking stays active until Admin reviews it.": "रद्द करने का अनुरोध एडमिन को भेज दिया गया है। एडमिन की समीक्षा तक बुकिंग चालू रहेगी।",
    "Cancel job (reason required)": "काम रद्द करें (कारण ज़रूरी है)",
    "Payment received": "भुगतान प्राप्त हुआ",
    "UPI transaction reference": "UPI ट्रांज़ैक्शन रेफ़रेंस",
    "Job Details": "काम का विवरण",
    "Work duration": "काम की अवधि",
    "Timer starts from server-recorded work start time": "टाइमर सर्वर पर दर्ज काम शुरू होने के समय से चलेगा",
    "Customer map pin is not available for in-app navigation.": "ऐप में नेविगेशन के लिए ग्राहक का मैप पिन उपलब्ध नहीं है।",
    "Waiting for your current GPS location…": "आपकी वर्तमान GPS लोकेशन का इंतज़ार है…",
    "In-app navigation": "ऐप के अंदर नेविगेशन",
    "Keep this screen open while travelling. Your live GPS is shared with the customer and Admin.": "रास्ते में यह स्क्रीन खुली रखें। आपकी लाइव GPS लोकेशन ग्राहक और एडमिन के साथ साझा होगी।",
    "Open turn-by-turn directions": "बारी-बारी से रास्ता देखें",
    "View customer location / Navigate": "ग्राहक की लोकेशन देखें / रास्ता खोलें",
    "Enter Customer OTP": "ग्राहक का OTP दर्ज करें",
    "Enter customer completion OTP": "ग्राहक का काम पूरा होने वाला OTP दर्ज करें",
    "Customer rating submitted. Thank you.": "ग्राहक की रेटिंग भेज दी गई। धन्यवाद।",
    "Rate the Customer": "ग्राहक को रेटिंग दें",
    "Optional feedback helps Kaamdaar maintain service quality.": "आपकी वैकल्पिक प्रतिक्रिया से Kaamdaar सेवा की गुणवत्ता बनाए रखने में मदद मिलती है।",
    "Submit Customer Rating": "ग्राहक की रेटिंग भेजें",
    "Payment report sent. Admin verification is pending.": "भुगतान रिपोर्ट भेज दी गई है। एडमिन की जाँच बाकी है।",
    "Payment report is disputed. Please contact Admin.": "भुगतान रिपोर्ट पर विवाद है। कृपया एडमिन से संपर्क करें।",
    "Today": "आज",
    "Last 7 days": "पिछले 7 दिन",
    "Last 30 days": "पिछले 30 दिन",
    "All time": "अब तक",
    "Missed — no response": "छूटी हुई — जवाब नहीं दिया",
    "Cancelled by Provider": "प्रोफेशनल द्वारा रद्द",
    "All services": "सभी सेवाएँ",
    "No missed bookings match these filters.": "इन फ़िल्टर में कोई छूटी हुई बुकिंग नहीं मिली।",
    "Wallet top-ups are processed by Admin after payment verification.": "भुगतान सत्यापन के बाद एडमिन वॉलेट टॉप-अप करता है।",
    "Minimum balance ₹200 — 10% commission is debited after every paid job.": "न्यूनतम बैलेंस ₹200 — हर भुगतान वाले काम के बाद 10% कमीशन कटेगा।",
    "LIVE REQUEST": "लाइव अनुरोध",
    "NEW JOB REQUEST": "नया काम अनुरोध",
    "Check the location and earnings, then decide within 40 seconds.": "लोकेशन और कमाई देखकर 40 सेकंड के भीतर निर्णय लें।",
    "Instant booking": "तुरंत बुकिंग",
    "Scheduled": "शेड्यूल बुकिंग",
    "Job value": "काम की राशि",
    "Your earning after 10% fee": "10% शुल्क के बाद आपकी कमाई",
    "Reject Request": "अनुरोध अस्वीकार करें",
    "Accept Job": "काम स्वीकार करें",
    "New service requests are enabled": "नई सेवा रिक्वेस्ट चालू हैं",
    "Turn on to receive nearby jobs": "आस-पास के काम पाने के लिए ऑनलाइन करें",
    "Good Morning": "सुप्रभात",
  };

  static String text(String english, String hinglish, [String? hindi]) =>
      language.value == 'hi' ? (hindi ?? _hindiLabels[english] ?? _extendedHindiLabels[english] ?? hinglish) : language.value == 'hinglish' ? hinglish : english;
}

/// Shown after successful OTP on first sign-in; later changes are available
/// from Profile. The next screen is passed by the authenticated flow.
class LanguageSelectionScreen extends StatefulWidget {
  final Widget next;
  const LanguageSelectionScreen({super.key, required this.next});

  @override
  State<LanguageSelectionScreen> createState() => _LanguageSelectionScreenState();
}

class _LanguageSelectionScreenState extends State<LanguageSelectionScreen> {
  String _selected = 'en';
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    KaamdaarLanguage.load().then((value) {
      if (mounted && value.isNotEmpty) setState(() => _selected = value);
    });
  }

  Future<void> _continue() async {
    setState(() => _saving = true);
    await KaamdaarLanguage.save(_selected);
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => widget.next),
      (_) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    const navy = Color(0xFF071A31);
    const accent = Color(0xFFFFC857);
    return Scaffold(
      backgroundColor: navy,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              const Icon(Icons.translate_rounded, color: accent, size: 54),
              const SizedBox(height: 22),
              const Text('Choose your language',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white, fontSize: 25, fontWeight: FontWeight.normal)),
              const SizedBox(height: 8),
              Text('Apni app language select karein',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white.withOpacity(.68), fontSize: 14)),
              const SizedBox(height: 30),
              _choice('en', 'English', 'Continue in English'),
              const SizedBox(height: 12),
              _choice('hinglish', 'Hinglish', 'Hindi bol-chaal + English terms'),
              const SizedBox(height: 12),
              _choice('hi', 'हिन्दी (Hindi)', 'पूरी ऐप हिन्दी में'),
              const Spacer(),
              SizedBox(
                height: 54,
                child: FilledButton(
                  onPressed: _saving ? null : _continue,
                  style: FilledButton.styleFrom(
                    backgroundColor: accent,
                    foregroundColor: navy,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  child: _saving
                    ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text('Continue', style: TextStyle(fontWeight: FontWeight.normal, fontSize: 16)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _choice(String value, String title, String subtitle) {
    final selected = _selected == value;
    return InkWell(
      onTap: () => setState(() => _selected = value),
      borderRadius: BorderRadius.circular(18),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFF0E9F6E).withOpacity(.24) : Colors.white.withOpacity(.07),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: selected ? const Color(0xFFFFC857) : Colors.white24, width: selected ? 2 : 1),
        ),
        child: Row(children: [
          Icon(value == 'en' ? Icons.language : value == 'hi' ? Icons.translate_rounded : Icons.chat_bubble_outline,
            color: selected ? const Color(0xFFFFC857) : Colors.white70, size: 28),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.normal)),
            const SizedBox(height: 3),
            Text(subtitle, style: TextStyle(color: Colors.white.withOpacity(.65), fontSize: 12)),
          ])),
          Icon(selected ? Icons.radio_button_checked : Icons.radio_button_off,
            color: selected ? const Color(0xFFFFC857) : Colors.white54),
        ]),
      ),
    );
  }
}
