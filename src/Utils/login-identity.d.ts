export type LoginIdentity = 'android' | 'web' | 'unknown'
export declare const setLoginIdentity: (value: LoginIdentity) => void
export declare const getLoginIdentity: () => LoginIdentity
