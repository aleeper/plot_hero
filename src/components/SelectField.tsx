import type { ComponentPropsWithoutRef } from "react";

type SelectFieldProps = ComponentPropsWithoutRef<"select"> & { label: string };

export function SelectField({ label, ...props }: SelectFieldProps) {
  return (
    <label className="select-field">
      <span>{label}</span>
      <span className="select-field__control">
        <select {...props} />
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
          <path d="M4 7l5 5 5-5" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </label>
  );
}
