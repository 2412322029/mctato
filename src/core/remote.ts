/**
 * 联机共享叶子模块：不依赖 world / net，供世界模拟、实体与渲染读取
 */
import { imgload } from "./utils/imgloader"
import { WEAPONS } from "./weapons"

/** 队友弹幕（纯视觉镜像，命中与伤害由队友本机结算后上报房主） */
export interface RemoteBullet {
    id: number
    x: number
    y: number
    tx: number // 最近一次状态包里的位置（平滑追踪用）
    ty: number
    vx: number
    vy: number
    wi: number // 武器下标（决定颜色 / 尺寸）
    seen: number
}

export interface RemotePlayer {
    id: string
    name: string
    color: string
    x: number
    y: number
    tx: number
    ty: number
    dir: number // 精灵图朝向行（0 中 / 2 上 / 3 左 / 4 右 / 5 下）
    hp: number
    maxHp: number
    mp: number
    maxMp: number
    weapon: string
    wi: number // 当前武器下标
    alive: boolean
    dash: boolean
    shield: boolean
    lv: number
    rf: number // 鹰眼药剂剩余秒数
    fz: number // 狂暴剩余秒数
    shSec: number // 护盾剩余秒数
    vu: number // 易伤剩余秒数
    sl: number // 减速剩余秒数
    bullets: RemoteBullet[]
    seen: number // 收到首个状态包的时间，0 表示尚未同步
}

/** 房间内除自己以外的队友（客机视角）或客人（房主视角） */
export const remotePlayers = new Map<string, RemotePlayer>()

/** 联机对局标记：playing 仅在联机对局进行中为 true */
export const mp = {
    playing: false,
    host: false, // 本机负责模拟世界（怪物 / 掉落 / 波次）
    guest: false, // 本机镜像房主的世界
}

/** 客机端回调：本地子弹命中镜像敌人 / 拾取镜像掉落时上报房主（由 net.ts 注入） */
export const mpClientHooks: {
    hit?: (nid: number, dmg: number, kx: number, ky: number) => void
    pickup?: (itemId: string) => void
    prop?: (x: number, y: number) => void
    /** 一次性特效事件（冲刺 / 技能 / 近战 / 受击 / 升级 / 切武器 / 用道具），由 net.ts 注入转发 */
    fx?: (kind: string, data: Record<string, number | string>) => void
} = {}

// ---------------- 远程弹幕绘制（与 Effects.glowSprite 同思路，避免引入 world 依赖） ----------------
const glowCache = new Map<string, HTMLCanvasElement>()
function hexA(color: string, a: number): string {
    const m = /^#([0-9a-fA-F]{6})$/.exec(color)
    if (!m) return color
    const n = parseInt(m[1], 16)
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}
function glowFor(color: string): HTMLCanvasElement {
    let cv = glowCache.get(color)
    if (!cv) {
        cv = document.createElement("canvas")
        cv.width = cv.height = 48
        const g = cv.getContext("2d")!
        const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24)
        grad.addColorStop(0, hexA(color, 0.9))
        grad.addColorStop(0.35, hexA(color, 0.42))
        grad.addColorStop(1, hexA(color, 0))
        g.fillStyle = grad
        g.fillRect(0, 0, 48, 48)
        glowCache.set(color, cv)
    }
    return cv
}

function drawRemoteBullet(c: CanvasRenderingContext2D, b: RemoteBullet) {
    const def = WEAPONS[b.wi] ?? WEAPONS[0]
    const size = def.size
    const gs = size * 2.3
    const dx = Math.floor(b.x - size / 2)
    const dy = Math.floor(b.y - size / 2)
    c.save()
    c.globalCompositeOperation = "lighter"
    c.globalAlpha = 0.8
    c.drawImage(glowFor(def.color), Math.round(b.x - gs / 2), Math.round(b.y - gs / 2), gs, gs)
    c.restore()
    c.drawImage(imgload.spirit, 8 * 100, 0, 100, 100, dx, dy, size, size)
    c.save()
    c.globalAlpha = 0.55
    c.drawImage(imgload.tintCell(8, 0, def.color), 0, 0, 100, 100, dx, dy, size, size)
    c.restore()
}

/** 绘制队友与队友弹幕（在摄像机世界坐标空间内调用） */
export function drawRemotePlayers(c: CanvasRenderingContext2D) {
    if (remotePlayers.size === 0) return
    // 1) 队友弹幕：按速度外推 + 向最新包位置收敛，肉眼连续
    for (const p of remotePlayers.values()) {
        if (!p.seen || !p.alive) continue
        for (const b of p.bullets) {
            b.x += b.vx
            b.y += b.vy
            b.x += (b.tx - b.x) * 0.35
            b.y += (b.ty - b.y) * 0.35
            drawRemoteBullet(c, b)
        }
    }
    // 2) 队友本体与状态
    for (const p of remotePlayers.values()) {
        if (!p.seen) continue
        // 位置平滑插值，掩盖 20Hz 状态包的跳变
        p.x += (p.tx - p.x) * 0.35
        p.y += (p.ty - p.y) * 0.35
        const alpha = p.alive ? 1 : 0.4
        c.save()
        // 队伍色脚下光圈
        c.globalAlpha = alpha * 0.85
        c.strokeStyle = p.color
        c.lineWidth = 5
        c.beginPath()
        c.ellipse(p.x, p.y + 30, 46, 22, 0, 0, Math.PI * 2)
        c.stroke()
        // 狂暴光环
        if (p.fz > 0 && p.alive) {
            const pulse = 0.5 + 0.35 * Math.sin(performance.now() / 140)
            c.globalAlpha = pulse
            c.strokeStyle = "#f472b6"
            c.lineWidth = 6
            c.beginPath()
            c.arc(p.x, p.y, 70 + pulse * 6, 0, Math.PI * 2)
            c.stroke()
        }
        // 护盾
        if (p.shield && p.alive) {
            c.globalAlpha = 0.75
            c.strokeStyle = "#facc15"
            c.lineWidth = 4
            c.beginPath()
            c.arc(p.x, p.y, 62, 0, Math.PI * 2)
            c.stroke()
        }
        // 角色精灵（阵亡队友显示为漂浮的半透明幽灵）
        const bob = p.alive ? 0 : Math.sin(performance.now() / 300) * 6
        c.globalAlpha = p.dash && p.alive ? 0.72 : alpha
        c.drawImage(imgload.spirit, 9 * 100, (p.dir | 0) * 100, 100, 100,
            Math.floor(p.x - 50), Math.floor(p.y - 50 + bob), 100, 100)
        if (!p.alive) {
            c.globalCompositeOperation = "lighter"
            c.globalAlpha = 0.32
            c.drawImage(imgload.tintCell(9, p.dir | 0, "#7dd3fc"), 0, 0, 100, 100,
                Math.floor(p.x - 50), Math.floor(p.y - 50 + bob), 100, 100)
        }
        c.restore()

        // 名字（含等级）与血条 / 蓝条
        const topY = p.y - 88
        c.save()
        c.font = "bold 24px sans-serif"
        c.textAlign = "center"
        c.textBaseline = "middle"
        c.lineWidth = 5
        c.strokeStyle = "rgba(0,0,0,0.78)"
        const label = (p.alive ? "" : "（幽灵）") + p.name
        c.strokeText(label, p.x, topY - 16)
        c.fillStyle = p.color
        c.fillText(label, p.x, topY - 16)
        // 等级徽标
        c.font = "bold 18px sans-serif"
        c.lineWidth = 4
        const lvText = "Lv." + p.lv
        c.strokeText(lvText, p.x, topY - 40)
        c.fillStyle = "#fde047"
        c.fillText(lvText, p.x, topY - 40)
        const w = 92
        const h = 12
        c.fillStyle = "rgba(0,0,0,0.6)"
        c.fillRect(p.x - w / 2, topY, w, h)
        const ratio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)))
        c.fillStyle = ratio > 0.5 ? "#4ade80" : ratio > 0.25 ? "#fbbf24" : "#f87171"
        c.fillRect(p.x - w / 2 + 1, topY + 1, (w - 2) * ratio, h - 2)
        c.strokeStyle = "rgba(255,255,255,0.35)"
        c.lineWidth = 2
        c.strokeRect(p.x - w / 2, topY, w, h)
        // 蓝条
        if (p.maxMp > 0) {
            const mpr = Math.max(0, Math.min(1, p.mp / p.maxMp))
            c.fillStyle = "rgba(0,0,0,0.55)"
            c.fillRect(p.x - w / 2, topY + h + 3, w, 6)
            c.fillStyle = "#38bdf8"
            c.fillRect(p.x - w / 2 + 1, topY + h + 4, (w - 2) * mpr, 4)
        }
        c.restore()

        // 状态标签：鹰眼 / 狂暴 / 护盾 / 易伤 / 减速（含剩余秒数）
        const chips: { text: string; color: string }[] = []
        if (p.alive) {
            if (p.rf > 0) chips.push({ text: `鹰 ${p.rf}s`, color: "#fde047" })
            if (p.fz > 0) chips.push({ text: `狂 ${p.fz}s`, color: "#f472b6" })
            if (p.shSec > 0) chips.push({ text: `盾 ${p.shSec}s`, color: "#facc15" })
            if (p.vu > 0) chips.push({ text: `易伤 ${p.vu}s`, color: "#f87171" })
            if (p.sl > 0) chips.push({ text: `减速 ${p.sl}s`, color: "#86efac" })
        }
        if (chips.length) {
            c.save()
            c.font = "bold 16px sans-serif"
            c.textAlign = "center"
            c.textBaseline = "middle"
            const gap = 6
            const widths = chips.map(ch => Math.round(c.measureText(ch.text).width) + 14)
            const total = widths.reduce((a, b) => a + b, 0) + gap * (chips.length - 1)
            let cx = p.x - total / 2
            const cy = topY + h + 24
            chips.forEach((ch, i) => {
                const cw = widths[i]
                c.globalAlpha = 0.92
                c.fillStyle = "rgba(8,10,14,0.78)"
                c.beginPath()
                c.roundRect(cx, cy - 11, cw, 22, 6)
                c.fill()
                c.strokeStyle = ch.color
                c.lineWidth = 2
                c.stroke()
                c.fillStyle = ch.color
                c.fillText(ch.text, cx + cw / 2, cy + 1)
                cx += cw + gap
            })
            c.restore()
        }
    }
}
