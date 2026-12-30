import type { ComponentPropsWithoutRef } from "react";

type ToggleFieldProps = Omit<ComponentPropsWithoutRef<"input">, "type"> & {
  label: string;
  description?: string;
};

export function ToggleField({ label, description, ...props }: ToggleFieldProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-line bg-surface px-3 py-2.5 has-disabled:cursor-default">
      <span className="text-sm font-semibold">
        {label}
        {description ? <small className="mt-0.5 block text-xs font-normal text-muted">{description}</small> : null}
      </span>
      <input type="checkbox" className="size-5 shrink-0 cursor-inherit accent-accent" {...props} />
    </label>
  );
}
