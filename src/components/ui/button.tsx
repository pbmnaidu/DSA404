import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
 "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-[color,background-color,border-color,box-shadow,transform] duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 min-w-0 flex-shrink-0 hover:-translate-y-0.5 active:scale-[0.98]",
 {
 variants: {
 variant: {
 default: "bg-[var(--sun)] text-[var(--ink)] shadow-[0_12px_28px_rgba(255,210,63,0.3)] hover:bg-[#FFE071]",
 destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 active:scale-[0.98]",
 outline:
 "border border-[var(--glass-l-b)] bg-[var(--glass-l)] text-foreground shadow-[var(--glass-shadow-light)] backdrop-blur-xl hover:bg-white hover:text-accent-foreground",
 secondary: "border border-[var(--glass-b)] bg-[var(--glass)] text-secondary-foreground shadow-[var(--glass-shadow-dark)] backdrop-blur-xl hover:bg-white/25",
 ghost: "hover:bg-accent hover:text-accent-foreground",
 link: "text-primary underline-offset-4 hover:underline",
 },
 size: {
 default: "h-[54px] px-5 py-2 min-h-[44px]",
 sm: "h-11 px-4 text-xs min-h-[44px]",
 lg: "h-[54px] px-8 min-h-[44px]",
 icon: "h-11 w-11 min-h-[44px] min-w-[44px]",
 },
 },
 defaultVariants: {
 variant: "default",
 size: "default",
 },
 },
);

export interface ButtonProps
 extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
 asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
 ({ className, variant, size, asChild = false, ...props }, ref) => {
 const Comp = asChild ? Slot : "button";
 return (
 <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
 );
 },
);
Button.displayName = "Button";

export { Button, buttonVariants };
