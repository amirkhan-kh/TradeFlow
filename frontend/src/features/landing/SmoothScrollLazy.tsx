"use client";

import dynamic from "next/dynamic";

/** Client-only wrapper — Next 16 forbids `ssr: false` in Server Components. */
const SmoothScroll = dynamic(
  () => import("@/features/landing/SmoothScroll").then((m) => m.SmoothScroll),
  { ssr: false },
);

export function SmoothScrollLazy() {
  return <SmoothScroll />;
}
