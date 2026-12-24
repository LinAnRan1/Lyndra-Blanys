import type { USyncQueryProtocol } from '../../Types/USync'
import { assertNodeErrorFree, type BinaryNode, getBinaryNodeChild } from '../../WABinary'
import type { USyncUser } from '../USyncUser'

export type BusinessData = {
	verifiedName: string | Uint8Array | null
	verifiedLevel: string | null
	profileTag: string | null
	pnJid: string | null
}

/** business info (verified name and profile tag) of a contact */
export class USyncBusinessProtocol implements USyncQueryProtocol {
	name = 'business'

	constructor(private readonly profileVersion = '2') {}

	getQueryElement(): BinaryNode {
		return {
			tag: 'business',
			attrs: {},
			content: [
				{ tag: 'verified_name', attrs: {} },
				{ tag: 'profile', attrs: { v: this.profileVersion } }
			]
		}
	}

	getUserElement(user: USyncUser): BinaryNode | null {
		const children: BinaryNode[] = []
		if (user.verifiedNameSerial) {
			children.push({ tag: 'verified_name', attrs: { serial: user.verifiedNameSerial } })
		}

		if (user.businessProfileTag) {
			children.push({ tag: 'profile', attrs: { tag: user.businessProfileTag } })
		}

		return children.length ? { tag: 'business', attrs: {}, content: children } : null
	}

	parser(node: BinaryNode): BusinessData | undefined {
		if (node.tag !== 'business') return undefined
		assertNodeErrorFree(node)
		const verifiedName = getBinaryNodeChild(node, 'verified_name')
		const profile = getBinaryNodeChild(node, 'profile')
		return {
			verifiedName: (verifiedName?.content as string | Uint8Array) ?? null,
			verifiedLevel: verifiedName?.attrs?.verified_level ?? null,
			profileTag: profile?.attrs?.tag ?? null,
			pnJid: node.attrs?.pn_jid ?? null
		}
	}
}
