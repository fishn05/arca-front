import { pageWatermark } from "../../shared/components/pageWatermark.ts";
import { showToast } from "../../shared/components/toast.ts";

/** The backend verifies the email before redirecting here with a display-only result. */
export function EmailVerificationPage() {
	document.querySelector<HTMLDivElement>("#app")!.innerHTML = /* HTML */ `
		<main
			class="arca-auth-canvas min-h-0 flex-1 overflow-y-auto flex items-center justify-center px-6 py-12 text-fg1"
		>
			<div class="w-full max-w-[336px] flex flex-col gap-6">
				<h1
					class="text-5xl sm:text-6xl font-bold tracking-tight leading-none text-balance"
				>
					email confirmation
				</h1>
				<p class="text-sm leading-relaxed text-fg3">
					Sign in to continue to arca. You can find your confirmation
					link in the email sent when you registered.
				</p>
				<a
					href="/auth/signin"
					class="mt-2 grid h-12 w-full place-items-center rounded-xs bg-fg1 px-4 text-sm font-medium text-bg1 transition-colors hover:bg-fg2"
					>Sign in</a
				>
				<p class="text-center text-xs text-fg3">
					Need an account?
					<a
						href="/auth/signup"
						class="text-fg1 underline underline-offset-2 transition-colors hover:text-fg2"
						>Sign up</a
					>
				</p>
			</div>
			${pageWatermark("arca")}
		</main>
	`;

	const status = new URLSearchParams(window.location.search).get("status");
	switch (status) {
		case "success":
			showToast("Your email is confirmed. You can now sign in.");
			break;
		case "expired":
			showToast(
				"This confirmation link has expired. Use the latest link in your email.",
				"error",
			);
			break;
		case "error":
			showToast(
				"Your email could not be confirmed. The link may be invalid or already used. Try signing in, or open the latest confirmation email.",
				"error",
			);
			break;
		default:
			showToast(
				"This confirmation link is missing a result. Open the full link from your confirmation email.",
				"error",
			);
	}
}
