import { api } from "../../../core/api/api.ts";
import { FILE, POST } from "../../../core/api/endpoints.ts";
import { normalizePost } from "../../../core/api/normalizers.ts";
import { formatFileSize } from "../../../shared/components/postMedia.ts";
import { showToast } from "../../../shared/components/toast.ts";
import { initIcons } from "../../../shared/icons.ts";
import { compressImagesForUpload } from "../../../shared/utils/compressImage.ts";
import { htmlToText } from "../../../shared/utils/htmlToText.ts";
import {
	getEditorHtmlContent,
	getEditorTextContent,
	initTextEditor,
	setEditorHtmlContent,
	textEditor,
} from "../../create-post/components/textEditor.ts";
import {
	MAX_ATTACHMENTS,
	isYoutubeLink,
	revisionUpdate,
	revisionUpload,
	validateAttachments,
	validateImageRule,
} from "../post-contract.ts";
import { postHref, type CommunityPost } from "./communityPost.ts";

const MAX_TITLE_LENGTH = 30;

export function createPostEdit(
	post: CommunityPost,
	onRevision: () => void,
	onBusy: (busy: boolean) => void,
) {
	const panel = document.createElement("div");
	panel.innerHTML = /* HTML */ `
		<dialog
			data-post-edit-dialog
			aria-labelledby="post-edit-heading"
			class="arca-modal max-h-[90dvh] w-[min(46rem,calc(100%-2rem))]"
		>
			<div class="flex max-h-[90dvh] flex-col">
				<header
					class="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6"
				>
					<div class="min-w-0">
						<h2
							id="post-edit-heading"
							class="text-lg font-semibold tracking-tight text-fg1"
						>
							Edit post
						</h2>
						<p class="mt-0.5 text-xs text-fg4">
							Changes create a new revision that needs approval.
						</p>
					</div>
					<button
						type="button"
						data-close-edit
						aria-label="Close edit post dialog"
						class="grid size-9 shrink-0 place-items-center rounded-xs text-fg4 transition-colors hover:bg-bg3 hover:text-fg1 disabled:opacity-40"
					>
						<i
							data-lucide="x"
							class="size-4"
							aria-hidden="true"
						></i>
					</button>
				</header>

				<div
					class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4 sm:px-6"
				>
					<div
						data-revision-banner
						hidden
						class="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-good/30 bg-good/10 px-3.5 py-2.5 text-sm text-good"
					>
						<p data-status role="status" class="min-w-0 flex-1"></p>
						<a
							data-revision-link
							hidden
							class="shrink-0 font-medium text-fg1 underline underline-offset-2 hover:text-fg2"
							>Open pending revision</a
						>
					</div>

					<form class="flex flex-col gap-5">
						<fieldset
							data-edit-fields
							class="flex min-w-0 flex-col gap-5 disabled:opacity-60"
						>
							<div class="flex flex-col gap-1.5">
								<div
									class="flex items-baseline justify-between gap-2"
								>
									<label
										for="edit-post-title"
										class="text-xs font-medium text-fg3"
										>Title</label
									>
									<span
										data-title-count
										class="font-mono text-xs tabular-nums text-fg4"
										>0 / ${MAX_TITLE_LENGTH}</span
									>
								</div>
								<input
									id="edit-post-title"
									name="title"
									type="text"
									required
									maxlength="${MAX_TITLE_LENGTH}"
									placeholder="Enter a concise title"
									class="min-h-10 w-full rounded-xs border border-border bg-bg3 px-3.5 py-2 text-sm text-fg1 placeholder:text-fg-placeholder transition-colors hover:bg-bg4/60 focus-visible:border-fg3 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-fg4"
								/>
							</div>

							${textEditor()}
						</fieldset>

						<div
							data-attachments-section
							class="flex flex-col gap-3 border-t border-border pt-4"
						>
							<div
								class="flex flex-wrap items-center justify-between gap-2"
							>
								<div class="flex items-baseline gap-2">
									<span class="text-xs font-medium text-fg3"
										>Attachments</span
									>
									<span
										data-attachments-count
										class="font-mono text-xs tabular-nums text-fg5"
										>0 / ${MAX_ATTACHMENTS}</span
									>
								</div>
								<button
									type="button"
									data-add-files
									class="inline-flex min-h-8 items-center gap-1.5 rounded-xs border border-border bg-bg3 px-2.5 text-xs font-medium text-fg2 transition-colors hover:border-white/16 hover:bg-bg4 hover:text-fg1 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<i
										data-lucide="plus"
										class="size-3.5"
										aria-hidden="true"
									></i>
									Add files
								</button>
								<input
									type="file"
									data-files-input
									accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"
									multiple
									class="sr-only"
									aria-label="Add attachments"
								/>
							</div>

							<div
								data-existing-files
								class="grid grid-cols-1 gap-2 sm:grid-cols-2"
								hidden
							></div>

							<div
								data-new-files-dropzone
								class="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-2 rounded-xs border border-dashed border-border bg-bg1/50 p-3.5 transition-colors hover:bg-bg3/50"
							>
								<p
									data-dropzone-hint
									class="text-center text-xs text-fg5"
								>
									Drop files here or click Add files · JPEG,
									PNG, or PDF (up to 3 attachments, 10 MiB)
								</p>
							</div>
						</div>

						<p
							data-error
							role="alert"
							class="text-sm text-bad empty:hidden"
						></p>

						<div
							class="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4"
						>
							<button
								name="cancel"
								type="button"
								class="inline-flex min-h-10 items-center justify-center rounded-xs border border-border bg-bg2 px-4 text-sm font-medium text-fg2 transition-colors hover:bg-bg3 hover:text-fg1 disabled:opacity-50"
							>
								Cancel
							</button>
							<button
								type="submit"
								class="inline-flex min-h-10 items-center justify-center rounded-xs bg-fg1 px-4 text-sm font-medium text-bg1 transition-colors hover:bg-fg2 disabled:cursor-not-allowed disabled:opacity-50"
							>
								Submit revision
							</button>
						</div>
					</form>
				</div>
			</div>
		</dialog>
	`;

	const dialog = panel.querySelector<HTMLDialogElement>(
		"[data-post-edit-dialog]",
	)!;
	const form = dialog.querySelector("form")!;
	const fields = dialog.querySelector<HTMLFieldSetElement>(
		"[data-edit-fields]",
	)!;
	const titleInput = dialog.querySelector<HTMLInputElement>(
		"#edit-post-title",
	)!;
	const titleCount = dialog.querySelector<HTMLElement>("[data-title-count]")!;
	const attachmentsSection = dialog.querySelector<HTMLElement>(
		"[data-attachments-section]",
	)!;
	const attachmentsCount = dialog.querySelector<HTMLElement>(
		"[data-attachments-count]",
	)!;
	const existingHost = dialog.querySelector<HTMLElement>(
		"[data-existing-files]",
	)!;
	const dropzone = dialog.querySelector<HTMLElement>(
		"[data-new-files-dropzone]",
	)!;
	const addFilesBtn =
		dialog.querySelector<HTMLButtonElement>("[data-add-files]")!;
	const filesInput =
		dialog.querySelector<HTMLInputElement>("[data-files-input]")!;
	const saveBtn = form.querySelector<HTMLButtonElement>(
		'button[type="submit"]',
	)!;
	const cancelBtn = form.querySelector<HTMLButtonElement>(
		'button[name="cancel"]',
	)!;
	const closeBtn =
		dialog.querySelector<HTMLButtonElement>("[data-close-edit]")!;
	const banner = dialog.querySelector<HTMLElement>("[data-revision-banner]")!;
	const statusEl = dialog.querySelector<HTMLElement>("[data-status]")!;
	const revisionLink = dialog.querySelector<HTMLAnchorElement>(
		"[data-revision-link]",
	)!;
	const errorEl = dialog.querySelector<HTMLElement>("[data-error]")!;

	const postHasYoutube = (post.links ?? []).some((item) =>
		isYoutubeLink(item.url),
	);
	const keptIds = new Set<number>((post.files ?? []).map((f) => f.id));
	let newFiles: File[] = [];
	let editorInitialized = false;
	let initialEditorHtml = "";
	let revisionRow: number | undefined;
	let busy = false;
	let locked = false;
	let complete = false;
	let trigger: HTMLButtonElement | undefined;

	const updateTitleCount = () => {
		titleCount.textContent = `${titleInput.value.length} / ${MAX_TITLE_LENGTH}`;
	};
	titleInput.addEventListener("input", updateTitleCount);

	const keptFiles = () =>
		(post.files ?? []).filter((file) => keptIds.has(file.id));

	const renderAttachmentsUI = () => {
		const retained = keptFiles();
		const totalCount = retained.length + newFiles.length;
		attachmentsCount.textContent = `${totalCount} / ${MAX_ATTACHMENTS}`;
		addFilesBtn.disabled =
			busy || locked || complete || totalCount >= MAX_ATTACHMENTS;

		filesInput.accept = postHasYoutube
			? "application/pdf,.pdf"
			: "image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf";

		// Existing attachments
		const originalFiles = post.files ?? [];
		existingHost.hidden = originalFiles.length === 0;
		existingHost.replaceChildren(
			...originalFiles.map((file) => {
				const isKept = keptIds.has(file.id);
				const chip = document.createElement("div");
				chip.className = `flex min-w-0 items-center justify-between gap-2.5 rounded-xs border px-3 py-2 transition-colors ${
					isKept
						? "border-border bg-bg3/80 text-fg2"
						: "border-border/50 bg-bg1/50 text-fg5 line-through opacity-60"
				}`;

				const info = document.createElement("div");
				info.className = "flex min-w-0 items-center gap-2";
				const icon = document.createElement("i");
				icon.dataset.lucide = "file-text";
				icon.className = "size-4 shrink-0 text-fg4";
				icon.setAttribute("aria-hidden", "true");
				const name = document.createElement("span");
				name.className = "min-w-0 truncate text-xs";
				name.textContent = file.fileName;
				info.append(icon, name);

				const toggleBtn = document.createElement("button");
				toggleBtn.type = "button";
				toggleBtn.disabled = busy || locked || revisionRow !== undefined;
				toggleBtn.ariaLabel = isKept
					? `Remove ${file.fileName}`
					: `Restore ${file.fileName}`;
				toggleBtn.title = isKept ? "Remove" : "Undo remove";
				toggleBtn.className = isKept
					? "grid size-6 shrink-0 place-items-center rounded-xs text-bad/80 transition-colors hover:bg-bad/15 hover:text-bad disabled:opacity-40"
					: "grid size-6 shrink-0 place-items-center rounded-xs text-fg4 transition-colors hover:bg-bg4 hover:text-fg1 disabled:opacity-40";
				toggleBtn.innerHTML = isKept
					? `<i data-lucide="x" class="size-3.5" aria-hidden="true"></i>`
					: `<i data-lucide="undo2" class="size-3.5" aria-hidden="true"></i>`;
				toggleBtn.addEventListener("click", () => {
					if (isKept) {
						keptIds.delete(file.id);
					} else {
						if (keptIds.size + newFiles.length >= MAX_ATTACHMENTS) {
							errorEl.textContent = `You can keep or add up to ${MAX_ATTACHMENTS} attachments in total.`;
							return;
						}
						keptIds.add(file.id);
					}
					errorEl.textContent = "";
					renderAttachmentsUI();
				});

				chip.append(info, toggleBtn);
				return chip;
			}),
		);

		// New files dropzone
		if (newFiles.length === 0) {
			const hint = document.createElement("p");
			hint.className = "text-center text-xs text-fg5";
			hint.textContent = postHasYoutube
				? "PDF only while a YouTube video is attached · up to 3 total"
				: "Drop files here or click Add files · JPEG, PNG, or PDF (up to 3 total, 10 MiB)";
			dropzone.replaceChildren(hint);
		} else {
			const grid = document.createElement("div");
			grid.className = "grid w-full grid-cols-1 gap-2 sm:grid-cols-2";
			newFiles.forEach((file, index) => {
				const chip = document.createElement("div");
				chip.className =
					"flex min-w-0 items-center justify-between gap-2 rounded-xs border border-border bg-bg3 px-3 py-2";
				const info = document.createElement("div");
				info.className = "min-w-0 flex-1";
				const name = document.createElement("p");
				name.className = "truncate text-xs font-medium text-fg2";
				name.textContent = file.name;
				const size = document.createElement("p");
				size.className =
					"font-mono text-[11px] tabular-nums text-fg5";
				size.textContent = formatFileSize(file.size);
				info.append(name, size);

				const removeBtn = document.createElement("button");
				removeBtn.type = "button";
				removeBtn.disabled = busy || locked || complete;
				removeBtn.ariaLabel = `Remove ${file.name}`;
				removeBtn.className =
					"grid size-6 shrink-0 place-items-center rounded-xs text-bad/80 transition-colors hover:bg-bad/15 hover:text-bad disabled:opacity-40";
				removeBtn.innerHTML = `<i data-lucide="x" class="size-3.5" aria-hidden="true"></i>`;
				removeBtn.addEventListener("click", () => {
					newFiles.splice(index, 1);
					errorEl.textContent = "";
					renderAttachmentsUI();
				});

				chip.append(info, removeBtn);
				grid.append(chip);
			});
			dropzone.replaceChildren(grid);
		}

		initIcons(attachmentsSection);
	};

	const addSelectedFiles = (incoming: File[]) => {
		if (!incoming.length || busy || locked || complete) return;
		errorEl.textContent = "";
		const retained = keptFiles();
		const candidateList = [...newFiles];

		for (const file of incoming) {
			const imageErr = validateImageRule(
				[
					...retained.map((f) => ({
						name: f.fileName,
						type: f.fileType,
					})),
					...candidateList,
				],
				file,
				postHasYoutube,
			);
			if (imageErr) {
				errorEl.textContent = imageErr;
				continue;
			}
			const nextList = [...candidateList, file];
			const err = validateAttachments(retained.length, nextList);
			if (err) {
				errorEl.textContent = err;
				break;
			}
			candidateList.push(file);
		}
		newFiles = candidateList;
		renderAttachmentsUI();
	};

	addFilesBtn.addEventListener("click", () => filesInput.click());
	dropzone.addEventListener("click", (event) => {
		if ((event.target as Element).closest("button")) return;
		if (!addFilesBtn.disabled) filesInput.click();
	});
	filesInput.addEventListener("change", () => {
		const picked = Array.from(filesInput.files ?? []);
		filesInput.value = "";
		addSelectedFiles(picked);
	});
	dropzone.addEventListener("dragover", (event) => {
		event.preventDefault();
		if (!busy && !complete) {
			dropzone.classList.add("border-fg-link/60", "bg-bg3/70");
		}
	});
	dropzone.addEventListener("dragleave", (event) => {
		if (
			event.relatedTarget instanceof Node &&
			dropzone.contains(event.relatedTarget)
		) {
			return;
		}
		dropzone.classList.remove("border-fg-link/60", "bg-bg3/70");
	});
	dropzone.addEventListener("drop", (event) => {
		event.preventDefault();
		dropzone.classList.remove("border-fg-link/60", "bg-bg3/70");
		addSelectedFiles(Array.from(event.dataTransfer?.files ?? []));
	});

	function updateControls() {
		const disabled = busy || locked;
		fields.disabled = disabled || revisionRow !== undefined;
		saveBtn.disabled = disabled || complete;
		saveBtn.hidden = complete;
		cancelBtn.disabled = disabled;
		closeBtn.disabled = disabled;
		cancelBtn.textContent = revisionRow === undefined ? "Cancel" : "Done";
		saveBtn.textContent = busy
			? revisionRow === undefined
				? "Submitting…"
				: "Uploading…"
			: revisionRow === undefined
				? "Submit revision"
				: "Retry upload";
		renderAttachmentsUI();
	}

	const closeModal = () => {
		if (busy || !dialog.open) return;
		if (revisionRow === undefined) {
			titleInput.value = post.title ?? "";
			updateTitleCount();
			if (editorInitialized) {
				setEditorHtmlContent(post.content ?? "");
				initialEditorHtml = getEditorHtmlContent();
			}
			keptIds.clear();
			for (const file of post.files ?? []) keptIds.add(file.id);
			newFiles = [];
			errorEl.textContent = "";
			renderAttachmentsUI();
		}
		dialog.close();
		trigger?.focus();
	};

	cancelBtn.addEventListener("click", closeModal);
	closeBtn.addEventListener("click", closeModal);
	dialog.addEventListener("cancel", (event) => {
		if (busy) {
			event.preventDefault();
			return;
		}
		event.preventDefault();
		closeModal();
	});
	dialog.addEventListener("click", (event) => {
		if (event.target === dialog) closeModal();
	});

	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (busy || locked || complete) return;

		const retainIds = [...keptIds];
		const invalidFiles = validateAttachments(retainIds.length, newFiles);
		if (invalidFiles) {
			errorEl.textContent = invalidFiles;
			return;
		}
		if (revisionRow === undefined && !titleInput.value.trim()) {
			errorEl.textContent = "Enter a title for your post.";
			titleInput.focus();
			return;
		}

		const currentHtml = editorInitialized
			? getEditorHtmlContent()
			: (post.content ?? "");
		const changedBody = currentHtml !== initialEditorHtml;
		const plainBody = editorInitialized
			? getEditorTextContent().trim()
			: htmlToText(currentHtml).trim();
		if (revisionRow === undefined && changedBody && !plainBody) {
			errorEl.textContent = "The post body must contain text.";
			return;
		}
		if (revisionRow !== undefined && newFiles.length === 0) {
			errorEl.textContent =
				"Add files to retry the upload, or click Done.";
			return;
		}

		busy = true;
		onBusy(true);
		updateControls();
		errorEl.textContent = "";

		try {
			if (revisionRow === undefined) {
				const update = revisionUpdate(post, {
					title: titleInput.value.trim(),
					content: changedBody ? currentHtml : (post.content ?? ""),
					retainIds,
				});
				const revision: CommunityPost = normalizePost(
					await api.put<unknown>(POST.BY_ID(String(post.id)), update),
				);
				if (!dialog.isConnected) return;
				if (!Number.isSafeInteger(revision.id) || revision.id <= 0) {
					throw new Error("Missing revision ID");
				}
				revisionRow = revision.id;
				revisionLink.href = postHref(revisionRow);
				statusEl.textContent =
					revision.version === undefined
						? "Revision submitted for approval."
						: `Version ${revision.version} submitted for approval.`;
				banner.hidden = false;
				updateControls();
				onRevision();
			}
			if (newFiles.length) {
				const prepared = await compressImagesForUpload(newFiles);
				await api.post(
					FILE.UPLOAD,
					revisionUpload(revisionRow, prepared),
				);
				if (!dialog.isConnected) return;
				statusEl.textContent += " Attachments uploaded.";
			}
			complete = true;
			newFiles = [];
			attachmentsSection.hidden = true;
			revisionLink.hidden = false;
			showToast("Revision submitted for approval.");
			revisionLink.focus();
		} catch (cause) {
			if (!dialog.isConnected) return;
			const reason =
				cause instanceof Error ? cause.message : "Try again.";
			if (revisionRow === undefined) {
				errorEl.textContent = `Could not submit the revision. ${reason}`;
			} else {
				banner.hidden = false;
				revisionLink.hidden = false;
				errorEl.textContent = `The revision was submitted, but the upload could not be confirmed. Check the pending revision or retry the upload. ${reason}`;
			}
		} finally {
			if (dialog.isConnected) {
				busy = false;
				onBusy(false);
				updateControls();
			}
		}
	});

	titleInput.value = post.title ?? "";
	updateTitleCount();
	initIcons(panel);
	renderAttachmentsUI();

	return {
		panel,
		lock(value: boolean) {
			locked = value;
			updateControls();
		},
		open(button: HTMLButtonElement) {
			trigger = button;
			if (!dialog.open) dialog.showModal();
			if (!editorInitialized) {
				editorInitialized = true;
				initTextEditor();
				initIcons(dialog);
				setEditorHtmlContent(post.content ?? "");
				initialEditorHtml = getEditorHtmlContent();
			}
			if (revisionRow === undefined) titleInput.focus();
			else revisionLink.focus();
		},
	};
}
