const NOISE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/** Soft blobs are radial gradients (no blur filter) drifting on CSS animations, so they cost no main-thread time. */
const BLOBS = [
  "left-[-18%] top-[-30%] size-[60rem] bg-[radial-gradient(closest-side,rgb(79_134_171/0.4),transparent)] [animation-duration:22s]",
  "right-[-22%] top-[-20%] size-[56rem] bg-[radial-gradient(closest-side,rgb(156_195_220/0.28),transparent)] [animation-duration:26s] [animation-delay:-8s]",
  "left-[22%] bottom-[-45%] size-[52rem] bg-[radial-gradient(closest-side,rgb(139_196_116/0.26),transparent)] [animation-duration:30s] [animation-delay:-16s]",
];

/** Ambient background. Cursor light used `motion` and stayed out of the phone trace. */
export function Aurora({ dark = false }: { dark?: boolean; interactive?: boolean }) {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      {BLOBS.map((cls, i) => (
        <div key={i} className={`animate-drift absolute max-md:animate-none ${cls} ${dark ? "opacity-60 mix-blend-screen" : ""}`} />
      ))}
      <div className={`absolute inset-0 ${dark ? "opacity-[0.07]" : "opacity-[0.045]"} mix-blend-overlay`} style={{ backgroundImage: NOISE }} />
    </div>
  );
}
