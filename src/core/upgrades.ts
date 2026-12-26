/**
 * 类 Rogue 成长系统
 * - 强化：每通过一关 / 每次升级从 3 个随机强化中选 1 个，效果跨关累积
 * - 饰品：敌人掉落的独特装备，最多佩戴 3 件
 * 所有属性加成都由 recomputeStats() 从基础值重新计算，保证穿戴 / 卸下 / 读档一致。
 */
import { reactive } from "vue"
import { player } from "./entities/myself"
import { resetRunState } from "./state"
import { applyTalents, talentState } from "./talents"

export interface UpgradeDef {
    id: string
    name: string
    desc: string
    glyph: string
    color: string
    maxLevel: number
    apply: (level: number) => void
}

const UPGRADES: UpgradeDef[] = [
    {
        id: "vitality", name: "强健体魄", desc: "生命上限 +30", glyph: "血", color: "#4ade80", maxLevel: 5,
        apply: () => { player.MaxHP += 30 },
    },
    {
        id: "power", name: "弹幕强化", desc: "弹幕伤害 +20%", glyph: "攻", color: "#f87171", maxLevel: 5,
        apply: () => { player.damageMul += 0.2 },
    },
    {
        id: "rapid", name: "急速射击", desc: "射击间隔 -10%", glyph: "速", color: "#38bdf8", maxLevel: 5,
        apply: () => { player.ShootInterval *= 0.9 },
    },
    {
        id: "swift", name: "疾风步", desc: "基础移速 +0.8", glyph: "风", color: "#a3e635", maxLevel: 4,
        apply: () => { player.baseSpeed += 0.8 },
    },
    {
        id: "mana", name: "法力涌动", desc: "蓝量上限 +18，每秒回蓝 +1", glyph: "蓝", color: "#60a5fa", maxLevel: 4,
        apply: () => { player.MaxMP += 18; player.MPRegenRate += 1 },
    },
    {
        id: "endurance", name: "铁肺", desc: "体力上限 +10，冲刺消耗 -1", glyph: "体", color: "#fbbf24", maxLevel: 4,
        apply: () => { player.Maxstamina += 10; player.dashCost = Math.max(5, player.dashCost - 1) },
    },
    {
        id: "multishot", name: "多重弹幕", desc: "每次射击额外发射 1 发散射弹（不额外耗蓝）", glyph: "多", color: "#c084fc", maxLevel: 1,
        apply: () => { player.extraShots += 1 },
    },
    {
        id: "pierce", name: "穿透弹", desc: "弹幕可额外穿透 1 个敌人", glyph: "穿", color: "#22d3ee", maxLevel: 2,
        apply: () => { player.pierce += 1 },
    },
    {
        id: "explosive", name: "爆裂弹幕", desc: "弹幕命中时引发小范围爆炸", glyph: "爆", color: "#fb923c", maxLevel: 2,
        apply: () => { player.explosiveRounds += 1 },
    },
    {
        id: "vampire", name: "嗜血", desc: "击杀敌人回复 3 点生命", glyph: "噬", color: "#f43f5e", maxLevel: 3,
        apply: () => { player.lifesteal += 3 },
    },
    {
        id: "regen", name: "再生", desc: "每秒回复 0.8 点生命", glyph: "愈", color: "#34d399", maxLevel: 3,
        apply: () => { player.hpRegen += 0.8 },
    },
    {
        id: "armor", name: "坚韧", desc: "受到的伤害 -10%", glyph: "盾", color: "#94a3b8", maxLevel: 3,
        apply: () => { player.damageTakenMul *= 0.9 },
    },
    {
        id: "eagle", name: "鹰眼", desc: "弹幕射程与近战范围 +15%", glyph: "鹰", color: "#fde047", maxLevel: 3,
        apply: () => { player.rangeMul += 0.15 },
    },
    {
        id: "dash", name: "冲刺精通", desc: "冲刺冷却 -20%，消耗 -2", glyph: "闪", color: "#7dd3fc", maxLevel: 2,
        apply: () => {
            player.dashCooldownTime = Math.max(12, Math.round(player.dashCooldownTime * 0.8))
            player.dashCost = Math.max(5, player.dashCost - 2)
        },
    },
]

/** ---------------- 饰品（装备） ---------------- */
export interface AccessoryDef {
    id: string
    name: string
    desc: string
    glyph: string
    color: string
}

export const ACCESSORIES: AccessoryDef[] = [
    { id: "boots", name: "疾风之靴", desc: "移动速度 +1", glyph: "靴", color: "#a3e635" },
    { id: "fang", name: "吸血獠牙", desc: "击杀回复 2 点生命", glyph: "牙", color: "#f43f5e" },
    { id: "core", name: "磁力核心", desc: "拾取吸附范围 +150", glyph: "磁", color: "#c084fc" },
    { id: "quiver", name: "箭袋", desc: "最大弹幕数 +15", glyph: "箭", color: "#fbbf24" },
    { id: "amulet", name: "能量护符", desc: "蓝量上限 +30，每秒回蓝 +1", glyph: "符", color: "#38bdf8" },
    { id: "hourglass", name: "时之沙漏", desc: "冲刺冷却 -25%", glyph: "沙", color: "#7dd3fc" },
    { id: "badge", name: "铁壁徽章", desc: "受到的伤害 -8%", glyph: "铁", color: "#94a3b8" },
    { id: "clover", name: "幸运四叶草", desc: "经验获取 +20%", glyph: "叶", color: "#34d399" },
    { id: "thorn", name: "荆棘指环", desc: "受击时对周围敌人反击 32 伤害", glyph: "棘", color: "#fb7185" },
    { id: "ember", name: "烬火之心", desc: "弹幕附加灼烧（每秒 7 点，持续 3 秒）", glyph: "烬", color: "#fb923c" },
    { id: "scope", name: "鹰眼护符", desc: "弹幕射程与近战范围 +20%", glyph: "视", color: "#fde047" },
    { id: "rage", name: "狂战护符", desc: "弹幕与近战伤害 +12%", glyph: "狂", color: "#ef4444" },
    { id: "giant", name: "巨人护符", desc: "生命上限 +30", glyph: "巨", color: "#22c55e" },
    { id: "waraxe", name: "战斧护符", desc: "近战武器伤害 +30%", glyph: "斧", color: "#f59e0b" },
    { id: "frost", name: "霜冻护符", desc: "弹幕与近战命中使敌人减速 35%，持续 1.5 秒", glyph: "霜", color: "#7dd3fc" },
    { id: "ward", name: "清心护符", desc: "受击后的无敌时间延长 0.25 秒", glyph: "清", color: "#e2e8f0" },
]

export const EQUIP_SLOTS = 3

/** 本局已获得的强化：id -> 等级 */
export const runUpgrades = reactive({
    owned: {} as Record<string, number>,
    choices: [] as string[],
    picked: false,
    lastPicked: "",
})

/** 本局饰品：已拥有列表 + 3 个佩戴槽 */
export const equipment = reactive({
    owned: [] as string[],
    slots: [null, null, null] as (string | null)[],
})

const BASE = {
    MaxHP: 160,
    MaxMP: 100,
    Maxstamina: 40,
    baseSpeed: 10,
    MPRegenRate: 5,
    ShootInterval: 100,
    dashCost: 14,
    dashCooldownTime: 44,
    adsorbentPosition: 300,
    Maxshot: 24,
    invincibleTime: 600,
}
let baseCaptured = false
function ensureBase() {
    if (baseCaptured) return
    baseCaptured = true
    BASE.MaxHP = player.MaxHP
    BASE.MaxMP = player.MaxMP
    BASE.Maxstamina = player.Maxstamina
    BASE.baseSpeed = player.baseSpeed
    BASE.MPRegenRate = player.MPRegenRate
    BASE.ShootInterval = player.ShootInterval
    BASE.dashCost = player.dashCost
    BASE.dashCooldownTime = player.dashCooldownTime
    BASE.adsorbentPosition = player.adsorbentPosition
    BASE.Maxshot = player.Maxshot
    BASE.invincibleTime = player.invincibleTime
}

function applyAccessory(id: string) {
    switch (id) {
        case "boots":
            player.baseSpeed += 1
            break
        case "fang":
            player.lifesteal += 2
            break
        case "core":
            player.adsorbentPosition += 150
            break
        case "quiver":
            player.Maxshot += 15
            break
        case "amulet":
            player.MaxMP += 30
            player.MPRegenRate += 1
            break
        case "hourglass":
            player.dashCooldownTime = Math.max(8, Math.round(player.dashCooldownTime * 0.75))
            break
        case "badge":
            player.damageTakenMul *= 0.92
            break
        case "clover":
            player.xpMul *= 1.2
            break
        case "thorn":
            player.thorns += 32
            break
        case "ember":
            player.burnDps += 7
            break
        case "scope":
            player.rangeMul += 0.2
            break
        case "rage":
            player.damageMul *= 1.12
            player.meleeMul *= 1.12
            break
        case "giant":
            player.MaxHP += 30
            break
        case "waraxe":
            player.meleeMul += 0.3
            break
        case "frost":
            player.frost += 1
            break
        case "ward":
            player.invincibleTime += 250
            break
    }
}

/** 从基础值 + 永久天赋 + 已获得强化 + 已佩戴饰品 重新计算全部玩家属性 */
export function recomputeStats() {
    ensureBase()
    player.MaxHP = BASE.MaxHP
    player.MaxMP = BASE.MaxMP
    player.Maxstamina = BASE.Maxstamina
    player.baseSpeed = BASE.baseSpeed
    player.MPRegenRate = BASE.MPRegenRate
    player.ShootInterval = BASE.ShootInterval
    player.dashCost = BASE.dashCost
    player.dashCooldownTime = BASE.dashCooldownTime
    player.adsorbentPosition = BASE.adsorbentPosition
    player.Maxshot = BASE.Maxshot
    player.invincibleTime = BASE.invincibleTime
    player.damageMul = 1
    player.extraShots = 0
    player.pierce = 0
    player.explosiveRounds = 0
    player.lifesteal = 0
    player.hpRegen = 0
    player.damageTakenMul = 1
    player.thorns = 0
    player.xpMul = 1
    player.burnDps = 0
    player.rangeMul = 1
    player.meleeMul = 1
    player.frost = 0
    applyTalents()
    for (const [id, lvl] of Object.entries(runUpgrades.owned)) {
        const def = getUpgrade(id)
        if (!def) continue
        for (let l = 1; l <= lvl; l++) def.apply(l)
    }
    for (const id of equipment.slots) {
        if (id) applyAccessory(id)
    }
    player.moveSpeed = player.baseSpeed
}

export function resetUpgrades() {
    runUpgrades.owned = {}
    runUpgrades.choices = []
    runUpgrades.picked = false
    runUpgrades.lastPicked = ""
    equipment.owned = []
    equipment.slots = [null, null, null]
    resetRunState()
    // 传承：上一局选择的强化从 Lv.1 开始带入本局
    const legacy = talentState.legacy
    if (legacy && getUpgrade(legacy)) runUpgrades.owned[legacy] = 1
    recomputeStats()
}

/** 读档恢复：强化等级、饰品与佩戴槽 */
export function restoreRun(owned: Record<string, number>, accOwned: string[], slots: (string | null)[]) {
    runUpgrades.owned = { ...owned }
    equipment.owned = [...(accOwned ?? [])]
    equipment.slots = [slots?.[0] ?? null, slots?.[1] ?? null, slots?.[2] ?? null]
    runUpgrades.choices = []
    runUpgrades.picked = false
    runUpgrades.lastPicked = ""
    recomputeStats()
}

export function getUpgrade(id: string): UpgradeDef | undefined {
    return UPGRADES.find(u => u.id === id)
}

export function getUpgradeLevel(id: string): number {
    return runUpgrades.owned[id] ?? 0
}

export function getAccessory(id: string): AccessoryDef | undefined {
    return ACCESSORIES.find(a => a.id === id)
}

/** 随机抽取 count 个未满级的强化 */
export function rollUpgradeChoices(count = 3) {
    const pool = UPGRADES.filter(u => getUpgradeLevel(u.id) < u.maxLevel)
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const t = pool[i]; pool[i] = pool[j]; pool[j] = t
    }
    runUpgrades.choices = pool.slice(0, count).map(u => u.id)
    runUpgrades.picked = runUpgrades.choices.length === 0
}

export function pickUpgrade(id: string) {
    if (runUpgrades.picked) return
    if (!runUpgrades.choices.includes(id)) return
    const def = getUpgrade(id)
    if (!def) return
    runUpgrades.owned[id] = getUpgradeLevel(id) + 1
    runUpgrades.picked = true
    runUpgrades.lastPicked = id
    recomputeStats()
}

/** ---------------- 饰品操作 ---------------- */
/** 获得一件饰品：未拥有则自动放入空的佩戴槽 */
export function grantAccessory(id: string): "equipped" | "stored" | "duplicate" {
    if (!getAccessory(id)) return "duplicate"
    if (equipment.owned.includes(id)) return "duplicate"
    equipment.owned.push(id)
    const empty = equipment.slots.indexOf(null)
    if (empty >= 0) {
        equipment.slots[empty] = id
        recomputeStats()
        return "equipped"
    }
    recomputeStats()
    return "stored"
}

export function equipAccessory(id: string): boolean {
    if (!equipment.owned.includes(id)) return false
    if (equipment.slots.includes(id)) return false
    const slot = equipment.slots.indexOf(null)
    if (slot < 0) return false
    equipment.slots[slot] = id
    recomputeStats()
    return true
}

export function unequipAccessory(slot: number) {
    if (slot < 0 || slot >= equipment.slots.length) return
    if (!equipment.slots[slot]) return
    equipment.slots[slot] = null
    recomputeStats()
}

/** 随机掉落一件尚未拥有的饰品 */
export function rollAccessoryDrop(): string | null {
    const pool = ACCESSORIES.filter(a => !equipment.owned.includes(a.id))
    if (!pool.length) return null
    return pool[Math.floor(Math.random() * pool.length)].id
}

export { UPGRADES }
