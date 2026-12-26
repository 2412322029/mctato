/**
 * 存档系统（localStorage）：
 * - 关卡解锁进度与最佳战绩
 * - 设置项（音量 / 帧率 / 自动射击）
 * - 当前一局（强化 / 饰品 / 等级经验 / 背包消耗品 / 所在关卡），刷新页面后可继续
 */
import { reactive } from "vue"
import { setting } from "./config"
import { gameState, metaReward, runState } from "./state"
import { runUpgrades, equipment, recomputeStats } from "./upgrades"
import { bagState } from "./bag"
import { stageMaps } from "./utils/stageloader"
import { setWeaponById, WEAPONS } from "./weapons"
import { mp } from "./remote"
import {
    addTalentPoints, exportTalents, loadTalents, resetTalents, setTalentOnChange,
    type TalentSaveData,
} from "./talents"
import {
    exportWeaponProgress, loadWeaponProgress, resetWeaponProgress, setWeaponProgressOnChange,
    setWeaponUnlockChecker, weaponUnlockedBy, type WeaponProgressSave, WEAPON_UNLOCKS,
} from "./weaponProgress"

const KEY = "mctato_save_v1"

export interface LevelRecord {
    cleared: boolean
    bestScore: number
    bestTime: number
    bestKills: number
}

export interface SavedRun {
    levelIndex: number
    owned: Record<string, number>
    equipment: { owned: string[]; slots: (string | null)[] }
    level: number
    xp: number
    xpNeed: number
    bag: Record<string, number>
    savedAt: number
}

export interface SaveData {
    version: number
    unlocked: number
    levels: Record<string, LevelRecord>
    settings: { volumes: number; fps: number; autoFire: boolean; weapon: string }
    run: SavedRun | null
    totals: { kills: number; runs: number }
    talents: TalentSaveData
    weapons: WeaponProgressSave
}

function defaultData(): SaveData {
    return {
        version: 3,
        unlocked: 0,
        levels: {},
        settings: { volumes: 0.5, fps: 60, autoFire: true, weapon: "orb" },
        run: null,
        totals: { kills: 0, runs: 0 },
        talents: { points: 0, earned: 0, owned: {}, abilities: {}, ability: "", legacy: "" },
        weapons: { xp: {} },
    }
}

function readStorage(): SaveData {
    try {
        const raw = localStorage.getItem(KEY)
        if (!raw) return defaultData()
        const d = JSON.parse(raw)
        const base = defaultData()
        return {
            version: 3,
            unlocked: typeof d.unlocked === "number" ? d.unlocked : 0,
            levels: d.levels && typeof d.levels === "object" ? d.levels : {},
            settings: { ...base.settings, ...(d.settings ?? {}) },
            run: d.run && typeof d.run === "object" ? d.run : null,
            totals: { ...base.totals, ...(d.totals ?? {}) },
            talents: d.talents && typeof d.talents === "object" ? d.talents : base.talents,
            weapons: d.weapons && typeof d.weapons === "object" ? d.weapons : base.weapons,
        }
    } catch {
        return defaultData()
    }
}

export const saveState = reactive<SaveData>(readStorage())
loadTalents(saveState.talents)
// 天赋点 / 能力 / 传承变化时立即写入存档
setTalentOnChange(() => {
    saveState.talents = exportTalents()
    persist()
})
loadWeaponProgress(saveState.weapons)
// 武器解锁检查：依据已通关关卡数与累计击杀
setWeaponUnlockChecker((id: string) => weaponUnlockedBy(id, clearedCount(), saveState.totals.kills))
setWeaponProgressOnChange(() => {
    saveState.weapons = exportWeaponProgress()
    persist()
})

// 恢复上次保存的设置
Object.assign(setting, {
    volumes: Number(saveState.settings.volumes),
    fps: Number(saveState.settings.fps),
    autoFire: !!saveState.settings.autoFire,
})
// 恢复上次选用的武器（必须在本次赋值之后，且解锁检查已就绪）
setWeaponById(typeof saveState.settings.weapon === "string" ? saveState.settings.weapon : setting.weapon)
// 把永久天赋应用到玩家基础属性（主菜单属性页读取的就是含天赋的数值）
recomputeStats()

/** 已通关的不同关卡数量 */
export function clearedCount(): number {
    let n = 0
    for (const key of Object.keys(saveState.levels)) {
        if (saveState.levels[key]?.cleared) n++
    }
    return n
}

/** 当前已解锁的武器 id 列表 */
export function unlockedWeapons(): string[] {
    const cleared = clearedCount()
    const kills = saveState.totals.kills
    return WEAPONS.map(w => w.id).filter(id => weaponUnlockedBy(id, cleared, kills))
}

export function persist() {
    try {
        localStorage.setItem(KEY, JSON.stringify({
            version: saveState.version,
            unlocked: saveState.unlocked,
            levels: saveState.levels,
            settings: saveState.settings,
            run: saveState.run,
            totals: saveState.totals,
            talents: exportTalents(),
            weapons: exportWeaponProgress(),
        }))
    } catch {
        // 无痕模式 / 存储被禁用时忽略
    }
}

export function saveSettings() {
    saveState.settings.volumes = setting.volumes
    saveState.settings.fps = setting.fps
    saveState.settings.autoFire = setting.autoFire
    saveState.settings.weapon = setting.weapon
    persist()
}

export function isUnlocked(index: number): boolean {
    return index <= saveState.unlocked
}

export function getRecord(index: number): LevelRecord {
    return saveState.levels[String(index)] ?? { cleared: false, bestScore: 0, bestTime: 0, bestKills: 0 }
}

export function recordClear(index: number, score: number, time: number, kills: number) {
    const prev = getRecord(index)
    const beforeUnlocked = unlockedWeapons()
    saveState.levels[String(index)] = {
        cleared: true,
        bestScore: Math.max(prev.bestScore, score),
        bestTime: prev.bestTime > 0 ? Math.min(prev.bestTime, time) : time,
        bestKills: Math.max(prev.bestKills, kills),
    }
    const lastIndex = stageMaps.maplist.length - 1
    saveState.unlocked = Math.max(saveState.unlocked, Math.min(lastIndex, index + 1))
    saveState.totals.kills += kills
    // 天赋点：首次通关获得与关卡难度星级等量的点数，重复通关 +1
    const diff = Math.max(1, Math.min(5, stageMaps.maplist[index]?.difficulty ?? 1))
    const gained = prev.cleared ? 1 : diff
    metaReward.points = gained
    addTalentPoints(gained)
    // 武器逐步解锁：记录本次新解锁的武器
    const afterUnlocked = unlockedWeapons()
    metaReward.unlockedWeapons = afterUnlocked.filter(id => !beforeUnlocked.includes(id))
    persist()
}

const SAVEABLE = ["playing", "levelup", "bag", "paused", "dead", "clear"]

/** 将当前这一局写入存档（levelOverride 用于通关后把进度记到下一关） */
export function saveRun(levelOverride?: number) {
    if (mp.playing) return // 联机对局不覆盖单机存档
    if (!SAVEABLE.includes(gameState.status)) return
    const levelIndex = levelOverride !== undefined ? levelOverride : gameState.levelIndex
    saveState.run = {
        levelIndex,
        owned: { ...runUpgrades.owned },
        equipment: { owned: [...equipment.owned], slots: [...equipment.slots] },
        level: runState.level,
        xp: runState.xp,
        xpNeed: runState.xpNeed,
        bag: { ...bagState.counts },
        savedAt: Date.now(),
    }
    persist()
}

export function clearRunSave() {
    saveState.run = null
    persist()
}

export function resetSave() {
    saveState.unlocked = 0
    saveState.levels = {}
    saveState.run = null
    saveState.totals.kills = 0
    saveState.totals.runs = 0
    resetTalents()
    saveState.talents = exportTalents()
    resetWeaponProgress()
    saveState.weapons = exportWeaponProgress()
    persist()
}

export function startRunCounter() {
    saveState.totals.runs++
    metaReward.points = 0
    metaReward.unlockedWeapons = []
    persist()
}

if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", () => {
        if (!["playing", "paused", "levelup", "bag", "dead", "clear"].includes(gameState.status)) return
        if (gameState.status === "clear") {
            // 通关画面刷新后，继续游戏应直接进入下一关
            saveRun(Math.min(stageMaps.maplist.length - 1, gameState.levelIndex + 1))
        } else {
            saveRun()
        }
    })
}
