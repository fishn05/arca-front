export interface CompressImageOptions {
	maxDimension?: number;
	quality?: number;
}

const MIN_BYTES_TO_COMPRESS = 150 * 1024;
const DEFAULT_MAX_DIMENSION = 1920;
const DEFAULT_QUALITY = 0.82;

function loadImageElement(file: File): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			resolve(img);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error("Could not decode image."));
		};
		img.src = url;
	});
}

export async function compressImageForUpload(
	file: File,
	options: CompressImageOptions = {},
): Promise<File> {
	if (
		typeof document === "undefined" ||
		!file.type.startsWith("image/") ||
		file.type === "image/gif" ||
		file.type === "image/svg+xml" ||
		file.size < MIN_BYTES_TO_COMPRESS
	) {
		return file;
	}

	const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
	const quality = options.quality ?? DEFAULT_QUALITY;

	try {
		const img = await loadImageElement(file);
		const srcW = img.naturalWidth || img.width;
		const srcH = img.naturalHeight || img.height;
		if (!srcW || !srcH) return file;

		const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
		if (scale === 1 && file.type === "image/png") {
			return file;
		}

		const targetW = Math.max(1, Math.round(srcW * scale));
		const targetH = Math.max(1, Math.round(srcH * scale));
		const canvas = document.createElement("canvas");
		canvas.width = targetW;
		canvas.height = targetH;
		const ctx = canvas.getContext("2d");
		if (!ctx) return file;

		ctx.drawImage(img, 0, 0, targetW, targetH);

		const mime =
			file.type === "image/png" || file.type === "image/webp"
				? file.type
				: "image/jpeg";
		const blob = await new Promise<Blob | null>((resolve) => {
			canvas.toBlob(
				resolve,
				mime,
				mime === "image/png" ? undefined : quality,
			);
		});
		if (!blob || blob.size === 0 || blob.size >= file.size) {
			return file;
		}

		return new File([blob], file.name, {
			type: blob.type || mime,
			lastModified: file.lastModified,
		});
	} catch {
		return file;
	}
}

export async function compressImagesForUpload(
	files: readonly File[],
	options?: CompressImageOptions,
): Promise<File[]> {
	return Promise.all(
		files.map((file) => compressImageForUpload(file, options)),
	);
}
