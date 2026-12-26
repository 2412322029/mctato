import { reactive } from "vue"
import { mp } from "./remote"

export type GameStatus = "menu" | "playing" | "paused" | "dead" | "clear" | "levelup" | "bag" | "mpmenu"

export const gameState = reactive({
    status: "menu" as GameStatus,
    levelIndex: 0,
    levelName: "",
    kills: 0,
    totalEnemies: 0,
    enemiesLeft: 0,
    score: 0,
    time: 0, //关卡用时(秒)
    combo: 0, //当前连杀数
    comboTimer: 0, //连杀剩余帧数
})

/** 供 HUD 实时读取的玩家数值 */
export const hud = reactive({
    hp: 0,
    mp: 0,
    stamina: 0,
    bossName: "",
    bossCount: 0,
    bossHp: 0,
    bossMax: 0,
})

/** 本局成长数值（经验 / 等级），与 upgrades 的强化列表一起在重开一局时重置 */
export const runState = reactive({
    level: 1,
    xp: 0,
    xpNeed: 5,
    pendingLevels: 0, // 待处理的升级次数
})

/** 本次通关获得的天赋点与解锁的武器（结算界面展示用） */
export const metaReward = reactive({
    points: 0,
    unlockedWeapons: [] as string[],
})

/**
 * 世界模拟是否继续运转。
 * 联机中不能暂停：升级选强化、打开背包、打开菜单、阵亡时战斗都继续（玩家仍然会被攻击）。
 */
export function isSimLive(): boolean {
    const s = gameState.status
    if (s === "playing") return true
    if (!mp.playing) return false
    return s === "levelup" || s === "bag" || s === "mpmenu" || s === "dead"
}

/** 吸收经验宝石，返回是否触发了升级 */
export function addXp(value: number): boolean {
    if (value <= 0) return false
    runState.xp += value
    let leveled = false
    while (runState.xp >= runState.xpNeed) {
        runState.xp -= runState.xpNeed
        runState.level++
        runState.xpNeed = Math.round(runState.xpNeed * 1.26 + 2)
        runState.pendingLevels++
        leveled = true
    }
    return leveled
}

export function resetRunState() {
    runState.level = 1
    runState.xp = 0
    runState.xpNeed = 5
    runState.pendingLevels = 0
}

/** 关卡开场过渡 / 战备界面：每次进入关卡 seq 自增，LevelIntro 组件据此打开 */
export const levelIntro = reactive({
    seq: 0,
    index: 0,
    name: "",
    desc: "",
    difficulty: 1,
})

export function triggerLevelIntro(index: number, name: string, desc: string, difficulty: number) {
    levelIntro.index = index
    levelIntro.name = name
    levelIntro.desc = desc
    levelIntro.difficulty = difficulty
    levelIntro.seq++
}
