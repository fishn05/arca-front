import { api } from "../../core/api/api.ts";
import { FILE, POST, SUBJECT } from "../../core/api/endpoints.ts";
import { getSessionUser, isAdmin } from "../../core/auth/session.ts";
import { initIcons } from "../../shared/icons.ts";
import { compressImagesForUpload } from "../../shared/utils/compressImage.ts";
import { header } from "../../shared/components/header.ts";
import { extractYoutubeId } from "../../shared/components/link.ts";
import { pageWatermark } from "../../shared/components/pageWatermark.ts";
import {
	createImageCarousel,
	createLinkCard,
	createYoutubeEmbedCard,
	formatFileSize,
	parseHttpUrl,
} from "../../shared/components/postMedia.ts";
import { showToast } from "../../shared/components/toast.ts";
import { bindYoutubeLinks } from "../../shared/handlers/youtubeHandler.ts";
import { getCourseDotClass } from "../../shared/utils/courseColors.ts";
import { createPostCard } from "../post/components/communityPost.ts";
import {
	MAX_ATTACHMENTS,
	MAX_LINKS,
	isYoutubeLink,
	validateImageRule,
	validateLinkAddition,
} from "../post/post-contract.ts";
import {
	getEditorHtmlContent,
	getEditorTextContent,
	initTextEditor,
	setEditorHtmlContent,
	textEditor,
} from "./components/textEditor.ts";
import { type PostLinkDraft, createLinks } from "./components/createLinks.ts";
import { createAttachments } from "./components/createAttachments.ts";

const MAX_TITLE_LENGTH = 30;
const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;
const MAX_ATTACHMENT_TOTAL_SIZE = 10 * 1024 * 1024;
const DRAFT_VERSION = 1;
const DRAFT_STORAGE_PREFIX = "arca:create-post:draft";

interface Department {
	id: number;
	name: string;
}

interface Subject {
	id: number;
	code: string;
	name: string;
	departments: Department[];
}

interface PostCreateResponse {
	id: number;
	post_id: number;
	message: string;
}

interface DraftAttachmentMetadata {
	name: string;
	type: string;
	size: number;
}

interface CreatePostDraft {
	version: number;
	title: string;
	content: string;
	subjectId: number | null;
	departmentId: number | null;
	isAnnouncement?: boolean;
	links: PostLinkDraft[];
	attachmentMetadata: DraftAttachmentMetadata[];
	createdPostId: number | null;
	savedAt: string;
}

interface SavedDraftItem extends CreatePostDraft {
	id: string;
}

const MAX_SAVED_DRAFTS = 10;

let subjects: Subject[] = [];
let selectedSubject: Subject | null = null;
let selectedDepartmentId: number | null = null;
let isAnnouncement = false;
let links: PostLinkDraft[] = [];
let attachments: File[] = [];
let createdPostId: number | null = null;
let activeDraftId: string | null = null;
let isSubmitting = false;
let storageWarning = "";

function hashValue(value: string): string {
	let hash = 0;
	for (let index = 0; index < value.length; index += 1) {
		hash = (hash * 31 + value.charCodeAt(index)) | 0;
	}
	return Math.abs(hash).toString(36);
}

function getDraftScope(): string {
	let token: string | null = null;
	try {
		token = localStorage.getItem("accessToken");
		if (!token) return "anonymous";

		const [, payload] = token.split(".");
		if (payload) {
			const normalizedPayload = payload
				.replace(/-/g, "+")
				.replace(/_/g, "/");
			const paddedPayload = normalizedPayload.padEnd(
				Math.ceil(normalizedPayload.length / 4) * 4,
				"=",
			);
			const decoded = JSON.parse(atob(paddedPayload)) as {
				sub?: string | number;
				user_id?: string | number;
				id?: string | number;
			};
			const identity = decoded.sub ?? decoded.user_id ?? decoded.id;
			if (identity !== undefined && String(identity).trim()) {
				return `user-${hashValue(String(identity))}`;
			}
		}

		return `token-${hashValue(token)}`;
	} catch {
		return token ? `token-${hashValue(token)}` : "anonymous";
	}
}

function getDraftStorageKey(): string {
	return `${DRAFT_STORAGE_PREFIX}:${getDraftScope()}`;
}

function getSavedDraftsListKey(): string {
	return `${DRAFT_STORAGE_PREFIX}:list:${getDraftScope()}`;
}

function readSavedDrafts(): SavedDraftItem[] {
	try {
		const raw = localStorage.getItem(getSavedDraftsListKey());
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(
			(item): item is SavedDraftItem =>
				item &&
				typeof item.id === "string" &&
				item.version === DRAFT_VERSION &&
				typeof item.title === "string" &&
				typeof item.content === "string" &&
				Array.isArray(item.links) &&
				Array.isArray(item.attachmentMetadata),
		);
	} catch {
		return [];
	}
}

function writeSavedDrafts(items: SavedDraftItem[]): boolean {
	try {
		localStorage.setItem(
			getSavedDraftsListKey(),
			JSON.stringify(items.slice(0, MAX_SAVED_DRAFTS)),
		);
		return true;
	} catch {
		storageWarning =
			"This browser could not save the draft. Check storage permissions or available space.";
		return false;
	}
}

function formatDraftTimestamp(iso: string): string {
	if (!iso) return "Saved";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "Saved";
	const now = new Date();
	const sameDay =
		date.getFullYear() === now.getFullYear() &&
		date.getMonth() === now.getMonth() &&
		date.getDate() === now.getDate();
	return sameDay
		? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
		: date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function removeStoredDraft(): void {
	try {
		localStorage.removeItem(getDraftStorageKey());
	} catch {
		storageWarning = "Local drafts are unavailable in this browser.";
	}
}

function readStoredDraft(): CreatePostDraft | null {
	try {
		const raw = localStorage.getItem(getDraftStorageKey());
		if (!raw) return null;

		const parsed = JSON.parse(raw) as Partial<CreatePostDraft>;
		if (
			parsed.version !== DRAFT_VERSION ||
			typeof parsed.title !== "string" ||
			typeof parsed.content !== "string" ||
			!Array.isArray(parsed.links) ||
			!Array.isArray(parsed.attachmentMetadata)
		) {
			throw new Error("Invalid draft format");
		}

		return {
			version: DRAFT_VERSION,
			title: parsed.title,
			content: parsed.content,
			subjectId:
				typeof parsed.subjectId === "number" ? parsed.subjectId : null,
			departmentId:
				typeof parsed.departmentId === "number"
					? parsed.departmentId
					: null,
			links: parsed.links.filter(
				(link): link is PostLinkDraft =>
					typeof link?.url === "string" &&
					(link.label === null || typeof link.label === "string"),
			),
			attachmentMetadata: parsed.attachmentMetadata.filter(
				(file): file is DraftAttachmentMetadata =>
					typeof file?.name === "string" &&
					typeof file.type === "string" &&
					typeof file.size === "number",
			),
			createdPostId:
				typeof parsed.createdPostId === "number"
					? parsed.createdPostId
					: null,
			savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
		};
	} catch {
		let cleared = false;
		try {
			localStorage.removeItem(getDraftStorageKey());
			cleared = true;
		} catch {
			// Storage is unavailable; the page remains usable without drafts.
		}
		storageWarning = cleared
			? "The saved draft was unreadable and has been cleared."
			: "Local drafts are unavailable in this browser.";
		return null;
	}
}

function setStatus(message: string, tone: "info" | "error" = "info") {
	const status = document.getElementById("create-post-status");
	if (!status) return;
	status.textContent = message;
	status.className =
		tone === "error"
			? "border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad"
			: "border border-border bg-bg3 px-4 py-3 text-sm text-fg3";
	status.hidden = !message;
}

function getErrorMessage(error: unknown): string {
	return error instanceof Error
		? error.message
		: "Something went wrong. Please try again.";
}

function selectedDepartmentBelongsToSubject(
	subject: Subject,
	departmentId: number | null,
): boolean {
	return (
		departmentId !== null &&
		subject.departments.some((department) => department.id === departmentId)
	);
}

function renderCourseSummary() {
	const button = document.getElementById("course-picker");
	const summary = document.getElementById("selected-course");
	if (!summary) return;

	const canAnnounce = isAnnouncement && isAdmin(getSessionUser());
	if (!selectedSubject || selectedDepartmentId === null) {
		if (canAnnounce) {
			if (button) {
				button.textContent = "Announcement";
				button.title = "Announcement";
			}
			summary.textContent = selectedSubject
				? "Announcement · Choose a department for this course."
				: "Announcement · Optionally pick a course as well.";
			return;
		}
		if (button) {
			button.textContent = "Pick a course";
			button.removeAttribute("title");
		}
		summary.textContent = selectedSubject
			? "Choose a department for this course."
			: "A course is required before posting.";
		return;
	}

	const courseLabel = selectedSubject.code
		? `${selectedSubject.code} · ${selectedSubject.name}`
		: selectedSubject.name;
	if (button) {
		const buttonLabel = canAnnounce
			? `Announcement · ${courseLabel}`
			: courseLabel;
		button.textContent = buttonLabel;
		button.title = buttonLabel;
	}
	const department = selectedSubject.departments?.find(
		(item) => item.id === selectedDepartmentId,
	);
	const baseSummary = department
		? `${selectedSubject.name} · ${department.name}`
		: selectedSubject.name;
	summary.textContent = canAnnounce
		? `Announcement · ${baseSummary}`
		: baseSummary;
}

function renderSubjectOptions(filterQuery = "") {
	const list = document.getElementById("course-options-list");
	if (!list) return;

	const q = filterQuery.trim().toLowerCase();
	const canAnnounce = isAdmin(getSessionUser());
	const showAnnouncement = canAnnounce && (!q || "announcement".includes(q));
	const filtered = subjects.filter((subject) => {
		if (!q) return true;
		const hay = `${subject.code ?? ""} ${subject.name}`.toLowerCase();
		return hay.includes(q);
	});

	list.replaceChildren();
	if (showAnnouncement) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.dataset.pickAnnouncement = "true";
		btn.setAttribute("aria-pressed", String(isAnnouncement));
		btn.className = `col-span-full flex w-full items-center justify-between gap-2.5 rounded-xs border px-3 py-2.5 text-left text-sm transition-colors ${
			isAnnouncement
				? "border-fg-link/50 bg-fg-link/12 text-fg1"
				: "border-fg-link/25 bg-bg3/70 text-fg2 hover:border-fg-link/45 hover:bg-bg4 hover:text-fg1"
		}`;
		btn.innerHTML = /* HTML */ `
			<span class="flex min-w-0 items-center gap-2.5">
				<i data-lucide="pin" class="size-4 shrink-0 text-fg-link" aria-hidden="true"></i>
				<span class="font-medium text-fg1">Announcement</span>
				<span class="rounded-xs border border-fg-link/30 bg-fg-link/10 px-1.5 py-0.5 text-[11px] font-medium text-fg-link">Admin</span>
			</span>
			${isAnnouncement ? '<i data-lucide="check" class="size-4 shrink-0 text-fg-link" aria-hidden="true"></i>' : ""}
		`;
		list.append(btn);
	}

	if (!filtered.length && !showAnnouncement) {
		const empty = document.createElement("p");
		empty.className = "col-span-full py-6 text-center text-xs text-fg4";
		empty.textContent = subjects.length
			? "No matching courses."
			: "Loading courses…";
		list.append(empty);
		return;
	}

	for (const subject of filtered) {
		const isSelected = selectedSubject?.id === subject.id;
		const btn = document.createElement("button");
		btn.type = "button";
		btn.dataset.pickSubject = String(subject.id);
		btn.setAttribute("aria-pressed", String(isSelected));
		btn.className = `flex w-full items-center justify-between gap-2.5 rounded-xs border px-3 py-2.5 text-left text-sm transition-colors ${
			isSelected
				? "border-white/25 bg-bg4 text-fg1"
				: "border-border bg-bg3/70 text-fg2 hover:border-white/16 hover:bg-bg4 hover:text-fg1"
		}`;

		const left = document.createElement("span");
		left.className = "flex min-w-0 items-center gap-2.5";

		const dot = document.createElement("span");
		dot.className = `size-2 shrink-0 rounded-full ${getCourseDotClass(subject.name)}`;
		dot.setAttribute("aria-hidden", "true");

		const text = document.createElement("span");
		text.className = "min-w-0 truncate";
		text.textContent = subject.code
			? `${subject.code} · ${subject.name}`
			: subject.name;

		left.append(dot, text);
		btn.append(left);

		if (isSelected) {
			const check = document.createElement("i");
			check.dataset.lucide = "check";
			check.className = "size-4 shrink-0 text-fg1";
			check.setAttribute("aria-hidden", "true");
			btn.append(check);
		}

		list.append(btn);
	}
	initIcons(list);
}

function renderDepartmentOptions() {
	const list = document.getElementById("department-options-list");
	const wrapper = document.getElementById("department-choice");
	if (!list || !wrapper) return;

	const departments = selectedSubject?.departments ?? [];
	if (!selectedSubject || departments.length <= 1) {
		wrapper.hidden = true;
		list.replaceChildren();
		return;
	}

	list.replaceChildren();
	for (const department of departments) {
		const isSelected = selectedDepartmentId === department.id;
		const btn = document.createElement("button");
		btn.type = "button";
		btn.dataset.pickDepartment = String(department.id);
		btn.setAttribute("aria-pressed", String(isSelected));
		btn.className = `rounded-xs border px-3 py-1.5 text-xs font-medium transition-colors ${
			isSelected
				? "border-fg1 bg-fg1 text-bg1"
				: "border-border bg-bg3 text-fg2 hover:border-white/20 hover:bg-bg4 hover:text-fg1"
		}`;
		btn.textContent = department.name;
		list.append(btn);
	}
	wrapper.hidden = false;
}

function updateCourseDialog() {
	renderDepartmentOptions();
	renderCourseSummary();
}

function createIcon(name: string, className: string): HTMLElement {
	const icon = document.createElement("i");
	icon.dataset.lucide = name;
	icon.className = className;
	return icon;
}

function getLinkHost(url: string): string {
	try {
		return new URL(url).hostname;
	} catch {
		return url;
	}
}

function renderMediaPreview() {
	const host = document.getElementById("create-post-media-preview");
	if (!host) return;
	revokeAttachmentPreviews();

	const sections: HTMLElement[] = [];

	const ytItems = links
		.map((link) => {
			const parsed = parseHttpUrl(link.url);
			const videoId = parsed ? extractYoutubeId(parsed.href) : null;
			return parsed && videoId
				? { videoId, label: link.label, href: parsed.href }
				: null;
		})
		.filter((item): item is NonNullable<typeof item> => item !== null);

	if (ytItems.length) {
		const wrap = document.createElement("div");
		wrap.className = "flex flex-col gap-2";
		const heading = document.createElement("p");
		heading.className = "text-fg2 font-medium";
		heading.textContent = ytItems.length > 1 ? "Videos" : "Video";
		wrap.append(heading);

		const stack = document.createElement("div");
		stack.className = "flex flex-col gap-3";
		for (const item of ytItems) {
			stack.append(
				createYoutubeEmbedCard(
					item.videoId,
					item.label,
					item.href,
					false,
				),
			);
		}
		wrap.append(stack);
		sections.push(wrap);
	}

	const imageFiles = attachments.filter(isImageFile);
	if (imageFiles.length) {
		const wrap = document.createElement("div");
		wrap.className = "flex flex-col gap-2";
		const heading = document.createElement("p");
		heading.className = "text-fg2 font-medium";
		heading.textContent = imageFiles.length > 1 ? "Images" : "Image";
		wrap.append(heading);

		const carouselItems = imageFiles.map((file) => {
			const previewUrl = URL.createObjectURL(file);
			attachmentPreviewUrls.push(previewUrl);
			return { src: previewUrl, alt: file.name };
		});
		wrap.append(createImageCarousel(carouselItems));
		sections.push(wrap);
	}

	host.replaceChildren(...sections);
	host.hidden = sections.length === 0;
	if (sections.length) {
		bindYoutubeLinks(host);
		initIcons(host);
	}
	syncResourceLimitsUI();
}

function syncResourceLimitsUI() {
	const hasYoutube = links.some((link) => isYoutubeLink(link.url));

	const linksCount = document.getElementById("links-count");
	if (linksCount) {
		linksCount.textContent = hasYoutube
			? "Video (1 / 1)"
			: `${links.length} / ${MAX_LINKS}`;
	}

	const linksLocked = hasYoutube || links.length >= MAX_LINKS;
	const linkUrl = document.getElementById(
		"link-url",
	) as HTMLInputElement | null;
	const linkLabel = document.getElementById(
		"link-label",
	) as HTMLInputElement | null;
	const linkSubmit = document.getElementById(
		"link-submit",
	) as HTMLButtonElement | null;
	const linkNote = document.getElementById("links-limit-note");

	if (linkUrl) linkUrl.disabled = linksLocked;
	if (linkLabel) linkLabel.disabled = linksLocked;
	if (linkSubmit) linkSubmit.disabled = linksLocked;
	if (linkNote) {
		if (hasYoutube) {
			linkNote.textContent =
				"YouTube video attached — remove it to add other links or images.";
			linkNote.hidden = false;
		} else if (links.length >= MAX_LINKS) {
			linkNote.textContent = `Maximum of ${MAX_LINKS} links reached.`;
			linkNote.hidden = false;
		} else {
			linkNote.textContent = "";
			linkNote.hidden = true;
		}
	}

	const attachmentsCount = document.getElementById("attachments-count");
	if (attachmentsCount) {
		attachmentsCount.textContent = `${attachments.length} / ${MAX_ATTACHMENTS}`;
	}

	const addAttachmentBtn = document.getElementById(
		"attachments-add",
	) as HTMLButtonElement | null;
	if (addAttachmentBtn) {
		addAttachmentBtn.disabled = attachments.length >= MAX_ATTACHMENTS;
	}

	const attachmentInput = document.getElementById(
		"attachments-input",
	) as HTMLInputElement | null;
	if (attachmentInput) {
		attachmentInput.accept = hasYoutube
			? "application/pdf,.pdf"
			: "image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf";
	}

	if (attachments.length === 0) {
		const list = document.getElementById("attachments-list");
		const empty = list?.querySelector("p");
		if (empty) {
			empty.textContent = hasYoutube
				? "PDF only while a YouTube video is attached · up to 3 files"
				: "Drop files here or click + · JPEG, PNG, or PDF (up to 3)";
		}
	}
}

function renderLinksList() {
	const list = document.getElementById("links-list");
	if (!list) return;
	list.replaceChildren(
		...links.map((link, index) => {
			const wrapper = document.createElement("div");
			wrapper.className = "relative w-full";

			const removeButton = document.createElement("button");
			removeButton.type = "button";
			removeButton.className =
				"group absolute -top-2 -right-2 z-20 flex h-5 w-5 items-center justify-center rounded-xs border border-border bg-bg5 text-bad/80 transition-colors hover:border-bad/40 hover:bg-bad/15 hover:text-bad";
			removeButton.dataset.removeLink = String(index);
			removeButton.setAttribute(
				"aria-label",
				`Remove ${link.label || link.url}`,
			);
			removeButton.append(
				createIcon("x", "w-3.5 h-3.5 pointer-events-none"),
			);

			const parsed = parseHttpUrl(link.url);
			if (parsed && !extractYoutubeId(parsed.href)) {
				wrapper.append(
					createLinkCard(parsed, link.label),
					removeButton,
				);
				return wrapper;
			}

			const chip = document.createElement("div");
			chip.className =
				"flex w-full items-center gap-3 rounded-xs border border-border bg-bg3/80 p-3.5 transition-colors hover:border-white/16 hover:bg-bg4";
			const iconContainer = document.createElement("div");
			iconContainer.className =
				"grid size-9 shrink-0 place-items-center rounded-xs bg-bg-icon";
			iconContainer.append(
				createIcon(
					parsed && extractYoutubeId(parsed.href) ? "play" : "link2",
					"w-4 h-4 text-fg-icon",
				),
			);
			const textContainer = document.createElement("div");
			textContainer.className = "flex flex-col min-w-0 flex-1";
			const label = document.createElement("p");
			label.className = "text-sm font-medium text-fg2 truncate";
			label.textContent = link.label || link.url;
			const host = document.createElement("p");
			host.className = "text-xs text-fg5 truncate";
			host.textContent = getLinkHost(link.url);
			textContainer.append(label, host);
			chip.append(iconContainer, textContainer);
			wrapper.append(chip, removeButton);
			return wrapper;
		}),
	);
	initIcons(list);
	renderMediaPreview();
}

let attachmentPreviewUrls: string[] = [];

function revokeAttachmentPreviews() {
	for (const url of attachmentPreviewUrls) URL.revokeObjectURL(url);
	attachmentPreviewUrls = [];
}

function isImageFile(file: File): boolean {
	return (
		file.type.startsWith("image/") ||
		/\.(jpe?g|png|webp|gif)$/i.test(file.name)
	);
}

function renderAttachmentsList() {
	const list = document.getElementById("attachments-list");
	if (!list) return;
	if (attachments.length === 0) {
		const empty = document.createElement("p");
		empty.className = "text-sm text-fg5 text-center";
		empty.textContent =
			"Drop files here or click + · JPEG, PNG, or PDF (up to 3)";
		list.replaceChildren(empty);
		renderMediaPreview();
		return;
	}
	list.replaceChildren(
		...attachments.map((file, index) => {
			const wrapper = document.createElement("div");
			wrapper.className = "relative w-full";

			const removeButton = document.createElement("button");
			removeButton.type = "button";
			removeButton.className =
				"group absolute -top-2 -right-2 z-20 flex h-5 w-5 items-center justify-center rounded-xs border border-border bg-bg5 text-bad/80 transition-colors hover:border-bad/40 hover:bg-bad/15 hover:text-bad";
			removeButton.dataset.removeAttachment = String(index);
			removeButton.setAttribute("aria-label", `Remove ${file.name}`);
			removeButton.append(
				createIcon("x", "w-3.5 h-3.5 pointer-events-none"),
			);

			const card = document.createElement("div");
			card.className =
				"flex w-full items-center gap-3 rounded-xs border border-border bg-bg3/80 p-3.5 transition-colors hover:border-white/16 hover:bg-bg4";

			const iconContainer = document.createElement("div");
			iconContainer.className =
				"grid size-9 shrink-0 place-items-center rounded-xs bg-bg-icon";
			iconContainer.append(
				createIcon("file-text", "w-4 h-4 text-fg-icon"),
			);

			const textContainer = document.createElement("div");
			textContainer.className = "flex flex-col min-w-0 flex-1";
			const name = document.createElement("p");
			name.className = "text-sm font-medium text-fg2 truncate";
			name.textContent = file.name;
			const details = document.createElement("p");
			details.className =
				"font-mono text-xs tabular-nums text-fg5 truncate";
			details.textContent = formatFileSize(file.size);
			textContainer.append(name, details);

			card.append(iconContainer, textContainer);
			wrapper.append(card, removeButton);
			return wrapper;
		}),
	);
	initIcons(list);
	renderMediaPreview();
}

function buildCurrentDraft(): CreatePostDraft {
	return {
		version: DRAFT_VERSION,
		title:
			(document.getElementById("post-title") as HTMLInputElement)
				?.value ?? "",
		content: getEditorHtmlContent(),
		subjectId: selectedSubject?.id ?? null,
		departmentId: selectedDepartmentId,
		isAnnouncement: isAnnouncement && isAdmin(getSessionUser()),
		links: [...links],
		attachmentMetadata: attachments.map((file) => ({
			name: file.name,
			type: file.type,
			size: file.size,
		})),
		createdPostId,
		savedAt: new Date().toISOString(),
	};
}

function persistDraft(): boolean {
	const draft = buildCurrentDraft();
	try {
		localStorage.setItem(getDraftStorageKey(), JSON.stringify(draft));
		return true;
	} catch {
		storageWarning =
			"This browser could not save the draft. Check storage permissions or available space.";
		return false;
	}
}

function saveDraftToLibrary(): boolean {
	const draft = buildCurrentDraft();
	const id = activeDraftId ?? `draft-${Date.now().toString(36)}`;
	const list = readSavedDrafts().filter((item) => item.id !== id);
	list.unshift({ ...draft, id });
	if (!writeSavedDrafts(list)) return false;
	activeDraftId = id;
	persistDraft();
	renderSavedDraftsList();
	return true;
}

function removeDraftFromLibrary(id: string): void {
	const list = readSavedDrafts().filter((item) => item.id !== id);
	writeSavedDrafts(list);
	if (activeDraftId === id) activeDraftId = null;
	renderSavedDraftsList();
}

function renderSavedDraftsList(): void {
	const listEl = document.getElementById("saved-drafts-list");
	const countEl = document.getElementById("saved-drafts-count");
	if (!listEl) return;

	const drafts = readSavedDrafts();
	if (countEl) countEl.textContent = String(drafts.length);
	listEl.replaceChildren();

	if (!drafts.length) {
		const empty = document.createElement("p");
		empty.className = "text-xs text-fg5";
		empty.textContent =
			"No saved drafts yet. Click Save Draft to keep one here.";
		listEl.append(empty);
		return;
	}

	for (const draft of drafts) {
		const isActive = draft.id === activeDraftId;
		const row = document.createElement("div");
		row.className = `flex items-center justify-between gap-2 rounded-xs border px-3 py-2 transition-colors ${
			isActive
				? "border-fg-link/40 bg-fg-link/8"
				: "border-border bg-bg3/70 hover:border-white/15"
		}`;

		const info = document.createElement("div");
		info.className = "min-w-0 flex-1";
		const title = document.createElement("p");
		title.className = "truncate text-xs font-medium text-fg1";
		title.textContent = draft.title.trim() || "Untitled draft";
		const meta = document.createElement("p");
		meta.className = "mt-0.5 truncate text-[11px] text-fg4";
		const parts = [formatDraftTimestamp(draft.savedAt)];
		if (draft.links.length) {
			parts.push(
				`${draft.links.length} ${draft.links.length === 1 ? "link" : "links"}`,
			);
		}
		meta.textContent = parts.join(" · ");
		info.append(title, meta);

		const actions = document.createElement("div");
		actions.className = "flex shrink-0 items-center gap-1";

		const openBtn = document.createElement("button");
		openBtn.type = "button";
		openBtn.className =
			"inline-flex h-7 items-center rounded-xs border border-border bg-bg2 px-2 text-xs font-medium text-fg2 transition-colors hover:border-white/20 hover:bg-bg4 hover:text-fg1";
		openBtn.textContent = "Open";
		openBtn.addEventListener("click", () => {
			activeDraftId = draft.id;
			applyStoredDraft(draft);
			if (draft.subjectId !== null) {
				const found = subjects.find((s) => s.id === draft.subjectId);
				if (found) {
					selectedSubject = found;
					selectedDepartmentId =
						draft.departmentId !== null &&
						found.departments.some(
							(d) => d.id === draft.departmentId,
						)
							? draft.departmentId
							: (found.departments[0]?.id ?? null);
				} else {
					selectedSubject = null;
					selectedDepartmentId = null;
				}
			} else {
				selectedSubject = null;
				selectedDepartmentId = null;
			}
			renderCourseSummary();
			const titleEl = document.getElementById(
				"post-title",
			) as HTMLInputElement | null;
			const countNode = document.getElementById("post-title-count");
			if (titleEl && countNode) {
				countNode.textContent = `${titleEl.value.length} / ${MAX_TITLE_LENGTH}`;
			}
			persistDraft();
			renderSavedDraftsList();
			showToast("Draft opened.");
		});

		const deleteBtn = document.createElement("button");
		deleteBtn.type = "button";
		deleteBtn.setAttribute("aria-label", "Delete saved draft");
		deleteBtn.className =
			"grid size-7 place-items-center rounded-xs text-bad/80 transition-colors hover:bg-bad/15 hover:text-bad";
		deleteBtn.innerHTML = `<i data-lucide="x" class="size-3.5" aria-hidden="true"></i>`;
		deleteBtn.addEventListener("click", () => {
			removeDraftFromLibrary(draft.id);
			showToast("Saved draft deleted.");
		});

		actions.append(openBtn, deleteBtn);
		row.append(info, actions);
		listEl.append(row);
	}
	initIcons(listEl);
}

function applyStoredDraft(draft: CreatePostDraft) {
	const title = document.getElementById(
		"post-title",
	) as HTMLInputElement | null;
	if (title) title.value = draft.title;
	setEditorHtmlContent(draft.content);
	links = draft.links;
	createdPostId = draft.createdPostId;
	renderLinksList();

	if (draft.attachmentMetadata.length > 0) {
		setStatus(
			"Draft restored. Attachments are not stored locally; reselect them before posting.",
		);
	}
	if (createdPostId !== null) {
		setStatus(
			`This draft already created post ${createdPostId}. Reselect any attachments and upload them without creating another post.`,
		);
	}
}

function hasValidDomain(hostname: string): boolean {
	if (!hostname || hostname.startsWith(".") || hostname.endsWith(".")) {
		return false;
	}
	const labels = hostname.split(".");
	if (labels.length < 2) return false;
	const tld = labels[labels.length - 1] ?? "";
	if (!/^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(tld)) return false;
	return labels.every(
		(label) =>
			label.length > 0 &&
			label.length <= 63 &&
			/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
	);
}

function normalizeAndValidateLink(
	urlValue: string,
	labelValue: string,
): { url: string; error: null } | { url: null; error: string } {
	const raw = urlValue.trim();
	const label = labelValue.trim();
	if (!raw) return { url: null, error: "Enter a URL before adding a link." };
	if (/\s/.test(raw))
		return { url: null, error: "Links cannot contain whitespace." };
	if (label.length > 200) {
		return {
			url: null,
			error: "Link labels must be 200 characters or fewer.",
		};
	}
	if (raw.startsWith("//")) {
		return {
			url: null,
			error: "Enter a valid domain or HTTP(S) URL (e.g. example.com).",
		};
	}

	const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
	const candidate = hasScheme ? raw : `https://${raw}`;
	if (candidate.length > 2048) {
		return {
			url: null,
			error: "Links must be 2,048 characters or fewer.",
		};
	}

	try {
		const parsed = new URL(candidate);
		if (
			(parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
			parsed.username ||
			parsed.password
		) {
			return {
				url: null,
				error: "Links must be HTTP(S) URLs without credentials.",
			};
		}
		if (!hasValidDomain(parsed.hostname)) {
			return {
				url: null,
				error: "Enter a valid domain with a top-level domain (e.g. example.com).",
			};
		}
		const canonical = parsed.href;
		if (
			links.some((link) => {
				try {
					return new URL(link.url).href === canonical;
				} catch {
					return link.url === candidate;
				}
			})
		) {
			return { url: null, error: "That link has already been added." };
		}
		return { url: candidate, error: null };
	} catch {
		return {
			url: null,
			error: "Enter a valid domain or HTTP(S) URL (e.g. example.com).",
		};
	}
}

function commitPendingLink(required = false): boolean {
	const urlInput = document.getElementById(
		"link-url",
	) as HTMLInputElement | null;
	const labelInput = document.getElementById(
		"link-label",
	) as HTMLInputElement | null;
	if (!urlInput || !labelInput) return true;

	const rawUrl = urlInput.value.trim();
	const rawLabel = labelInput.value.trim();
	if (!rawUrl) {
		if (required || rawLabel) {
			setStatus("Enter a URL before adding a link.", "error");
			urlInput.focus();
			return false;
		}
		return true;
	}
	const result = normalizeAndValidateLink(rawUrl, rawLabel);
	if (result.error !== null) {
		setStatus(result.error, "error");
		urlInput.focus();
		return false;
	}
	const limitError = validateLinkAddition(
		links.map((item) => item.url),
		result.url,
		attachments.some(isImageFile),
	);
	if (limitError) {
		setStatus(limitError, "error");
		urlInput.focus();
		return false;
	}
	links.push({
		url: result.url,
		label: rawLabel || null,
	});
	urlInput.value = "";
	labelInput.value = "";
	renderLinksList();
	setStatus("");
	return true;
}

function bindLinks() {
	const form = document.getElementById("link-form");
	const list = document.getElementById("links-list");
	if (!form || !list) return;

	form.addEventListener("submit", (event) => {
		event.preventDefault();
		commitPendingLink(true);
	});

	list.addEventListener("click", (event) => {
		const button = (event.target as Element).closest<HTMLButtonElement>(
			"[data-remove-link]",
		);
		if (!button) return;
		const index = Number(button.dataset.removeLink);
		if (Number.isInteger(index)) links.splice(index, 1);
		renderLinksList();
	});
}

function isAllowedAttachment(file: File): boolean {
	const allowedTypes = new Set([
		"image/jpeg",
		"image/png",
		"application/pdf",
	]);
	const extension = file.name.toLowerCase().split(".").pop();
	const allowedExtensions = new Set(["jpg", "jpeg", "png", "pdf"]);
	return (
		allowedExtensions.has(extension ?? "") &&
		(file.type === "" || allowedTypes.has(file.type))
	);
}

function bindAttachments() {
	const addButton = document.getElementById("attachments-add");
	const input = document.getElementById(
		"attachments-input",
	) as HTMLInputElement | null;
	const list = document.getElementById("attachments-list");
	if (!addButton || !input || !list) return;

	const addSelectedFiles = (selectedFiles: File[]) => {
		if (selectedFiles.length === 0) return;

		const validFiles: File[] = [];
		let totalSize = attachments.reduce(
			(total, file) => total + file.size,
			0,
		);
		for (const file of selectedFiles) {
			if (attachments.length + validFiles.length >= MAX_ATTACHMENTS) {
				setStatus(
					`You can add up to ${MAX_ATTACHMENTS} attachments.`,
					"error",
				);
				break;
			}
			if (!isAllowedAttachment(file)) {
				setStatus(
					`${file.name} is not a supported JPEG, PNG, or PDF file.`,
					"error",
				);
				continue;
			}
			const imageError = validateImageRule(
				[...attachments, ...validFiles],
				file,
				links.some((item) => isYoutubeLink(item.url)),
			);
			if (imageError) {
				setStatus(imageError, "error");
				continue;
			}
			if (file.size > MAX_ATTACHMENT_SIZE) {
				setStatus(`${file.name} is larger than 10 MiB.`, "error");
				continue;
			}
			if (totalSize + file.size > MAX_ATTACHMENT_TOTAL_SIZE) {
				setStatus(
					"Attachments must be 10 MiB or smaller in total.",
					"error",
				);
				break;
			}
			validFiles.push(file);
			totalSize += file.size;
		}

		if (validFiles.length > 0) {
			attachments = [...attachments, ...validFiles];
			renderAttachmentsList();
			if (validFiles.length === selectedFiles.length) setStatus("");
		}
	};

	addButton.addEventListener("click", () => input.click());
	input.addEventListener("change", () => {
		const selectedFiles = Array.from(input.files ?? []);
		input.value = "";
		addSelectedFiles(selectedFiles);
	});

	list.addEventListener("dragover", (event) => {
		event.preventDefault();
		list.classList.add("border-fg-link/60", "bg-bg3/80");
	});
	list.addEventListener("dragleave", (event) => {
		if (
			event.relatedTarget instanceof Node &&
			list.contains(event.relatedTarget)
		) {
			return;
		}
		list.classList.remove("border-fg-link/60", "bg-bg3/80");
	});
	list.addEventListener("drop", (event) => {
		event.preventDefault();
		list.classList.remove("border-fg-link/60", "bg-bg3/80");
		const droppedFiles = Array.from(event.dataTransfer?.files ?? []);
		addSelectedFiles(droppedFiles);
	});

	list.addEventListener("click", (event) => {
		const button = (event.target as Element).closest<HTMLButtonElement>(
			"[data-remove-attachment]",
		);
		if (button) {
			const index = Number(button.dataset.removeAttachment);
			if (Number.isInteger(index)) attachments.splice(index, 1);
			renderAttachmentsList();
			return;
		}
		if (attachments.length < MAX_ATTACHMENTS) {
			input.click();
		}
	});
}

async function uploadAttachments(postRowId: number): Promise<void> {
	if (attachments.length === 0) return;
	const prepared = await compressImagesForUpload(attachments);
	const formData = new FormData();
	for (const file of prepared) formData.append("file", file, file.name);
	await api.post(
		FILE.UPLOAD + `?post_id=${encodeURIComponent(String(postRowId))}`,
		formData,
	);
}

function updatePostButton() {
	const postButton = document.getElementById(
		"post-submit",
	) as HTMLButtonElement | null;
	if (!postButton) return;
	postButton.textContent =
		createdPostId === null ? "Post" : "Upload attachments";
	postButton.disabled = isSubmitting;
}

function resetAfterSuccessfulPost() {
	const form = document.getElementById(
		"create-post-form",
	) as HTMLFormElement | null;
	form?.reset();
	setEditorHtmlContent("");
	selectedSubject = null;
	selectedDepartmentId = null;
	isAnnouncement = false;
	links = [];
	attachments = [];
	createdPostId = null;
	renderCourseSummary();
	renderLinksList();
	renderAttachmentsList();
	updateCourseDialog();
}

async function handlePost() {
	if (isSubmitting) return;

	if (createdPostId !== null) {
		if (attachments.length === 0) {
			setStatus(
				"The post already exists. Reselect an attachment to retry its upload.",
				"error",
			);
			return;
		}
		isSubmitting = true;
		updatePostButton();
		try {
			await uploadAttachments(createdPostId);
			removeStoredDraft();
			const uploadedPostId = createdPostId;
			resetAfterSuccessfulPost();
			setStatus("");
			showToast(
				`Attachments uploaded and post ${uploadedPostId} is awaiting approval.`,
			);
		} catch (error) {
			persistDraft();
			setStatus(
				`Post ${createdPostId} exists, but attachments could not be uploaded. Fix the files and click Upload attachments to retry; no duplicate post will be created. ${getErrorMessage(error)}`,
				"error",
			);
		} finally {
			isSubmitting = false;
			updatePostButton();
		}
		return;
	}

	const titleInput = document.getElementById(
		"post-title",
	) as HTMLInputElement | null;
	const title = titleInput?.value.trim() ?? "";
	const content = getEditorTextContent().trim();
	if (!title) {
		setStatus("Title is required.", "error");
		return;
	}
	if (title.length > MAX_TITLE_LENGTH) {
		setStatus(
			`Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
			"error",
		);
		return;
	}
	if (!content) {
		setStatus("Description is required.", "error");
		return;
	}
	const canAnnounce = isAnnouncement && isAdmin(getSessionUser());
	if (!canAnnounce && (!selectedSubject || selectedDepartmentId === null)) {
		setStatus("Choose a course and department before posting.", "error");
		return;
	}
	if (!commitPendingLink(false)) {
		return;
	}
	if (links.length > MAX_LINKS) {
		setStatus(`You can add up to ${MAX_LINKS} links.`, "error");
		return;
	}

	isSubmitting = true;
	updatePostButton();
	try {
		const fallbackDepartmentId =
			selectedDepartmentId ?? subjects[0]?.departments[0]?.id ?? 1;
		const response = await api.post<PostCreateResponse>(POST.BASE, {
			title,
			content: getEditorHtmlContent(),
			department_id: fallbackDepartmentId,
			post_tag: selectedSubject
				? String(selectedSubject.id)
				: "ANNOUNCEMENT",
			...(canAnnounce ? { is_announcement: true } : {}),
			links: links.map((link) => ({
				url: link.url,
				label: link.label?.trim() || null,
			})),
		});
		if (!response?.id)
			throw new Error("The server did not return the created post ID.");
		createdPostId = Number(response.id);

		if (attachments.length > 0) {
			await uploadAttachments(createdPostId);
		}

		removeStoredDraft();
		if (activeDraftId) removeDraftFromLibrary(activeDraftId);
		const postedId = createdPostId;
		const hadAttachments = attachments.length > 0;
		resetAfterSuccessfulPost();
		setStatus("");
		showToast(
			hadAttachments
				? `Post ${postedId} and its attachments were submitted and are awaiting approval.`
				: `Post ${postedId} was submitted and is awaiting approval.`,
		);
	} catch (error) {
		if (createdPostId !== null) {
			persistDraft();
			setStatus(
				`Post ${createdPostId} was created, but its attachments could not be uploaded. Click Upload attachments to retry without creating another post. ${getErrorMessage(error)}`,
				"error",
			);
		} else {
			setStatus(getErrorMessage(error), "error");
		}
	} finally {
		isSubmitting = false;
		updatePostButton();
	}
}

async function loadSubjects(restoredDraft: CreatePostDraft | null) {
	try {
		subjects = await api.getCached<Subject[]>(SUBJECT.BASE);
		renderSubjectOptions();

		if (
			restoredDraft?.subjectId !== null &&
			restoredDraft?.subjectId !== undefined
		) {
			selectedSubject =
				subjects.find(
					(subject) => subject.id === restoredDraft.subjectId,
				) ?? null;
			if (selectedSubject) {
				selectedDepartmentId = selectedDepartmentBelongsToSubject(
					selectedSubject,
					restoredDraft.departmentId,
				)
					? restoredDraft.departmentId
					: selectedSubject.departments.length === 1
						? selectedSubject.departments[0].id
						: null;
			}
		}
		renderCourseSummary();
		updateCourseDialog();
	} catch (error) {
		setStatus(
			`Courses could not be loaded. ${getErrorMessage(error)}`,
			"error",
		);
	}
}

export function CreatePostPage() {
	const app = document.querySelector<HTMLDivElement>("#app")!;
	storageWarning = "";
	const restoredDraft = readStoredDraft();
	subjects = [];
	selectedSubject = null;
	selectedDepartmentId = null;
	isAnnouncement = false;
	links = [];
	attachments = [];
	createdPostId = null;
	activeDraftId = null;
	isSubmitting = false;
	if (restoredDraft) {
		links = restoredDraft.links;
		createdPostId = restoredDraft.createdPostId;
	}

	app.replaceChildren();
	const pageTemplate = document
		.createRange()
		.createContextualFragment(/* HTML */ `
			<div class="h-full flex flex-col">
				${header()}
				<div class="w-full flex items-start flex-1 min-h-0">
					<main class="community-scroll h-full">
						<div
							class="mx-auto grid w-full max-w-7xl items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]"
						>
							<div class="flex min-w-0 flex-col gap-4">
								<div
									class="flex flex-wrap gap-4 justify-between items-start"
								>
									<div class="min-w-0">
										<div class="flex items-center gap-2.5">
											<h1 class="text-fg1 font-medium">
												Create Post
											</h1>
											<span
												id="draft-autosave-status"
												class="text-xs text-fg5"
												aria-live="polite"
											></span>
										</div>
										<p
											id="selected-course"
											class="text-sm text-fg5 mt-1"
										>
											A course is required before posting.
										</p>
									</div>
									<div class="flex min-w-0 max-w-full items-center gap-2">
										<div
											role="tablist"
											aria-label="Editor mode"
											class="inline-flex shrink-0 rounded-xs border border-border bg-bg2 p-0.5 text-xs"
										>
											<button
												type="button"
												id="mode-write"
												role="tab"
												aria-selected="true"
												class="rounded-xs bg-fg1 px-3 py-1.5 font-medium text-bg1 transition-colors"
											>
												Write
											</button>
											<button
												type="button"
												id="mode-preview"
												role="tab"
												aria-selected="false"
												class="rounded-xs px-3 py-1.5 font-medium text-fg4 transition-colors hover:text-fg1"
											>
												Preview
											</button>
										</div>
										<button
											type="button"
											id="course-picker"
											class="h-fit min-w-0 max-w-52 truncate rounded-xs px-3 py-2 text-fg2 text-sm font-medium border border-border bg-bg2 hover:border-white/16 hover:bg-bg3 hover:text-fg1 transition-colors sm:max-w-64"
										>
											Pick a course
										</button>
									</div>
								</div>
								<div
									id="create-post-status"
									role="status"
									aria-live="polite"
									hidden
								></div>
								<div
									id="create-post-preview"
									class="flex flex-col gap-3"
									hidden
								></div>
								<form
									id="create-post-form"
									class="w-full flex flex-col gap-8 text-fg3"
								>
									<div class="flex flex-col gap-2">
										<div
											class="flex items-baseline justify-between gap-2"
										>
											<label
												for="post-title"
												class="text-fg2 font-medium"
												>Title</label
											>
											<span
												id="post-title-count"
												class="text-xs tabular-nums text-fg4"
												>0 / ${MAX_TITLE_LENGTH}</span
											>
										</div>
										<input
											type="text"
											id="post-title"
											placeholder="Enter a concise title"
											class="p-3.5 h-fit w-full rounded-xs border border-border bg-bg2 text-fg1 placeholder:text-fg-placeholder hover:bg-bg3/60 focus-visible:border-fg3 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-fg4 transition-colors"
											maxlength="${MAX_TITLE_LENGTH}"
											required
										/>
									</div>
									<div
										id="create-post-media-preview"
										class="flex flex-col gap-5"
										hidden
									></div>
									${textEditor()}
									<div class="flex gap-2 w-full">
										<button
											type="button"
											id="save-draft"
											class="w-full bg-bg3 text-fg2 border border-border py-3 rounded-xs hover:opacity-90 transition-all"
										>
											Save Draft
										</button>
										<button
											type="submit"
											id="post-submit"
											class="w-full bg-fg2 text-bg3 border border-fg2 py-3 rounded-xs hover:opacity-90 transition-all"
										>
											${createdPostId === null
												? "Post"
												: "Upload attachments"}
										</button>
									</div>
								</form>
							</div>
							<div
								class="flex min-w-0 flex-col gap-4 lg:sticky lg:top-0"
							>
								${createAttachments()} ${createLinks()}
								<section
									id="saved-drafts-panel"
									aria-labelledby="saved-drafts-heading"
									class="arca-card flex flex-col gap-3 p-4"
								>
									<div
										class="flex items-center justify-between gap-2"
									>
										<h2
											id="saved-drafts-heading"
											class="text-sm font-medium text-fg1"
										>
											Saved Drafts
										</h2>
										<span
											id="saved-drafts-count"
											class="rounded-xs border border-border bg-bg3 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-fg4"
											>0</span
										>
									</div>
									<div
										id="saved-drafts-list"
										class="flex flex-col gap-2"
									></div>
								</section>
							</div>
						</div>
						${pageWatermark("CREATE")}
					</main>
				</div>
				<dialog
					id="course-dialog"
					aria-labelledby="course-dialog-heading"
					class="arca-modal max-h-[85dvh] w-[min(38rem,calc(100%-2rem))]"
				>
					<div class="flex max-h-[85dvh] flex-col">
						<header
							class="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6"
						>
							<div class="min-w-0">
								<h2
									id="course-dialog-heading"
									class="text-lg font-semibold tracking-tight text-fg1"
								>
									Choose a course
								</h2>
								<p class="mt-0.5 text-xs text-fg4">
									Pick the course this post belongs to.
								</p>
							</div>
							<button
								type="button"
								id="course-close"
								aria-label="Close course picker"
								class="grid size-9 shrink-0 place-items-center rounded-xs text-fg4 transition-colors hover:bg-bg3 hover:text-fg1"
							>
								<i
									data-lucide="x"
									class="size-4"
									aria-hidden="true"
								></i>
							</button>
						</header>
						<div class="border-b border-border px-5 py-3 sm:px-6">
							<div
								class="flex items-center gap-2.5 rounded-xs border border-border bg-bg3 px-3 py-2 focus-within:border-white/25"
							>
								<i
									data-lucide="search"
									class="size-4 shrink-0 text-fg4"
									aria-hidden="true"
								></i>
								<input
									type="search"
									id="course-search-input"
									aria-label="Filter courses"
									placeholder="Filter courses…"
									class="min-w-0 flex-1 bg-transparent text-sm text-fg1 placeholder:text-fg-placeholder focus-visible:outline-none"
								/>
							</div>
						</div>
						<div
							class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 sm:px-6"
						>
							<div
								id="course-options-list"
								class="grid grid-cols-1 gap-2 sm:grid-cols-2"
							></div>
							<div
								id="department-choice"
								class="flex flex-col gap-2 border-t border-border pt-4"
								hidden
							>
								<p class="text-xs font-medium text-fg3">
									Choose a department for this course
								</p>
								<div
									id="department-options-list"
									class="flex flex-wrap gap-2"
								></div>
							</div>
						</div>
					</div>
				</dialog>
			</div>
		`);
	app.append(pageTemplate);

	initTextEditor();
	initIcons();
	bindLinks();
	bindAttachments();
	renderLinksList();
	renderAttachmentsList();
	renderSavedDraftsList();
	if (restoredDraft) applyStoredDraft(restoredDraft);
	if (storageWarning) setStatus(storageWarning, "error");

	const titleInput = document.getElementById(
		"post-title",
	) as HTMLInputElement | null;
	const titleCount = document.getElementById("post-title-count");
	const updateTitleCount = () => {
		if (!titleInput || !titleCount) return;
		titleCount.textContent = `${titleInput.value.length} / ${MAX_TITLE_LENGTH}`;
	};
	const autosaveStatus = document.getElementById("draft-autosave-status");

	let autosaveTimer: number | undefined;
	const scheduleAutosave = () => {
		window.clearTimeout(autosaveTimer);
		autosaveTimer = window.setTimeout(() => {
			if (isSubmitting) return;
			const hasContent = Boolean(
				titleInput?.value.trim() ||
				getEditorTextContent().trim() ||
				links.length > 0 ||
				selectedSubject !== null,
			);
			if (!hasContent) {
				removeStoredDraft();
				if (autosaveStatus) autosaveStatus.textContent = "";
				return;
			}
			if (persistDraft() && autosaveStatus) {
				autosaveStatus.textContent = "Draft saved";
			}
		}, 650);
	};

	titleInput?.addEventListener("input", () => {
		updateTitleCount();
		scheduleAutosave();
	});
	document
		.getElementById("editor-content")
		?.addEventListener("input", scheduleAutosave);
	updateTitleCount();

	const form = document.getElementById("create-post-form");
	const previewHost = document.getElementById("create-post-preview");
	const writeTab = document.getElementById("mode-write");
	const previewTab = document.getElementById("mode-preview");

	const setEditorMode = (mode: "write" | "preview") => {
		if (!form || !previewHost || !writeTab || !previewTab) return;
		const isPreview = mode === "preview";
		form.hidden = isPreview;
		previewHost.hidden = !isPreview;
		writeTab.setAttribute("aria-selected", String(!isPreview));
		previewTab.setAttribute("aria-selected", String(isPreview));
		writeTab.className = !isPreview
			? "rounded-xs bg-fg1 px-3 py-1.5 font-medium text-bg1 transition-colors"
			: "rounded-xs px-3 py-1.5 font-medium text-fg4 transition-colors hover:text-fg1";
		previewTab.className = isPreview
			? "rounded-xs bg-fg1 px-3 py-1.5 font-medium text-bg1 transition-colors"
			: "rounded-xs px-3 py-1.5 font-medium text-fg4 transition-colors hover:text-fg1";

		if (isPreview) {
			const user = getSessionUser();
			const card = createPostCard({
				id: 0,
				title: titleInput?.value.trim() || "Untitled post",
				content: getEditorHtmlContent(),
				firstName: user?.first_name ?? "You",
				lastName: user?.last_name ?? "",
				createdAt: new Date().toISOString(),
				upvoteCount: 1,
				downvoteCount: 0,
				isAnnouncement: isAnnouncement && isAdmin(getSessionUser()),
				subjects: selectedSubject
					? [{ id: selectedSubject.id, name: selectedSubject.name }]
					: [],
				links: links.map((item, index) => ({
					url: item.url,
					label: item.label || null,
					position: index,
				})),
				files: attachments.map((file, index) => ({
					id: index + 1,
					fileName: file.name,
					fileType: file.type,
					fileSize: file.size,
				})),
			});
			previewHost.replaceChildren(card);
			bindYoutubeLinks(previewHost);
			initIcons(previewHost);
		}
	};
	writeTab?.addEventListener("click", () => setEditorMode("write"));
	previewTab?.addEventListener("click", () => setEditorMode("preview"));

	form?.addEventListener("submit", (event) => {
		event.preventDefault();
		void handlePost();
	});

	document.getElementById("save-draft")?.addEventListener("click", () => {
		if (isSubmitting) return;
		if (!commitPendingLink(false)) return;
		if (saveDraftToLibrary()) {
			setStatus("");
			showToast(
				attachments.length
					? "Draft saved locally. Reselect attachments when you reopen it."
					: "Draft saved locally.",
			);
		} else {
			setStatus(storageWarning, "error");
		}
	});

	const dialog = document.getElementById(
		"course-dialog",
	) as HTMLDialogElement | null;
	const courseSearch = document.getElementById(
		"course-search-input",
	) as HTMLInputElement | null;
	const courseList = document.getElementById("course-options-list");
	const departmentList = document.getElementById("department-options-list");

	document.getElementById("course-picker")?.addEventListener("click", () => {
		if (!dialog) return;
		if (subjects.length === 0) {
			setStatus(
				"Courses are still loading. Please try again in a moment.",
				"error",
			);
			return;
		}
		if (courseSearch) courseSearch.value = "";
		renderSubjectOptions("");
		updateCourseDialog();
		dialog.showModal();
		courseSearch?.focus();
	});

	document.getElementById("course-close")?.addEventListener("click", () => {
		dialog?.close();
	});

	dialog?.addEventListener("click", (event) => {
		if (event.target === dialog) dialog.close();
	});

	courseSearch?.addEventListener("input", () => {
		renderSubjectOptions(courseSearch.value);
	});

	courseList?.addEventListener("click", (event) => {
		const announcementBtn = (event.target as Element).closest<HTMLButtonElement>(
			"[data-pick-announcement]",
		);
		if (announcementBtn && isAdmin(getSessionUser())) {
			isAnnouncement = !isAnnouncement;
			renderSubjectOptions(courseSearch?.value ?? "");
			updateCourseDialog();
			setStatus("");
			return;
		}
		const btn = (event.target as Element).closest<HTMLButtonElement>(
			"[data-pick-subject]",
		);
		if (!btn) return;
		const subjectId = Number(btn.dataset.pickSubject);
		if (selectedSubject?.id === subjectId) {
			selectedSubject = null;
			selectedDepartmentId = null;
			renderSubjectOptions(courseSearch?.value ?? "");
			updateCourseDialog();
			setStatus("");
			return;
		}
		selectedSubject =
			subjects.find((subject) => subject.id === subjectId) ?? null;
		const departments = selectedSubject?.departments ?? [];
		selectedDepartmentId =
			departments.length === 1 ? departments[0].id : null;
		renderSubjectOptions(courseSearch?.value ?? "");
		updateCourseDialog();
		setStatus("");
		if (selectedSubject && selectedDepartmentId !== null) {
			dialog?.close();
		}
	});

	departmentList?.addEventListener("click", (event) => {
		const btn = (event.target as Element).closest<HTMLButtonElement>(
			"[data-pick-department]",
		);
		if (!btn) return;
		selectedDepartmentId = Number(btn.dataset.pickDepartment);
		updateCourseDialog();
		setStatus("");
		dialog?.close();
	});

	void loadSubjects(restoredDraft);
	updatePostButton();
}
