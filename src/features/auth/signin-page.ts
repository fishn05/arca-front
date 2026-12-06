import { showToast } from "../../shared/components/toast.ts";
import { api, storeAuthTokens } from "../../core/api/api.ts";
import { AUTH } from "../../core/api/endpoints.ts";
import { safeReturnPath } from "../../core/router/access.ts";
import type { AuthResponse, LoginRequest } from "../../core/api/types/auth.ts";
import { initIcons } from "../../shared/icons.ts";
import { pageWatermark } from "../../shared/components/pageWatermark.ts";
import { passwordToggle } from "./handler/passwordToggle.ts";

function navigate(path: string) {
	window.history.pushState({}, "", path);
	window.dispatchEvent(new PopStateEvent("popstate"));
}

export function SignInPage() {
	document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
        <main class="arca-auth-canvas min-h-0 flex-1 overflow-y-auto flex items-center justify-center px-6 py-12 text-fg1">
            <div class="w-full max-w-[336px] flex flex-col gap-6">
                <h1 class="text-6xl font-bold tracking-tight leading-none text-fg1">sign in</h1>
                <form id="sign-in-form" class="flex flex-col gap-6">
                    <div class="flex flex-col gap-1.5">
                        <label for="email" class="text-sm text-fg1">Email</label>
                        <input type="email" id="email" name="email" autocomplete="email" required maxlength="254" placeholder="Enter your email" class="auth-input">
                    </div>
                    <div class="flex flex-col gap-1.5">
                        <label for="password" class="text-sm text-fg1">Password</label>
                        <div class="relative">
                            <input type="password" id="password" name="password" autocomplete="current-password" required placeholder="Enter your password" class="auth-input w-full pr-12">
                            <button type="button" id="togglePassword" aria-label="Show password" aria-pressed="false" class="absolute right-1.5 top-1/2 -translate-y-1/2 grid size-9 place-items-center rounded-xs text-fg2 hover:text-fg1 transition-colors">
                                <i data-lucide="eye-closed" class="w-5 h-5" aria-hidden="true"></i>
                            </button>
                        </div>
                        <a href="/auth/forgot-password" class="self-end pt-0.5 text-xs text-fg3 hover:text-fg1 transition-colors">Forgot password?</a>
                    </div>
                    <div class="flex flex-col gap-4 pt-2">
                        <button type="submit" class="h-12 w-full rounded-xs bg-fg1 px-4 text-sm font-medium text-bg1 transition-all hover:bg-fg2 hover:shadow-[0_0_24px_-6px_rgba(255,255,255,0.45)] disabled:opacity-60">Sign in</button>
                        <p class="w-full text-center text-xs text-fg3">Don't have an account? <a href="/auth/signup" class="text-fg1 underline underline-offset-2 hover:text-fg2 transition-colors">Sign up</a></p>
                    </div>
                </form>
            </div>
            ${pageWatermark("arca")}
        </main>
    `;
	initIcons();
	passwordToggle();

	const form = document.querySelector<HTMLFormElement>("#sign-in-form")!;
	const emailInput = document.querySelector<HTMLInputElement>("#email")!;
	const passwordInput =
		document.querySelector<HTMLInputElement>("#password")!;
	const submitButton = form.querySelector<HTMLButtonElement>(
		'button[type="submit"]',
	)!;

	const next = safeReturnPath(
		new URLSearchParams(window.location.search).get("next"),
	);
	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (submitButton.disabled) return;

		submitButton.disabled = true;

		const credentials: LoginRequest = {
			email: emailInput.value.trim(),
			password: passwordInput.value,
		};

		try {
			const auth = await api.post<AuthResponse>(AUTH.LOGIN, credentials);
			storeAuthTokens(auth);
			if (!form.isConnected) return;
			navigate(next);
			showToast("Signed in.");
		} catch (error) {
			if (form.isConnected)
				showToast(
					error instanceof Error
						? error.message
						: "Unable to sign in",
					"error",
				);
		} finally {
			submitButton.disabled = false;
		}
	});
}
