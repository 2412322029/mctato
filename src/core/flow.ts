/**
 * 游戏流程：开始 / 继续 / 暂停 / 菜单 / 选关 / 背包
 */
import $ from "jquery"
import { startLoop, stopLoop } from "./game"
import { gameState, runState } from "./state"
import { Stage } from "./stage"
import { resetMouse } from "./input"
import { resetUpgrades, restoreRun } from "./upgrades"
import { resetBag, setBagCounts } from "./bag"
import { saveRun, saveState, isUnlocked, startRunCounter } from "./save"
import { stageMaps } from "./utils/stageloader"
import { net, leaveRoom } from "./net"
import { mp } from "./remote"

function hideCover() {
    $("#cover").fadeOut({ duration: 300 })
}

/** 开始新的一局（清空强化、饰品、背包） */
export function newGame() {
    if (gameState.status === "playing" || gameState.status === "levelup" || gameState.status === "bag") return
    if (net.room) leaveRoom() // 单人开局前退出联机房间
    resetUpgrades()
    resetBag()
    saveState.run = null
    hideCover()
    Stage.play(0)
    startRunCounter()
}

/** 从主菜单继续上次保存的一局，成功返回 true */
export function continueSavedRun(): boolean {
    const run = saveState.run
    if (!run) return false
    if (net.room) leaveRoom()
    resetUpgrades()
    resetBag()
    restoreRun(run.owned ?? {}, run.equipment?.owned ?? [], run.equipment?.slots ?? [null, null, null])
    setBagCounts(run.bag ?? {})
    runState.level = run.level || 1
    runState.xp = run.xp || 0
    runState.xpNeed = run.xpNeed || 5
    runState.pendingLevels = 0
    const idx = Math.max(0, Math.min(stageMaps.maplist.length - 1, run.levelIndex ?? 0))
    hideCover()
    Stage.play(idx)
    return true
}

export function startGame() {
    const s = gameState.status
    if (s === "menu") {
        if (net.room) leaveRoom()
        // 主菜单直接开始：有存档则继续，否则新开一局
        if (saveState.run && continueSavedRun()) return
        newGame()
        return
    }
    if (s === "mpmenu") {
        // 联机菜单：世界一直在运行，关闭菜单即可回到战场
        hideCover()
        gameState.status = "playing"
        return
    }
    if (s != "paused") {
        return
    }
    // 联机大厅回到封面时自动退出房间
    if (net.room && !mp.playing) leaveRoom()
    hideCover()
    gameState.status = "playing"
    startLoop()
    saveRun()
}

export function showMenu() {
    resetMouse()
    if (mp.playing) {
        // 联机中不能暂停世界：打开菜单/背包时战斗继续（玩家仍然会被攻击，不再无敌）
        if (gameState.status === "playing") {
            gameState.status = "mpmenu"
            $("#cover").fadeIn({ duration: 300 })
        }
        return
    }
    if (gameState.status == "playing") {
        stopLoop()
        gameState.status = "paused"
        saveRun()
    } else if (gameState.status == "dead" || gameState.status == "clear") {
        // 死亡/通关后回到菜单，先把关卡重置为初始状态
        Stage.load(gameState.levelIndex)
        gameState.status = "paused"
        saveRun()
    }
    $("#cover").fadeIn({ duration: 300 })
}

export function togglePause() {
    if (gameState.status === "bag") {
        toggleBag()
        return
    }
    // 只有对局中才会被 ESC 暂停 / 恢复；主菜单、结算界面按 ESC 不再误触发开局
    // 升级选强化是模态流程，按 ESC 不打开菜单，避免选到一半丢失这次强化
    if (gameState.status == "playing") {
        showMenu()
    } else if (gameState.status == "paused" || gameState.status == "mpmenu") {
        startGame()
    }
}

export function playLevel(index: number) {
    if (!isUnlocked(index)) return
    if (net.room) leaveRoom()
    resetUpgrades()
    resetBag()
    saveState.run = null
    hideCover()
    Stage.play(index)
    startRunCounter()
}

/** 打开 / 关闭背包（单人打开时暂停；联机中不暂停世界，避免无敌） */
export function toggleBag() {
    if (gameState.status === "playing") {
        resetMouse()
        gameState.status = "bag"
        if (!mp.playing) stopLoop()
        saveRun()
    } else if (gameState.status === "bag") {
        gameState.status = "playing"
        if (!mp.playing) startLoop()
    }
}
