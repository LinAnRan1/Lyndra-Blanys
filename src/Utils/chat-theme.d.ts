import type { proto } from '../../WAProto/index.js'
import type { WAMediaUpload } from '../Types/index.js'
export declare const CHAT_THEME_COLOR_PRESETS: Readonly<Record<string, string>>
export declare const CHAT_THEME_PRESETS: Readonly<Record<string, string>>
export declare const CHAT_BUBBLE_PRESETS: Readonly<Record<string, string>>
/** official stock wallpapers, e.g. wallpaper_bloom, wallpaper-00012 (sent by id, nothing is uploaded) */
export declare const CHAT_STOCK_WALLPAPER_PRESETS: Readonly<Record<string, string>>
/** gradient, iridescent, aurora, lava-lamp */
export declare const CHAT_ANIMATED_WALLPAPER_PRESETS: Readonly<Record<string, string>>
export type ChatThemeContent =
	| string
	| Buffer
	| URL
	| {
			/** a preset name from the examples list, a #RRGGBB color, a color name, or a wallpaper (path, URL, Buffer) */
			theme?: string | Buffer | URL
			/** bubble color scheme, a preset name from the examples list */
			bubble?: string
			colorSchemeId?: string
			color?: string
			wallpaper?: WAMediaUpload | string | URL
			/** an official animated wallpaper: gradient, iridescent, aurora or lava-lamp */
			animatedWallpaper?: string
			/** 0 (none) to 1 (fully dimmed); left out, WhatsApp uses its default */
			dimLevel?: number
			reset?: boolean
	  }
export declare const isChatThemeExample: (content: unknown) => boolean
export declare const getChatThemeExamples: () => {
	themes: Readonly<Record<string, string>>
	bubbles: Readonly<Record<string, string>>
	animatedWallpapers: Readonly<Record<string, string>>
	usage: string[]
}
export declare const prepareChatThemeMessages: (content: ChatThemeContent, options?: Record<string, any>) => Promise<proto.IMessage[]>
export declare const prepareChatThemeMessage: (content: ChatThemeContent, options?: Record<string, any>) => Promise<proto.IMessage>
