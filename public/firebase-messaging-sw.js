// Firebase Cloud Messaging service worker for web push.
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js");

const firebaseConfig = {
  apiKey: "AIzaSyC3-_Id8qdFQAckCsNu8vLxnvD3gHns-Ps",
  authDomain: "active-valve-162810.firebaseapp.com",
  projectId: "active-valve-162810",
  storageBucket: "active-valve-162810.firebasestorage.app",
  messagingSenderId: "333681367695",
  appId: "1:333681367695:android:4d40c87d4ec712fc41eefa",
};

try {
  if (firebaseConfig.apiKey && firebaseConfig.projectId) {
    firebase.initializeApp(firebaseConfig);
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const title = payload?.notification?.title || "Kaamdaar";
      const options = { body: payload?.notification?.body || "", icon: "/kaamdaar-icon.png" };
      self.registration.showNotification(title, options);
    });
  }
} catch (e) {
  console.error("[fcm-sw] init failed", e);
}