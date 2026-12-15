import { Button as Primitive } from "@ui-sdk/react/button";
import type { ComponentProps, ReactNode } from "react";
import { classes } from "@/shared/lib/classes.ts";
import styles from "./Button.module.css";

type Props = Omit<ComponentProps<typeof Primitive>, "className" | "children"> & {
  children: ReactNode;
  variant?: "solid" | "outline" | "ghost";
  size?: "m" | "l";
  // Fills the width of its container, for the single action of a narrow panel.
  block?: boolean;
  className?: string;
};

// ui-sdk's Button stays pending while the Promise its `onClick` returned is running,
// so a slow action cannot be started twice. The spinner shows during that time.
export function Button({
  variant = "solid",
  size = "m",
  block = false,
  className,
  children,
  ...props
}: Props) {
  return (
    <Primitive
      {...props}
      data-variant={variant}
      data-size={size}
      data-block={block ? "" : undefined}
      className={classes(styles.button, className)}
    >
      <span className={styles.spinner} aria-hidden="true" />
      {children}
    </Primitive>
  );
}
