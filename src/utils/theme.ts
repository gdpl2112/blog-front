import {computed, ref} from 'vue'

/** 用户选择：显式亮色 / 显式暗色 / 跟随系统 */
export type ThemeMode = 'light' | 'dark' | 'system'
/** 实际落到 html[data-theme] 的配色 */
export type ThemeId = 'light' | 'dark'

const THEME_KEY = 'blog-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')

function readMode(): ThemeMode {
    try {
        const value = localStorage.getItem(THEME_KEY)
        return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
    } catch {
        return 'system'
    }
}

/** 全站主题：localStorage 记忆用户选择，html[data-theme] 驱动全部令牌 */
export const themeMode = ref<ThemeMode>(readMode())

export const theme = computed<ThemeId>(() =>
    themeMode.value === 'system' ? (media.matches ? 'dark' : 'light') : themeMode.value)

export function applyTheme() {
    document.documentElement.setAttribute('data-theme', theme.value)
}

export function setThemeMode(value: ThemeMode) {
    themeMode.value = value
    try {
        localStorage.setItem(THEME_KEY, value)
    } catch {
        // 隐私模式下 localStorage 可能不可写，忽略即可
    }
    applyTheme()
}

/** 亮 -> 暗 -> 跟随系统 循环 */
export function cycleTheme() {
    const next: Record<ThemeMode, ThemeMode> = {light: 'dark', dark: 'system', system: 'light'}
    setThemeMode(next[themeMode.value])
}

// 系统配色变化时，只有「跟随系统」需要立即重绘
media.addEventListener('change', () => {
    if (themeMode.value === 'system') applyTheme()
})