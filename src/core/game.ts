/**
 * 世界循环
 * 逻辑固定以 60Hz 步进（保证不同刷新率 / 帧率设置下游戏速度一致），
 * 渲染帧率受 setting.fps 限制。
 */
import { render } from './world'
import { onPressKey, player1 } from "./world"
import { player } from './entities/myself'
import { Enemy } from './entities/enemy'
import { setting } from './config'
var onrun = { "c": false }//是否在运行
var fps = setting.fps//帧率
const STEP = 1000 / 60
const MAX_STEPS = 4

var realTimefps = 0//实际fps
var lastCalledTime = 0 //上一帧渲染时间
var last = 0
var accumulator = 0
var stepCount = 0
var renderedFrames = 0
var rafId = 0
var running = false
var frame = { c: 0 }

/** 启动（或恢复）游戏循环 */
export function startLoop() {
    fps = setting.fps
    onrun.c = true
    last = performance.now()
    accumulator = 0
    lastCalledTime = 0
    renderedFrames = 0
    if (running) {
        return
    }
    running = true
    rafId = requestAnimationFrame(animloop)
}
/** 停止游戏循环 */
export function stopLoop() {
    onrun.c = false
}
export function toggleRun() {
    if (onrun.c) {
        stopLoop()
    } else {
        startLoop()
    }
}
function animloop() {
    if (!onrun.c) {
        running = false
        return
    }
    rafId = requestAnimationFrame(animloop)
    fps = setting.fps
    const now = performance.now()
    let elapsed = now - last
    last = now
    if (elapsed > 200) elapsed = 200
    accumulator += elapsed
    const renderEvery = Math.max(1, Math.round(60 / fps))
    let stepped = false
    let steps = 0
    while (accumulator >= STEP && steps < MAX_STEPS) {
        accumulator -= STEP
        steps++
        stepped = true
        frame.c = (frame.c + 1) % 60
        if (stepCount % renderEvery === 0) {
            render()//world.js中的渲染函数
            renderedFrames++
        }
        stepCount++
    }
    if (steps === MAX_STEPS) accumulator = 0
    if (stepped) {
        if (!lastCalledTime) {//计算实时帧率
            lastCalledTime = now
            renderedFrames = 0
            realTimefps = 0
            return
        }
        const span = now - lastCalledTime
        if (span >= 500) {
            realTimefps = Math.round(renderedFrames * 1000 / span)
            renderedFrames = 0
            lastCalledTime = now
        }
    }
}
// animloop();//开始

function showDebug(ctx: CanvasRenderingContext2D) {
    var fontSize = 25
    ctx.font = fontSize + "px Arial";
    ctx.shadowColor = "black";
    ctx.fillStyle = "black";
    var eachmsg = [
        "FPS: " + realTimefps,
        "按键：" + Array.from(onPressKey).join(","),
        "玩家信息------------",
        "   名称: " + player.names,
        "   基础移速: " + player.baseSpeed,
        "   实时移速: " + player.moveSpeed,
        "   移速加成: " + player.speedAdd,
        "   体力消耗速度: " + player.staminaBurnRate + "点每30帧",
        "   体力恢复速度: " + player.staminaRecoveryRate + "点每30帧",
        "   最大弹幕数: " + player.Maxshot,
        "   显示弹幕数：" + player.shootingList.length,
        "   射击间隔: " + player.ShootInterval + " ms",
        "   弹幕初速度损失: " + player.ShootspeedLose,
        "   是否无敌: " + player.isInvincible,
        "   冲刺冷却: " + player1.dashCooldown + " 帧",
        "世界信息------------",
        "   怪物数量: " + Enemy.list.length,
    ]
    eachmsg.forEach((msg, index) => {
        ctx.fillText(msg, 10, 200 + fontSize * index + 5)
    });

}

export { onrun, animloop, showDebug, fps, frame }
