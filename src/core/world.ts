/**
 * 物体绘制
 */
var canvas = document.getElementById('canvas') as HTMLCanvasElement;//获取画布元素
var ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
import { player } from "./entities/myself"
import { config, even, setting, WORLD, RENDER_SCALE } from "./config"
import { frame, showDebug, stopLoop } from "./game";
import { Stage } from "./stage";
import { hud, gameState, runState } from "./state";
import { Effects } from "./effects";
import { items } from "./entities/Items";
import { mouse } from "./input";
import { Enemy } from "./entities/enemy";
import { Wall } from "./entities/wall";
import { traps, TRAP_COLOR } from "./entities/traps";
import { props, PROP_STYLE } from "./entities/props";
import { camera, updateCamera, updateShake, shake, VIEW_W, VIEW_H } from "./camera";
import * as Upgrades from "./upgrades";
import * as Bag from "./bag";
import * as Save from "./save";
import * as Weapons from "./weapons";
import * as Talents from "./talents";
import * as Ability from "./ability";
import * as WeaponProgress from "./weaponProgress";
import * as LevelMods from "./levelMods";
import { levelMod } from "./levelMods";
import { ebulletDebug } from "./entities/ebullets";
import { mp, remotePlayers, drawRemotePlayers } from "./remote";
import { netHostTick, net, netDebug } from "./net";
export var onPressKey = new Set()//处于按下状态的按键

// 移动端降低画布内部分辨率（逻辑坐标仍为 2000x1125，渲染时统一缩放）
if (RENDER_SCALE !== 1) {
    canvas.width = Math.round(VIEW_W * RENDER_SCALE)
    canvas.height = Math.round(VIEW_H * RENDER_SCALE)
}

var player1 = Stage.init()//场景初始化

var playerspeedcontrol = {
    vx: 0,
    vy: 0,
    set(vx: number, vy: number) {
        playerspeedcontrol.vx = vx
        playerspeedcontrol.vy = vy
    }
}
var catapultspeedcontrol = {
    vx: 0,
    vy: 0,
    on: false,
    speed: 0,
    set(vx: number, vy: number) {
        catapultspeedcontrol.vx = vx
        catapultspeedcontrol.vy = vy
    }
}

/** ---------------- 风格化场景美术：按关卡主题程序化生成像素风地表（不使用旧背景图） ---------------- */
interface GroundTheme {
    base: string[]      // 地块底色
    grout: string       // 砖缝
    accent: string      // 草簇 / 雪堆 / 矿点等点缀
    detail: string      // 裂纹 / 碎石
    border: string      // 场地边框
    glow?: string       // 发光裂纹（熔岩 / 虚空 / 矿脉）
    decor: "grass" | "sand" | "snow" | "lava" | "void" | "ore"
}

const GROUND_THEMES: GroundTheme[] = [
    {
        base: ["#4d7c3c", "#55853f", "#467238", "#5d8f45"],
        grout: "rgba(20,40,16,0.28)", accent: "rgba(150,200,95,0.62)", detail: "rgba(28,52,22,0.5)",
        border: "#26301f", decor: "grass",
    },
    {
        base: ["#c2a061", "#cfa968", "#b89552", "#d8b673"],
        grout: "rgba(96,64,26,0.3)", accent: "rgba(248,230,186,0.55)", detail: "rgba(122,86,40,0.46)",
        border: "#4a3a22", decor: "sand",
    },
    {
        base: ["#cfdde8", "#dde9f2", "#c2d3e0", "#edf4fa"],
        grout: "rgba(96,126,156,0.26)", accent: "rgba(255,255,255,0.9)", detail: "rgba(122,152,182,0.42)",
        border: "#34465a", decor: "snow",
    },
    {
        base: ["#5b2a28", "#6b322d", "#4c2222", "#7a3a30"],
        grout: "rgba(20,6,6,0.42)", accent: "rgba(251,146,60,0.55)", detail: "rgba(28,10,8,0.55)",
        border: "#1f1210", glow: "#fb923c", decor: "lava",
    },
    {
        base: ["#2c2749", "#352f57", "#252042", "#3d3663"],
        grout: "rgba(8,6,22,0.46)", accent: "rgba(196,181,253,0.6)", detail: "rgba(10,8,28,0.5)",
        border: "#0d0a1a", glow: "#a78bfa", decor: "void",
    },
    {
        base: ["#4a4f5c", "#565c6b", "#3f4450", "#626878"],
        grout: "rgba(10,12,18,0.36)", accent: "rgba(253,224,71,0.6)", detail: "rgba(18,20,28,0.52)",
        border: "#1b1e26", glow: "#fde047", decor: "ore",
    },
]

/** 预渲染的整张场景底图（像素风地块、装饰、边框与压暗） */
let worldCanvas: HTMLCanvasElement | null = null
let builtThemeKey = ""

function buildWorldCanvas(themeIdx: number) {
    const T = GROUND_THEMES[themeIdx % GROUND_THEMES.length]
    const c = document.createElement("canvas")
    c.width = WORLD.W
    c.height = WORLD.H
    const g = c.getContext("2d")!
    g.imageSmoothingEnabled = false
    const seedBase = 7919 + themeIdx * 131
    let seed = seedBase
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
    const pick = <A,>(arr: A[]) => arr[Math.floor(rnd() * arr.length)]

    // 1) 像素地块：90px 大砖，每块再切成 15px 像素小块做明暗变化
    const TILE = 90
    const PX = 15
    const cols = Math.ceil(WORLD.W / TILE)
    const rows = Math.ceil(WORLD.H / TILE)
    for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
            const x0 = tx * TILE
            const y0 = ty * TILE
            const base = pick(T.base)
            g.fillStyle = base
            g.fillRect(x0, y0, TILE, TILE)
            // 像素噪点：每块随机挑 4~7 个小格叠亮 / 叠暗
            const n = 4 + Math.floor(rnd() * 4)
            for (let k = 0; k < n; k++) {
                const px = x0 + Math.floor(rnd() * 6) * PX
                const py = y0 + Math.floor(rnd() * 6) * PX
                const light = rnd() < 0.45
                g.fillStyle = light ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.075)"
                g.fillRect(px, py, PX * (1 + Math.floor(rnd() * 2)), PX)
            }
            // 砖缝
            g.fillStyle = T.grout
            g.fillRect(x0, y0, TILE, 3)
            g.fillRect(x0, y0, 3, TILE)
        }
    }

    // 2) 主题装饰
    const decorCount = T.decor === "void" ? 90 : T.decor === "snow" ? 300 : 420
    for (let i = 0; i < decorCount; i++) {
        const x = 120 + rnd() * (WORLD.W - 240)
        const y = 120 + rnd() * (WORLD.H - 240)
        if (T.decor === "grass") {
            // 草丛 / 小花
            if (rnd() < 0.72) {
                g.fillStyle = T.accent
                for (let k = 0; k < 3; k++) g.fillRect(Math.round(x + (k - 1) * 7), Math.round(y - 8 - rnd() * 8), 5, 12 + rnd() * 8)
                g.fillStyle = T.detail
                g.fillRect(Math.round(x - 13), Math.round(y + 6), 26, 4)
            } else {
                const colors = ["#fde047", "#f472b6", "#ffffff", "#fb923c"]
                g.fillStyle = colors[Math.floor(rnd() * colors.length)]
                g.fillRect(Math.round(x), Math.round(y), 6, 6)
                g.fillRect(Math.round(x - 6), Math.round(y - 6), 6, 6)
                g.fillRect(Math.round(x + 6), Math.round(y - 6), 6, 6)
                g.fillRect(Math.round(x - 6), Math.round(y + 6), 6, 6)
                g.fillStyle = "#facc15"
                g.fillRect(Math.round(x), Math.round(y), 6, 6)
            }
        } else if (T.decor === "sand") {
            // 砂岩波纹 / 碎石
            g.fillStyle = rnd() < 0.5 ? T.accent : T.detail
            const w = 24 + rnd() * 50
            g.fillRect(Math.round(x), Math.round(y), w, 5)
            g.fillRect(Math.round(x + 8), Math.round(y + 10), w * 0.6, 5)
        } else if (T.decor === "snow") {
            // 雪堆与冰晶
            g.fillStyle = rnd() < 0.75 ? T.accent : T.detail
            const r = 10 + rnd() * 26
            g.beginPath()
            g.ellipse(x, y, r * 1.5, r * 0.7, rnd() * Math.PI, 0, Math.PI * 2)
            g.fill()
            if (rnd() < 0.12) {
                g.fillStyle = "#bfdbfe"
                g.fillRect(Math.round(x - 3), Math.round(y - 16), 6, 20)
                g.fillRect(Math.round(x - 10), Math.round(y - 8), 20, 6)
            }
        } else if (T.decor === "lava") {
            // 发光熔岩裂纹
            if (rnd() < 0.42) {
                g.strokeStyle = T.glow ?? "#fb923c"
                g.globalAlpha = 0.35 + rnd() * 0.35
                g.lineWidth = 3 + rnd() * 3
                g.beginPath()
                let cx = x
                let cy = y
                g.moveTo(cx, cy)
                for (let k = 0; k < 4; k++) {
                    cx += (rnd() - 0.5) * 70
                    cy += (rnd() - 0.5) * 60
                    g.lineTo(cx, cy)
                }
                g.stroke()
                g.globalAlpha = 1
            } else {
                g.fillStyle = T.detail
                g.fillRect(Math.round(x), Math.round(y), 10 + rnd() * 26, 8 + rnd() * 14)
                g.fillStyle = "rgba(255,180,120,0.14)"
                g.fillRect(Math.round(x + 4), Math.round(y + 2), 10, 6)
            }
        } else if (T.decor === "void") {
            // 末地星点与紫珀晶簇
            if (rnd() < 0.55) {
                g.fillStyle = T.accent
                g.globalAlpha = 0.35 + rnd() * 0.45
                const s = 4 + rnd() * 6
                g.fillRect(Math.round(x), Math.round(y), s, s)
                g.globalAlpha = 1
            } else {
                g.fillStyle = "rgba(76,63,120,0.55)"
                const s = 16 + rnd() * 22
                g.fillRect(Math.round(x), Math.round(y), s, s)
                g.fillStyle = "rgba(196,181,253,0.35)"
                g.fillRect(Math.round(x + 3), Math.round(y + 3), s * 0.4, s * 0.4)
            }
        } else if (T.decor === "ore") {
            // 岩层矿脉：金色 / 蓝色矿点
            g.fillStyle = T.detail
            g.fillRect(Math.round(x), Math.round(y), 26 + rnd() * 34, 16 + rnd() * 20)
            if (rnd() < 0.35) {
                g.fillStyle = rnd() < 0.6 ? (T.glow ?? "#fde047") : "#7dd3fc"
                g.globalAlpha = 0.75
                g.fillRect(Math.round(x + 6), Math.round(y + 5), 8, 8)
                g.fillRect(Math.round(x + 17), Math.round(y + 12), 6, 6)
                g.globalAlpha = 1
            }
        }
    }

    // 3) 裂缝（各主题通用）
    g.lineWidth = 2
    for (let i = 0; i < 56; i++) {
        let x = 150 + rnd() * (WORLD.W - 300)
        let y = 150 + rnd() * (WORLD.H - 300)
        g.strokeStyle = T.decor === "snow" ? "rgba(90,120,160,0.35)" : T.detail
        g.beginPath()
        g.moveTo(x, y)
        for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 56; y += (rnd() - 0.5) * 56; g.lineTo(x, y) }
        g.stroke()
    }

    // 4) 场地边框：像素石块围边
    const B = 90
    g.fillStyle = T.border
    g.fillRect(0, 0, WORLD.W, B)
    g.fillRect(0, WORLD.H - B, WORLD.W, B)
    g.fillRect(0, 0, B, WORLD.H)
    g.fillRect(WORLD.W - B, 0, B, WORLD.H)
    for (let x = 0; x < WORLD.W; x += 60) {
        for (const y of [0, WORLD.H - B]) {
            if (((x / 60) | 0) % 2 === 0) { g.fillStyle = "rgba(255,255,255,0.05)"; g.fillRect(x, y, 60, B) }
        }
    }
    for (let y = 0; y < WORLD.H; y += 60) {
        for (const x of [0, WORLD.W - B]) {
            if (((y / 60) | 0) % 2 === 0) { g.fillStyle = "rgba(255,255,255,0.05)"; g.fillRect(x, y, B, 60) }
        }
    }
    g.strokeStyle = "rgba(255,255,255,0.1)"
    g.lineWidth = 6
    g.strokeRect(B, B, WORLD.W - B * 2, WORLD.H - B * 2)

    // 5) 四周压暗的暗角
    const grad = g.createRadialGradient(WORLD.W / 2, WORLD.H / 2, WORLD.H * 0.36, WORLD.W / 2, WORLD.H / 2, WORLD.W * 0.63)
    grad.addColorStop(0, "rgba(0,0,0,0)")
    grad.addColorStop(1, "rgba(0,0,0,0.42)")
    g.fillStyle = grad
    g.fillRect(0, 0, WORLD.W, WORLD.H)
    worldCanvas = c
    builtThemeKey = String(themeIdx % GROUND_THEMES.length)
}

/** 每关对应的场景主题索引（0 草原 / 1 砂岩 / 2 雪原 / 3 下界 / 4 末地 / 5 矿洞） */
const LEVEL_THEMES = [0, 5, 1, 3, 4, 5, 3, 2, 1, 4]
function themeForLevel(levelIndex: number): number {
    if (levelIndex >= 0 && levelIndex < LEVEL_THEMES.length) return LEVEL_THEMES[levelIndex]
    return ((levelIndex % GROUND_THEMES.length) + GROUND_THEMES.length) % GROUND_THEMES.length
}

/** 场地背景：按当前关卡主题绘制（关卡切换时自动重建） */
function drawBackground() {
    const themeIdx = themeForLevel(gameState.levelIndex)
    const key = String(themeIdx)
    if (!worldCanvas || builtThemeKey !== key) {
        buildWorldCanvas(themeIdx)
    }
    if (worldCanvas) {
        // 只拷贝当前镜头可见区域（四周多留 24px 余量，镜头震动时不露黑边），避免每帧整张 3600x2025 底图的裁剪开销
        const PAD = 24
        const sx = Math.max(0, Math.floor(camera.x) - PAD)
        const sy = Math.max(0, Math.floor(camera.y) - PAD)
        const sw = Math.min(VIEW_W + PAD * 2, WORLD.W - sx)
        const sh = Math.min(VIEW_H + PAD * 2, WORLD.H - sy)
        if (sw > 0 && sh > 0) ctx.drawImage(worldCanvas, sx, sy, sw, sh, sx, sy, sw, sh)
    } else {
        ctx.fillStyle = GROUND_THEMES[themeIdx].base[0]
        ctx.fillRect(0, 0, WORLD.W, WORLD.H)
    }
}

/** 缓慢漂浮的尘埃光点，让场景更有生气 */
function spawnAmbient() {
    if (frame.c % 12 !== 0) return
    const x = camera.x + Math.random() * VIEW_W
    const y = camera.y + Math.random() * VIEW_H
    Effects.burst(x, y, 1, Math.random() < 0.5 ? "#fde68a" : "#93c5fd", {
        speed: 0.35, speedMin: 0.6, life: 80, size: 4, friction: 1, shape: "circle", additive: true, glow: true,
    })
}

let atmosphereGrad: CanvasGradient | null = null
/** 屏幕四周的暗角，增强氛围 */
function drawAtmosphere() {
    if (!atmosphereGrad) {
        const g = ctx.createRadialGradient(1000, 562, 520, 1000, 562, 1180)
        g.addColorStop(0, "rgba(0,0,0,0)")
        g.addColorStop(1, "rgba(0,0,0,0.34)")
        atmosphereGrad = g
    }
    ctx.save()
    ctx.fillStyle = atmosphereGrad
    ctx.fillRect(0, 0, VIEW_W, VIEW_H)
    ctx.restore()
}

/** 鼠标准星（屏幕空间：mouse 存的已经是视口坐标） */
function drawCrosshair() {
    if (gameState.status !== "playing") return
    const x = mouse.x
    const y = mouse.y
    const active = mouse.down
    ctx.save()
    ctx.translate(x, y)
    ctx.strokeStyle = active ? "#f87171" : "#7dd3fc"
    ctx.lineWidth = 3
    const r = active ? 14 : 11
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-r - 9, 0); ctx.lineTo(-r + 3, 0)
    ctx.moveTo(r - 3, 0); ctx.lineTo(r + 9, 0)
    ctx.moveTo(0, -r - 9); ctx.lineTo(0, -r + 3)
    ctx.moveTo(0, r - 3); ctx.lineTo(0, r + 9)
    ctx.stroke()
    ctx.fillStyle = ctx.strokeStyle
    ctx.beginPath()
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
}

/** 小地图（右下角） */
function drawMinimap() {
    const s = gameState.status
    const show = s === "playing" || s === "levelup" || (mp.playing && (s === "bag" || s === "mpmenu" || s === "dead"))
    if (!show) return
    const mw = 200
    const mh = Math.round(mw * WORLD.H / WORLD.W)
    const x0 = VIEW_W - 18 - mw
    const y0 = VIEW_H - 18 - mh
    const sx = mw / WORLD.W
    const sy = mh / WORLD.H
    ctx.save()
    ctx.fillStyle = "rgba(10,12,18,0.72)"
    ctx.fillRect(x0 - 6, y0 -6, mw + 12, mh + 12)
    ctx.strokeStyle = "rgba(255,255,255,0.2)"
    ctx.lineWidth = 2
    ctx.strokeRect(x0 - 6, y0 - 6, mw + 12, mh + 12)
    // 陷阱
    for (const t of traps.list) {
        ctx.fillStyle = TRAP_COLOR[t.type]
        ctx.globalAlpha = 0.65
        ctx.beginPath()
        ctx.arc(x0 + t.x * sx, y0 + t.y * sy, Math.max(3, t.r * sx), 0, Math.PI * 2)
        ctx.fill()
    }
    ctx.globalAlpha = 1
    // 墙
    ctx.fillStyle = "rgba(226,232,240,0.8)"
    for (const w of Wall.walllist as any[]) {
        ctx.fillRect(x0 + (w.x - w.w / 2) * sx, y0 + (w.y - w.h / 2) * sy, Math.max(2, w.w * sx), Math.max(2, w.h * sy))
    }
    // 道具
    for (const p of props.list) {
        ctx.fillStyle = PROP_STYLE[p.type].color
        ctx.fillRect(x0 + p.x * sx - 2, y0 + p.y * sy - 2, 4, 4)
    }
    // 敌人
    ctx.fillStyle = "#f87171"
    for (const e of Enemy.list) {
        if (!e.alive) continue
        // 黑暗矿洞：小地图不显示视野外的敌人
        if (levelMod.dark && Math.hypot(e.x - player1.x, e.y - player1.y) > 760) continue
        ctx.beginPath()
        ctx.arc(x0 + e.x * sx, y0 + e.y * sy, 2.2, 0, Math.PI * 2)
        ctx.fill()
    }
    // 玩家
    ctx.fillStyle = "#22d3ee"
    ctx.beginPath()
    ctx.arc(x0 + player1.x * sx, y0 + player1.y * sy, 3.6, 0, Math.PI * 2)
    ctx.fill()
    // 队友
    for (const rp of remotePlayers.values()) {
        if (!rp.seen) continue
        ctx.fillStyle = rp.color
        ctx.globalAlpha = rp.alive ? 1 : 0.4
        ctx.beginPath()
        ctx.arc(x0 + rp.x * sx, y0 + rp.y * sy, 3.2, 0, Math.PI * 2)
        ctx.fill()
    }
    ctx.globalAlpha = 1
    // 当前视野框
    ctx.strokeStyle = "rgba(255,255,255,0.55)"
    ctx.lineWidth = 1.5
    ctx.strokeRect(x0 + camera.x * sx, y0 + camera.y * sy, VIEW_W * sx, VIEW_H * sy)
    ctx.restore()
}

/** 黑暗矿洞机制：以玩家为中心的视野范围，圈外压暗 */
function drawDarkness() {
    const g = ctx.createRadialGradient(player1.x, player1.y, 230, player1.x, player1.y, 760)
    g.addColorStop(0, "rgba(4,7,14,0)")
    g.addColorStop(0.55, "rgba(4,7,14,0.55)")
    g.addColorStop(1, "rgba(4,7,14,0.94)")
    ctx.save()
    ctx.fillStyle = g
    ctx.fillRect(camera.x - 30, camera.y - 30, VIEW_W + 60, VIEW_H + 60)
    // 矿灯暖光
    const lamp = ctx.createRadialGradient(player1.x, player1.y, 0, player1.x, player1.y, 240)
    lamp.addColorStop(0, "rgba(253,230,138,0.16)")
    lamp.addColorStop(1, "rgba(253,230,138,0)")
    ctx.fillStyle = lamp
    ctx.fillRect(camera.x - 30, camera.y - 30, VIEW_W + 60, VIEW_H + 60)
    ctx.restore()
}

let sandstormGrad: CanvasGradient | null = null
/** 沙暴机制：屏幕空间的沙尘压暗与流线 */
function drawSandstorm() {
    const t = performance.now()
    if (!sandstormGrad) {
        const g = ctx.createLinearGradient(0, 0, VIEW_W, 0)
        g.addColorStop(0, "rgba(196,150,70,0.32)")
        g.addColorStop(0.5, "rgba(214,170,90,0.18)")
        g.addColorStop(1, "rgba(196,150,70,0.32)")
        sandstormGrad = g
    }
    ctx.save()
    ctx.fillStyle = sandstormGrad
    ctx.fillRect(0, 0, VIEW_W, VIEW_H)
    ctx.strokeStyle = "rgba(253,230,138,0.28)"
    ctx.lineWidth = 3
    ctx.lineCap = "round"
    for (let i = 0; i < 26; i++) {
        const seed = i * 137.5
        const y = ((seed * 7.3 + t * 0.06 * (0.6 + (i % 5) * 0.14)) % (VIEW_H + 120)) - 60
        const x = ((seed * 13.7 + t * (0.5 + (i % 4) * 0.22)) % (VIEW_W + 320)) - 160
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + 70 + (i % 3) * 34, y + 8)
        ctx.stroke()
    }
    ctx.restore()
}

let vignetteGrad: CanvasGradient | null = null
/** 受击红屏 / 低血量警告（缓存渐变，每帧只改透明度） */
function drawVignette(alpha: number) {
    if (alpha <= 0) return
    if (!vignetteGrad) {
        const g = ctx.createRadialGradient(1000, 562, 420, 1000, 562, 1150)
        g.addColorStop(0, "rgba(239,68,68,0)")
        g.addColorStop(1, "rgba(239,68,68,1)")
        vignetteGrad = g
    }
    ctx.save()
    ctx.globalAlpha = Math.min(1, alpha)
    ctx.fillStyle = vignetteGrad
    ctx.fillRect(0, 0, VIEW_W, VIEW_H)
    ctx.restore()
}

//渲染函数
function render() {
    ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0)
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);//清除上一帧画面
    // 联机中升级/背包/菜单/阵亡时世界仍在运转，镜头继续跟随
    const liveView = gameState.status === "playing" || gameState.status === "levelup"
        || (mp.playing && (gameState.status === "bag" || gameState.status === "mpmenu" || gameState.status === "dead"))
    if (liveView) {
        updateCamera(player1.x, player1.y)
    }
    updateShake()
    ctx.save()
    ctx.translate(-Math.round(camera.x + shake.x), -Math.round(camera.y + shake.y))

    drawBackground()
    Stage.run()//场景开始
    // 联机：房主广播世界快照，双方绘制队友
    if (mp.playing && mp.host) netHostTick()
    if (mp.playing) drawRemotePlayers(ctx)
    if (gameState.status === "playing") spawnAmbient()

    // 右摇杆只提供瞄准方向，射击统一走 player.shoot()（与武器射速/耗蓝一致）
    if (!even.showcontroler
        && !onPressKey.has("a")
        && !onPressKey.has("w")
        && !onPressKey.has("s")
        && !onPressKey.has("d")) {
        playerspeedcontrol.set(0, 0)
    }
    // 横风走廊机制：横风同时推动玩家；联机阵亡后的幽灵行动更快，方便观战
    const ghostMul = mp.playing && !player1.alive ? 1.7 : 1
    player1.move(
        Math.round(playerspeedcontrol.vx * ghostMul + Math.round(levelMod.windX)),
        Math.round(playerspeedcontrol.vy * ghostMul + Math.round(levelMod.windY)),
    )
    // 黑暗矿洞机制：视野外的世界压暗
    if (levelMod.dark) drawDarkness()

    ctx.restore()

    // 屏幕空间叠加层（不受摄像机影响）
    if (levelMod.sandstorm) drawSandstorm()
    if (liveView) drawAtmosphere()
    if (even.userAgent_pc) drawCrosshair()
    if (player1.alive && gameState.status === "playing") {
        if (player.hurtFlash > 0) {
            drawVignette(Math.min(1, player.hurtFlash / 14) * 0.45)
        } else if (player1.HP / player.MaxHP < 0.3) {
            const pulse = 0.5 + 0.5 * Math.sin(frame.c / 60 * Math.PI * 2 * 1.5)
            drawVignette(0.1 + 0.12 * pulse)
        }
    }
    drawMinimap()

    if (config.showdebug) {
        showDebug(ctx)
    }
    hud.hp = Math.max(0, Math.ceil(player1.HP))
    hud.mp = Math.max(0, Math.ceil(player1.MP))
    hud.stamina = Math.max(0, Math.ceil(player1.stamina))
    // Boss 血条（联机客机读取房主同步来的镜像）
    let bossCount = 0
    let bossHp = 0
    let bossMax = 0
    for (const e of Enemy.list) {
        if (!e.alive || e.conf.names !== "僵尸王") continue
        bossCount++
        bossHp += Math.max(0, e.HP)
        bossMax += e.maxHP
    }
    hud.bossName = bossCount > 0 ? "僵尸王" : ""
    hud.bossCount = bossCount
    hud.bossHp = Math.ceil(bossHp)
    hud.bossMax = bossMax
}

if (import.meta.env.DEV) {
    ;(window as any).__mctato = {
        player, player1, playerspeedcontrol, catapultspeedcontrol, onPressKey, mouse, gameState, hud, runState, Stage, Effects, Enemy, Wall, Upgrades, render, stopLoop, props, traps, camera, shake, setting, items, Bag, Save, Weapons, Talents, Ability, WeaponProgress, LevelMods, ebulletDebug, even, config, net, netDebug, mp, remotePlayers,
    }
}

export { render, canvas, ctx, player1, playerspeedcontrol, catapultspeedcontrol };
