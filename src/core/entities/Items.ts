import { Effects } from "../effects";
import { P2Pdistance } from "../math";
import { ctx, player1 } from "../world";
import { baseSquare } from "./base";
import { player } from "./myself";
import { addXp, runState } from "../state";
import { getAccessory, grantAccessory } from "../upgrades";
import { mpClientHooks } from "../remote";
import { sfx } from "../utils/audio";

class heal extends baseSquare {
    imgp: number[];
    size: number;
    magnet: boolean
    constructor(x: number, y: number, w = 20, h = 20) {
        super(ctx, x, y, w, h);
        this.ctx = ctx
        this.imgp = [9, 8]
        this.size = 40
        this.magnet = false
        this.show()
    }
    static HPS = 25
    show() {
        if (this.magnet || P2Pdistance(player1.x, player1.y, this.x, this.y) <= player.adsorbentPosition) {
            Effects.linkto(player1, this, player.adsorbentSpeed + (this.magnet ? 4 : 0))
        }
        super.drawImg(this.imgp, this.size, this.size)
    }
    give(who: { HP: number } | any) {
        Effects.text(ctx, this.x, this.y, "+ " + heal.HPS, 1000, "green")
        who.HP += heal.HPS
    }
}
class supply extends heal {
    constructor(x: number, y: number, w = 20, h = 20) {
        super(x, y, w, h);
        this.imgp = [8, 0]
        this.size = 40
        this.show()
    }
    static MPS = 15
    give(who: { MP: number } | any) {
        Effects.text(this.ctx, this.x, this.y, "+ " + supply.MPS, 1000, "blue")
        who.MP += supply.MPS
    }
}

/** 经验宝石（吸血鬼幸存者风格）：小怪掉落，吸附拾取后累积经验 */
class gem extends baseSquare {
    value: number
    magnet: boolean
    phase: number
    color: string
    constructor(x: number, y: number, value = 1) {
        super(ctx, x, y, 20, 20)
        this.ctx = ctx
        this.value = value
        this.magnet = false
        this.phase = Math.random() * Math.PI * 2
        this.color = value >= 8 ? "#fbbf24" : value >= 4 ? "#c084fc" : value >= 2 ? "#60a5fa" : "#67e8f9"
    }
    show() {
        const d = P2Pdistance(player1.x, player1.y, this.x, this.y)
        if (this.magnet || d <= player.adsorbentPosition) {
            Effects.linkto(player1, this, player.adsorbentSpeed + (this.magnet ? 3 : 0))
        }
        if (this.isOutOfRange()) return
        this.phase += 0.07
        const bob = Math.sin(this.phase) * 4
        const r = this.value >= 4 ? 13 : this.value >= 2 ? 11 : 9
        const c = ctx
        c.save()
        c.translate(this.x, this.y + bob)
        c.rotate(this.phase * 0.25)
        c.drawImage(Effects.glowSprite(this.color), -r * 2.3, -r * 2.3, r * 4.6, r * 4.6)
        c.fillStyle = this.color
        c.beginPath()
        c.moveTo(0, -r)
        c.lineTo(r * 0.72, 0)
        c.lineTo(0, r)
        c.lineTo(-r * 0.72, 0)
        c.closePath()
        c.fill()
        c.fillStyle = "rgba(255,255,255,0.75)"
        c.beginPath()
        c.moveTo(0, -r * 0.62)
        c.lineTo(r * 0.3, -r * 0.1)
        c.lineTo(0, r * 0.12)
        c.lineTo(-r * 0.3, -r * 0.1)
        c.closePath()
        c.fill()
        c.restore()
    }
    give(_who?: any) {
        const leveled = addXp(Math.max(1, Math.round(this.value * player.xpMul)))
        Effects.burst(this.x, this.y, leveled ? 10 : 4, [this.color, "#ffffff"], { speed: leveled ? 5 : 3, life: leveled ? 18 : 10, size: 4, additive: true, glow: true })
        if (leveled) {
            Effects.ring(player1.x, player1.y, 20, 120, "#fde047", 24, 6)
            mpClientHooks.fx?.("lvl", { x: player1.x, y: player1.y, s: runState.level })
            sfx("levelup")
        }
    }
}

/** 饰品掉落物：拾取后自动装备（有空槽时）或收入背包 */
class relic extends baseSquare {
    accId: string
    magnet: boolean
    phase: number
    constructor(x: number, y: number, accId: string) {
        super(ctx, x, y, 20, 20)
        this.ctx = ctx
        this.accId = accId
        this.magnet = false
        this.phase = Math.random() * Math.PI * 2
        const def = getAccessory(accId)
        this.imgp = []
        this.color = def?.color ?? "#fbbf24"
    }
    imgp: number[]
    show() {
        if (P2Pdistance(player1.x, player1.y, this.x, this.y) <= player.adsorbentPosition) {
            Effects.linkto(player1, this, player.adsorbentSpeed)
        }
        if (this.isOutOfRange()) return
        const def = getAccessory(this.accId)
        const color = def?.color ?? "#fbbf24"
        this.phase += 0.05
        const c = ctx
        c.save()
        c.translate(this.x, this.y + Math.sin(this.phase) * 4)
        // 光柱
        const g = c.createLinearGradient(0, -70, 0, 0)
        g.addColorStop(0, "rgba(0,0,0,0)")
        g.addColorStop(1, color)
        c.globalAlpha = 0.22 + 0.14 * Math.sin(this.phase * 2)
        c.fillStyle = g
        c.fillRect(-10, -70, 20, 70)
        // 外圈
        c.globalAlpha = 1
        c.strokeStyle = color
        c.beginPath()
        c.arc(0, 0, 24 + Math.sin(this.phase * 2) * 2, 0, Math.PI * 2)
        c.globalAlpha = 0.25
        c.lineWidth = 9
        c.stroke()
        c.globalAlpha = 1
        c.lineWidth = 3
        c.stroke()
        // 底座
        c.fillStyle = "rgba(10,14,20,0.9)"
        c.beginPath()
        c.arc(0, 0, 20, 0, Math.PI * 2)
        c.fill()
        c.strokeStyle = color
        c.lineWidth = 2
        c.stroke()
        c.fillStyle = color
        c.font = "bold 20px sans-serif"
        c.textAlign = "center"
        c.textBaseline = "middle"
        c.fillText(def?.glyph ?? "饰", 0, 1)
        c.restore()
    }
    give(_who?: any) {
        const def = getAccessory(this.accId)
        const res = grantAccessory(this.accId)
        const color = def?.color ?? "#fbbf24"
        Effects.ring(this.x, this.y, 20, 120, color, 24, 6)
        Effects.burst(this.x, this.y, 20, [color, "#ffffff", "#fde68a"], { speed: 6, life: 24, size: 5, additive: true, glow: true })
        if (res === "equipped") {
            Effects.text(ctx, this.x, this.y - 50, "装备饰品：" + (def?.name ?? ""), 1200, color)
        } else if (res === "stored") {
            Effects.text(ctx, this.x, this.y - 50, "饰品已收入背包：" + (def?.name ?? ""), 1200, color)
        } else {
            player1.HP = Math.min(player.MaxHP, player1.HP + 40)
            Effects.text(ctx, this.x, this.y - 50, (def?.name ?? "饰品") + " 已转化为治疗", 1200, "#4ade80")
        }
    }
}

var list: any = []
function loop() {
    list.forEach((i: any) => {
        i.show()
    });
}
const items = {
    heal,
    supply,
    gem,
    relic,
    loop,
    list
}
export { items }
