/**
 * 场地陷阱：地刺（周期触发，伤害双方）与毒沼（持续减速 + 持续伤害）
 */
import { ctx, player1 } from "../world"
import { Effects } from "../effects"
import { Enemy } from "./enemy"
import { P2Pdistance } from "../math"
import { camera, VIEW_W, VIEW_H, shakeCamera } from "../camera"
import { mp } from "../remote"
import { levelMod } from "../levelMods"
import { sfx } from "../utils/audio"

export type TrapType = "spike" | "poison"

export interface TrapDef {
    type: TrapType
    x: number
    y: number
    r?: number
}

const SPIKE_R = 85
const POISON_R = 130
const SPIKE_CYCLE = 150
const SPIKE_TELEGRAPH = 100
const SPIKE_ACTIVE = 125
const SPIKE_END = 145
// 熔岩喷发机制（第七关）：周期 5 秒，最后 1 秒预警
const ERUPT_CYCLE = 300
const ERUPT_TELEGRAPH = 240
const ERUPT_DAMAGE = 28

export const TRAP_COLOR: Record<TrapType, string> = {
    spike: "#f87171",
    poison: "#4ade80",
}

class Trap {
    type: TrapType
    x: number
    y: number
    r: number
    timer: number
    constructor(def: TrapDef) {
        this.type = def.type
        this.x = def.x
        this.y = def.y
        this.r = def.r ?? (def.type === "spike" ? SPIKE_R : POISON_R)
        this.timer = def.type === "spike" ? Math.floor(Math.random() * SPIKE_CYCLE) : Math.floor(Math.random() * 45)
    }
    update() {
        this.timer++
        if (this.type === "spike") {
            const t = this.timer % SPIKE_CYCLE
            if (t === SPIKE_ACTIVE) this.triggerSpike()
        } else {
            if (this.timer % 45 === 0) this.poisonTick()
            if (levelMod.id === "erupt") {
                const t = this.timer % ERUPT_CYCLE
                if (t === ERUPT_TELEGRAPH) {
                    Effects.ring(this.x, this.y, this.r * 0.35, this.r + 20, "#fbbf24", 60, 4)
                } else if (t === 0) {
                    this.erupt()
                }
            }
        }
    }
    /** 熔岩喷发：对范围内玩家与敌人造成伤害 */
    erupt() {
        shakeCamera(7, 16)
        sfx("explode")
        Effects.ring(this.x, this.y, 20, this.r + 26, "#fb923c", 22, 10)
        Effects.ring(this.x, this.y, 8, this.r * 0.7, "#fff7ed", 14, 5)
        Effects.burst(this.x, this.y, 24, ["#fff7ed", "#fdba74", "#fb923c", "#f97316"], {
            speed: 7, life: 24, size: 6, additive: true, glow: true,
        })
        Effects.text(ctx, this.x, this.y - this.r * 0.6, "熔岩喷发！", 900, "#fb923c")
        if (player1.alive && P2Pdistance(this.x, this.y, player1.x, player1.y) <= this.r + 20) {
            player1.takeDamage(ERUPT_DAMAGE, this.x, this.y, 0)
        }
        if (mp.guest) return // 客机镜像怪物由房主统一结算
        for (const e of Enemy.list) {
            if (!e.alive) continue
            if (P2Pdistance(this.x, this.y, e.x, e.y) <= this.r + e.w * 0.3) {
                e.hurt(ERUPT_DAMAGE, 24, e.x - this.x, e.y - this.y)
            }
        }
    }
    triggerSpike() {
        Effects.ring(this.x, this.y, this.r * 0.3, this.r, "#f87171", 14, 5)
        Effects.burst(this.x, this.y, 10, ["#e2e8f0", "#f87171", "#94a3b8"], { speed: 6, life: 14, size: 4, additive: true })
        if (player1.alive && P2Pdistance(this.x, this.y, player1.x, player1.y) <= this.r + 30) {
            player1.takeDamage(18, this.x, this.y, 0)
        }
        if (mp.guest) return // 客机镜像怪物由房主统一结算陷阱伤害
        for (const e of Enemy.list) {
            if (!e.alive) continue
            if (P2Pdistance(this.x, this.y, e.x, e.y) <= this.r + e.w * 0.3) {
                e.hurt(45, 18, e.x - this.x, e.y - this.y)
            }
        }
    }
    poisonTick() {
        if (player1.alive && P2Pdistance(this.x, this.y, player1.x, player1.y) <= this.r) {
            player1.takeDamage(8, this.x, this.y, 0)
        }
        if (mp.guest) return
        for (const e of Enemy.list) {
            if (!e.alive) continue
            if (P2Pdistance(this.x, this.y, e.x, e.y) <= this.r) {
                e.hurt(12, 0, e.x - this.x, e.y - this.y)
            }
        }
    }
    draw() {
        if (this.type === "spike") this.drawSpike()
        else this.drawPoison()
    }
    isVisible() {
        return this.x + this.r > camera.x - 80 && this.x - this.r < camera.x + VIEW_W + 80 &&
            this.y + this.r > camera.y - 80 && this.y - this.r < camera.y + VIEW_H + 80
    }
    drawSpike() {
        const c = ctx
        const t = this.timer % SPIKE_CYCLE
        const telegraph = t >= SPIKE_TELEGRAPH && t < SPIKE_ACTIVE
        const active = t >= SPIKE_ACTIVE && t < SPIKE_END
        const warning = t >= SPIKE_TELEGRAPH - 20 && t < SPIKE_ACTIVE
        c.save()
        c.translate(this.x, this.y)
        // 底板
        c.fillStyle = "rgba(15,23,42,0.42)"
        c.strokeStyle = "rgba(148,163,184,0.45)"
        c.lineWidth = 3
        c.beginPath()
        c.arc(0, 0, this.r, 0, Math.PI * 2)
        c.fill()
        c.stroke()
        // 警示圈
        if (telegraph || active) {
            const pulse = 0.5 + 0.5 * Math.sin(this.timer * 0.8)
            c.globalAlpha = active ? 0.95 : 0.35 + 0.5 * pulse
            c.strokeStyle = active ? "#fca5a5" : "#fbbf24"
            c.lineWidth = active ? 5 : 3
            c.shadowColor = active ? "#f87171" : "#fbbf24"
            c.shadowBlur = 14
            c.beginPath()
            c.arc(0, 0, this.r - 4, 0, Math.PI * 2)
            c.stroke()
            c.globalAlpha = 1
            c.shadowBlur = 0
        }
        // 一圈地刺
        const n = 12
        const ext = active ? 1 : telegraph ? 0.45 : 0.22
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + 0.26
            const ca = Math.cos(a)
            const sa = Math.sin(a)
            const baseR = this.r * 0.78
            const tipR = this.r * (0.78 - 0.62 * ext)
            const hw = 0.115
            c.beginPath()
            c.moveTo(ca * baseR - sa * baseR * hw, sa * baseR + ca * baseR * hw)
            c.lineTo(ca * tipR, sa * tipR)
            c.lineTo(ca * baseR + sa * baseR * hw, sa * baseR - ca * baseR * hw)
            c.closePath()
            if (active) {
                c.fillStyle = "#f1f5f9"
                c.shadowColor = "#f87171"
                c.shadowBlur = 10
            } else if (telegraph) {
                c.fillStyle = "#fcd34d"
                c.shadowColor = "#f59e0b"
                c.shadowBlur = 8
            } else {
                c.fillStyle = "#64748b"
                c.shadowBlur = 0
            }
            c.fill()
        }
        c.restore()
    }
    drawPoison() {
        const c = ctx
        c.save()
        c.translate(this.x, this.y)
        // 毒沼水面
        const g = c.createRadialGradient(0, 0, this.r * 0.1, 0, 0, this.r)
        g.addColorStop(0, "rgba(74,222,128,0.34)")
        g.addColorStop(0.65, "rgba(34,197,94,0.22)")
        g.addColorStop(1, "rgba(22,101,52,0.08)")
        c.fillStyle = g
        c.beginPath()
        c.arc(0, 0, this.r, 0, Math.PI * 2)
        c.fill()
        c.strokeStyle = "rgba(74,222,128,0.7)"
        c.lineWidth = 3
        c.setLineDash([12, 9])
        c.lineDashOffset = -this.timer * 0.5
        c.beginPath()
        c.arc(0, 0, this.r - 3, 0, Math.PI * 2)
        c.stroke()
        c.setLineDash([])
        // 气泡
        for (let i = 0; i < 6; i++) {
            const a = i * 1.7 + this.timer * 0.012
            const rr = this.r * (0.25 + 0.1 * (i % 3))
            const bx = Math.cos(a) * rr
            const by = Math.sin(a) * rr + Math.sin(this.timer * 0.06 + i) * 4
            const br = 5 + (i % 3) * 3
            c.globalAlpha = 0.35 + 0.25 * Math.sin(this.timer * 0.1 + i * 1.3)
            c.fillStyle = "#86efac"
            c.beginPath()
            c.arc(bx, by, br, 0, Math.PI * 2)
            c.fill()
        }
        c.globalAlpha = 0.35
        c.fillStyle = "#bbf7d0"
        c.font = "bold 30px sans-serif"
        c.textAlign = "center"
        c.textBaseline = "middle"
        c.fillText("毒", 0, 0)
        c.restore()
        // 熔岩喷发机制：岩浆色调 + 喷发预警圈
        if (levelMod.id === "erupt") {
            const et = this.timer % ERUPT_CYCLE
            const hot = et >= ERUPT_TELEGRAPH
            const c2 = ctx
            c2.save()
            c2.translate(this.x, this.y)
            c2.fillStyle = "rgba(249,115,22,0.16)"
            c2.beginPath()
            c2.arc(0, 0, this.r, 0, Math.PI * 2)
            c2.fill()
            c2.strokeStyle = hot ? "#fb923c" : "rgba(251,146,60,0.4)"
            c2.lineWidth = hot ? 6 : 3
            c2.globalAlpha = hot ? 0.65 + 0.35 * Math.sin(this.timer * 0.9) : 0.7
            c2.beginPath()
            c2.arc(0, 0, this.r + 8, 0, Math.PI * 2)
            c2.stroke()
            if (hot) {
                c2.globalAlpha = 0.85
                c2.fillStyle = "#fb923c"
                c2.font = "bold 34px sans-serif"
                c2.textAlign = "center"
                c2.textBaseline = "middle"
                c2.fillText("!", 0, 2)
            }
            c2.restore()
        }
    }
}

const list: Trap[] = []
let defs: TrapDef[] = []

function load(mapTraps?: TrapDef[]) {
    list.length = 0
    defs = (mapTraps ?? []).filter(t => t && (t.type === "spike" || t.type === "poison"))
    for (const d of defs) list.push(new Trap(d))
}

function clear() {
    list.length = 0
}

function respawn() {
    load(defs)
}

function loop() {
    for (const t of list) {
        t.update()
        if (t.isVisible()) t.draw()
    }
}

/** 毒沼减速系数（不在毒沼中返回 1） */
function slowFactorAt(x: number, y: number): number {
    for (const t of list) {
        if (t.type !== "poison") continue
        const dx = x - t.x
        const dy = y - t.y
        if (dx * dx + dy * dy <= t.r * t.r) return 0.55
    }
    return 1
}

const traps = {
    list,
    load,
    clear,
    respawn,
    loop,
    slowFactorAt,
}
export { traps }
