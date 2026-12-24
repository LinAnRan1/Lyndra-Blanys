export class USyncUser {
	id?: string
	lid?: string
	phone?: string
	username?: string
	usernameKey?: string
	type?: string
	personaId?: string
	verifiedNameSerial?: string
	businessProfileTag?: string
	pictureId?: string | number
	sidelistDelete?: boolean

	withId(id: string) {
		this.id = id
		return this
	}

	withLid(lid: string) {
		this.lid = lid
		return this
	}

	withPhone(phone: string) {
		this.phone = phone
		return this
	}

	withUsername(username: string) {
		this.username = username
		return this
	}

	withUsernameKey(usernameKey: string) {
		this.usernameKey = usernameKey
		return this
	}

	withType(type: string) {
		this.type = type
		return this
	}

	withPersonaId(personaId: string) {
		this.personaId = personaId
		return this
	}

	withVerifiedNameSerial(serial: string) {
		this.verifiedNameSerial = serial
		return this
	}

	withBusinessProfileTag(tag: string) {
		this.businessProfileTag = tag
		return this
	}

	withPictureId(id: string | number) {
		this.pictureId = id
		return this
	}

	withSidelistDelete(value = true) {
		this.sidelistDelete = value
		return this
	}
}
