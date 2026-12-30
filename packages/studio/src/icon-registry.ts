export interface IconifyJsonLike {
	prefix?: string;
	icons: Record<string, unknown>;
}

const DEFAULT_ICONS: Record<string, readonly string[]> = {
	"lucide": [
		"alert-circle",
		"arrow-left",
		"arrow-right",
		"book-open",
		"calendar",
		"check",
		"chevron-down",
		"chevron-right",
		"code",
		"copy",
		"download",
		"edit",
		"external-link",
		"file-text",
		"folder",
		"globe",
		"heart",
		"home",
		"image",
		"info",
		"link",
		"mail",
		"map-pin",
		"menu",
		"moon",
		"plus",
		"rocket",
		"search",
		"settings",
		"share-2",
		"shield",
		"sparkles",
		"star",
		"sun",
		"terminal",
		"trash-2",
		"upload",
		"user",
		"users",
		"zap",
	],
	"heroicons": [
		"academic-cap",
		"arrow-right",
		"bolt",
		"book-open",
		"calendar",
		"check-circle",
		"code-bracket",
		"document-text",
		"envelope",
		"globe-alt",
		"heart",
		"home",
		"information-circle",
		"link",
		"magnifying-glass",
		"moon",
		"photo",
		"plus",
		"rocket-launch",
		"sparkles",
		"star",
		"sun",
		"trash",
		"user",
		"users",
	],
	"simple-icons": [
		"bluesky",
		"cloudflare",
		"discord",
		"github",
		"instagram",
		"linkedin",
		"mastodon",
		"npm",
		"nuxt",
		"typescript",
		"vite",
		"vuedotjs",
		"x",
		"youtube",
	],
	"tabler": [
		"arrow-right",
		"book",
		"brand-github",
		"calendar",
		"check",
		"code",
		"external-link",
		"file-text",
		"globe",
		"heart",
		"home",
		"info-circle",
		"link",
		"mail",
		"photo",
		"rocket",
		"search",
		"settings",
		"sparkles",
		"star",
		"user",
	],
	"mdi": [
		"account",
		"arrow-right",
		"book-open-variant",
		"calendar",
		"check",
		"code-tags",
		"email",
		"file-document",
		"github",
		"heart",
		"home",
		"image",
		"information",
		"link",
		"magnify",
		"rocket-launch",
		"star",
		"web",
	],
	"ph": [
		"arrow-right",
		"book-open",
		"calendar",
		"check",
		"code",
		"envelope",
		"file-text",
		"globe",
		"heart",
		"house",
		"image",
		"info",
		"link",
		"magnifying-glass",
		"rocket-launch",
		"sparkle",
		"star",
		"user",
	],
};

const customCollections = new Map<string, readonly string[]>();

export function registerIconCollection(
	prefix: string,
	collection: readonly string[] | IconifyJsonLike,
): void {
	const names = Array.isArray(collection)
		? collection
		: Object.keys((collection as IconifyJsonLike).icons);
	customCollections.set(prefix, names);
}

export function clearCustomIconCollections(): void {
	customCollections.clear();
}

export interface IconGroup {
	library: string;
	icons: string[];
}

export function getIconGroups(
	libraries: readonly string[],
	query: string,
	maxPerGroup = 50,
): IconGroup[] {
	const normalizedLibraries = libraries.length > 0 ? libraries : ["lucide"];
	const q = query.trim().toLowerCase();
	const groups: IconGroup[] = [];

	for (const library of normalizedLibraries) {
		const source = customCollections.get(library) ?? DEFAULT_ICONS[library];
		if (!source || source.length === 0) {
			continue;
		}
		const matches: string[] = [];
		for (const name of source) {
			const fullName = `${library}:${name}`;
			if (
				!q ||
				name.toLowerCase().includes(q) ||
				fullName.toLowerCase().includes(q)
			) {
				matches.push(fullName);
				if (matches.length >= maxPerGroup) {
					break;
				}
			}
		}
		if (matches.length > 0) {
			groups.push({ library, icons: matches });
		}
	}

	return groups;
}
