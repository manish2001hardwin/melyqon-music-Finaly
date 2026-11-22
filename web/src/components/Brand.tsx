import { cn } from "../lib/format";

/** MELYQON's five-bar waveform mark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <g fill="currentColor">
        <rect x="5" y="17" width="5" height="14" rx="2.5" />
        <rect x="14" y="11" width="5" height="26" rx="2.5" />
        <rect x="23" y="5" width="5" height="38" rx="2.5" />
        <rect x="32" y="11" width="5" height="26" rx="2.5" />
        <rect x="41" y="17" width="5" height="14" rx="2.5" />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <LogoMark className="size-7 text-accent-text" />
      <span className="text-[15px] font-bold tracking-[0.12em]">MELYQON</span>
    </span>
  );
}

/** The mark in motion: marks the track that is playing. */
export function Equalizer({ live, className }: { live: boolean; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex h-3.5 items-end gap-[2px]", live && "eq-live", className)}>
      <span className="eq-bar h-full w-[3px] rounded-full bg-accent-text" />
      <span className="eq-bar h-full w-[3px] rounded-full bg-accent-text" />
      <span className="eq-bar h-full w-[3px] rounded-full bg-accent-text" />
    </span>
  );
}
