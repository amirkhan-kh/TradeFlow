import type { ReactNode } from "react";

/** Resting box. Scroll-zoom lived in `motion` and kept the phone trace busy. */
export function ZoomIn({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
  from?: number;
  y?: number;
  end?: string;
  tilt?: number;
}) {
  return <div className={className}>{children}</div>;
}

export function Drift({ children, className = "" }: { children: ReactNode; className?: string; distance?: number }) {
  return <div className={className}>{children}</div>;
}
