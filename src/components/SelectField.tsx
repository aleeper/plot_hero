import type { ComponentPropsWithoutRef } from "react";
import { Icon } from "./Icon";

type SelectFieldProps = ComponentPropsWithoutRef<"select"> & { label: string; compact?: boolean };

export function SelectField({ label, compact, className = "", ...props }: SelectFieldProps) {
  return (
    <label className={compact ? "block" : "grid gap-1.5"}>
      <span className={compact ? "sr-only" : "text-sm font-semibold"}>{label}</span>
      <span className="relative block">
        <select
          className={`select-control field peer w-full cursor-pointer bg-surface pr-9 font-semibold motion-safe:transition-colors enabled:hover:border-accent/45 enabled:hover:bg-raised open:border-accent/50 open:bg-raised forced-colors:appearance-auto forced-colors:pr-2.5 ${compact ? "min-h-8 py-1 text-xs pointer-coarse:min-h-9" : "min-h-(--control-size) text-sm"} ${className}`}
          {...props}
        />
        <span className="pointer-events-none absolute inset-y-1.5 right-0 grid w-8 place-items-center border-l border-line text-accent peer-disabled:opacity-45 peer-open:[&>svg]:rotate-180 forced-colors:hidden">
          <Icon name="chevron" className="size-3.5" />
        </span>
      </span>
    </label>
  );
}
