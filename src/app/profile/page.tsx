"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, Suspense } from "react";

function RedirectInner() {
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    const q = params.toString();
    router.replace(q ? `/dashboard?${q}` : "/dashboard");
  }, [params, router]);
  return null;
}

export default function ProfileRedirect() {
  return (
    <Suspense fallback={null}>
      <RedirectInner />
    </Suspense>
  );
}
