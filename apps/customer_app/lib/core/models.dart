/// Data models mirroring the Next.js backend (src/lib/types.ts).
library;

class SessionUser {
  final String id;
  final String phone;
  final String firstName;
  final String lastName;
  final String email;
  final String referralCode;
  final String photo;
  final bool suspended;
  final List<String> wishlist;
  final int rewardsPoints;
  final bool subscriptionActive;
  final int? subscriptionExpiresAt;

  SessionUser({
    required this.id,
    required this.phone,
    this.firstName = "",
    this.lastName = "",
    this.email = "",
    this.referralCode = "",
    this.photo = "",
    this.suspended = false,
    this.wishlist = const [],
    this.rewardsPoints = 0,
    this.subscriptionActive = false,
    this.subscriptionExpiresAt,
  });

  String get name {
    final full = "$firstName $lastName".trim();
    return full.isEmpty ? phone : full;
  }

  factory SessionUser.fromJson(Map<String, dynamic> j) {
    final plan = j["subscriptionPlan"] is Map
        ? Map<String, dynamic>.from(j["subscriptionPlan"] as Map)
        : const <String, dynamic>{};
    final expiresAt = (plan["expiresAt"] as num?)?.toInt();
    return SessionUser(
      id: (j["id"] ?? j["phone"] ?? "").toString(),
      phone: (j["phone"] ?? "").toString(),
      firstName: (j["firstName"] ?? "").toString(),
      lastName: (j["lastName"] ?? "").toString(),
      email: (j["email"] ?? "").toString(),
      referralCode: (j["referralCode"] ?? "").toString(),
      photo: (j["photo"] ?? "").toString(),
      suspended: j["suspended"] == true || j["status"] == "suspended",
      wishlist: (j["wishlist"] as List? ?? []).map((e) => e.toString()).toList(),
      rewardsPoints: (j["rewardsPoints"] as num?)?.toInt() ?? 0,
      subscriptionActive: plan["active"] == true && (expiresAt == null || expiresAt > DateTime.now().millisecondsSinceEpoch),
      subscriptionExpiresAt: expiresAt,
    );
  }

  Map<String, dynamic> toJson() => {
        "id": id,
        "phone": phone,
        "firstName": firstName,
        "lastName": lastName,
        "email": email,
        "referralCode": referralCode,
        "photo": photo,
        "suspended": suspended,
        "wishlist": wishlist,
        "rewardsPoints": rewardsPoints,
      };
}

class ServiceItem {
  final String id;
  final String name;
  final String category;
  final String tagline;
  final String description;
  final List<String> includes;
  final List<String> excludes;
  final String duration;
  final int price;
  final int premiumPrice;
  final double rating;
  final String unit;
  final bool popular;
  final String icon;
  final String image;
  final String parent;
  final String categoryId;
  final String subcategoryId;
  final int durationMinutes;
  final String deliveryMode;

  factory ServiceItem.fromJson(Map<String, dynamic> j) => ServiceItem(
        id: (j["id"] ?? "").toString(),
        name: (j["name"] ?? "").toString(),
        category: (j["category"] ?? "").toString(),
        tagline: (j["tagline"] ?? "").toString(),
        description: (j["description"] ?? "").toString(),
        includes: _strList(j["includes"]),
        excludes: _strList(j["excludes"]),
        duration: (j["duration"] ?? "").toString(),
        price: _int(j["price"]),
        premiumPrice: _int(j["premiumPrice"]),
        rating: _num(j["rating"]).toDouble(),
        unit: (j["unit"] ?? "per task").toString(),
        popular: j["popular"] == true,
        icon: (j["icon"] ?? "").toString(),
        image: (j["image"] ?? "").toString(),
        parent: (j["parent"] ?? "").toString(),
        categoryId: (j["categoryId"] ?? "").toString(),
        subcategoryId: (j["subcategoryId"] ?? "").toString(),
        durationMinutes: _int(j["durationMinutes"]),
        deliveryMode: (j["deliveryMode"] ?? "onsite").toString(),
      );

  const ServiceItem({
    required this.id,
    required this.name,
    required this.category,
    this.tagline = "",
    this.description = "",
    this.includes = const [],
    this.excludes = const [],
    this.duration = "",
    this.price = 0,
    this.premiumPrice = 0,
    this.rating = 0,
    this.unit = "per task",
    this.popular = false,
    this.icon = "",
    this.image = "",
    this.parent = "",
    this.categoryId = "",
    this.subcategoryId = "",
    this.durationMinutes = 0,
    this.deliveryMode = "onsite",
  });
}

class ProviderItem {
  final String id;
  final String name;
  final List<String> services;
  final double lat;
  final double lng;
  final String city;
  final double rating;
  final int jobs;
  final int experience;
  final bool verified;
  final bool policeVerified;
  final int hourlyRate;
  final int reviewCount;
  final double distanceKm;

  factory ProviderItem.fromJson(Map<String, dynamic> j, {double distance = 0}) =>
      ProviderItem(
        id: (j["id"] ?? "").toString(),
        name: (j["name"] ?? "").toString(),
        services: _strList(j["services"]),
        lat: _num(j["lat"]).toDouble(),
        lng: _num(j["lng"]).toDouble(),
        city: (j["city"] ?? "").toString(),
        rating: _num(j["rating"]).toDouble(),
        jobs: _int(j["jobs"]),
        experience: _int(j["experience"]),
        verified: j["verified"] == true,
        policeVerified: j["policeVerified"] == true,
        hourlyRate: _int(j["hourlyRate"]),
        reviewCount: _int(j["reviewCount"]),
        distanceKm: distance,
      );

  const ProviderItem({
    required this.id,
    required this.name,
    this.services = const [],
    this.lat = 0,
    this.lng = 0,
    this.city = "",
    this.rating = 0,
    this.jobs = 0,
    this.experience = 0,
    this.verified = false,
    this.policeVerified = false,
    this.hourlyRate = 0,
    this.reviewCount = 0,
    this.distanceKm = 0,
  });
}

class AddressItem {
  final String id;
  final String label;
  final String line1;
  final String line2;
  final String city;
  final String state;
  final String area;
  final String pincode;
  final double? lat;
  final double? lng;
  final bool isDefault;

  factory AddressItem.fromJson(Map<String, dynamic> j) => AddressItem(
        id: (j["id"] ?? "").toString(),
        label: (j["label"] ?? "Address").toString(),
        line1: (j["line1"] ?? "").toString(),
        line2: (j["line2"] ?? "").toString(),
        city: (j["city"] ?? "").toString(),
        state: (j["state"] ?? "").toString(),
        area: (j["area"] ?? "").toString(),
        pincode: (j["pincode"] ?? "").toString(),
        lat: j["lat"] == null ? null : _num(j["lat"]).toDouble(),
        lng: j["lng"] == null ? null : _num(j["lng"]).toDouble(),
        isDefault: j["isDefault"] == true,
      );

  AddressItem({
    required this.id,
    required this.label,
    required this.line1,
    this.line2 = "",
    required this.city,
    this.state = "",
    this.area = "",
    required this.pincode,
    this.lat,
    this.lng,
    this.isDefault = false,
  });

  Map<String, dynamic> toJson() => {
        "id": id,
        "label": label,
        "line1": line1,
        if (line2.isNotEmpty) "line2": line2,
        "city": city,
        if (state.isNotEmpty) "state": state,
        if (area.isNotEmpty) "area": area,
        "pincode": pincode,
        if (lat != null) "lat": lat,
        if (lng != null) "lng": lng,
        "isDefault": isDefault,
      };

  String get oneLine {
    final seen = <String>{};
    return [line1, line2, area, city, state, pincode]
        .map((s) => s.trim())
        .where((s) => s.isNotEmpty && seen.add(s.toLowerCase()))
        .join(", ");
  }
}

class ReviewItem {
  final String author;
  final double rating;
  final String text;

  factory ReviewItem.fromJson(Map<String, dynamic> j) => ReviewItem(
        author: (j["author"] ?? "").toString(),
        rating: _num(j["rating"]).toDouble(),
        text: (j["text"] ?? "").toString(),
      );

  const ReviewItem({required this.author, required this.rating, required this.text});
}

class ProviderProfile {
  final String id;
  final String name;
  final double rating;
  final int jobs;
  final int experience;
  final bool verified;
  final bool policeVerified;
  final int hourlyRate;
  final int reviewCount;
  final List<ReviewItem> reviews;
  final double distanceKm;
  final String profilePhoto;
  final String policeVerificationDoc;
  final String upiQrCode;
  final String upiId;
  final String phone;
  final String email;
  final String emergencyContact;
  final String qrCode;

  factory ProviderProfile.fromJson(Map<String, dynamic> j) => ProviderProfile(
        id: (j["id"] ?? "").toString(),
        name: (j["name"] ?? "").toString(),
        profilePhoto: (j["profilePhoto"] ?? "").toString(),
        policeVerificationDoc: (j["policeVerificationDoc"] ?? "").toString(),
        upiQrCode: (j["upiQrCode"] ?? "").toString(),
        upiId: (j["upiId"] ?? "").toString(),
        phone: (j["phone"] ?? "").toString(),
        email: (j["email"] ?? "").toString(),
        emergencyContact: (j["emergencyContact"] ?? "").toString(),
        qrCode: (j["qrCode"] ?? "").toString(),
        rating: _num(j["rating"]).toDouble(),
        jobs: _int(j["jobs"]),
        experience: _int(j["experience"]),
        verified: j["verified"] == true,
        policeVerified: j["policeVerified"] == true,
        hourlyRate: _int(j["hourlyRate"]),
        reviewCount: _int(j["reviewCount"]),
        reviews: (j["reviews"] as List? ?? [])
            .whereType<Map<String, dynamic>>()
            .map(ReviewItem.fromJson)
            .toList(),
        distanceKm: _num(j["distanceKm"]).toDouble(),
      );

  const ProviderProfile({
    required this.id,
    required this.name,
    this.rating = 0,
    this.jobs = 0,
    this.experience = 0,
    this.verified = false,
    this.policeVerified = false,
    this.hourlyRate = 0,
    this.reviewCount = 0,
    this.reviews = const [],
    this.distanceKm = 0,
    this.profilePhoto = "",
    this.policeVerificationDoc = "",
    this.upiQrCode = "",
    this.upiId = "",
    this.phone = "",
    this.email = "",
    this.emergencyContact = "",
    this.qrCode = "",
  });
}

class BookingItem {
  final String id;
  final String userId;
  final String phone;
  final String serviceId;
  final String serviceName;
  final String providerId;
  final String providerName;
  final List<String> providerServices;
  final AddressItem address;
  final String deliveryMode;
  final String mode;
  final String date;
  final String slot;
  final int amount;
  final double subtotal;
  final double discount;
  final double taxableAmount;
  final double cgst;
  final double sgst;
  final double totalGst;
  final double grandTotal;
  final String status;
  final int createdAt;
  final List<String> notifiedIds;
  /// Radius this request was offered in — 3 km first, 5 km after widening.
  final int dispatchRadiusKm;
  final int dispatchRingKm;
  final int dispatchNotifiedTotal;
  final int? offerExpiresAt;
  final int? dispatchDeadlineAt;
  final int? dispatchFailedAt;
  final String dispatchFailedMessage;
  final double? liveLat;
  final double? liveLng;
  final double? originLat;
  final double? originLng;
  final int? pingAt;
  final int? acceptedAt;
  final int? enrouteAt;
  final int? arrivedAt;
  final int? startedAt;
  final int? completedAt;
  final int? paidAt;
  final String? paymentMethod;
  final String paymentStatus;
  final int commission;
  final int etaMinutes;
  final ProviderProfile? providerProfile;
  final String? startOtp;
  final int? startOtpExpiresAt;
  final String? completeOtp;
  final int? completeOtpExpiresAt;
  final Map<String, dynamic>? additionalWorkProposal;
  final String? additionalWorkOtp;
  final List<Map<String, dynamic>> serviceItems;
  final int? paymentReportedAt;
  final int? paymentVerifiedAt;
  final String paymentReference;
  final String paymentReportedBy;
  final String notes;
  final String bookFor;
  final String contactName;
  final String contactPhone;
  final int tipAmount;
  final int rewardsUsed;
  final double subscriptionDiscount;
  final List<String> recurringDays;

  factory BookingItem.fromJson(Map<String, dynamic> j) => BookingItem(
        id: (j["id"] ?? "").toString(),
        userId: (j["userId"] ?? "").toString(),
        phone: (j["phone"] ?? "").toString(),
        serviceId: (j["serviceId"] ?? "").toString(),
        serviceName: (j["serviceName"] ?? "").toString(),
        providerId: (j["providerId"] ?? "").toString(),
        providerName: (j["providerName"] ?? "").toString(),
        deliveryMode: (j["deliveryMode"] ?? "onsite").toString(),
        providerServices: _strList(j["providerServices"]),
        address: AddressItem.fromJson(
            (j["address"] as Map<String, dynamic>?) ?? const {}),
        mode: (j["mode"] ?? "instant").toString(),
        date: (j["date"] ?? "").toString(),
        slot: (j["slot"] ?? "").toString(),
        amount: _int(j["amount"]),
        subtotal: _num(j["subtotal"]).toDouble(),
        discount: _num(j["discount"]).toDouble(),
        taxableAmount: _num(j["taxableAmount"]).toDouble(),
        cgst: _num(j["cgst"]).toDouble(),
        sgst: _num(j["sgst"]).toDouble(),
        totalGst: _num(j["totalGst"]).toDouble(),
        grandTotal: _num(j["grandTotal"]).toDouble(),
        status: (j["status"] ?? "dispatched").toString(),
        createdAt: _int(j["createdAt"]),
        notifiedIds: _strList(j["notifiedIds"]),
        dispatchRadiusKm: _int(j["dispatchRadiusKm"]),
        dispatchRingKm: _int(j["dispatchRingKm"]),
        dispatchNotifiedTotal: _int(j["dispatchNotifiedTotal"]),
        offerExpiresAt: _optInt(j["offerExpiresAt"]),
        dispatchDeadlineAt: _optInt(j["dispatchDeadlineAt"]),
        dispatchFailedAt: _optInt(j["dispatchFailedAt"]),
        dispatchFailedMessage: (j["dispatchFailedMessage"] ?? "").toString(),
        liveLat: (j["livePoint"] as Map<String, dynamic>?)?["lat"] == null
            ? null : _num((j["livePoint"] as Map<String, dynamic>)["lat"]).toDouble(),
        liveLng: (j["livePoint"] as Map<String, dynamic>?)?["lng"] == null
            ? null : _num((j["livePoint"] as Map<String, dynamic>)["lng"]).toDouble(),
        originLat: (j["originPoint"] as Map<String, dynamic>?)?["lat"] == null
            ? null : _num((j["originPoint"] as Map<String, dynamic>)["lat"]).toDouble(),
        originLng: (j["originPoint"] as Map<String, dynamic>?)?["lng"] == null
            ? null : _num((j["originPoint"] as Map<String, dynamic>)["lng"]).toDouble(),
        pingAt: _optInt(j["pingAt"]),
        acceptedAt: _optInt(j["acceptedAt"]),
        enrouteAt: _optInt(j["enrouteAt"]),
        arrivedAt: _optInt(j["arrivedAt"]),
        startedAt: _optInt(j["startedAt"]),
        completedAt: _optInt(j["completedAt"]),
        paidAt: _optInt(j["paidAt"]),
        paymentMethod: j["paymentMethod"]?.toString(),
        paymentStatus: (j["paymentStatus"] ?? "unpaid").toString(),
        commission: _int(j["commission"]),
        etaMinutes: _int(j["etaMinutes"]),
        providerProfile: j["providerProfile"] is Map<String, dynamic>
            ? ProviderProfile.fromJson(j["providerProfile"] as Map<String, dynamic>)
            : null,
        startOtp: j["startOtp"]?.toString(),
        startOtpExpiresAt: _optInt(j["startOtpExpiresAt"]),
        completeOtp: j["completeOtp"]?.toString(),
        completeOtpExpiresAt: _optInt(j["completeOtpExpiresAt"]),
        additionalWorkProposal: j["additionalWorkProposal"] is Map<String, dynamic> ? Map<String, dynamic>.from(j["additionalWorkProposal"] as Map<String, dynamic>) : null,
        additionalWorkOtp: j["additionalWorkOtp"]?.toString(),
        serviceItems: (j["serviceItems"] as List? ?? []).whereType<Map<String, dynamic>>().map((row) => Map<String, dynamic>.from(row)).toList(),
        paymentReportedAt: _optInt(j["paymentReportedAt"]),
        paymentVerifiedAt: _optInt(j["paymentVerifiedAt"]),
        paymentReference: (j["paymentReference"] ?? "").toString(),
        paymentReportedBy: (j["paymentReportedBy"] ?? "").toString(),
        notes: (j["notes"] ?? "").toString(),
        bookFor: (j["bookFor"] ?? "self").toString(),
        contactName: (j["contactName"] ?? "").toString(),
        contactPhone: (j["contactPhone"] ?? "").toString(),
        tipAmount: _int(j["tipAmount"]),
        rewardsUsed: _int(j["rewardsUsed"]),
        subscriptionDiscount: _num(j["subscriptionDiscount"]).toDouble(),
        recurringDays: _strList(j["recurringDays"]),
      );

  const BookingItem({
    required this.id,
    required this.userId,
    required this.phone,
    required this.serviceId,
    required this.serviceName,
    this.providerId = "",
    this.providerName = "",
    this.providerServices = const [],
    required this.address,
    this.deliveryMode = "onsite",
    this.mode = "instant",
    this.date = "",
    this.slot = "",
    this.amount = 0,
    this.subtotal = 0,
    this.discount = 0,
    this.taxableAmount = 0,
    this.cgst = 0,
    this.sgst = 0,
    this.totalGst = 0,
    this.grandTotal = 0,
    this.status = "dispatched",
    this.createdAt = 0,
    this.notifiedIds = const [],
    this.dispatchRadiusKm = 0,
    this.dispatchRingKm = 0,
    this.dispatchNotifiedTotal = 0,
    this.offerExpiresAt,
    this.dispatchDeadlineAt,
    this.dispatchFailedAt,
    this.dispatchFailedMessage = "",
    this.liveLat,
    this.liveLng,
    this.originLat,
    this.originLng,
    this.pingAt,
    this.acceptedAt,
    this.enrouteAt,
    this.arrivedAt,
    this.startedAt,
    this.completedAt,
    this.paidAt,
    this.paymentMethod,
    this.paymentStatus = "unpaid",
    this.commission = 0,
    this.etaMinutes = 0,
    this.providerProfile,
    this.startOtp,
    this.startOtpExpiresAt,
    this.completeOtp,
    this.completeOtpExpiresAt,
    this.additionalWorkProposal,
    this.additionalWorkOtp,
    this.serviceItems = const [],
    this.paymentReportedAt,
    this.paymentVerifiedAt,
    this.paymentReference = "",
    this.paymentReportedBy = "",
    this.notes = "",
    this.bookFor = "self",
    this.contactName = "",
    this.contactPhone = "",
    this.tipAmount = 0,
    this.rewardsUsed = 0,
    this.subscriptionDiscount = 0,
    this.recurringDays = const [],
  });

  bool get isLive =>
      (status == "dispatched" && dispatchFailedAt == null) ||
      status == "accepted" ||
      status == "scheduled" ||
      status == "enroute" ||
      status == "arrived" ||
      status == "in_progress" ||
      status == "pending_confirm";
}

class WalletTxn {
  final String kind;
  final int amount;
  final String note;
  final int balanceAfter;
  final int createdAt;

  factory WalletTxn.fromJson(Map<String, dynamic> j) => WalletTxn(
        kind: (j["kind"] ?? "").toString(),
        amount: _int(j["amount"]),
        note: (j["note"] ?? "").toString(),
        balanceAfter: _int(j["balanceAfter"]),
        createdAt: _int(j["createdAt"]),
      );

  const WalletTxn({
    required this.kind,
    required this.amount,
    required this.note,
    required this.balanceAfter,
    required this.createdAt,
  });
}

class WalletInfo {
  final String providerId;
  final int balance;

  factory WalletInfo.fromJson(Map<String, dynamic> j) => WalletInfo(
        providerId: (j["providerId"] ?? "").toString(),
        balance: _int(j["balance"]),
      );

  const WalletInfo({required this.providerId, required this.balance});
}

num _num(dynamic v) => v is num ? v : num.tryParse("$v") ?? 0;
int _int(dynamic v) => v is int ? v : (v is num ? v.round() : int.tryParse("$v") ?? 0);
int? _optInt(dynamic v) => v == null ? null : _int(v);
List<String> _strList(dynamic v) =>
    (v as List? ?? []).map((e) => "$e").toList();