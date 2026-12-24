import type { USyncQueryProtocol } from '../../Types/USync'
import { assertNodeErrorFree, type BinaryNode } from '../../WABinary'
import type { USyncUser } from '../USyncUser'

export type PictureData = {
	id: string | null
	directPath: string | null
	hash: string | null
}

/** profile picture id and path of a contact; `image` is full size, `preview` the thumbnail */
export class USyncPictureProtocol implements USyncQueryProtocol {
	name = 'picture'

	constructor(private readonly type: 'image' | 'preview' = 'image') {}

	getQueryElement(): BinaryNode {
		return { tag: 'picture', attrs: { type: this.type } }
	}

	getUserElement(user: USyncUser): BinaryNode | null {
		return user.pictureId != null ? { tag: 'picture', attrs: { id: String(user.pictureId) } } : null
	}

	parser(node: BinaryNode): PictureData | undefined {
		if (node.tag !== 'picture') return undefined
		assertNodeErrorFree(node)
		const id = node.attrs?.id ?? null
		const directPath = node.attrs?.direct_path ?? null
		if (!id && !directPath) return undefined
		return { id, directPath, hash: node.attrs?.hash ?? null }
	}
}
