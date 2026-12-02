/// Kaamdaar brand theme — time-aware palettes that retain brand identity.
library;
import 'package:flutter/material.dart';

enum KaamdaarDayPart { morning, afternoon, evening, night }

KaamdaarDayPart kaamdaarDayPart([DateTime? value]) {
  final hour = (value ?? DateTime.now()).hour;
  if (hour >= 5 && hour < 12) return KaamdaarDayPart.morning;
  if (hour >= 12 && hour < 17) return KaamdaarDayPart.afternoon;
  if (hour >= 17 && hour < 21) return KaamdaarDayPart.evening;
  return KaamdaarDayPart.night;
}

String kaamdaarGreeting({bool hindi = false, bool hinglish = false, DateTime? now}) {
  switch (kaamdaarDayPart(now)) {
    case KaamdaarDayPart.morning: return hindi ? 'शुभ प्रभात' : (hinglish ? 'Good Morning' : 'Good Morning');
    case KaamdaarDayPart.afternoon: return hindi ? 'शुभ दोपहर' : (hinglish ? 'Namaste' : 'Good Afternoon');
    case KaamdaarDayPart.evening: return hindi ? 'शुभ संध्या' : (hinglish ? 'Namaste' : 'Good Evening');
    case KaamdaarDayPart.night: return hindi ? 'नमस्कार' : (hinglish ? 'Namaste' : 'Good Evening');
  }
}

class KColors {
  static const navy = Color(0xFF0B2240);
  static const flame = Color(0xFFFF7A00);
  static const flameDark = Color(0xFFF08A24);
  static const amber = Color(0xFFFBBF24);
  static const offwhite = Color(0xFFF4F6F9);
  static const green = Color(0xFF16A34A);
  static const red = Color(0xFFDC2626);
  static const blue = Color(0xFF2563EB);
}

ThemeData kamTheme({DateTime? now}) {
  final part = kaamdaarDayPart(now);
  final primary = switch (part) {
    KaamdaarDayPart.morning => const Color(0xFFE87924),
    KaamdaarDayPart.afternoon => const Color(0xFF0D9488),
    KaamdaarDayPart.evening => const Color(0xFF7C3AED),
    KaamdaarDayPart.night => const Color(0xFF2563EB),
  };
  final background = switch (part) {
    KaamdaarDayPart.morning => const Color(0xFFFFF9F1),
    KaamdaarDayPart.afternoon => const Color(0xFFF0FAF8),
    KaamdaarDayPart.evening => const Color(0xFFF7F3FF),
    KaamdaarDayPart.night => const Color(0xFFF1F5FB),
  };
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(seedColor: primary, primary: primary,
      secondary: KColors.navy, surface: Colors.white),
    scaffoldBackgroundColor: background,
  );
  return base.copyWith(
    iconTheme: IconThemeData(color: primary),
    floatingActionButtonTheme: FloatingActionButtonThemeData(backgroundColor: primary, foregroundColor: Colors.white),
    appBarTheme: AppBarTheme(backgroundColor: background, foregroundColor: KColors.navy,
      elevation: 0, centerTitle: false,
      titleTextStyle: const TextStyle(color: KColors.navy, fontSize: 18, fontWeight: FontWeight.w800)),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(18),
        borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: primary, width: 1.6)),
    ),
  );
}

/// Full-width brand CTA.
class PrimaryBtn extends StatelessWidget {
  final String label; final VoidCallback? onPressed; final bool busy; final IconData? icon;
  const PrimaryBtn({super.key, required this.label, this.onPressed, this.busy = false, this.icon});
  @override Widget build(BuildContext context) => SizedBox(height: 56, child: ElevatedButton(
    onPressed: busy ? null : onPressed,
    style: ElevatedButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.primary,
      foregroundColor: Colors.white, disabledBackgroundColor: Theme.of(context).colorScheme.primary.withOpacity(.5),
      elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
    child: busy ? const SizedBox(width: 22,height: 22,child: CircularProgressIndicator(strokeWidth: 2.4,color: Colors.white))
      : Row(mainAxisAlignment: MainAxisAlignment.center,children:[if(icon!=null)...[Icon(icon,size:18),const SizedBox(width:8)],Text(label)])));
}

class GhostBtn extends StatelessWidget {
  final String label; final VoidCallback? onPressed; final Color color;
  const GhostBtn({super.key,required this.label,this.onPressed,this.color=KColors.navy});
  @override Widget build(BuildContext context)=>OutlinedButton(onPressed:onPressed,
    style:OutlinedButton.styleFrom(foregroundColor:color,side:BorderSide(color:color.withOpacity(.4)),
      minimumSize:const Size.fromHeight(48),shape:RoundedRectangleBorder(borderRadius:BorderRadius.circular(14)),
      textStyle:const TextStyle(fontWeight:FontWeight.w700)),child:Text(label));
}

const kStatusLabels = <String,String>{'dispatched':'Finding your Pro…','accepted':'Pro assigned','scheduled':'Scheduled','enroute':'On the way','arrived':'Arrived','in_progress':'Service started','pending_confirm':'Awaiting your confirmation','completed':'Completed','cancelled':'Cancelled'};
Color kStatusColor(String status) {
  switch(status){case 'dispatched':return KColors.blue;case 'accepted':case 'scheduled':return KColors.flame;case 'enroute':case 'arrived':return const Color(0xFF7C3AED);case 'in_progress':return KColors.navy;case 'pending_confirm':return const Color(0xFF0891B2);case 'completed':return KColors.green;default:return KColors.red;}
}
class StatusChip extends StatelessWidget {
  final String status; const StatusChip({super.key,required this.status});
  @override Widget build(BuildContext context){final c=kStatusColor(status);return Container(padding:const EdgeInsets.symmetric(horizontal:10,vertical:5),decoration:BoxDecoration(color:c.withOpacity(.12),borderRadius:BorderRadius.circular(999)),child:Text(kStatusLabels[status]??status,style:TextStyle(color:c,fontSize:12,fontWeight:FontWeight.w700)));}
}
class CardBox extends StatelessWidget {
  final Widget child; final EdgeInsetsGeometry padding; final VoidCallback? onTap; final Color? borderColor;
  const CardBox({super.key,required this.child,this.padding=const EdgeInsets.all(16),this.onTap,this.borderColor});
  @override Widget build(BuildContext context){final card=Container(width:double.infinity,padding:padding,decoration:BoxDecoration(color:Theme.of(context).cardColor,borderRadius:BorderRadius.circular(22),border:Border.all(color:borderColor??const Color(0xFFE9EDF3)),boxShadow:[BoxShadow(color:KColors.navy.withOpacity(.055),blurRadius:20,offset:const Offset(0,7)),BoxShadow(color:Colors.black.withOpacity(.04),blurRadius:12,offset:const Offset(0,4))]),child:child);if(onTap==null)return card;return Material(color:Colors.transparent,borderRadius:BorderRadius.circular(16),child:InkWell(onTap:onTap,borderRadius:BorderRadius.circular(16),child:card));}
}
String rupees(num v)=>'₹${v.toStringAsFixed(0)}';
