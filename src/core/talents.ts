/**
 * 永久成长（跨局继承）：
 * - 天赋：通关获得天赋点，可永久提升属性（所有新开局生效，含联机）
 * - 能力：解锁并装备一个主动技能（R / HUD 按钮释放）
 * - 传承：选择一项强化带入下一局（开局自带 Lv.1）
 * 本模块是叶子模块（不依赖 save/upgrades），存档同步由 save.ts 通过 export/load/onChange 完成。
 */
import { reactive } from "vue"
import { player } from "./entities/myself"

export interface TalentDef {
    id: string
    name: string
    desc: string
    glyph: string
    color: string
    maxLevel: number
}

export const TALENTS: TalentDef[] = [
    { id: "vit", name: "强健体魄", desc: "生命上限 +12 / 级", glyph: "血", color: "#4ade80", maxLevel: 5 },
    { id: "pow", name: "锋锐弹幕", desc: "弹幕伤害 +4% / 级", glyph: "攻", color: "#f87171", maxLevel: 5 },
    { id: "rpd", name: "专注射击", desc: "射击间隔 -3% / 级", glyph: "速", color: "#38bdf8", maxLevel: 5 },
    { id: "agi", name: "轻盈步伐", desc: "移动速度 +0.25 / 级", glyph: "风", color: "#a3e635", maxLevel: 5 },
    { id: "mn", name: "灵泉涌动", desc: "蓝量上限 +8、每秒回蓝 +0.3 / 级", glyph: "蓝", color: "#60a5fa", maxLevel: 5 },
    { id: "res", name: "坚韧意志", desc: "受到的伤害 -3% / 级", glyph: "盾", color: "#94a3b8", maxLevel: 5 },
    { id: "gr", name: "求知贪婪", desc: "经验获取 +6% / 级", glyph: "学", color: "#34d399", maxLevel: 5 },
]

export type AbilityId = "nova" | "blink" | "aegis" | "purify"

export interface AbilityDef {
    id: AbilityId
    name: string
    desc: string
    glyph: string
    color: string
    cost: number // 解锁所需天赋点
    cooldown: number // 冷却（帧，60 帧 = 1 秒）
}

export const ABILITY_DEFS: AbilityDef[] = [
    {
        id: "nova", name: "霜爆新星", glyph: "爆", color: "#7dd3fc", cost: 3, cooldown: 24 * 60,
        desc: "向四周释放冲击波，对 340 范围内敌人造成 140 伤害并击退",
    },
    {
        id: "blink", name: "相位闪现", glyph: "闪", color: "#c084fc", cost: 2, cooldown: 14 * 60,
        desc: "朝瞄准方向瞬间闪现一段距离，并获得短暂无敌",
    },
    {
        id: "aegis", name: "圣光壁垒", glyph: "盾", color: "#facc15", cost: 2, cooldown: 24 * 60,
        desc: "获得持续 4 秒的护盾，期间免疫一切伤害",
    },
    {
        id: "purify", name: "净化祷言", glyph: "净", color: "#34d399", cost: 2, cooldown: 26 * 60,
        desc: "回复 30% 最大生命，清除易伤 / 减速等负面状态，并获得 1.5 秒无敌",
    },
]

export interface TalentSaveData {
    points: number
    earned: number
    owned: Record<string, number>
    abilities: Record<string, boolean>
    ability: string
    legacy: string
}

export const talentState = reactive<TalentSaveData>({
    points: 0,
    earned: 0,
    owned: {},
    abilities: {},
    ability: "",
    legacy: "",
})

let onChange: (() => void) | null = null
export function setTalentOnChange(fn: () => void) {
    onChange = fn
}
function changed() {
    onChange?.()
}

export function talentLevel(id: string): number {
    return talentState.owned[id] ?? 0
}

/** 下一级所需天赋点（第 n 级花费 n 点） */
export function talentCost(id: string): number {
    return talentLevel(id) + 1
}

export function canBuyTalent(id: string): boolean {
    const def = TALENTS.find(t => t.id === id)
    if (!def) return false
    if (talentLevel(id) >= def.maxLevel) return false
    return talentState.points >= talentCost(id)
}

export function buyTalent(id: string): boolean {
    if (!canBuyTalent(id)) return false
    talentState.points -= talentCost(id)
    talentState.owned[id] = talentLevel(id) + 1
    changed()
    return true
}

export function getAbility(id: string): AbilityDef | undefined {
    return ABILITY_DEFS.find(a => a.id === id)
}

export function abilityUnlocked(id: string): boolean {
    return !!talentState.abilities[id]
}

export function unlockAbility(id: string): boolean {
    const def = getAbility(id)
    if (!def || talentState.abilities[id] || talentState.points < def.cost) return false
    talentState.points -= def.cost
    talentState.abilities[id] = true
    if (!talentState.ability) talentState.ability = id
    changed()
    return true
}

export function equipAbility(id: string): boolean {
    if (id && !talentState.abilities[id]) return false
    talentState.ability = id
    changed()
    return true
}

/** 设置下一局开局继承的强化（空字符串 = 不传承） */
export function setLegacy(id: string) {
    talentState.legacy = id
    changed()
}

export function addTalentPoints(n: number) {
    if (n <= 0) return
    talentState.points += n
    talentState.earned += n
    changed()
}

/** 把已购天赋应用到玩家属性（由 upgrades.recomputeStats 在基础值重置后调用） */
export function applyTalents() {
    for (const def of TALENTS) {
        const lvl = talentLevel(def.id)
        if (lvl <= 0) continue
        switch (def.id) {
            case "vit": player.MaxHP += 12 * lvl; break
            case "pow": player.damageMul += 0.04 * lvl; break
            case "rpd": player.ShootInterval *= Math.pow(0.97, lvl); break
            case "agi": player.baseSpeed += 0.25 * lvl; break
            case "mn": player.MaxMP += 8 * lvl; player.MPRegenRate += 0.3 * lvl; break
            case "res": player.damageTakenMul *= Math.pow(0.97, lvl); break
            case "gr": player.xpMul += 0.06 * lvl; break
        }
    }
}

export function resetTalents() {
    talentState.points = 0
    talentState.earned = 0
    talentState.owned = {}
    talentState.abilities = {}
    talentState.ability = ""
    talentState.legacy = ""
}

export function exportTalents(): TalentSaveData {
    return {
        points: talentState.points,
        earned: talentState.earned,
        owned: { ...talentState.owned },
        abilities: { ...talentState.abilities },
        ability: talentState.ability,
        legacy: talentState.legacy,
    }
}

export function loadTalents(raw: any) {
    const d = raw && typeof raw === "object" ? raw : {}
    talentState.points = Math.max(0, Math.floor(Number(d.points) || 0))
    talentState.earned = Math.max(0, Math.floor(Number(d.earned) || 0))
    const owned: Record<string, number> = {}
    if (d.owned && typeof d.owned === "object") {
        for (const def of TALENTS) {
            const lvl = Math.max(0, Math.min(def.maxLevel, Math.floor(Number(d.owned[def.id]) || 0)))
            if (lvl > 0) owned[def.id] = lvl
        }
    }
    talentState.owned = owned
    const abilities: Record<string, boolean> = {}
    if (d.abilities && typeof d.abilities === "object") {
        for (const def of ABILITY_DEFS) {
            if (d.abilities[def.id]) abilities[def.id] = true
        }
    }
    talentState.abilities = abilities
    talentState.ability = typeof d.ability === "string" && abilities[d.ability] ? d.ability : ""
    talentState.legacy = typeof d.legacy === "string" ? d.legacy : ""
}
