"use client";

import { clsx } from "clsx";
import {
	type ForwardedRef,
	forwardRef,
	type HTMLAttributes,
	type NamedExoticComponent,
	type RefAttributes,
} from "react";
import { ButtonControl, type ButtonControlProps } from "./button-control.js";

interface BadgeStyleProps {
	tone?: "neutral" | "accent" | "info" | "success" | "warning" | "error";
	/** Ghost badges are transparent; clickable badges gain a fill on hover. */
	variant?: "soft" | "ghost";
	size?: "sm" | "xs" | "xxs";
}

/** Default span props; remains extendable for existing consumer wrappers. */
export interface BadgeProps
	extends BadgeStyleProps,
		HTMLAttributes<HTMLSpanElement> {
	interactive?: false;
}

export interface InteractiveBadgeProps
	extends BadgeStyleProps,
		Omit<ButtonControlProps, "asChild"> {
	asChild?: never;
	/** Explicitly render a native button instead of the default span. */
	interactive: true;
}

const colorClasses = {
	neutral: "text-rimeforge-ui-muted-foreground",
	accent: "text-rimeforge-ui-accent-foreground",
	info: "text-rimeforge-ui-info-text",
	success: "text-rimeforge-ui-success-text",
	warning: "text-rimeforge-ui-warning-text",
	error: "text-rimeforge-ui-error-text",
};

const surfaceClasses = {
	neutral: "border-(--neutral-a4) bg-(--neutral-a2)",
	accent: "border-(--accent-a4) bg-rimeforge-ui-accent",
	info: "border-rimeforge-ui-info-border bg-rimeforge-ui-info-surface",
	success: "border-rimeforge-ui-success-border bg-rimeforge-ui-success-surface",
	warning: "border-rimeforge-ui-warning-border bg-rimeforge-ui-warning-surface",
	error: "border-rimeforge-ui-error-border bg-rimeforge-ui-error-surface",
};

const sizeClasses = {
	sm: "px-1.5 py-0.5 text-rimeforge-ui-sm gap-1.5",
	xs: "px-[0.3rem] py-[0.15rem] text-rimeforge-ui-xs gap-1.5",
	xxs: "px-[0.3rem] py-[0.15rem] text-rimeforge-ui-xxs gap-[0.3rem]",
};

// Match the soft surfaces used by secondary Buttons; Tailwind guards hover
// utilities behind the hover-capable media query.
const hoverClasses = {
	neutral: "hover:bg-(--neutral-3)",
	accent: "hover:bg-(--accent-4)",
	info: "hover:bg-[color-mix(in_srgb,var(--info-surface),var(--info-text)_6%)]",
	success:
		"hover:bg-[color-mix(in_srgb,var(--success-surface),var(--success-text)_6%)]",
	warning:
		"hover:bg-[color-mix(in_srgb,var(--warning-surface),var(--warning-text)_6%)]",
	error:
		"hover:bg-[color-mix(in_srgb,var(--error-surface),var(--error-text)_6%)]",
};

export const Badge = forwardRef<
	HTMLSpanElement | HTMLButtonElement,
	BadgeProps | InteractiveBadgeProps
>(
	(
		{ className, tone = "neutral", variant = "soft", size = "xs", ...props },
		ref,
	) => {
		const classes = clsx(
			"inline-flex shrink-0 items-center rounded-rimeforge-ui-sm border font-rimeforge-ui-medium [&>svg]:size-[1em] [&>svg]:shrink-0",
			colorClasses[tone],
			variant === "ghost"
				? "border-transparent bg-transparent"
				: surfaceClasses[tone],
			sizeClasses[size],
			className,
		);

		if (props.interactive) {
			const { interactive, ...buttonProps } = props;
			return (
				<ButtonControl
					{...buttonProps}
					asChild={false}
					className={clsx(
						"rimeforge-ui-button",
						classes,
						variant === "soft"
							? hoverClasses[tone]
							: tone === "neutral"
								? "hover:bg-(--surface-hover) hover:text-rimeforge-ui-foreground"
								: "hover:bg-[color-mix(in_srgb,currentColor_6%,transparent)]",
					)}
					data-slot="badge"
					ref={ref as ForwardedRef<HTMLButtonElement>}
				/>
			);
		}

		const { interactive, ...spanProps } = props;
		return (
			<span
				{...spanProps}
				className={classes}
				data-slot="badge"
				ref={ref as ForwardedRef<HTMLSpanElement>}
			/>
		);
	},
) as NamedExoticComponent<
	| (BadgeProps & RefAttributes<HTMLSpanElement>)
	| (InteractiveBadgeProps & RefAttributes<HTMLButtonElement>)
>;
Badge.displayName = "Badge";
