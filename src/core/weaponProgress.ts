/**
 * 武器成长：逐步解锁 + 熟练度升级
 * - 解锁：初始只有「凋零法球」，通关关卡数与累计击杀达标后逐步解锁其余武器
 * - 熟练度：使用武器击杀敌人累积熟练度，每级提升伤害 / 射速 / 射程（所有模式通用）
 * 叶子模块：不依赖 save / weapons，解锁判定与存档同步由 save.ts 注入
 */
import { reactive } from "vue"

export interface WeaponProgressSave {
    xp: Record<string, number>
}

export const weaponProgress = reactive({
    xp: {} as Record<string, number>,
    /** 最近一次武器升级（用于 HUD 提示） */
    celebrate: { id: "", level: 0, at: 0 },
})

/** 各等级所需累计熟练度（Lv.1 ~ Lv.5） */
export const WEAPON_XP_TABLE = [0, 10, 25, 45, 70]
export const WEAPON_MAX_LEVEL = WEAPON_XP_TABLE.length

export interface WeaponUnlockRule {
    cleared?: number // 需通关的不同关卡数
    kills?: number // 需累计击杀数
    text: string
}

export const WEAPON_UNLOCKS: Record<string, WeaponUnlockRule> = {
    orb: { text: "初始武器" },
    scatter: { cleared: 1, text: "通关任意 1 个关卡" },
    rapid: { kills: 60, text: "累计击杀 60 个敌人" },
    fireball: { cleared: 3, text: "通关任意 3 个关卡" },
    axe: { cleared: 5, text: "通关任意 5 个关卡" },
    boomerang: { cleared: 7, text: "通关任意 7 个关卡" },
    homing: { cleared: 9, text: "通关任意 9 个关卡" },
}

let checker: ((id: string) => boolean) | null = null
let onChange: (() => void) | null = null

export function setWeaponUnlockChecker(fn: (id: string) => boolean) {
    checker = fn
}
export function setWeaponProgressOnChange(fn: () => void) {
    onChange = fn
}

export function isWeaponUnlocked(id: string): boolean {
    return checker ? checker(id) : true
}

export function weaponUnlockedBy(id: string, clearedCount: number, kills: number): boolean {
    const rule = WEAPON_UNLOCKS[id]
    if (!rule) return true
    if (rule.cleared !== undefined && clearedCount < rule.cleared) return false
    if (rule.kills !== undefined && kills < rule.kills) return false
    return true
}

export function weaponXp(id: string): number {
    return weaponProgress.xp[id] ?? 0
}

export function weaponLevel(id: string): number {
    const xp = weaponXp(id)
    let lv = 1
    for (let i = 1; i < WEAPON_XP_TABLE.length; i++) {
        if (xp >= WEAPON_XP_TABLE[i]) lv = i + 1
    }
    return lv
}

/** 当前等级所需熟练度区间：cur 本级起点，next 下一级门槛（满级为 -1） */
export function weaponLevelBounds(id: string): { level: number; cur: number; next: number } {
    const level = weaponLevel(id)
    const cur = WEAPON_XP_TABLE[level - 1]
    const next = level < WEAPON_MAX_LEVEL ? WEAPON_XP_TABLE[level] : -1
    return { level, cur, next }
}

export function weaponDamageMul(id: string): number {
    return 1 + 0.08 * (weaponLevel(id) - 1)
}
export function weaponIntervalMul(id: string): number {
    return 1 - 0.03 * (weaponLevel(id) - 1)
}
export function weaponRangeMul(id: string): number {
    return 1 + 0.03 * (weaponLevel(id) - 1)
}

/** 使用武器击杀敌人时累积熟练度 */
export function addWeaponXp(id: string, amount = 1) {
    if (!id || amount <= 0 || !(id in WEAPON_UNLOCKS)) return
    const before = weaponLevel(id)
    weaponProgress.xp[id] = weaponXp(id) + amount
    const after = weaponLevel(id)
    if (after > before) {
        weaponProgress.celebrate = { id, level: after, at: Date.now() }
    }
    onChange?.()
}

export function exportWeaponProgress(): WeaponProgressSave {
    return { xp: { ...weaponProgress.xp } }
}

export function loadWeaponProgress(raw: any) {
    const xp: Record<string, number> = {}
    if (raw && typeof raw === "object" && raw.xp && typeof raw.xp === "object") {
        for (const key of Object.keys(raw.xp)) {
            if (!(key in WEAPON_UNLOCKS)) continue
            const v = Math.max(0, Math.floor(Number(raw.xp[key]) || 0))
            if (v > 0) xp[key] = v
        }
    }
    weaponProgress.xp = xp
}

export function resetWeaponProgress() {
    weaponProgress.xp = {}
    weaponProgress.celebrate = { id: "", level: 0, at: 0 }
}
