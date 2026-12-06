export interface CompressImageOptions {
	maxDimension?: number;
	quality?: number;
}

const MIN_BYTES_TO_COMPRESS = 150 * 1024;
const DEFAULT_MAX_DIMENSION = 1920;
const DEFAULT_QUALITY = 0.82;
const OPAQUE_PNG_QUALITY = 0.85;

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

function isCanvasOpaque(
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
): boolean {
	const { data } = ctx.getImageData(0, 0, width, height);
	for (let i = 3; i < data.length; i += 4) {
		if (data[i] < 255) return false;
	}
	return true;
}

function replaceExtension(name: string, ext: string): string {
	return /\.[^./\\]+$/.test(name)
		? name.replace(/\.[^./\\]+$/, ext)
		: `${name}${ext}`;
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
		const targetW = Math.max(1, Math.round(srcW * scale));
		const targetH = Math.max(1, Math.round(srcH * scale));
		const canvas = document.createElement("canvas");
		canvas.width = targetW;
		canvas.height = targetH;
		const ctx = canvas.getContext("2d");
		if (!ctx) return file;

		ctx.drawImage(img, 0, 0, targetW, targetH);

		let outputMime: string =
			file.type === "image/png" || file.type === "image/webp"
				? file.type
				: "image/jpeg";
		let outputName = file.name;
		let encodeQuality: number | undefined =
			outputMime === "image/png" ? undefined : quality;

		if (outputMime === "image/png") {
			if (isCanvasOpaque(ctx, targetW, targetH)) {
				outputMime = "image/jpeg";
				outputName = replaceExtension(file.name, ".jpg");
				encodeQuality = options.quality ?? OPAQUE_PNG_QUALITY;
			} else if (scale === 1) {
				return file;
			}
		}

		const blob = await new Promise<Blob | null>((resolve) => {
			canvas.toBlob(resolve, outputMime, encodeQuality);
		});
		if (!blob || blob.size === 0 || blob.size >= file.size) {
			return file;
		}

		return new File([blob], outputName, {
			type: blob.type || outputMime,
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
