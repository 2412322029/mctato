/**
 * 发射物
 */
import { baseSquare } from "./base.js"
import { XYtest, P2Pdistance } from "../math.js"
import { Enemy, Zombie } from "./enemy.js"
import { Wall } from "./wall.js"
import { Effects } from "../effects.js"
import { audio } from "../utils/audio.js"
import { player } from "./myself.js"
import { player1 } from "../world"

export interface SkulOpts {
    damage?: number
    range?: number
    pierce?: number
    explosive?: number
    homing?: number
    knock?: number
    color?: string
    boomerang?: number
    weaponId?: string
}

class skul extends baseSquare {
    imgp: number[]
    goneRenge: number
    speedx: number
    speedy: number
    initvx: number
    initvy: number
    damage: number
    knockDistance: number
    trailTick: number
    pierce: number //可额外穿透的敌人数
    explosive: number //爆裂弹幕等级
    homing: number //追踪转向强度
    range: number //射程
    color: string
    hitList: any[] //已命中过的敌人（穿透时避免重复伤害）
    boomerang: boolean //掷出后折返
    returning: boolean
    age: number
    weaponId: string //发射该弹幕的武器（击杀时累计武器熟练度）
    /**
     *
     * @param {*} ctx
     * @param {Number} x 物体中心点x坐标
     * @param {Number} y 物体中心点y坐标
     * @param {Number} w 物体宽度
     * @param {Number} h 物体高度
     * @param {SkulOpts} opts 武器参数（不传则沿用默认法球属性）
     */
    constructor(ctx: any, x: number, y: number, w: number, h: number, opts: SkulOpts = {}) {
        super(ctx, x, y, w, h)
        this.imgp = [8, 0]
        this.goneRenge = 0 //已经走的距离
        this.trailTick = 0

        this.speedx = 0 //具有的速度
        this.speedy = 0 //具有的速度

        this.initvx = 0 //惯性速度（带有发射者的瞬时速度）
        this.initvy = 0 //惯性速度（带有发射者的瞬时速度）

        this.damage = opts.damage ?? 20 * player.damageMul //伤害
        this.alive = true
        this.knockDistance = opts.knock ?? 20//击退距离
        this.pierce = opts.pierce ?? 0
        this.explosive = opts.explosive ?? 0
        this.homing = opts.homing ?? 0
        this.range = opts.range ?? skul.range
        this.color = opts.color ?? "#38bdf8"
        this.hitList = []
        this.boomerang = !!opts.boomerang
        this.returning = false
        this.age = 0
        this.weaponId = opts.weaponId ?? ""
    }
    /**
     * 固有属性
     */
    static names = "凋零骷髅头"
    static speed = 20 //初始弹道速度
    static modify = 1 //攻速倍率
    static range = 1000//射程
    /**
    * 同时绘制名字
    * @returns self
    */
    draw() {
        if (this.alive) {
            const c = this.ctx
            const gs = this.w * 2.3
            c.save()
            c.globalCompositeOperation = "lighter"
            c.globalAlpha = 0.85
            c.drawImage(Effects.glowSprite(this.color), Math.round(this.x - gs / 2), Math.round(this.y - gs / 2), gs, gs)
            c.restore()
            super.drawImg(this.imgp, this.w, this.h)
            super.drawImgTinted(this.imgp, this.w, this.h, this.color, 0.55)
            if (this.trailTick++ % 2 === 0) {
                Effects.trail(this.x, this.y, this.color)
            }
            if (!this.boomerang) this.checkWall()
        }
        return this
    }
    checkWall() {
        XYtest(Wall.walllist, this).forEach(e => {
            if (this.alive) {
                this.alive = false
                Effects.burst(this.x, this.y, 4, [this.color, "#e0f2fe"], { speed: 3, life: 9, size: 3, additive: true })
            }
        })
    }
    move(vx: number, vy: number) {
        if (this.boomerang) {
            this.age++
            if (this.returning) {
                // 回程：每帧朝玩家转向，回到玩家身边后消失
                const dx = player1.x - this.x
                const dy = player1.y - this.y
                const d = Math.hypot(dx, dy) || 1
                const sp = Math.max(12, Math.hypot(this.speedx, this.speedy))
                const wantX = dx / d * sp
                const wantY = dy / d * sp
                this.speedx += (wantX - this.speedx) * 0.2
                this.speedy += (wantY - this.speedy) * 0.2
                this.x += this.speedx + this.initvx
                this.y += this.speedy + this.initvy
                this.goneRenge += Math.hypot(this.speedx, this.speedy)
                if ((this.age > 14 && d < 70) || this.age > 300) this.alive = false
                this.draw()
                this.aim()
                return
            }
            this.goneRenge += Math.hypot(vx, vy)
            this.x += vx
            this.y += vy
            if (this.goneRenge >= this.range) {
                this.returning = true
                this.hitList = [] // 回程可再次命中
            }
            this.draw()
            this.aim()
            return
        }
        if (this.homing > 0) this.home()
        this.goneRenge += Math.hypot(vx, vy)
        this.x += vx
        this.y += vy
        this.draw()
        this.aim()
    }
    /** 追踪：朝最近的敌人缓慢转向 */
    home() {
        let best: any = null
        let bestD2 = 560 * 560
        for (const e of Enemy.list) {
            if (!e.alive) continue
            const dx = e.x - this.x
            const dy = e.y - this.y
            const d2 = dx * dx + dy * dy
            if (d2 < bestD2) {
                bestD2 = d2
                best = e
            }
        }
        if (!best) return
        const speed = Math.hypot(this.speedx, this.speedy)
        if (speed < 0.01) return
        const cur = Math.atan2(this.speedy, this.speedx)
        const want = Math.atan2(best.y - this.y, best.x - this.x)
        let diff = want - cur
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        const turn = Math.max(-0.16, Math.min(0.16, diff * this.homing))
        const na = cur + turn
        this.speedx = Math.cos(na) * speed
        this.speedy = Math.sin(na) * speed
    }
    aim() {
        if (!this.alive) return
        XYtest(<Array<Zombie>>Enemy.list, this).forEach(e => {
            if (!e.alive || !this.alive) return
            if (this.hitList.includes(e)) return
            this.hitList.push(e)
            if (this.weaponId) (e as any)._lastHitBy = this.weaponId
            e.hurt(this.damage, this.knockDistance, this.speedx + this.initvx, this.speedy + this.initvy)
            if (player.burnDps > 0) e.ignite(player.burnDps)
            if (player.frost > 0) e.chill(90)
            Effects.burst(this.x, this.y, 6, [this.color, "#ffffff", this.color], { speed: 4.5, life: 11, size: 4, additive: true, glow: true })
            // 爆裂弹幕：命中点小范围爆炸，波及周围敌人
            if (this.explosive > 0) {
                const radius = 70 + this.explosive * 20
                Effects.ring(e.x, e.y, 10, radius, "#fb923c", 14, 4)
                Effects.burst(e.x, e.y, 12, ["#fdba74", "#fb923c", "#f97316"], { speed: radius / 12, life: 14, size: 5, additive: true, glow: true })
                for (const o of Enemy.list) {
                    if (o === e || !o.alive) continue
                    if (P2Pdistance(o.x, o.y, e.x, e.y) <= radius) {
                        if (this.weaponId) (o as any)._lastHitBy = this.weaponId
                        o.hurt(this.damage * (0.4 + 0.2 * this.explosive), 10, o.x - e.x, o.y - e.y)
                    }
                }
            }
            if (this.hitList.length > this.pierce) this.alive = false
        });
    }
}


export { skul }
