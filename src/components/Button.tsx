import { forwardRef, type ComponentPropsWithoutRef } from "react";

const variants = {
  primary: "border-transparent bg-accent text-ink hover:brightness-110",
  secondary: "border-line bg-surface text-white hover:border-accent/45 hover:bg-raised aria-pressed:border-accent/45 aria-pressed:bg-accent/15 aria-pressed:text-accent",
  ghost: "border-transparent text-muted hover:bg-raised hover:text-white aria-expanded:bg-accent/15 aria-expanded:text-accent",
};

const sizes = {
  regular: "min-h-(--control-size) px-3 text-sm",
  compact: "min-h-8 px-2.5 text-xs pointer-coarse:min-h-9 short-landscape:min-h-8",
  icon: "size-(--control-size) p-0 text-sm",
};

type ButtonProps = ComponentPropsWithoutRef<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "regular", className = "", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-semibold leading-tight motion-safe:transition disabled:pointer-events-none disabled:opacity-45 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
});

type IconButtonProps = Omit<ButtonProps, "size" | "aria-label"> & { label: string };

export function IconButton({ label, title = label, variant = "ghost", ...props }: IconButtonProps) {
  return <Button size="icon" variant={variant} aria-label={label} title={title} {...props} />;
}
