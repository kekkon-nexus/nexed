export interface EditorFieldMeta {
	input?: string;
	label?: string;
	description?: string;
	hidden?: boolean;
	iconLibraries?: string[];
}

export interface JsonSchemaProperty {
	$schema?: string;
	$ref?: string;
	definitions?: Record<string, JsonSchemaProperty>;
	type?: string | string[];
	properties?: Record<string, JsonSchemaProperty>;
	items?: JsonSchemaProperty;
	required?: string[];
	default?: unknown;
	enum?: unknown[];
	format?: string;
	description?: string;
	title?: string;
	anyOf?: JsonSchemaProperty[];
	oneOf?: JsonSchemaProperty[];
	additionalProperties?: boolean | JsonSchemaProperty;
	$content?: {
		editor?: EditorFieldMeta;
	};
}

export interface CollectionSource {
	include: string;
	exclude?: string[];
	prefix?: string;
	cwd?: string;
}

export interface CollectionInfo {
	name: string;
	type: "page" | "data";
	source: CollectionSource[];
	schema?: JsonSchemaProperty;
	fields?: Record<string, string>;
	tableName?: string;
}

export type ComarkChild = string | ComarkElement;
export type ComarkElement = [
	tag: string,
	props: Record<string, unknown>,
	...children: ComarkChild[],
];

export interface ComarkTree {
	nodes: ComarkElement[];
	frontmatter?: Record<string, unknown>;
	meta?: Record<string, unknown>;
}

export interface DatabaseItem {
	id: string;
	fsPath?: string;
	extension?: string;
	stem?: string;
	path?: string;
	title?: string;
	description?: string;
	body?: ComarkTree | Record<string, unknown>;
	[key: string]: unknown;
}

export interface MediaItem {
	id: string;
	fsPath: string;
	path?: string;
	stem?: string;
	extension?: string;
	raw?: string;
	[key: string]: unknown;
}

export interface StudioUser {
	providerId?: string;
	accessToken: string;
	name: string;
	avatar?: string;
	email: string;
	provider: string;
}

export interface Repository {
	provider: string;
	owner: string;
	repo: string;
	branch: string;
	rootDir?: string;
	private?: boolean;
	instanceUrl?: string;
}

export interface ActiveDocumentRef {
	fsPath: string;
	title: string;
}

export interface RouteLocationLike {
	path: string;
	fullPath: string;
	name?: string | symbol | null;
}

export interface StudioHost {
	meta: {
		dev: boolean;
		git?: {
			commit?: {
				messagePrefix?: string;
			};
		};
		editor?: {
			iconLibraries?: string[];
		};
		defaultLocale: string;
	};
	on: {
		routeChange: (
			fn: (to: RouteLocationLike, from: RouteLocationLike) => void,
		) => void;
		mounted: (fn: () => void) => void;
		beforeUnload: (fn: (event: BeforeUnloadEvent) => void) => void;
		colorModeChange: (fn: (colorMode: "light" | "dark") => void) => void;
		manifestUpdate: (fn: (id: string) => void) => void;
		documentUpdate: (
			fn: (fsPath: string, type: "remove" | "update") => void,
		) => void;
		mediaUpdate: (
			fn: (fsPath: string, type: "remove" | "update") => void,
		) => void;
		requestDocumentEdit: (fn: (fsPath: string) => void) => void;
	};
	ui: {
		colorMode: "light" | "dark";
		activateStudio: () => void;
		deactivateStudio: () => void;
		expandSidebar: () => void;
		collapseSidebar: () => void;
		updateStyles: () => void;
	};
	repository: Repository;
	user: {
		get: () => StudioUser;
	};
	document: {
		db: {
			get: (fsPath: string) => Promise<DatabaseItem | undefined>;
			list: () => Promise<DatabaseItem[]>;
			upsert: (fsPath: string, document: DatabaseItem) => Promise<void>;
			create: (fsPath: string, content: string) => Promise<DatabaseItem>;
			delete: (fsPath: string) => Promise<void>;
		};
		utils: {
			areEqual: (
				document1: DatabaseItem,
				document2: DatabaseItem,
			) => Promise<boolean>;
			isMatchingContent: (
				content: string,
				document2: DatabaseItem,
			) => Promise<boolean>;
			pickReservedKeys: (document: DatabaseItem) => DatabaseItem;
			cleanDataKeys: (document: DatabaseItem) => DatabaseItem;
			ensureComarkBody: (document: DatabaseItem) => DatabaseItem;
			detectActives: () => ActiveDocumentRef[];
		};
		generate: {
			documentFromContent: (
				id: string,
				content: string,
			) => Promise<DatabaseItem | null>;
			contentFromDocument: (document: DatabaseItem) => Promise<string | null>;
		};
	};
	media?: {
		get: (fsPath: string) => Promise<MediaItem | undefined>;
		list: () => Promise<MediaItem[]>;
		upsert: (fsPath: string, media: MediaItem) => Promise<void>;
		delete: (fsPath: string) => Promise<void>;
	};
	collection: {
		getByFsPath: (fsPath: string) => CollectionInfo | undefined;
		list: () => CollectionInfo[];
	};
	app: {
		getManifestId: () => Promise<string>;
		requestRerender: () => void | Promise<void>;
		navigateTo: (path: string) => void;
		getCurrentRoute: () => RouteLocationLike;
		registerServiceWorker: () => void;
		unregisterServiceWorker: () => void;
	};
}

declare global {
	var useStudioHost: (() => StudioHost) | undefined;
}

export function isStudioHostAvailable(): boolean {
	return typeof globalThis.useStudioHost === "function";
}

export function getStudioHost(): StudioHost {
	if (typeof globalThis.useStudioHost !== "function") {
		throw new TypeError("globalThis.useStudioHost() is not available.");
	}
	return globalThis.useStudioHost();
}
