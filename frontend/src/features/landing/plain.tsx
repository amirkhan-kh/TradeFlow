import { createElement, type ReactNode } from "react";

/** Resting stand-ins for the landing. The phone trace must not parse `motion`. */

const SKIP = new Set([
  "initial",
  "animate",
  "exit",
  "whileHover",
  "whileTap",
  "whileInView",
  "whileFocus",
  "transition",
  "variants",
  "viewport",
  "layout",
  "layoutId",
]);

function domProps(props: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (SKIP.has(key)) continue;
    if (key === "style" && value && typeof value === "object") {
      const style: Record<string, string | number> = {};
      for (const [name, part] of Object.entries(value as object)) {
        if (typeof part === "string" || typeof part === "number") style[name] = part;
      }
      out.style = style;
      continue;
    }
    out[key] = value;
  }
  return out;
}

type PlainProps = { children?: ReactNode; className?: string; [key: string]: unknown };

function tag(name: string) {
  return function Plain({ children, ...props }: PlainProps) {
    return createElement(name, domProps(props), children);
  };
}

export const m = new Proxy({} as Record<string, (props: PlainProps) => ReturnType<typeof createElement>>, {
  get(target, key: string) {
    return (target[key] ??= tag(key));
  },
});

export const EASE = [0.16, 1, 0.3, 1] as const;

export function Reveal({ children, className }: { children: ReactNode; className?: string; delay?: number; y?: number; as?: string }) {
  return <div className={className}>{children}</div>;
}

export function Stagger({
  children,
  className,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "ul" | "ol" | "dl";
}) {
  return createElement(as, { className }, children);
}

export function StaggerItem({
  children,
  className,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "li" | "article";
}) {
  return createElement(as, { className }, children);
}

export function SpotlightCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
  tilt?: boolean;
  glow?: string;
  style?: unknown;
}) {
  return <div className={`group relative ${className}`}>{children}</div>;
}

export function Magnetic({ children }: { children: ReactNode; strength?: number }) {
  return <div className="inline-block">{children}</div>;
}

export function CountUp({
  to,
  prefix = "",
  suffix = "",
  decimals = 0,
}: {
  to: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
}) {
  return (
    <span className="tabular-nums">
      {prefix}
      {to.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export function Marquee({ children }: { children: ReactNode; speed?: number }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

export function ScrollProgress() {
  return null;
}
