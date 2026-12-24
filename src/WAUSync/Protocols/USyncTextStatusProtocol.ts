import type { USyncQueryProtocol } from '../../Types/USync'
import { assertNodeErrorFree, type BinaryNode, getBinaryNodeChild } from '../../WABinary'

export type TextStatusData = {
	text: string | null
	emoji: string | null
	setAt: Date
	/** null when the status never expires */
	expiresAt: Date | null
}

/** the short text status (with emoji) a contact has set */
export class USyncTextStatusProtocol implements USyncQueryProtocol {
	name = 'text_status'

	getQueryElement(): BinaryNode {
		return { tag: 'text_status', attrs: {} }
	}

	getUserElement(): null {
		return null
	}

	parser(node: BinaryNode): TextStatusData | undefined {
		if (node.tag !== 'text_status') return undefined
		assertNodeErrorFree(node)
		const last = node.attrs?.last_update_time ? +node.attrs.last_update_time : 0
		const duration = node.attrs?.ephemeral_duration_sec ? +node.attrs.ephemeral_duration_sec : 0
		return {
			text: node.attrs?.text ?? null,
			emoji: getBinaryNodeChild(node, 'emoji')?.attrs?.content ?? null,
			setAt: new Date(last * 1000),
			expiresAt: duration > 0 ? new Date((last + duration) * 1000) : null
		}
	}
}
