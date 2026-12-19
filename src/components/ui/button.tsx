import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-semibold focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-[18px]",
  {
    variants: {
      variant: {
        default: "bg-[#116348] text-white hover:bg-[#094f38]",
        outline:
          "border border-[#d6e0da] bg-white text-[#16573f] hover:bg-[#f3f8f4]",
        ghost: "text-[#146349] hover:bg-[#edf6ef]",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-10 px-3",
        icon: "h-11 w-11",
        lg: "h-[50px] px-6 text-[15px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={twMerge(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
