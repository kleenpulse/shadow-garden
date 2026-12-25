import type { ComponentProps } from "react";

const ARABIC = /\p{Script=Arabic}/u;

export default function DirectionalText({
	children,
	...rest
}: Omit<ComponentProps<"p">, "children" | "dir"> & { children: string }) {
	return (
		<p dir={ARABIC.test(children) ? "rtl" : "ltr"} {...rest}>
			{children}
		</p>
	);
}
