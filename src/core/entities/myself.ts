/**
 * 玩家
 */
import { baseSquare } from "./base"
import { XYtest, adsorbent, noOut, P2Pdistance } from "../math"
import { config, even, setting } from "../config"
import { Enemy } from "./enemy"
import { onPressKey, player1, playerspeedcontrol, catapultspeedcontrol } from "../world"
import { skul } from "./catapult"
import { frame, stopLoop } from "../game"
import { gameState } from "../state"
import { Wall } from "./wall"
import { sfx } from "../utils/audio"
import { items } from "./Items"
import { Effects } from "../effects"
import { mouse, getMouseWorld } from "../input"
import { traps } from "./traps"
import { currentWeapon, type WeaponDef } from "../weapons"
import { mp, mpClientHooks } from "../remote"
import { weaponDamageMul, weaponIntervalMul, weaponRangeMul } from "../weaponProgress"
import { shakeCamera } from "../camera"
import { imgload } from "../utils/imgloader"

class player extends baseSquare {
    HP: number
    MP: number
    stamina: number
    isOnShooting: boolean
    vx!: number
    vy!: number
    weapon: any
    dashTime: number
    dashCooldown: number
    dashDirX: number
    dashDirY: number
    lastDirX: number
    lastDirY: number
    aimDirX: number
    aimDirY: number
    shieldTimer: number //护盾剩余帧数（无敌）
    frenzyTimer: number //狂暴剩余帧数（极速射击）
    rangeBuffTimer: number //鹰眼药剂：射程 buff 剩余帧数
    vulnTimer: number //负面状态：易伤（受到伤害 +25%）
    slowTimer: number //负面状态：减速（移速 -28%）
    /**
     *
     * @param {*} ctx
     * @param {Number} x 物体中心点x坐标
     * @param {Number} y 物体中心点y坐标
     * @param {Number} w 物体宽度
     * @param {Number} h 物体高度
     */

    constructor(ctx: CanvasRenderingContext2D, x?: number, y?: number, w?: number, h?: number) {
        super(ctx, x, y, w, h)
        this.HP = player.MaxHP
        this.MP = player.MaxMP
        this.stamina = player.Maxstamina //现在的体力
        this.isOnShooting = false
        this.alive = true
        this.weapon = skul
        this.dashTime = 0
        this.dashCooldown = 0
        this.dashDirX = 0
        this.dashDirY = 0
        this.lastDirX = 1
        this.lastDirY = 0
        this.aimDirX = 1
        this.aimDirY = 0
        this.shieldTimer = 0
        this.frenzyTimer = 0
        this.rangeBuffTimer = 0
        this.vulnTimer = 0
        this.slowTimer = 0
    }
    /**
     * 固有属性
     */
    static names = "我自己"
    static imgcenter = [9, 0] //正常
    static imgp = player.imgcenter//现在图像位置


    static imgflash = [9, 1] //变白
    static imgup = [9, 2] //朝上
    static imgleft = [9, 3] //朝左
    static imgright = [9, 4] //朝右
    static imgdown = [9, 5] //朝下

    static moveSpeed = 10 //实时移速
    static baseSpeed = 10 //基础移速
    static speedAdd = 5 //移速加成
    static MaxHP = 160 //基础血量
    static MaxMP = 100 //基础蓝量
    static Maxstamina = 40//体力上限(度数)(最高90)
    static staminaBurnRate = 8 //体力消耗速度（每0.5秒（30帧）减少这么多）
    static staminaRecoveryRate = 4 //体力恢复速度（每0.5秒（30帧）增加这么多）
    static canSpeedUp = true //能够加速

    static dashSpeed = 26 //冲刺速度（像素/帧）
    static dashDuration = 8 //冲刺持续帧数
    static dashCost = 14 //冲刺消耗体力
    static dashCooldownTime = 44 //冲刺冷却帧数

    static Maxshot = 24 //最大弹幕数量
    static shootingList: Array<any> = [] //弹幕队列
    static atShootInterval = false //是否处于射击间隔
    static lastShootTime = 0 //上一发子弹时间
    static ShootInterval = 100 //射击间隔(ms)
    static MPRegenRate = 5 //每秒自动恢复蓝量
    static lastRegenTime = 0 //上次回蓝时间
    static ShootspeedLose = 0.6 //弹幕初速度损失（带有n%的玩家速度）
    static invincibleTime = 600 //受击后无敌时间
    static isInvincible = false //处于无敌状态
    static invincibleTimer = 0 //无敌剩余帧数
    static hurtFlash = 0 //受击红屏剩余帧数

    static adsorbentPosition = 300 //吸附距离
    static adsorbentSpeed = 15 //吸附速度

    // 类 Rogue 强化带来的成长属性（由 upgrades.ts 修改并在重置时恢复）
    static damageMul = 1 //弹幕伤害倍率
    static extraShots = 0 //每次射击额外散射弹数量
    static pierce = 0 //弹幕额外穿透数
    static explosiveRounds = 0 //爆裂弹幕等级
    static lifesteal = 0 //击杀回血
    static hpRegen = 0 //每秒回血
    static damageTakenMul = 1 //受伤倍率
    static thorns = 0 //受击反击伤害
    static xpMul = 1 //经验倍率
    static burnDps = 0 //弹幕灼烧每秒伤害
    static rangeMul = 1 //射程 / 近战范围倍率（鹰眼强化、护符）
    static meleeMul = 1 //近战武器伤害倍率
    static frost = 0 //霜冻：命中使敌人减速（1 = 35% 减速 1.5 秒）
    /**
    * 同时绘制名字
    * @returns self
    */

    draw() {
        //无敌闪烁
        if (player.isInvincible && frame.c % 30 > 15) {

            super.drawImg(player.imgflash)
            this.drawShield()
            this.showName(player.names)
            this.beenHit()
            this.checkHPMP()
            this.speedUp()
            this.shoot()
            return this
        }
        if (this.alive) {//如果没死
            var coordinate = ""
            if (config.displayPosition) {
                coordinate = `(${Math.floor(this.x)},${Math.floor(this.y)})`
            }
            var names = player.names + coordinate
            super.drawImg(player.imgp)
            this.drawShield()

            super.showName(player.names)
            this.beenHit()
            this.checkHPMP()
            this.regenMP()
            this.speedUp()
            this.shoot()

        } else {
            // 联机中阵亡不停止世界（队友继续战斗，房主继续广播快照），阵亡者以幽灵形态自由移动观战
            if (!mp.playing) stopLoop()
            else this.drawGhost()
            gameState.status = "dead"
        }

        return this
    }
    /** 联机阵亡后的幽灵形态：半透明漂浮、可穿墙移动观战，不参与战斗 */
    drawGhost() {
        const c = this.ctx
        const bob = Math.sin(frame.c * 0.08) * 6
        const pulse = 0.5 + 0.5 * Math.sin(frame.c * 0.14)
        const dx = Math.floor(this.x - this.w / 2)
        const dy = Math.floor(this.y - this.h / 2 + bob)
        c.save()
        // 脚下幽灵光圈
        c.globalAlpha = 0.3 + pulse * 0.25
        c.strokeStyle = "#7dd3fc"
        c.lineWidth = 4
        c.beginPath()
        c.ellipse(this.x, this.y + 30, 44, 20, 0, 0, Math.PI * 2)
        c.stroke()
        // 幽灵本体（半透明 + 青色调）
        c.globalAlpha = 0.46 + pulse * 0.16
        c.drawImage(this.img, player.imgp[0] * 100, player.imgp[1] * 100, 100, 100, dx, dy, this.w, this.h)
        c.globalCompositeOperation = "lighter"
        c.globalAlpha = 0.28 + pulse * 0.14
        c.drawImage(imgload.tintCell(player.imgp[0], player.imgp[1], "#7dd3fc"), 0, 0, 100, 100, dx, dy, this.w, this.h)
        c.restore()
        // 标签
        c.save()
        c.globalAlpha = 0.88
        c.font = "bold 22px sans-serif"
        c.textAlign = "center"
        c.textBaseline = "middle"
        c.lineWidth = 5
        c.strokeStyle = "rgba(0,0,0,0.72)"
        c.strokeText("幽灵观战", this.x, this.y - 78 + bob * 0.4)
        c.fillStyle = "#bae6fd"
        c.fillText("幽灵观战", this.x, this.y - 78 + bob * 0.4)
        c.restore()
    }
    /** 护盾道具生效时的金色护罩 */
    drawShield() {
        if (this.shieldTimer <= 0) return
        this.ctx.save()
        const pulse = 0.55 + 0.35 * Math.sin(frame.c * 0.35)
        this.ctx.globalAlpha = pulse
        this.ctx.strokeStyle = "#facc15"
        this.ctx.lineWidth = 4
        this.ctx.beginPath()
        this.ctx.arc(this.x, this.y, 64, 0, Math.PI * 2)
        this.ctx.stroke()
        this.ctx.globalAlpha = pulse * 0.3
        this.ctx.lineWidth = 10
        this.ctx.stroke()
        this.ctx.restore()
    }
    /** 根据弧度方向切换朝向贴图 */
    static faceAngle(angle: number) {
        const deg = (angle * 180 / Math.PI + 360) % 360
        if (deg >= 45 && deg < 135) player.imgp = player.imgdown
        else if (deg >= 135 && deg < 225) player.imgp = player.imgleft
        else if (deg >= 225 && deg < 315) player.imgp = player.imgup
        else player.imgp = player.imgright
    }
    static showimgdirection(direction: Direction) {
        switch (direction) {
            case Direction.R:
                player.imgp = player.imgright
                break;
            case Direction.L:
                player.imgp = player.imgleft
                break;
            case Direction.U:
                player.imgp = player.imgup
                break;
            case Direction.D:
                player.imgp = player.imgdown
                break;
            case Direction.C:
                player.imgp = player.imgcenter
                break;
            default:
                player.imgp = player.imgcenter
                break;
        }
    }
    /**
     * 每秒自动恢复少量蓝量
     */
    regenMP() {
        if (this.MP >= player.MaxMP) {
            return
        }
        const now = performance.now()
        if (player.lastRegenTime == 0) {
            player.lastRegenTime = now
            return
        }
        if (now - player.lastRegenTime >= 1000) {
            player.lastRegenTime = now
            this.MP = Math.min(player.MaxMP, this.MP + player.MPRegenRate)
        }
    }
    /**
     * 显示实时体力
     */
    showRealTimeStamina() {
        var r = this.w + 30
        var per = player.Maxstamina * 2 / 360

        if (this.stamina <= player.Maxstamina / 4) {//1/4体力告警
            this.ctx.shadowBlur = 20;
            this.ctx.shadowColor = "red";
            this.ctx.fillStyle = "red";
        } else {
            this.ctx.fillStyle = "orange";
        }

        this.ctx.beginPath();//绘制实时体力条
        this.ctx.arc(this.x,
            this.y, r, 0.25 * Math.PI, (0.25 - this.stamina * 2 / 360) * Math.PI, true)
        this.ctx.arc(this.x, this.y, r - 15,
            (0.25 - this.stamina * 2 / 360) * Math.PI, 0.25 * Math.PI, false)
        this.ctx.closePath();
        this.ctx.fill()


        this.ctx.beginPath();//根据体力上限绘制边框
        this.ctx.arc(this.x,
            this.y, r, 0.25 * Math.PI, (0.25 - per) * Math.PI, true)
        this.ctx.arc(this.x, this.y, r - 15,
            (0.25 - per) * Math.PI, 0.25 * Math.PI, false)
        this.ctx.closePath();
        this.ctx.shadowBlur = 0;//恢复样式

        this.ctx.strokeStyle = "black";//显示文字
        this.ctx.stroke();
        if (config.showHPMPtext) {
            this.ctx.font = "20px sans-serif"
            this.ctx.fillStyle = "black";
            this.ctx.fillText(this.stamina + "/" + player.Maxstamina,
                this.x + r + 25, this.y)
        }

    }
    move(vx: number, vy: number) {
        // 无敌 / 受击红屏计时
        if (player.invincibleTimer > 0) {
            player.invincibleTimer--
            if (player.invincibleTimer <= 0) player.isInvincible = false
        }
        if (player.hurtFlash > 0) player.hurtFlash--
        if (this.dashCooldown > 0) this.dashCooldown--
        if (this.shieldTimer > 0) this.shieldTimer--
        if (this.rangeBuffTimer > 0) this.rangeBuffTimer--
        if (this.vulnTimer > 0) this.vulnTimer--
        if (this.slowTimer > 0) this.slowTimer--
        if (this.frenzyTimer > 0) {
            this.frenzyTimer--
            if (frame.c % 3 === 0) Effects.trail(this.x + (Math.random() - 0.5) * 36, this.y + (Math.random() - 0.5) * 36, "#f472b6")
        }
        // 冲刺覆盖普通移动
        if (this.dashTime > 0) {
            this.dashTime--
            vx = this.dashDirX * player.dashSpeed
            vy = this.dashDirY * player.dashSpeed
            Effects.dust(this.x, this.y, "#7dd3fc")
            Effects.trail(this.x, this.y, "#38bdf8")
        } else {
            // 记录最后的移动方向（移动端无按键时冲刺沿该方向）
            if (vx || vy) {
                const l = Math.hypot(vx, vy)
                this.lastDirX = vx / l
                this.lastDirY = vy / l
                if (frame.c % 9 === 0) Effects.dust(this.x, this.y + 28, "#cbd5e1")
            }
            // 毒沼 / 减速 debuff（幽灵形态不受影响）
            const slow = this.alive ? traps.slowFactorAt(this.x, this.y) * (this.slowTimer > 0 ? 0.72 : 1) : 1
            if (slow !== 1) {
                vx *= slow
                vy *= slow
                if ((vx || vy) && frame.c % 10 === 0) Effects.burst(this.x, this.y + 30, 1, ["#86efac", "#4ade80"], { speed: 1.6, life: 24, size: 6, shape: "circle" })
            }
        }
        this.vx = vx
        this.vy = vy
        this.x += vx
        this.y += vy
        noOut(this)
        this.draw()
    }
    /**
     * 冲刺（鼠标右键 / 空格 / 移动端闪避按钮）：短暂无敌并快速位移
     * 方向优先级：传入方向 → 按键 → 左摇杆 → 上次移动方向
     */
    tryDash(dx: number, dy: number): boolean {
        if (!this.alive || this.dashTime > 0 || this.dashCooldown > 0) return false
        if (this.stamina < player.dashCost) return false
        if (!dx && !dy) {
            dx = (onPressKey.has("d") ? 1 : 0) - (onPressKey.has("a") ? 1 : 0)
            dy = (onPressKey.has("s") ? 1 : 0) - (onPressKey.has("w") ? 1 : 0)
        }
        if (!dx && !dy) {
            dx = playerspeedcontrol.vx
            dy = playerspeedcontrol.vy
        }
        if (!dx && !dy) {
            dx = this.lastDirX
            dy = this.lastDirY
        }
        const len = Math.hypot(dx, dy)
        if (len < 0.001) { dx = 1; dy = 0 } else { dx /= len; dy /= len }
        this.dashDirX = dx
        this.dashDirY = dy
        this.dashTime = player.dashDuration
        this.dashCooldown = player.dashCooldownTime
        this.stamina -= player.dashCost
        Effects.ring(this.x, this.y, 20, 95, "#7dd3fc", 18, 6)
        Effects.burst(this.x, this.y, 12, ["#bae6fd", "#7dd3fc", "#ffffff"], { speed: 5, life: 16, size: 5, additive: true, glow: true })
        mpClientHooks.fx?.("dash", { x: this.x, y: this.y })
        sfx("dash")
        return true
    }
    /** 鹰眼药剂生效时的射程倍率 */
    rangeBuff(): number {
        return this.rangeBuffTimer > 0 ? 1.5 : 1
    }
    /** 生成一发弹幕（多发散射共用），属性取自当前武器（含武器熟练度成长） */
    spawnBullet(ax: number, ay: number) {
        const def = currentWeapon()
        const s = new this.weapon(this.ctx, this.x, this.y, def.size, def.size, {
            damage: def.damage * player.damageMul * weaponDamageMul(def.id),
            range: (def.boomerang ? def.range * 0.56 : def.range) * player.rangeMul * weaponRangeMul(def.id) * this.rangeBuff(),
            pierce: def.pierce + player.pierce,
            explosive: def.explosive + player.explosiveRounds,
            homing: def.homing,
            knock: def.knock,
            color: def.color,
            boomerang: def.boomerang,
            weaponId: def.id,
        })
        s.speedx = ax * def.speed
        s.speedy = ay * def.speed
        s.initvx = this.vx * player.ShootspeedLose
        s.initvy = this.vy * player.ShootspeedLose
        player.shootingList.push(s)
    }
    /** 近战武器：横扫前方扇形范围，命中范围内所有敌人 */
    meleeAttack(angle: number, def: WeaponDef) {
        const reach = (def.melee ?? 180) * player.rangeMul * weaponRangeMul(def.id) * this.rangeBuff()
        const half = 1.12
        const dmg = def.damage * player.damageMul * weaponDamageMul(def.id) * player.meleeMul
        Effects.slash(this.x, this.y, angle, reach, half * 2, def.color, 12)
        Effects.muzzle(this.x + Math.cos(angle) * 54, this.y + Math.sin(angle) * 54, angle, def.color)
        mpClientHooks.fx?.("slash", { x: this.x, y: this.y, a: Math.round(angle * 180 / Math.PI), b: Math.round(reach), col: def.color })
        let hit = 0
        for (const e of Enemy.list) {
            if (!e.alive) continue
            const dx = e.x - this.x
            const dy = e.y - this.y
            const d = Math.hypot(dx, dy)
            if (d > reach + e.w * 0.35) continue
            let diffA = Math.atan2(dy, dx) - angle
            while (diffA > Math.PI) diffA -= Math.PI * 2
            while (diffA < -Math.PI) diffA += Math.PI * 2
            if (Math.abs(diffA) > half) continue
            ;(e as any)._lastHitBy = def.id
            e.hurt(dmg, def.knock, dx || Math.cos(angle), dy || Math.sin(angle))
            if (player.burnDps > 0) e.ignite(player.burnDps)
            if (player.frost > 0) e.chill(90)
            Effects.burst(e.x, e.y, 7, [def.color, "#ffffff", "#fef3c7"], { speed: 5.5, life: 13, size: 5, additive: true, glow: true })
            hit++
        }
        if (hit > 0) Effects.text(this.ctx, this.x, this.y - 84, hit > 1 ? "横扫 ×" + hit : "重击", 700, def.color)
    }
    /** 按当前武器的弹数与散射角，朝 baseAngle 方向发射一轮（extra 为多重弹幕额外弹数） */
    fireSpread(baseAngle: number, def: WeaponDef, extra: number) {
        const total = def.count + extra
        const fullSpread = def.spread > 0
            ? def.spread * (total / def.count)
            : 0.17 * Math.max(0, total - 1)
        for (let i = 0; i < total; i++) {
            const off = total > 1 ? -fullSpread / 2 + fullSpread * i / (total - 1) : 0
            this.spawnBullet(Math.cos(baseAngle + off), Math.sin(baseAngle + off))
        }
    }
    /**
     * 弹幕射击：
     * - 按住鼠标左键：朝准星自由射击
     * - 方向键：八方向连射
     * - 自动射击开启且未手动操作：自动瞄准最近的可见敌人（吸血鬼幸存者风格）
     * - 没蓝时仍会以 40% 射速继续射击，不会完全哑火
     */
    shoot() {//武器
        const kx = (onPressKey.has("arrowright") ? 1 : 0) - (onPressKey.has("arrowleft") ? 1 : 0)
        const ky = (onPressKey.has("arrowdown") ? 1 : 0) - (onPressKey.has("arrowup") ? 1 : 0)
        let ax = 0
        let ay = 0
        let cursorValid = false
        if (mouse.active && even.userAgent_pc) {
            const mw = getMouseWorld()
            const dx = mw.x - this.x
            const dy = mw.y - this.y
            const len = Math.hypot(dx, dy)
            if (len > 4) {
                ax = dx / len
                ay = dy / len
                cursorValid = true
            }
        }
        let mode: "none" | "manual" | "auto" | "face" = "none"
        if (mouse.down && even.userAgent_pc) {
            if (cursorValid) mode = "manual"
        } else if (catapultspeedcontrol.on && (catapultspeedcontrol.vx !== 0 || catapultspeedcontrol.vy !== 0)) {
            // 移动端右摇杆：手动瞄准并射击
            const len = Math.hypot(catapultspeedcontrol.vx, catapultspeedcontrol.vy) || 1
            ax = catapultspeedcontrol.vx / len
            ay = catapultspeedcontrol.vy / len
            mode = "manual"
        } else if (kx != 0 || ky != 0) {
            const len = Math.hypot(kx, ky)
            ax = kx / len
            ay = ky / len
            mode = "manual"
        } else if (setting.autoFire) {
            // 自动瞄准最近的可见敌人
            let best: any = null
            let bestD2 = 780 * 780
            for (const e of Enemy.list) {
                if (!e.alive) continue
                const dx = e.x - this.x
                const dy = e.y - this.y
                const d2 = dx * dx + dy * dy
                if (d2 < bestD2 && Wall.hasSight(this.x, this.y, e.x, e.y)) {
                    best = e
                    bestD2 = d2
                }
            }
            if (best) {
                const d = Math.sqrt(bestD2) || 1
                ax = (best.x - this.x) / d
                ay = (best.y - this.y) / d
                mode = "auto"
            }
        }
        if (mode === "none" && cursorValid) mode = "face"
        if (mode === "none" && !onPressKey.has("w") && !onPressKey.has("s") && !onPressKey.has("a") && !onPressKey.has("d")) {
            player.imgp = player.imgcenter
        }
        if (mode === "manual" || mode === "auto" || mode === "face") {
            player.faceAngle(Math.atan2(ay, ax))
        }
        if (mode === "manual" || mode === "auto") {
            this.aimDirX = ax
            this.aimDirY = ay
        }
        const shooting = mode === "manual" || mode === "auto"
        if (shooting) {
            const now = performance.now()
            const def = currentWeapon()
            const frenzy = this.frenzyTimer > 0
            const rate = frenzy ? 2.2 : 1
            // 武器基础间隔 × 武器熟练度 × 急速射击强化 × 狂暴
            let interval = def.interval * weaponIntervalMul(def.id) * (player.ShootInterval / 100) / rate
            const noMana = this.MP < def.mpCost
            if (noMana) interval *= 2.5 // 没蓝时降速但仍在射击
            if (now - player.lastShootTime >= interval) {
                player.lastShootTime = now
                if (!noMana && !frenzy) this.MP = Math.max(0, this.MP - def.mpCost)
                const baseAngle = Math.atan2(ay, ax)
                if (def.melee) {
                    // 近战武器：横扫周围敌人，不发射弹幕
                    this.meleeAttack(baseAngle, def)
                } else {
                    // 多重弹幕额外散射弹由 fireSpread 一并处理（狂暴时再多 1 发）
                    this.fireSpread(baseAngle, def, player.extraShots + (frenzy ? 1 : 0))
                }
                sfx("shoot")
                if (!def.melee) {
                    Effects.muzzle(this.x + ax * 34, this.y + ay * 34, baseAngle, frenzy ? "#f472b6" : def.color)
                }
                if (noMana) {
                    player.throttle(() => {
                        sfx("empty")
                    }, 1000)
                }
            }
        }
        player.updateShootingList()
    }
    /**
     * 移动所有弹幕，移除已失效的弹幕，并限制最大弹幕数
     */
    static updateShootingList() {
        player.shootingList.forEach(sk => {
            const out = sk.goneRenge > (sk.range ?? skul.range)
            // 回旋骨镖：射程按去程计算，回程由返回逻辑自行结束
            if (out && !sk.boomerang) {
                sk.alive = false
            } else {
                sk.move(sk.speedx + sk.initvx, sk.speedy + sk.initvy)
            }
        });
        player.shootingList = player.shootingList.filter(sk => sk.alive)
        if (player.shootingList.length > player.Maxshot) {
            player.shootingList.splice(0, player.shootingList.length - player.Maxshot)
        }
    }
    // 函数节流（固定时间内无论触发几次，仅执行一次）
    static throttle(func: Function, interval: number) {
        if (player.atShootInterval) {// 终止后续代码的执行
            return
        }
        player.atShootInterval = true
        setTimeout(async () => {
            func()
            player.atShootInterval = false
        }, interval)
    }
    /**
     * 检查血量并且纠正,判断死活
     */
    checkHPMP() {
        if (this.HP <= 0) {
            this.alive = false
            this.HP = 0
        } else if (this.HP >= player.MaxHP) {
            this.HP = player.MaxHP
        }
        if (this.MP < 0) {
            this.MP = 0
        } else if (this.MP > player.MaxMP) {
            this.MP = player.MaxMP
        }
    }
    /**
     * 受到伤害，进入短暂无敌并被击退
     * @param debuff 命中附带的负面状态："vuln" 易伤（4 秒内受伤 +25%）/ "slow" 减速（3 秒内移速 -28%）
     */
    takeDamage(damage: number, sourceX?: number, sourceY?: number, knockDistance: number = 0, debuff?: string) {
        if (!this.alive || player.isInvincible || this.dashTime > 0 || this.shieldTimer > 0) {
            return
        }
        if (this.vulnTimer > 0) damage *= 1.25
        damage = Math.max(1, Math.round(damage * player.damageTakenMul))
        this.HP -= damage
        if (debuff === "vuln") this.vulnTimer = Math.max(this.vulnTimer, 240)
        else if (debuff === "slow") this.slowTimer = Math.max(this.slowTimer, 180)
        if (debuff === "vuln") Effects.text(this.ctx, this.x, this.y - 70, "易伤！", 800, "#f87171")
        else if (debuff === "slow") Effects.text(this.ctx, this.x, this.y - 70, "减速！", 800, "#86efac")
        if (sourceX !== undefined && sourceY !== undefined) {
            super.beenKnockBack(sourceX, sourceY, knockDistance)
        }
        player.isInvincible = true
        player.invincibleTimer = Math.round(player.invincibleTime / 1000 * 60)
        player.hurtFlash = 14
        shakeCamera(5, 12)
        Effects.burst(this.x, this.y, 12, ["#ef4444", "#fca5a5", "#ffffff"], { speed: 6, life: 16, size: 5, additive: true, glow: true })
        Effects.text(this.ctx, this.x, this.y - 40, "-" + Math.round(damage), 800, "#f87171")
        mpClientHooks.fx?.("hurt", { x: this.x, y: this.y, b: Math.round(damage) })
        sfx("hurt")
        if (this.HP <= 0) sfx(mp.playing ? "ghost" : "lose")
        // 荆棘指环：受击时反击周围敌人
        if (player.thorns > 0) {
            Effects.ring(this.x, this.y, 24, 170, "#fb7185", 18, 5)
            for (const e of Enemy.list) {
                if (!e.alive) continue
                if (P2Pdistance(e.x, e.y, this.x, this.y) <= 175) {
                    e.hurt(player.thorns, 30, e.x - this.x, e.y - this.y)
                }
            }
        }
    }
    /**
     * 使用X优先的投影检测与怪物的碰撞
     * 碰撞受伤进入短暂无敌
     */
    beenHit() {
        if (this.alive) {// 确保玩家还活着
            if (!player.isInvincible && this.dashTime <= 0) {
                XYtest(Enemy.list, this).forEach(e => {
                    if (e.alive) {
                        this.takeDamage(e.hitDamage, e.x, e.y, e.knockDistance, e.hitDebuff)
                    }
                })
            }
            //检测可拾取物品
            adsorbent(items.list, this, 50).forEach((i: any) => {
                const index = items.list.indexOf(i)
                if (index >= 0) {
                    items.list.splice(index, 1)
                    i.give(player1)
                    // 联机客机：通知房主移除该掉落
                    if (mp.guest && i._nid) mpClientHooks.pickup?.(String(i._nid))
                    sfx("pickup")
                    const c = i.imgp ? (i.imgp[1] == 8 ? "#4ade80" : "#38bdf8") : (i.color ?? "#67e8f9")
                    Effects.ring(this.x, this.y, 10, 46, c, 14, 4)
                }
            })
            Wall.checkWall(this)
        };
    }
    /**
     * shift加速功能
     */
    speedUp() {
        // 再生强化：每秒回血
        if (frame.c === 0 && player.hpRegen > 0 && this.HP > 0 && this.HP < player.MaxHP) {
            this.HP = Math.min(player.MaxHP, this.HP + player.hpRegen)
            Effects.burst(this.x, this.y, 5, ["#4ade80", "#86efac", "#ffffff"], { speed: 2, life: 18, size: 4, additive: true, glow: true })
        }
        if (player.canSpeedUp && this.stamina >= 0) {//能够加速并且体力>=0
            this.showRealTimeStamina()//显示体力条
            if (onPressKey.has("shift")) { //按住了shift
                if (this.stamina >= player.Maxstamina / 4) {//最低加速体力阈值
                    player.moveSpeed = player.baseSpeed + player.speedAdd //基础移速+移速加成
                } else {
                    player.moveSpeed = player.baseSpeed //恢复基础移速
                }
                if (this.stamina > 0 && frame.c % 2 < 1) {//每2帧减少
                    this.stamina--
                }
            } else {//没有按住shift（恢复体力状态）
                player.moveSpeed = player.baseSpeed //恢复基础移速
                if (this.stamina < player.Maxstamina && frame.c % 8 < 1) {
                    this.stamina++
                }
            }
        }
    }
}
enum Direction {
    R = "right",
    L = "left",
    U = "up",
    D = "down",
    C = "center"
}
export { player }
export { Direction }
