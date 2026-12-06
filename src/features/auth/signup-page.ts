import { api } from "../../core/api/api.ts";
import { AUTH } from "../../core/api/endpoints.ts";
import type {
	RegisterRequest,
	RegisterResponse,
} from "../../core/api/types/auth.ts";
import { showToast } from "../../shared/components/toast.ts";
import { initIcons } from "../../shared/icons.ts";
import { pageWatermark } from "../../shared/components/pageWatermark.ts";
import { passwordToggle } from "./handler/passwordToggle.ts";

function navigate(path: string) {
	window.history.pushState({}, "", path);
	window.dispatchEvent(new PopStateEvent("popstate"));
}

export function SignUpPage() {
	document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
        <main class="arca-auth-canvas min-h-0 flex-1 overflow-y-auto flex items-center justify-center px-6 py-12 text-fg1">
            <div class="w-full max-w-[336px] flex flex-col gap-6">
                <h1 class="text-6xl font-bold tracking-tight leading-none text-fg1">sign up</h1>
                <form id="sign-up-form" class="flex flex-col gap-6">
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div class="flex flex-col gap-1.5">
                            <label for="firstName" class="text-sm text-fg1">First name</label>
                            <input type="text" id="firstName" name="firstName" autocomplete="given-name" required placeholder="First name" class="auth-input">
                        </div>
                        <div class="flex flex-col gap-1.5">
                            <label for="lastName" class="text-sm text-fg1">Last name</label>
                            <input type="text" id="lastName" name="lastName" autocomplete="family-name" required placeholder="Last name" class="auth-input">
                        </div>
                    </div>
                    <div class="flex flex-col gap-1.5">
                        <label for="email" class="text-sm text-fg1">USC Email</label>
                        <input type="email" id="email" name="email" autocomplete="email" required maxlength="254" placeholder="22102797@usc.edu.ph" class="auth-input">
                    </div>
                    <div class="flex flex-col gap-1.5">
                        <div class="relative flex items-center gap-1.5">
                            <label for="password" class="text-sm text-fg1">Password</label>
                            <button
                                type="button"
                                id="password-info-btn"
                                aria-label="Password requirements"
                                aria-expanded="false"
                                aria-controls="password-info-popover"
                                class="inline-flex size-5 items-center justify-center rounded-xs text-fg4 transition-colors hover:text-fg1 focus-visible:text-fg1"
                            >
                                <i data-lucide="info" class="size-3.5" aria-hidden="true"></i>
                            </button>
                            <div
                                id="password-info-popover"
                                role="tooltip"
                                aria-hidden="true"
                                class="pointer-events-none absolute bottom-full left-0 z-20 mb-2 w-64 origin-bottom-left translate-y-1.5 scale-[0.97] rounded-xs border border-white/12 bg-bg3 px-3 py-2.5 text-xs leading-relaxed text-fg2 opacity-0 shadow-xl shadow-black/70 blur-[3px] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
                            >
                                <p class="font-medium text-fg1">Password requirements</p>
                                <ul class="mt-1 list-disc space-y-0.5 pl-4 text-fg3">
                                    <li data-pw-rule="length" class="transition-colors">At least 8 characters</li>
                                    <li data-pw-rule="case" class="transition-colors">One uppercase &amp; lowercase letter</li>
                                    <li data-pw-rule="digit" class="transition-colors">At least one number</li>
                                </ul>
                            </div>
                        </div>
                        <div class="relative">
                            <input type="password" id="password" name="password" autocomplete="new-password" minlength="8" maxlength="72" required placeholder="Enter your password" class="auth-input w-full pr-12">
                            <button type="button" id="togglePassword" aria-label="Show password" aria-pressed="false" class="absolute right-1.5 top-1/2 -translate-y-1/2 grid size-9 place-items-center rounded-xs text-fg2 hover:text-fg1 transition-colors">
                                <i data-lucide="eye-closed" class="w-5 h-5" aria-hidden="true"></i>
                            </button>
                            <div class="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden rounded-b-xs" aria-hidden="true">
                                <div
                                    id="password-strength-bar"
                                    class="h-full w-0 bg-bad transition-[width,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
                                ></div>
                            </div>
                        </div>
                    </div>
                    <div class="flex flex-col gap-4 pt-2">
                        <button type="submit" class="h-12 w-full rounded-xs bg-fg1 px-4 text-sm font-medium text-bg1 transition-all hover:bg-fg2 hover:shadow-[0_0_24px_-6px_rgba(255,255,255,0.45)] disabled:opacity-60">Sign up</button>
                        <p class="w-full text-center text-xs text-fg3">Already have an account? <a href="/auth/signin" class="text-fg1 underline underline-offset-2 hover:text-fg2 transition-colors">Sign in</a></p>
                    </div>
                </form>
            </div>
            ${pageWatermark("arca")}
        </main>
    `;
	initIcons();
	passwordToggle();

	const form = document.querySelector<HTMLFormElement>("#sign-up-form")!;
	const firstNameInput =
		document.querySelector<HTMLInputElement>("#firstName")!;
	const lastNameInput =
		document.querySelector<HTMLInputElement>("#lastName")!;
	const emailInput = document.querySelector<HTMLInputElement>("#email")!;
	const passwordInput =
		document.querySelector<HTMLInputElement>("#password")!;
	const infoBtn =
		document.querySelector<HTMLButtonElement>("#password-info-btn");
	const infoPopover = document.querySelector<HTMLElement>(
		"#password-info-popover",
	);
	const strengthBar = document.querySelector<HTMLElement>(
		"#password-strength-bar",
	);
	const ruleLength = infoPopover?.querySelector<HTMLElement>(
		'[data-pw-rule="length"]',
	);
	const ruleCase = infoPopover?.querySelector<HTMLElement>(
		'[data-pw-rule="case"]',
	);
	const ruleDigit = infoPopover?.querySelector<HTMLElement>(
		'[data-pw-rule="digit"]',
	);

	const updatePasswordStrength = () => {
		const pw = passwordInput.value;
		const hasLength =
			pw.length >= 8 && new TextEncoder().encode(pw).length <= 72;
		const hasUpper = /[A-Z]/.test(pw);
		const hasLower = /[a-z]/.test(pw);
		const hasDigit = /\d/.test(pw);

		const syncRule = (el: HTMLElement | null | undefined, met: boolean) => {
			if (!el) return;
			el.classList.toggle("text-good", met);
			el.classList.toggle("text-fg3", !met);
		};
		syncRule(ruleLength, hasLength);
		syncRule(ruleCase, hasUpper && hasLower);
		syncRule(ruleDigit, hasDigit);

		if (!strengthBar) return;
		if (!pw.length) {
			strengthBar.style.width = "0%";
			strengthBar.className =
				"h-full w-0 bg-bad transition-[width,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";
			return;
		}
		const passed =
			Number(hasLength) +
			Number(hasUpper) +
			Number(hasLower) +
			Number(hasDigit);
		const width =
			passed <= 1
				? "25%"
				: passed === 2
					? "50%"
					: passed === 3
						? "75%"
						: "100%";
		const tone =
			passed <= 1
				? "bg-bad"
				: passed === 2
					? "bg-amber-400"
					: passed === 3
						? "bg-amber-300"
						: "bg-good";
		strengthBar.className = `h-full ${tone} transition-[width,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none`;
		strengthBar.style.width = width;
	};
	passwordInput.addEventListener("input", updatePasswordStrength);
	updatePasswordStrength();
	const submitButton = form.querySelector<HTMLButtonElement>(
		'button[type="submit"]',
	)!;

	if (infoBtn && infoPopover) {
		let pinned = false;
		const setOpen = (open: boolean) => {
			infoPopover.setAttribute("aria-hidden", String(!open));
			infoBtn.setAttribute("aria-expanded", String(open));
			infoPopover.classList.toggle("pointer-events-none", !open);
			infoPopover.classList.toggle("opacity-0", !open);
			infoPopover.classList.toggle("translate-y-1.5", !open);
			infoPopover.classList.toggle("scale-[0.97]", !open);
			infoPopover.classList.toggle("blur-[3px]", !open);
			infoPopover.classList.toggle("pointer-events-auto", open);
			infoPopover.classList.toggle("opacity-100", open);
			infoPopover.classList.toggle("translate-y-0", open);
			infoPopover.classList.toggle("scale-100", open);
			infoPopover.classList.toggle("blur-0", open);
		};
		infoBtn.addEventListener("mouseenter", () => setOpen(true));
		infoBtn.addEventListener("mouseleave", () => {
			if (!pinned) setOpen(false);
		});
		infoBtn.addEventListener("focus", () => setOpen(true));
		infoBtn.addEventListener("blur", () => {
			if (!pinned) setOpen(false);
		});
		infoBtn.addEventListener("click", (event) => {
			event.stopPropagation();
			pinned = !pinned;
			setOpen(pinned);
		});
		const onDocClick = (event: MouseEvent) => {
			if (!infoBtn.isConnected) {
				document.removeEventListener("click", onDocClick);
				return;
			}
			const target = event.target instanceof Node ? event.target : null;
			if (
				target &&
				!infoBtn.contains(target) &&
				!infoPopover.contains(target)
			) {
				pinned = false;
				setOpen(false);
			}
		};
		document.addEventListener("click", onDocClick);
	}

	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (submitButton.disabled) return;

		const email = emailInput.value.trim();
		if (!/^[^\s@]+@usc\.edu\.ph$/i.test(email)) {
			showToast(
				"Please use your USC email address (ending in @usc.edu.ph).",
				"error",
			);
			emailInput.focus();
			return;
		}

		const password = passwordInput.value;
		if (
			password.length < 8 ||
			!/[A-Z]/.test(password) ||
			!/[a-z]/.test(password) ||
			!/\d/.test(password) ||
			new TextEncoder().encode(password).length > 72
		) {
			showToast(
				"Use at least 8 characters with uppercase, lowercase, and a number. Keep it within 72 bytes.",
				"error",
			);
			passwordInput.focus();
			return;
		}

		submitButton.disabled = true;

		const registration: RegisterRequest = {
			first_name: firstNameInput.value.trim(),
			last_name: lastNameInput.value.trim(),
			email,
			password,
		};

		try {
			const result = await api.post<RegisterResponse>(
				AUTH.REGISTER,
				registration,
			);
			if (!form.isConnected) return;
			navigate("/auth/signin");
			showToast(
				result.message ||
					"Account created. Check your email for confirmation instructions.",
			);
		} catch (error) {
			if (form.isConnected)
				showToast(
					error instanceof Error
						? error.message
						: "Unable to sign up",
					"error",
				);
		} finally {
			submitButton.disabled = false;
		}
	});
}
