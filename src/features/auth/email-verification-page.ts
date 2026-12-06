import { ApiError, api } from "../../core/api/api.ts";
import { AUTH } from "../../core/api/endpoints.ts";
import { pageWatermark } from "../../shared/components/pageWatermark.ts";
import { showToast } from "../../shared/components/toast.ts";

export function EmailVerificationPage() {
	const token = new URLSearchParams(location.hash.slice(1)).get("token");
	const hasValidToken = Boolean(token && /^[A-Za-z0-9_-]{43}$/.test(token));
	const status = new URLSearchParams(window.location.search).get("status");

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
				<p
					data-verify-message
					role="status"
					class="text-sm leading-relaxed text-fg3"
				>
					${hasValidToken
						? "Confirming your email address…"
						: "Sign in to continue to arca. You can find your confirmation link in the email sent when you registered."}
				</p>
				<form
					id="resend-verification-form"
					class="flex flex-col gap-3"
					${hasValidToken || status === "success" ? "hidden" : ""}
				>
					<label
						class="flex flex-col gap-1.5 text-sm text-fg1"
						for="resend-email"
					>
						Resend confirmation email
						<input
							class="auth-input font-normal"
							id="resend-email"
							name="email"
							type="email"
							autocomplete="email"
							maxlength="254"
							placeholder="22102797@usc.edu.ph"
							required
						/>
					</label>
					<p
						data-resend-feedback
						role="status"
						class="text-xs text-fg3 empty:hidden"
					></p>
					<button
						type="submit"
						class="h-11 w-full rounded-xs border border-border bg-bg2 px-4 text-sm font-medium text-fg1 transition-colors hover:bg-bg3 disabled:opacity-60"
					>
						Send confirmation link
					</button>
				</form>
				<a
					href="/auth/signin"
					class="mt-1 grid h-12 w-full place-items-center rounded-xs bg-fg1 px-4 text-sm font-medium text-bg1 transition-colors hover:bg-fg2"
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

	const messageEl = document.querySelector<HTMLElement>(
		"[data-verify-message]",
	)!;
	const resendForm = document.querySelector<HTMLFormElement>(
		"#resend-verification-form",
	)!;
	const resendFeedback = document.querySelector<HTMLElement>(
		"[data-resend-feedback]",
	)!;
	const resendButton = resendForm.querySelector<HTMLButtonElement>(
		'button[type="submit"]',
	)!;

	resendForm.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (resendButton.disabled) return;
		resendFeedback.textContent = "";
		resendFeedback.className = "text-xs text-fg3 empty:hidden";
		resendButton.disabled = true;
		try {
			const email = String(new FormData(resendForm).get("email") ?? "").trim();
			const response = await api.post<{ message?: string }>(
				AUTH.RESEND_VERIFICATION,
				{ email },
			);
			resendFeedback.textContent =
				response?.message ||
				"If the account requires verification, a new confirmation link will be sent.";
		} catch (cause) {
			resendFeedback.className = "text-xs text-bad empty:hidden";
			resendFeedback.textContent =
				cause instanceof ApiError || cause instanceof Error
					? cause.message
					: "Could not send confirmation link. Try again.";
		} finally {
			resendButton.disabled = false;
		}
	});

	if (hasValidToken && token) {
		void (async () => {
			try {
				const response = await api.post<{ message?: string }>(
					AUTH.VERIFY_EMAIL,
					{ token },
				);
				if (!messageEl.isConnected) return;
				history.replaceState(history.state, "", location.pathname);
				const okMsg =
					response?.message ||
					"Your email is confirmed. You can now sign in.";
				messageEl.className = "text-sm leading-relaxed text-good";
				messageEl.textContent = okMsg;
				showToast(okMsg);
			} catch (cause) {
				if (!messageEl.isConnected) return;
				const errMsg =
					cause instanceof ApiError || cause instanceof Error
						? cause.message
						: "Your email could not be confirmed. Request a new confirmation link below.";
				messageEl.className = "text-sm leading-relaxed text-bad";
				messageEl.textContent = errMsg;
				resendForm.hidden = false;
				showToast(errMsg, "error");
			}
		})();
		return;
	}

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
			if (!location.hash) {
				showToast(
					"This confirmation link is missing a token. Open the full link from your confirmation email or request a new one.",
					"error",
				);
			} else {
				messageEl.className = "text-sm leading-relaxed text-bad";
				messageEl.textContent =
					"This confirmation link is incomplete. Request a new confirmation link below.";
				showToast(
					"This confirmation link is incomplete. Request a new one below.",
					"error",
				);
			}
	}
}
