import { getAnnouncements } from "../../features/home/sidebar-data.ts";
import { postHref } from "../../features/post/components/communityPost.ts";

const STORAGE_KEY = "arca:notifications:v1";
const MAX_STORED = 20;

export type StoredNotification = {
	id: number;
	title: string;
	body?: string | null;
	sample?: boolean;
};

type NotificationStore = {
	readIds: number[];
	items: StoredNotification[];
};

let bound = false;
let syncInFlight: Promise<void> | null = null;

function readStore(): NotificationStore {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { readIds: [], items: [] };
		const parsed = JSON.parse(raw) as Partial<NotificationStore>;
		const readIds = Array.isArray(parsed.readIds)
			? parsed.readIds.filter((id): id is number => Number.isInteger(id))
			: [];
		const items = Array.isArray(parsed.items)
			? parsed.items.filter(
					(item): item is StoredNotification =>
						typeof item === "object" &&
						item !== null &&
						typeof item.id === "number" &&
						typeof item.title === "string",
				)
			: [];
		return { readIds, items };
	} catch {
		return { readIds: [], items: [] };
	}
}

function writeStore(store: NotificationStore) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
	} catch {
		// Ignore storage quota / privacy mode errors.
	}
}

function syncRenderedMenus() {
	const store = readStore();
	const readSet = new Set(store.readIds);
	const unreadCount = store.items.filter((item) => !readSet.has(item.id)).length;

	document
		.querySelectorAll<HTMLElement>("[data-notifications-menu]")
		.forEach((menu) => {
			const badge = menu.querySelector<HTMLElement>(
				"[data-notifications-badge]",
			);
			const markAll = menu.querySelector<HTMLButtonElement>(
				"[data-notifications-mark-all]",
			);
			const list = menu.querySelector<HTMLElement>(
				"[data-notifications-list]",
			);

			if (badge) {
				badge.hidden = unreadCount === 0;
				badge.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
			}
			if (markAll) {
				markAll.hidden = unreadCount === 0;
			}
			if (list) {
				renderList(list, store.items, readSet);
			}
		});
}

function renderList(
	list: HTMLElement,
	items: StoredNotification[],
	readSet: Set<number>,
) {
	if (!items.length) {
		const empty = document.createElement("p");
		empty.className = "px-3 py-5 text-center text-xs text-fg4";
		empty.textContent = "No announcements yet.";
		list.replaceChildren(empty);
		return;
	}

	list.replaceChildren(
		...items.map((item) => {
			const unread = !readSet.has(item.id);
			const link = document.createElement("a");
			link.href = postHref(item.id, Boolean(item.sample));
			link.dataset.notificationId = String(item.id);
			link.setAttribute("role", "menuitem");
			link.className = `flex items-start gap-2.5 rounded-xs px-2.5 py-2 text-left transition-colors hover:bg-bg4 ${
				unread ? "bg-white/[0.03]" : ""
			}`;

			const dot = document.createElement("span");
			dot.className = `mt-1.5 size-1.5 shrink-0 rounded-full ${
				unread ? "bg-fg-link" : "bg-transparent"
			}`;
			dot.setAttribute("aria-hidden", "true");

			const content = document.createElement("span");
			content.className = "min-w-0 flex-1";

			const title = document.createElement("span");
			title.className = `block text-xs leading-snug [overflow-wrap:anywhere] ${
				unread ? "font-semibold text-fg1" : "font-medium text-fg3"
			}`;
			title.textContent = item.title;
			content.append(title);

			if (item.body) {
				const body = document.createElement("span");
				body.className =
					"mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-fg5";
				body.textContent = item.body;
				content.append(body);
			}

			link.append(dot, content);
			return link;
		}),
	);
}

function markAsRead(id: number) {
	const store = readStore();
	if (!store.readIds.includes(id)) {
		store.readIds.push(id);
		writeStore(store);
		syncRenderedMenus();
	}
}

function markAllAsRead() {
	const store = readStore();
	const next = new Set(store.readIds);
	for (const item of store.items) next.add(item.id);
	store.readIds = Array.from(next);
	writeStore(store);
	syncRenderedMenus();
}

function closeAllMenus(returnFocus = false) {
	document
		.querySelectorAll<HTMLElement>("[data-notifications-menu]")
		.forEach((menu) => {
			const trigger = menu.querySelector<HTMLButtonElement>(
				"[data-notifications-trigger]",
			);
			const panel = menu.querySelector<HTMLElement>(
				"[data-notifications-panel]",
			);
			if (!panel || panel.hidden) return;
			panel.hidden = true;
			trigger?.setAttribute("aria-expanded", "false");
			if (returnFocus) trigger?.focus();
		});
}

function ensureNotificationListeners() {
	if (bound || typeof document === "undefined") return;
	bound = true;

	document.addEventListener("click", (event) => {
		const target = event.target instanceof Element ? event.target : null;
		if (!target) return;

		const trigger = target.closest<HTMLButtonElement>(
			"[data-notifications-trigger]",
		);
		if (trigger) {
			const menu = trigger.closest<HTMLElement>(
				"[data-notifications-menu]",
			);
			const panel = menu?.querySelector<HTMLElement>(
				"[data-notifications-panel]",
			);
			if (!panel) return;
			const willOpen = panel.hidden;
			closeAllMenus();
			panel.hidden = !willOpen;
			trigger.setAttribute("aria-expanded", String(willOpen));
			if (willOpen) syncRenderedMenus();
			return;
		}

		if (target.closest("[data-notifications-mark-all]")) {
			markAllAsRead();
			return;
		}

		const itemLink = target.closest<HTMLElement>("[data-notification-id]");
		if (itemLink) {
			const id = Number(itemLink.dataset.notificationId);
			if (Number.isInteger(id)) markAsRead(id);
			closeAllMenus();
			return;
		}

		if (!target.closest("[data-notifications-menu]")) {
			closeAllMenus();
		}
	});

	document.addEventListener("keydown", (event) => {
		if (event.key === "Escape") closeAllMenus(true);
	});
}

function refreshNotifications() {
	if (syncInFlight) return;
	syncInFlight = getAnnouncements()
		.then(({ items, sample }) => {
			if (sample) {
				const store = readStore();
				if (!store.items.length && items.length) {
					store.items = items.map((item) => ({
						id: item.id,
						title: item.title,
						body: item.body ?? null,
						sample: true,
					}));
					writeStore(store);
					syncRenderedMenus();
				}
				return;
			}

			const store = readStore();
			const existingById = new Map<number, StoredNotification>();
			for (const prev of store.items) {
				if (!prev.sample) existingById.set(prev.id, prev);
			}
			const merged: StoredNotification[] = items.map((item) => ({
				id: item.id,
				title: item.title,
				body: item.body ?? null,
			}));
			for (const prev of existingById.values()) {
				if (!merged.some((item) => item.id === prev.id)) {
					merged.push(prev);
				}
			}
			store.items = merged.slice(0, MAX_STORED);
			writeStore(store);
			syncRenderedMenus();
		})
		.catch(() => {
			// Keep previously cached localStorage notifications intact.
		})
		.finally(() => {
			syncInFlight = null;
		});
}

export function notificationsMenu(): string {
	ensureNotificationListeners();
	const store = readStore();
	const readSet = new Set(store.readIds);
	const unreadCount = store.items.filter((item) => !readSet.has(item.id)).length;
	queueMicrotask(() => {
		syncRenderedMenus();
		refreshNotifications();
	});

	return /* HTML */ `
		<div class="relative" data-notifications-menu>
			<button
				type="button"
				data-notifications-trigger
				aria-label="Announcements and notifications"
				aria-haspopup="menu"
				aria-expanded="false"
				class="relative grid size-9 place-items-center rounded-xs border border-border bg-bg2 text-fg2 transition-colors hover:bg-bg3 hover:text-fg1 sm:size-10 sm:border-transparent sm:bg-transparent sm:text-fg3"
			>
				<i data-lucide="bell" class="size-4" aria-hidden="true"></i>
				<span
					data-notifications-badge
					${unreadCount === 0 ? "hidden" : ""}
					class="absolute -top-1 -right-1 grid min-w-4 h-4 place-items-center rounded-full bg-fg-link px-1 text-[10px] font-semibold leading-none text-bg1"
					>${unreadCount > 9 ? "9+" : String(unreadCount)}</span
				>
			</button>
			<div
				data-notifications-panel
				role="menu"
				aria-label="Announcements"
				hidden
				class="arca-menu absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))]"
			>
				<div
					class="flex items-center justify-between gap-2 border-b border-border px-2.5 py-2"
				>
					<span class="text-xs font-semibold text-fg1"
						>Announcements</span
					>
					<button
						type="button"
						data-notifications-mark-all
						${unreadCount === 0 ? "hidden" : ""}
						class="text-[11px] font-medium text-fg-link transition-colors hover:underline"
					>
						Mark all read
					</button>
				</div>
				<div
					data-notifications-list
					class="flex max-h-80 flex-col gap-0.5 overflow-y-auto py-1"
				></div>
			</div>
		</div>
	`;
}
