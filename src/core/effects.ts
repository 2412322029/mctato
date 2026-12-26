import { config } from "./config"
import { baseSquare } from "./entities/base"
import { ctx } from "./world"
import { shakeCamera } from "./camera"

/** 特效统一按逻辑帧（60Hz）更新，随暂停一起冻结 */
const MAX_EFFECTS = 380

const list: any[] = []

// ---------------- 预渲染柔光贴图（替代昂贵的逐粒子 shadowBlur） ----------------
const colorProbe = document.createElement("canvas").getContext("2d")!
function rgba(color: string, a: number): string {
    colorProbe.fillStyle = "#000000"
    colorProbe.fillStyle = color
    const norm = colorProbe.fillStyle as string
    if (typeof norm === "string" && norm.startsWith("#")) {
        const r = parseInt(norm.slice(1, 3), 16)
        const g = parseInt(norm.slice(3, 5), 16)
        const b = parseInt(norm.slice(5, 7), 16)
        return `rgba(${r},${g},${b},${a})`
    }
    return norm
}

const glowCache = new Map<string, HTMLCanvasElement>()
function glowSprite(color: string): HTMLCanvasElement {
    let c = glowCache.get(color)
    if (!c) {
        c = document.createElement("canvas")
        c.width = c.height = 48
        const g = c.getContext("2d")!
        const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24)
        grad.addColorStop(0, rgba(color, 0.9))
        grad.addColorStop(0.35, rgba(color, 0.42))
        grad.addColorStop(1, rgba(color, 0))
        g.fillStyle = grad
        g.fillRect(0, 0, 48, 48)
        glowCache.set(color, c)
        if (glowCache.size > 64) {
            const first = glowCache.keys().next().value
            if (first !== undefined) glowCache.delete(first)
        }
    }
    return c
}

function add(ef: any) {
    list.push(ef)
    if (list.length > MAX_EFFECTS) {
        const removed = list.splice(0, list.length - MAX_EFFECTS)
        for (const r of removed) r.dead = true
    }
}

// ---------------- 粒子 ----------------
type ParticleShape = "square" | "circle" | "spark"

interface BurstOpts {
    speed?: number        // 最大初速度（像素/帧）
    speedMin?: number     // 最小初速度（最大初速度的比例 0~1）
    life?: number         // 生命周期（帧）
    size?: number         // 尺寸
    angle?: number        // 主方向（弧度）；不传则全方向
    spread?: number       // 方向扩散（弧度）
    gravity?: number      // 每帧重力
    friction?: number     // 每帧速度衰减
    shape?: ParticleShape
    additive?: boolean    // 叠加发光
    glow?: boolean        // 带阴影光晕
}

class particle {
    x: number
    y: number
    vx: number
    vy: number
    life: number
    maxLife: number
    size: number
    color: string
    gravity: number
    friction: number
    shape: ParticleShape
    additive: boolean
    glow: boolean
    dead = false

    constructor(x: number, y: number, vx: number, vy: number, opts: Required<BurstOpts> & { color: string }) {
        this.x = x
        this.y = y
        this.vx = vx
        this.vy = vy
        this.life = opts.life
        this.maxLife = opts.life
        this.size = opts.size
        this.color = opts.color
        this.gravity = opts.gravity
        this.friction = opts.friction
        this.shape = opts.shape
        this.additive = opts.additive
        this.glow = opts.glow
    }
    update() {
        this.life--
        if (this.life <= 0) {
            this.dead = true
            return
        }
        this.x += this.vx
        this.y += this.vy
        this.vx *= this.friction
        this.vy = this.vy * this.friction + this.gravity
    }
    draw() {
        const p = Math.max(0, this.life / this.maxLife)
        ctx.save()
        if (this.additive) ctx.globalCompositeOperation = "lighter"
        ctx.globalAlpha = Math.min(1, p * 1.8)
        const s = this.size * (0.4 + 0.6 * p)
        if (this.glow && this.additive) {
            const gs = this.size * 4.2 * (0.4 + 0.6 * p)
            ctx.drawImage(glowSprite(this.color), this.x - gs / 2, this.y - gs / 2, gs, gs)
        }
        ctx.fillStyle = this.color
        if (this.shape === "circle") {
            ctx.beginPath()
            ctx.arc(this.x, this.y, s / 2, 0, Math.PI * 2)
            ctx.fill()
        } else if (this.shape === "spark") {
            const speed = Math.hypot(this.vx, this.vy) || 1
            const tail = Math.min(18, speed * 1.8)
            ctx.strokeStyle = this.color
            ctx.lineWidth = Math.max(1, s / 2)
            ctx.lineCap = "round"
            ctx.beginPath()
            ctx.moveTo(this.x, this.y)
            ctx.lineTo(this.x - this.vx / speed * tail, this.y - this.vy / speed * tail)
            ctx.stroke()
        } else {
            ctx.fillRect(this.x - s / 2, this.y - s / 2, s, s)
        }
        ctx.restore()
    }
}

const DEFAULT_BURST: Required<BurstOpts> = {
    speed: 6,
    speedMin: 0.25,
    life: 16,
    size: 5,
    angle: 0,
    spread: Math.PI * 2,
    gravity: 0,
    friction: 0.93,
    shape: "square",
    additive: false,
    glow: false,
}

function burst(x: number, y: number, count: number, color: string | string[], opts: BurstOpts = {}) {
    const o = { ...DEFAULT_BURST, ...opts }
    const colors = Array.isArray(color) ? color : [color]
    for (let i = 0; i < count; i++) {
        const a = o.angle + (Math.random() - 0.5) * o.spread
        const sp = o.speed * (o.speedMin + Math.random() * (1 - o.speedMin))
        const c = { ...o, color: colors[Math.floor(Math.random() * colors.length)] }
        add(new particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, c as any))
    }
}

// ---------------- 冲击波圆环 ----------------
class ring {
    x: number
    y: number
    r0: number
    r1: number
    color: string
    life: number
    maxLife: number
    lineWidth: number
    dead = false

    constructor(x: number, y: number, r0: number, r1: number, color = "#7dd3fc", life = 18, lineWidth = 6) {
        this.x = x
        this.y = y
        this.r0 = r0
        this.r1 = r1
        this.color = color
        this.life = life
        this.maxLife = life
        this.lineWidth = lineWidth
    }
    update() {
        this.life--
        if (this.life <= 0) this.dead = true
    }
    draw() {
        const p = 1 - this.life / this.maxLife
        const ease = 1 - (1 - p) * (1 - p)
        const r = Math.max(0.1, this.r0 + (this.r1 - this.r0) * ease)
        const lw = Math.max(0.5, this.lineWidth * (1 - p))
        const alpha = 1 - p
        ctx.save()
        ctx.strokeStyle = this.color
        ctx.beginPath()
        ctx.arc(this.x, this.y, r, 0, Math.PI * 2)
        // 外层柔和光晕（宽描边低透明度，代替 shadowBlur）
        ctx.globalAlpha = alpha * 0.22
        ctx.lineWidth = lw * 2.8
        ctx.stroke()
        ctx.globalAlpha = alpha * 0.9
        ctx.lineWidth = lw
        ctx.stroke()
        ctx.restore()
    }
}

function ringEffect(x: number, y: number, r0: number, r1: number, color = "#7dd3fc", life = 18, lineWidth = 6) {
    add(new ring(x, y, r0, r1, color, life, lineWidth))
}

// ---------------- 爆炸 ----------------
function explosion(x: number, y: number, radius = 150) {
    shakeCamera(Math.min(12, radius / 16), 16)
    ringEffect(x, y, radius * 0.15, radius, "#fdba74", 22, 10)
    ringEffect(x, y, radius * 0.05, radius * 0.7, "#fff7ed", 12, 5)
    burst(x, y, 24, ["#fff7ed", "#fdba74", "#fb923c", "#f97316"], {
        speed: radius / 9,
        life: 24,
        size: 7,
        gravity: 0.06,
        friction: 0.88,
        additive: true,
        glow: true,
    })
    burst(x, y, 10, ["#9ca3af", "#6b7280", "#4b5563"], {
        speed: radius / 22,
        life: 44,
        size: 14,
        friction: 0.92,
        shape: "circle",
    })
}

// ---------------- 弹幕尾迹 / 枪口火光 / 冲刺尘土 ----------------
function trail(x: number, y: number, color = "#7dd3fc") {
    add(new particle(x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, {
        ...DEFAULT_BURST,
        color,
        life: 9,
        size: 6,
        friction: 0.9,
        shape: "circle",
        additive: true,
        glow: true,
    }))
}

function muzzle(x: number, y: number, angle: number, color = "#7dd3fc") {
    burst(x, y, 5, ["#e0f2fe", color, "#ffffff"], {
        speed: 6,
        angle,
        spread: 0.7,
        life: 8,
        size: 4,
        friction: 0.85,
        additive: true,
        glow: true,
    })
    ringEffect(x, y, 4, 16, color, 8, 3)
}

function dust(x: number, y: number, color = "#cbd5e1") {
    burst(x, y, 2, color, {
        speed: 1.6,
        life: 20,
        size: 9,
        friction: 0.9,
        shape: "circle",
    })
}

// ---------------- 近战斩击弧光 ----------------
class slash {
    x: number
    y: number
    angle: number
    radius: number
    spread: number
    color: string
    life: number
    maxLife: number
    dead = false
    constructor(x: number, y: number, angle: number, radius: number, spread: number, color: string, life: number) {
        this.x = x
        this.y = y
        this.angle = angle
        this.radius = radius
        this.spread = spread
        this.color = color
        this.life = life
        this.maxLife = life
    }
    update() {
        this.life--
        if (this.life <= 0) this.dead = true
    }
    darw() {
        const p = 1 - this.life / this.maxLife
        const ease = 1 - (1 - p) * (1 - p)
        const r = this.radius * (0.5 + 0.5 * ease)
        const a0 = this.angle - this.spread / 2
        const a1 = this.angle + this.spread / 2
        ctx.save()
        ctx.translate(this.x, this.y)
        ctx.lineCap = "round"
        // 外层光晕
        ctx.strokeStyle = this.color
        ctx.globalAlpha = (1 - p) * 0.25
        ctx.lineWidth = 48 * (1 - p * 0.5)
        ctx.beginPath()
        ctx.arc(0, 0, r, a0, a1)
        ctx.stroke()
        // 主弧光
        ctx.globalAlpha = 1 - p
        ctx.lineWidth = 14 * (1 - p * 0.6)
        ctx.beginPath()
        ctx.arc(0, 0, r, a0, a1)
        ctx.stroke()
        // 亮白内弧
        ctx.strokeStyle = "#ffffff"
        ctx.globalAlpha = (1 - p) * 0.85
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.arc(0, 0, Math.max(4, r - 16), a0 + 0.08, a1 - 0.08)
        ctx.stroke()
        ctx.restore()
    }
    draw() { this.darw() }
}

function slashEffect(x: number, y: number, angle: number, radius: number, spread = 2.2, color = "#f59e0b", life = 12) {
    add(new slash(x, y, angle, radius, spread, color, life))
}

// ---------------- 原有：爆炸贴图 ----------------
class blast extends baseSquare {
    ctx: CanvasRenderingContext2D
    x: number
    y: number
    t: number
    life: number
    maxLife: number
    dead = false
    constructor(ctx: CanvasRenderingContext2D, x: number, y: number, t = 320) {
        super(ctx, x, y, 100, 100)
        this.ctx = ctx
        this.x = x
        this.y = y
        this.t = t
        this.life = Math.max(1, Math.round(t / 1000 * 60))
        this.maxLife = this.life
    }
    update() {
        this.life--
        if (this.life <= 0) this.dead = true
    }
    darw() {
        const p = 1 - this.life / this.maxLife
        const size = 60 + 90 * (1 - (1 - p) * (1 - p))
        this.ctx.save()
        this.ctx.globalAlpha = Math.max(0, 1 - p * p)
        this.ctx.shadowColor = "#fb923c"
        this.ctx.shadowBlur = 18
        this.drawImg([9, 7], size, size)
        this.ctx.restore()
    }
}

// ---------------- 原有：飘字 ----------------
class damText {
    ctx: CanvasRenderingContext2D
    x: number
    y: number
    t: number
    text: string
    color: string
    life: number
    maxLife: number
    dead = false
    constructor(ctx: CanvasRenderingContext2D, x: number, y: number, text = "0", t = 1000, color = "red") {
        this.ctx = ctx
        this.x = x
        this.y = y
        this.t = t
        this.text = text
        this.color = color
        this.life = Math.max(1, Math.round(t / 1000 * 60))
        this.maxLife = this.life
    }
    update() {
        this.life--
        if (this.life <= 0) this.dead = true
    }
    darw() {
        const p = 1 - this.life / this.maxLife
        const ease = 1 - (1 - p) * (1 - p)
        const pop = p < 0.15 ? 0.6 + 0.6 * (p / 0.15) : 1.15 - 0.15 * Math.min(1, (p - 0.15) / 0.2)
        const alpha = p > 0.65 ? Math.max(0, 1 - (p - 0.65) / 0.35) : 1
        const ctx = this.ctx
        ctx.save()
        ctx.globalAlpha = alpha
        ctx.font = `bold ${Math.round(26 * pop)}px sans-serif`
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.lineWidth = 4
        ctx.strokeStyle = "rgba(0,0,0,0.6)"
        ctx.strokeText(this.text, this.x, this.y - 46 * ease)
        ctx.fillStyle = this.color
        ctx.fillText(this.text, this.x, this.y - 46 * ease)
        ctx.restore()
    }
    draw() { this.darw() }
}

class poisonGas {

}

function linkto<T extends baseSquare, K extends baseSquare>(ob1: T | any, ob2: K | any, speed = 15, color = "blue"): void {
    if (speed != 0) {
        ob2.moveTo(ob1.x, ob1.y, speed)
    }
    if (config.showLink) {
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.moveTo(ob1.x, ob1.y)
        ctx.lineTo(ob2.x, ob2.y)
        ctx.strokeStyle = color
        ctx.closePath()
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.strokeStyle = "black"
    }
}

const loop = () => {
    for (let i = list.length - 1; i >= 0; i--) {
        const ef = list[i]
        if (typeof ef.update === "function") ef.update()
        if (ef.dead) {
            list.splice(i, 1)
            continue
        }
        // 先调用子类自己的 darw（如 blast 继承自 baseSquare，必须避免误用基类的黑色方块 draw）
        if (typeof ef.darw === "function") ef.darw()
        else if (typeof ef.draw === "function") ef.draw()
    }
}

function text(ctx2: CanvasRenderingContext2D, x: number, y: number, str: string, ms = 1000, color = "red") {
    const t = new damText(ctx2, x, y, str, ms, color)
    add(t)
    return t
}

function clear() {
    list.length = 0
}

const Effects = {
    blast,
    poisonGas,
    damText,
    text,
    glowSprite,
    loop,
    list,
    linkto,
    clear,
    burst,
    ring: ringEffect,
    trail,
    muzzle,
    dust,
    slash: slashEffect,
    explosion,
}

export { Effects }
