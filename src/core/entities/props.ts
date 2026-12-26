/**
 * 场地道具（拾取后放入背包，按 1-6 使用）：治疗、回蓝、磁铁、炸弹、护盾、狂暴
 */
import { baseSquare } from "./base"
import { ctx, player1 } from "../world"
import { Effects } from "../effects"
import { audio } from "../utils/audio"
import { P2Pdistance } from "../math"
import { addConsumable, applyConsumableEffect, BAG_STACK_MAX, bagState } from "../bag"
import { mpClientHooks } from "../remote"

export type PropType = "heal" | "mana" | "magnet" | "bomb" | "shield" | "frenzy" | "range"

interface PropStyle {
    glyph: string
    color: string
    name: string
    desc: string
}

export const PROP_STYLE: Record<PropType, PropStyle> = {
    heal: { glyph: "十", color: "#4ade80", name: "治疗药剂", desc: "回复 35% 生命" },
    mana: { glyph: "蓝", color: "#38bdf8", name: "法力结晶", desc: "回满蓝量" },
    magnet: { glyph: "磁", color: "#c084fc", name: "磁铁", desc: "吸附全场宝石与掉落" },
    bomb: { glyph: "爆", color: "#fb923c", name: "炸弹", desc: "重创周围敌人" },
    shield: { glyph: "盾", color: "#facc15", name: "护盾", desc: "5 秒无敌" },
    frenzy: { glyph: "狂", color: "#f472b6", name: "狂暴药剂", desc: "6 秒极速射击" },
    range: { glyph: "鹰", color: "#fde047", name: "鹰眼药剂", desc: "12 秒内射程 +50%" },
}

export interface PropDef {
    type: PropType
    x: number
    y: number
}

const PICK_RADIUS = 68

class Prop extends baseSquare {
    type: PropType
    phase: number
    constructor(x: number, y: number, type: PropType) {
        super(ctx, x, y, 56, 56)
        this.type = type
        this.phase = Math.random() * Math.PI * 2
    }
    draw() {
        if (this.isOutOfRange()) return this
        const s = PROP_STYLE[this.type]
        this.phase += 0.06
        const bob = Math.sin(this.phase) * 4
        const pulse = 1 + Math.sin(this.phase * 1.6) * 0.08
        const c = ctx
        c.save()
        c.translate(this.x, this.y + bob)
        // 外圈呼吸光环
        c.globalAlpha = 0.35 + 0.25 * Math.sin(this.phase * 1.6)
        c.strokeStyle = s.color
        c.lineWidth = 3
        c.shadowColor = s.color
        c.shadowBlur = 16
        c.beginPath()
        c.arc(0, 0, 34 * pulse, 0, Math.PI * 2)
        c.stroke()
        // 底座
        c.globalAlpha = 1
        c.shadowBlur = 10
        c.fillStyle = "rgba(10,14,20,0.88)"
        c.beginPath()
        c.arc(0, 0, 26, 0, Math.PI * 2)
        c.fill()
        c.strokeStyle = s.color
        c.lineWidth = 3
        c.stroke()
        // 字符
        c.shadowBlur = 6
        c.fillStyle = s.color
        c.font = "bold 28px sans-serif"
        c.textAlign = "center"
        c.textBaseline = "middle"
        c.fillText(s.glyph, 0, 1)
        c.restore()
        return this
    }
    pick() {
        const s = PROP_STYLE[this.type]
        audio.get.play()
        Effects.ring(this.x, this.y, 20, 110, s.color, 22, 6)
        Effects.burst(this.x, this.y, 18, [s.color, "#ffffff", s.color], { speed: 6, life: 22, size: 5, additive: true, glow: true })
        if (addConsumable(this.type)) {
            Effects.text(ctx, this.x, this.y - 50, "获得 " + s.name + "（" + bagState.counts[this.type] + "/" + BAG_STACK_MAX + "）", 900, s.color)
        } else {
            // 背包已满：立即生效，不浪费
            applyConsumableEffect(this.type)
        }
    }
}

const list: Prop[] = []
let defs: PropDef[] = []

function load(mapProps?: PropDef[]) {
    list.length = 0
    defs = (mapProps ?? []).filter(p => p && p.type in PROP_STYLE)
    for (const d of defs) {
        list.push(new Prop(d.x, d.y, d.type))
    }
}

function clear() {
    list.length = 0
}

/** 重新摆放本关道具（读档/回来时恢复） */
function respawn() {
    load(defs)
}

function loop() {
    for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.draw()
        if (player1.alive && P2Pdistance(p.x, p.y, player1.x, player1.y) <= PICK_RADIUS) {
            p.pick()
            mpClientHooks.prop?.(p.x, p.y)
            list.splice(i, 1)
        }
    }
}

const props = {
    list,
    load,
    clear,
    respawn,
    loop,
}
export { props }
