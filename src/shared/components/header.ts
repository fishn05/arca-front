import { getSessionUser, isAdmin } from "../../core/auth/session.ts";
import { ensureCommandPalette } from "./commandPalette.ts";
import { notificationsMenu } from "./notificationsMenu.ts";
import { profileMenu } from "./profileMenu.ts";

export function header() {
	ensureCommandPalette();
	const user = getSessionUser();
	const path = window.location.pathname.replace(/\/+$/, "") || "/";
	const admin = isAdmin(user);

	const mobileTab = (
		href: string,
		icon: string,
		label: string,
		active: boolean,
	) => /* HTML */ `
		<a
			href="${href}"
			${active ? 'aria-current="page"' : ""}
			class="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xs px-2 py-1.5 text-[11px] font-medium transition-colors ${active
				? "bg-white/[0.08] text-fg1"
				: "text-fg4 hover:text-fg2"}"
		>
			<i data-lucide="${icon}" class="size-4.5" aria-hidden="true"></i>
			<span>${label}</span>
		</a>
	`;

	return /* HTML */ `
		<header
			class="grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 border-b border-border bg-bg1 px-3 py-2.5 text-fg1 sm:min-h-16 sm:gap-x-6 sm:px-6"
		>
			<div class="flex items-center gap-2">
				<button
					type="button"
					data-mobile-nav-trigger
					hidden
					aria-label="Open navigation menu"
					aria-expanded="false"
					class="grid size-9 shrink-0 place-items-center rounded-xs border border-border bg-bg2 text-fg2 transition-colors hover:bg-bg3 hover:text-fg1 lg:hidden"
				>
					<i data-lucide="menu" class="size-4.5" aria-hidden="true"></i>
				</button>
				<a
					href="/"
					aria-label="arca home"
					class="inline-flex items-center text-2xl font-bold tracking-tight text-fg1 transition-colors hover:text-fg2"
				>
					<span class="inline-flex items-baseline sm:hidden"
						>a<span class="text-fg-link">.</span></span
					>
					<span class="hidden sm:inline">arca</span>
				</a>
			</div>
			<form
				action="/search"
				role="search"
				data-post-search
				class="flex h-9 w-full min-w-0 max-w-2xl items-center justify-self-center gap-2 rounded-xs border border-border bg-bg2/90 px-2.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] transition-colors focus-within:border-white/25 focus-within:bg-bg3 sm:h-10 sm:gap-2.5 sm:px-3"
			>
				<button
					type="submit"
					aria-label="Submit search"
					class="grid size-6 shrink-0 place-items-center rounded-xs text-fg4 transition-colors hover:text-fg1"
				>
					<i
						data-lucide="search"
						class="size-4"
						aria-hidden="true"
					></i>
				</button>
				<input
					data-search-input
					name="q"
					maxlength="200"
					class="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-fg1 placeholder:text-fg-placeholder focus-visible:outline-none"
					type="search"
					aria-label="Search posts"
					placeholder="Search posts"
				/>
				<kbd
					aria-hidden="true"
					class="hidden shrink-0 rounded-xs border border-border bg-bg3 px-1.5 py-0.5 font-mono text-[11px] text-fg5 sm:inline-flex"
					>/</kbd
				>
			</form>
			<div class="flex items-center gap-1 text-fg3 sm:gap-2">
				${notificationsMenu()}
				${admin
					? `<a
					href="/admin"
					aria-label="Open admin"
					class="grid size-9 place-items-center rounded-xs border border-border bg-bg2 text-fg2 transition-colors hover:bg-bg3 hover:text-fg1 sm:flex sm:h-auto sm:min-h-10 sm:w-auto sm:gap-2 sm:border-transparent sm:bg-transparent sm:px-2.5 sm:text-fg3"
				>
					<i data-lucide="shield" class="size-4" aria-hidden="true"></i>
					<span class="hidden text-sm font-medium lg:inline"
						>Admin</span
					>
				</a>`
					: ""}
				<a
					href="/create-post"
					aria-label="Create post"
					class="hidden min-h-10 items-center gap-2 rounded-xs px-2.5 text-fg3 transition-colors hover:bg-bg3 hover:text-fg1 sm:flex"
				>
					<i
						data-lucide="circle-plus"
						class="size-4"
						aria-hidden="true"
					></i>
					<span class="hidden text-sm font-medium sm:inline"
						>Create</span
					>
				</a>
				<a
					href="/saved"
					aria-label="Saved posts"
					class="hidden min-h-10 items-center gap-2 rounded-xs px-2.5 text-fg3 transition-colors hover:bg-bg3 hover:text-fg1 sm:flex"
				>
					<i
						data-lucide="bookmark"
						class="size-4"
						aria-hidden="true"
					></i>
					<span class="hidden text-sm font-medium lg:inline"
						>Saved</span
					>
				</a>
				<div class="hidden sm:block">${profileMenu()}</div>
			</div>
		</header>
		<nav
			aria-label="Mobile navigation"
			class="fixed inset-x-4 z-40 grid auto-cols-fr grid-flow-col gap-1 rounded-xs border border-white/12 bg-bg2/92 p-1 shadow-[0_14px_34px_-8px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md sm:hidden"
			style="bottom: max(0.75rem, env(safe-area-inset-bottom));"
		>
			${mobileTab("/", "layout-grid", "Feed", path === "/" || path === "/search")}
			${mobileTab("/create-post", "circle-plus", "Create", path === "/create-post")}
			${mobileTab("/saved", "bookmark", "Saved", path === "/saved" || path === "/vault")}
			${mobileTab("/profile", "circle-user-round", "Profile", path === "/profile")}
		</nav>
	`;
}
