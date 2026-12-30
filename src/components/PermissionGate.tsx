"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useApp } from "./AppProvider";

const PERM_KEY = "kaamdaar.permissions-asked";
const LOC_KEY = "kaamdaar.location";

/**
 * One-time gate shown before any workspace opens. It asks for the permissions
 * the app needs (location, notifications, microphone for voice booking) and
 * only hides once the visitor has answered. Location detection is delegated to
 * AppProvider so there is no duplicate geolocation logic and no page reload.
 */
export default function PermissionGate() {
  const { detectLocation } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let asked = false;
    try {
      asked = window.localStorage.getItem(PERM_KEY) === "1";
    } catch {
      /* ignore storage restrictions */
    }
    if (!asked) setOpen(true);
  }, []);

  async function allow() {
    if (busy) return;
    setBusy(true);
    try {
      // Location permission + detection (handled by AppProvider; no duplicate).
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        // Trigger the browser permission prompt first; AppProvider does the rest.
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            () => resolve(),
            () => resolve(),
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 },
          );
        });
      }
      if (typeof window !== "undefined" && "Notification" in window) {
        try {
          await Notification.requestPermission();
        } catch {
          /* ignore */
        }
      }
      if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((track) => track.stop());
        } catch {
          /* ignore */
        }
      }
      // Delegate location detection + persistence to AppProvider. Only detect
      // when no point is saved yet, so a manual choice is never clobbered.
      let hasSavedLocation = false;
      try {
        hasSavedLocation = !!window.localStorage.getItem(LOC_KEY);
      } catch {
        /* ignore */
      }
      if (!hasSavedLocation) {
        try {
          await detectLocation();
        } catch {
          /* LocationNotice can retry later */
        }
      }
      try {
        window.localStorage.setItem(PERM_KEY, "1");
      } catch {
        /* ignore */
      }
      setOpen(false);
      // No full-page reload: AppProvider state already updated via context.
    } finally {
      setBusy(false);
    }
  }

  function skip() {
    try {
      window.localStorage.setItem(PERM_KEY, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-white px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="permission-gate-title"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#C9D9EC] bg-white p-7 text-center shadow-2xl">
        <h2 id="permission-gate-title" className="text-2xl font-bold text-[#0F2244]">
          Allow permissions to continue
        </h2>
        <p className="mt-2 text-sm leading-6 text-[#334155]">
          We need location, notifications and microphone access to show nearby
          services, send booking updates and support voice booking.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => void allow()}
            disabled={busy}
            className="btn-primary w-full disabled:cursor-wait disabled:opacity-70"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? "Allowing…" : "Allow permissions"}
          </button>
          <button
            type="button"
            onClick={skip}
            className="btn-ghost w-full"
          >
            Continue without
          </button>
        </div>
      </div>
    </div>
  );
}
