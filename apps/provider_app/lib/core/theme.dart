/// Kaamdaar Provider theme — time-aware palettes that retain provider identity.
library;
import 'package:flutter/material.dart';

enum KaamdaarDayPart { morning, afternoon, evening, night }
KaamdaarDayPart kaamdaarDayPart([DateTime? value]) {
  final hour=(value??DateTime.now()).hour;
  if(hour>=5&&hour<12)return KaamdaarDayPart.morning;
  if(hour>=12&&hour<17)return KaamdaarDayPart.afternoon;
  if(hour>=17&&hour<21)return KaamdaarDayPart.evening;
  return KaamdaarDayPart.night;
}
String kaamdaarGreeting({bool hindi=false, bool hinglish=false, DateTime? now}) {
  switch(kaamdaarDayPart(now)){
    case KaamdaarDayPart.morning:return hindi?'शुभ प्रभात':'Good Morning';
    case KaamdaarDayPart.afternoon:return hindi?'शुभ दोपहर':(hinglish?'Namaste':'Good Afternoon');
    case KaamdaarDayPart.evening:return hindi?'शुभ संध्या':(hinglish?'Namaste':'Good Evening');
    case KaamdaarDayPart.night:return hindi?'नमस्कार':(hinglish?'Namaste':'Good Evening');
  }
}
class PColors {
  static const green=Color(0xFF0E9F6E),greenDark=Color(0xFF0B2240),ink=Color(0xFF0B2240),amber=Color(0xFFFBBF24),red=Color(0xFFDC2626),blue=Color(0xFF2563EB),surface=Color(0xFFF4F6F9),flame=Color(0xFFFF7A00);
}
ThemeData providerTheme({DateTime? now}) {
  final part=kaamdaarDayPart(now);
  final primary=switch(part){KaamdaarDayPart.morning=>const Color(0xFF0E9F6E),KaamdaarDayPart.afternoon=>const Color(0xFF0D9488),KaamdaarDayPart.evening=>const Color(0xFF7C3AED),KaamdaarDayPart.night=>const Color(0xFF2563EB)};
  final background=switch(part){KaamdaarDayPart.morning=>const Color(0xFFF1FAF5),KaamdaarDayPart.afternoon=>const Color(0xFFF0FAF8),KaamdaarDayPart.evening=>const Color(0xFFF7F3FF),KaamdaarDayPart.night=>const Color(0xFFF1F5FB)};
  final base=ThemeData(useMaterial3:true,colorScheme:ColorScheme.fromSeed(seedColor:primary,primary:primary,secondary:PColors.ink,surface:Colors.white),scaffoldBackgroundColor:background);
  return base.copyWith(iconTheme:IconThemeData(color:primary),floatingActionButtonTheme:FloatingActionButtonThemeData(backgroundColor:primary,foregroundColor:Colors.white),appBarTheme:AppBarTheme(backgroundColor:background,foregroundColor:PColors.ink,elevation:0,centerTitle:false,titleTextStyle:const TextStyle(color:PColors.ink,fontSize:18,fontWeight:FontWeight.w800)),
    inputDecorationTheme:InputDecorationTheme(filled:true,fillColor:Colors.white,contentPadding:const EdgeInsets.symmetric(horizontal:16,vertical:16),
      border:OutlineInputBorder(borderRadius:BorderRadius.circular(18),borderSide:const BorderSide(color:Color(0xFFE2E8F0))),
      enabledBorder:OutlineInputBorder(borderRadius:BorderRadius.circular(14),borderSide:const BorderSide(color:Color(0xFFE2E8F0))),
      focusedBorder:OutlineInputBorder(borderRadius:BorderRadius.circular(14),borderSide:BorderSide(color:primary,width:1.6))));
}
class PrimaryBtn extends StatelessWidget {
  final String label;final VoidCallback? onPressed;final bool busy;final IconData? icon;final Color color;
  const PrimaryBtn({super.key,required this.label,this.onPressed,this.busy=false,this.icon,this.color=PColors.flame});
  @override Widget build(BuildContext context)=>SizedBox(height:52,child:ElevatedButton(onPressed:busy?null:onPressed,style:ElevatedButton.styleFrom(backgroundColor:Theme.of(context).colorScheme.primary,foregroundColor:Colors.white,disabledBackgroundColor:Theme.of(context).colorScheme.primary.withValues(alpha:.45),elevation:0,shape:RoundedRectangleBorder(borderRadius:BorderRadius.circular(18)),textStyle:const TextStyle(fontSize:15.5,fontWeight:FontWeight.w900)),
    child:busy?const SizedBox(width:22,height:22,child:CircularProgressIndicator(strokeWidth:2.4,color:Colors.white)):Row(mainAxisAlignment:MainAxisAlignment.center,children:[if(icon!=null)...[Icon(icon,size:18),const SizedBox(width:8)],Text(label)])));
}
class GhostBtn extends StatelessWidget {
  final String label;final VoidCallback? onPressed;final Color color;
  const GhostBtn({super.key,required this.label,this.onPressed,this.color=PColors.ink});
  @override Widget build(BuildContext context)=>OutlinedButton(onPressed:onPressed,style:OutlinedButton.styleFrom(foregroundColor:color,side:BorderSide(color:color.withValues(alpha:.4)),minimumSize:const Size.fromHeight(48),shape:RoundedRectangleBorder(borderRadius:BorderRadius.circular(14)),textStyle:const TextStyle(fontWeight:FontWeight.w700)),child:Text(label));
}
class CardBox extends StatelessWidget {
  final Widget child;final EdgeInsetsGeometry padding;final VoidCallback? onTap;final Color? borderColor;
  const CardBox({super.key,required this.child,this.padding=const EdgeInsets.all(16),this.onTap,this.borderColor});
  @override Widget build(BuildContext context){final card=Container(width:double.infinity,padding:padding,decoration:BoxDecoration(color:Theme.of(context).cardColor,borderRadius:BorderRadius.circular(22),border:Border.all(color:borderColor??const Color(0xFFE9EDF3)),boxShadow:[BoxShadow(color:PColors.ink.withValues(alpha:.055),blurRadius:20,offset:const Offset(0,7)),BoxShadow(color:Colors.black.withValues(alpha:.04),blurRadius:12,offset:const Offset(0,4))]),child:child);if(onTap==null)return card;return Material(color:Colors.transparent,borderRadius:BorderRadius.circular(16),child:InkWell(onTap:onTap,borderRadius:BorderRadius.circular(16),child:card));}
}
const jobStatusLabels=<String,String>{'dispatched':'New request','accepted':'Accepted — go to customer','scheduled':'Scheduled','enroute':'On the way','arrived':'Arrived — start OTP','in_progress':'Service in progress','pending_confirm':'Waiting for customer OTP','completed':'Completed','cancelled':'Cancelled','missed':'Missed — no response','rejected':'Rejected by you'};
Color jobStatusColor(String status){switch(status){case 'dispatched':return PColors.flame;case 'accepted':case 'scheduled':return PColors.blue;case 'enroute':case 'arrived':return const Color(0xFF7C3AED);case 'in_progress':return PColors.ink;case 'pending_confirm':return const Color(0xFF0891B2);case 'completed':return PColors.green;default:return PColors.red;}}
class StatusChip extends StatelessWidget {
 final String status;const StatusChip({super.key,required this.status});
 @override Widget build(BuildContext context){final c=jobStatusColor(status);return Container(padding:const EdgeInsets.symmetric(horizontal:10,vertical:5),decoration:BoxDecoration(color:c.withValues(alpha:.12),borderRadius:BorderRadius.circular(999)),child:Text(jobStatusLabels[status]??status,style:TextStyle(color:c,fontSize:11.5,fontWeight:FontWeight.w700)));}
}
String rupees(num v)=>'₹${v.toStringAsFixed(0)}';
int commissionOf(int amount)=>(amount*.10).round();
String generateOtp()=>(1000+DateTime.now().microsecondsSinceEpoch%9000).toString();
