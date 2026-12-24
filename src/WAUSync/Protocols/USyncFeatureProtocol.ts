import type { USyncQueryProtocol } from '../../Types/USync'
import { type BinaryNode, getBinaryNodeChild } from '../../WABinary'

/** device feature flags that can be asked for */
export const USYNC_FEATURES = [
	'document',
	'encrypt',
	'encrypt_blist',
	'encrypt_contact',
	'encrypt_group_gen2',
	'encrypt_image',
	'encrypt_location',
	'encrypt_url',
	'encrypt_v2',
	'voip',
	'multi_agent'
] as const

export type FeatureData = Record<string, string> | { errorCode?: number; errorText?: string }

/** which features a contact's devices support */
export class USyncFeatureProtocol implements USyncQueryProtocol {
	name = 'feature'

	constructor(private readonly features: readonly string[] = USYNC_FEATURES) {}

	getQueryElement(): BinaryNode {
		return {
			tag: 'feature',
			attrs: {},
			content: this.features.map(feature => ({ tag: feature, attrs: {} }))
		}
	}

	getUserElement(): null {
		return null
	}

	parser(node: BinaryNode): FeatureData | undefined {
		if (node.tag !== 'feature') return undefined
		const error = getBinaryNodeChild(node, 'error')
		if (error) {
			return { errorCode: error.attrs?.code ? +error.attrs.code : undefined, errorText: error.attrs?.text }
		}

		const features: Record<string, string> = {}
		for (const child of Array.isArray(node.content) ? node.content : []) {
			if (child?.attrs && child.attrs.value !== undefined) {
				features[child.tag] = child.attrs.value
			}
		}

		return features
	}
}
