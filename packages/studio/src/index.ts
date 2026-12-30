import { defineCustomElement, type VueElementConstructor } from "vue";

import NexedStudio from "@/NexedStudio.ce.vue";

export const NexedStudioElement: VueElementConstructor<unknown> =
	defineCustomElement(NexedStudio);

export function registerNexedStudio(tagName = "nuxt-studio"): void {
	if (typeof customElements !== "undefined" && !customElements.get(tagName)) {
		customElements.define(tagName, NexedStudioElement);
	}
}

registerNexedStudio();

export {
	clearCustomIconCollections,
	registerIconCollection,
	type IconifyJsonLike,
} from "@/icon-registry";
export { default as NexedStudio } from "@/NexedStudio.ce.vue";
