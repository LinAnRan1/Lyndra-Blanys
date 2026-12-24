import type { USyncQueryProtocol } from '../../Types/USync'
import { assertNodeErrorFree, type BinaryNode } from '../../WABinary'
import type { USyncUser } from '../USyncUser'

/** contacts that are only known through the side list (LID addressing) */
export class USyncSidelistProtocol implements USyncQueryProtocol {
	name = 'sidelist'

	constructor(private readonly lidAddressing = true) {}

	getQueryElement(): BinaryNode {
		return { tag: 'sidelist', attrs: this.lidAddressing ? { addressing_mode: 'lid' } : {} }
	}

	getUserElement(user: USyncUser): BinaryNode | null {
		return user.sidelistDelete ? { tag: 'sidelist', attrs: { type: 'delete' } } : null
	}

	parser(node: BinaryNode): { type: string | null } | undefined {
		if (node.tag !== 'sidelist' && node.tag !== 'side_list') return undefined
		assertNodeErrorFree(node)
		return { type: node.attrs?.type ?? null }
	}
}
