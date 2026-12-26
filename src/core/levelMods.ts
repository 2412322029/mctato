/**
 * 关卡独特机制：每个关卡一套专属规则（按关卡序号 index 0~9 对应第 1~10 关）
 * - 时间驱动类（横风 / 沙暴）：房主与客机各自按本地时间计算，表现一致
 * - 房主模拟类（空投 / 召唤 / 幽灵增援 / 亡灵增援）：通过已有快照自动同步
 * - 本地结算类（黑暗矿洞 / 熔岩喷发）：各端根据关卡机制独立绘制与结算自身伤害
 */
import { reactive } from "vue"

export interface LevelMechanicDef {
    id: string
    name: string
    glyph: string
    color: string
    desc: string
}

export const LEVEL_MECHANICS: LevelMechanicDef[] = [
    { id: "supply", name: "补给空投", glyph: "投", color: "#4ade80", desc: "每 12 秒在玩家附近空投一份补给（治疗或法力）" },
    { id: "wind", name: "横风走廊", glyph: "风", color: "#7dd3fc", desc: "走廊里会周期刮起横向强风，同时推动玩家与敌人（留意 HUD 风向）" },
    { id: "sandstorm", name: "沙暴", glyph: "沙", color: "#fbbf24", desc: "每 22 秒刮起持续 7 秒的沙暴：视野压暗，敌人移速 +20%" },
    { id: "chain", name: "连锁引爆", glyph: "爆", color: "#fb923c", desc: "苦力怕爆炸会引爆范围内的其他苦力怕；苦力怕移速 +15%" },
    { id: "summon", name: "王者召唤", glyph: "召", color: "#a855f7", desc: "僵尸王存活时每 14 秒召唤 2 只随从" },
    { id: "dark", name: "黑暗矿洞", glyph: "暗", color: "#94a3b8", desc: "洞内一片漆黑：只能看清玩家周围一圈，小地图也不再显示远处敌人" },
    { id: "erupt", name: "熔岩喷发", glyph: "焰", color: "#f97316", desc: "熔岩池每 5 秒喷发：1 秒预警后对范围内所有单位造成 28 伤害" },
    { id: "ghost", name: "幽灵增援", glyph: "灵", color: "#a5f3fc", desc: "每 14 秒从暗处飘出 2 只幽灵追击玩家" },
    { id: "undead", name: "亡灵不息", glyph: "潮", color: "#c084fc", desc: "每 22 秒额外涌出一波增援，必须速战速决才能清场" },
    { id: "orbs", name: "终焉弹幕", glyph: "弹", color: "#f472b6", desc: "僵尸王每 6 秒释放一轮环形魔弹" },
]

/** 运行时状态（响应式，供 HUD 与渲染读取） */
export const levelMod = reactive({
    index: -1,
    id: "",
    windX: 0,
    windY: 0,
    sandstorm: false,
    sandLeft: 0,
    dark: false,
})

export function mechanicFor(levelIndex: number): LevelMechanicDef | null {
    if (levelIndex < 0 || levelIndex >= LEVEL_MECHANICS.length) return null
    return LEVEL_MECHANICS[levelIndex]
}

export function applyLevelMod(levelIndex: number) {
    const m = mechanicFor(levelIndex)
    levelMod.index = m ? levelIndex : -1
    levelMod.id = m ? m.id : ""
    levelMod.dark = !!m && m.id === "dark"
    levelMod.windX = 0
    levelMod.windY = 0
    levelMod.sandstorm = false
    levelMod.sandLeft = 0
}

export function hasMod(id: string): boolean {
    return levelMod.id === id
}

const WIND_PERIOD = 5200 // 半周期约 16 秒
const STORM_CYCLE = 22000 // 沙暴周期 22 秒
const STORM_TIME = 7000 // 持续 7 秒

/** 时间驱动机制：每帧调用（传入 performance.now()） */
export function tickLevelMod(now: number) {
    if (levelMod.id === "wind") {
        const s = Math.sin(now / WIND_PERIOD)
        const mag = Math.abs(s)
        const w = mag < 0.16 ? 0 : Math.sign(s) * Math.round((1.4 + 2.4 * mag) * 2) / 2
        levelMod.windX = w
        levelMod.windY = 0
    } else if (levelMod.windX !== 0 || levelMod.windY !== 0) {
        levelMod.windX = 0
        levelMod.windY = 0
    }
    if (levelMod.id === "sandstorm") {
        const t = ((now % STORM_CYCLE) + STORM_CYCLE) % STORM_CYCLE
        const active = t < STORM_TIME
        levelMod.sandstorm = active
        levelMod.sandLeft = active ? Math.ceil((STORM_TIME - t) / 1000) : 0
    } else if (levelMod.sandstorm) {
        levelMod.sandstorm = false
        levelMod.sandLeft = 0
    }
}
