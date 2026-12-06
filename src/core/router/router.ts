import { api } from "../api/api.ts";
import { getCurrentUser, getSessionUser, isSignedIn } from "../auth/session.ts";
import { openAuthPromptModal } from "../../shared/components/authPromptModal.ts";
import { showToast } from "../../shared/components/toast.ts";
import { routeDecision, safeReturnPath } from "./access.ts";
import { routes } from "./routes.ts";

let navigation = 0;

document.addEventListener("click", (e) => {
	const logoutButton =
		e.target instanceof Element
			? e.target.closest<HTMLButtonElement>("button[data-logout]")
			: null;
	if (logoutButton) {
		if (logoutButton.disabled) return;
		logoutButton.disabled = true;
		void api
			.logout()
			.then(({ cleared }) => {
				if (cleared) {
					window.history.replaceState({}, "", "/auth/signin");
					urlLocationHandler();
					showToast("Signed out.");
				}
			})
			.finally(() => {
				logoutButton.disabled = false;
			});
		return;
	}
	if (
		e.defaultPrevented ||
		e.button !== 0 ||
		e.metaKey ||
		e.ctrlKey ||
		e.shiftKey ||
		e.altKey
	) {
		return;
	}

	const eventTarget = e.target;
	if (!(eventTarget instanceof Element)) {
		return;
	}

	const anchor = eventTarget.closest<HTMLAnchorElement>("a[href]");
	if (!anchor) {
		return;
	}

	const href = anchor.getAttribute("href");
	if (
		!href?.startsWith("/") ||
		href.startsWith("//") ||
		anchor.hasAttribute("download") ||
		(anchor.target && anchor.target !== "_self") ||
		anchor.relList.contains("external")
	) {
		return;
	}

	const url = new URL(anchor.href, window.location.href);
	if (url.origin !== window.location.origin) {
		return;
	}

	e.preventDefault();
	const targetPath = url.pathname.replace(/\/+$/, "") || "/";
	if (!isSignedIn()) {
		if (targetPath === "/profile") {
			openAuthPromptModal("view profiles");
			return;
		}
		if (targetPath === "/saved" || targetPath === "/vault") {
			openAuthPromptModal("access your saved posts");
			return;
		}
		if (targetPath === "/create-post") {
			openAuthPromptModal("create a post");
			return;
		}
	}
	const fromPath = window.location.pathname.replace(/\/+$/, "") || "/";
	const from = fromPath + window.location.search;
	window.history.pushState({ from }, "", url.href);
	urlLocationHandler();
});

export const urlLocationHandler = () => {
	void renderRoute();
};

async function renderRoute() {
	const request = ++navigation;
	const path = window.location.pathname.replace(/\/+$/, "") || "/";
	const route = Object.hasOwn(routes, path) ? routes[path] : routes[404];
	if (route.access === "public") {
		if (
			!path.startsWith("/auth/") &&
			path !== "/reset-password" &&
			!getSessionUser() &&
			(localStorage.getItem("accessToken") ||
				localStorage.getItem("refreshToken"))
		) {
			await getCurrentUser().catch(() => null);
			if (request !== navigation) return;
		}
		await route.page();
		if (request !== navigation) return;
		animatePageContent();
		return;
	}

	showRouteMessage("Checking your session…");
	try {
		const user = await getCurrentUser();
		if (request !== navigation) return;
		const decision = routeDecision(route.access, user);
		if (decision === "signin") {
			const next = safeReturnPath(
				window.location.pathname + window.location.search,
			);
			window.history.replaceState(
				{},
				"",
				`/auth/signin?next=${encodeURIComponent(next)}`,
			);
			urlLocationHandler();
			return;
		}
		if (decision === "forbidden") {
			const message = showRouteMessage(
				"You don’t have access to this page.",
			);
			const back = document.createElement("a");
			back.href = "/";
			back.className = "text-fg-link underline";
			back.textContent = "Back to feed";
			message.append(back);
			return;
		}
		await route.page();
		if (request !== navigation) return;
		animatePageContent();
	} catch {
		if (request !== navigation) return;
		const message = showRouteMessage(
			"Your session could not be checked. Try again.",
		);
		const retry = document.createElement("button");
		retry.type = "button";
		retry.className =
			"w-fit rounded-xs border border-border px-3 py-2 text-fg1 hover:bg-bg3";
		retry.textContent = "Try again";
		retry.addEventListener("click", urlLocationHandler);
		message.append(retry);
	}
}

function animatePageContent() {
	const app = document.querySelector<HTMLDivElement>("#app");
	if (!app) return;
	const target =
		app.querySelector<HTMLElement>(
			".community-scroll > :not(.arca-topo-wrap):not([data-page-watermark])",
		) ??
		app.querySelector<HTMLElement>(
			".arca-auth-canvas > :not(.arca-topo-wrap):not([data-page-watermark])",
		) ??
		app.querySelector<HTMLElement>(".admin-page-content > *") ??
		app.querySelector<HTMLElement>("main");
	target?.classList.add("arca-page-enter");
}

function showRouteMessage(text: string): HTMLElement {
	const app = document.querySelector<HTMLDivElement>("#app")!;
	const main = document.createElement("main");
	main.className =
		"mx-auto flex w-full max-w-xl flex-col gap-4 px-6 py-16 text-fg1";
	const message = document.createElement("p");
	message.setAttribute("role", "status");
	message.textContent = text;
	main.append(message);
	app.replaceChildren(main);
	return main;
}

window.onpopstate = urlLocationHandler;
