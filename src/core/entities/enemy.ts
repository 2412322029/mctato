/**
 * 怪物
 */
import { baseSquare } from "./base"
import { P2Pdistance, noOut } from "../math"
import { ctx, player1 } from "../world"
import { config, WORLD } from "../config"
import { Wall } from "./wall"
import { audio } from "../utils/audio"
import { items } from "./Items"
import { frame } from "../game"

let lastHitSoundAt = 0
let lastDieSoundAt = 0
import { gameState } from "../state"
import { Effects } from "../effects"
import { player } from "./myself"
import { traps } from "./traps"
import { rollAccessoryDrop } from "../upgrades"
import { remotePlayers, mpClientHooks } from "../remote"
import { currentWeapon } from "../weapons"
import { addWeaponXp } from "../weaponProgress"
import { spawnEBullet } from "./ebullets"
import { levelMod } from "../levelMods"
import { shakeCamera } from "../camera"

export type EnemyKind = "Zombie" | "Skeleton" | "Creeper" | "ZombieKing" | "Brute" | "Charger" | "Ghost" | "Archer"

/** 联机时敌人追击最近的存活玩家（房主自己或队友），单机只有房主自己 */
function nearestTarget(x: number, y: number): { x: number; y: number } {
    let best: { x: number; y: number } | null = player1.alive ? player1 : null
    let bestD = player1.alive ? P2Pdistance(x, y, player1.x, player1.y) : Infinity
    for (const rp of remotePlayers.values()) {
        if (!rp.seen || !rp.alive) continue
        const d = P2Pdistance(x, y, rp.x, rp.y)
        if (d < bestD) {
            bestD = d
            best = rp
        }
    }
    return best ?? player1
}

interface EnemyConfig {
    names: string
    MaxHP: number
    speed: number
    hitDamage: number
    knockDistance: number
    guardingRadius: number //警戒半径
    chasingDistance: number //跟随半径
    angreTime: number //仇恨时间 s
    w: number
    h: number
    imgnomal: number[] //正常
    imgrage: number[] //狂暴
    score: number //击杀得分
    drops: { heal: number, supply: number }
    particleColor?: string //死亡粒子颜色
    xp: number //掉落的经验值
}

/**
 * 僵尸---基础怪物
 */
class Zombie extends baseSquare {
    HP: number
    maxHP: number //本局难度缩放后的生命上限
    hitDamage: number
    knockDistance: number
    status: number
    imgp: number[]
    alanger: boolean
    staticPosition: Array<number>
    randomPosition: Array<number>
    wanderRange: number[]
    angreTimer: number
    path: Array<number>
    pathIndex: number
    repathTimer: number
    pathTargetX: number
    pathTargetY: number
    wanderTimer: number
    knockVx: number
    knockVy: number
    hitFlash: number
    fuseTimer: number
    hunter: boolean //怪物潮追猎者：无视警戒范围、始终追击玩家
    stuckTicks: number //卡住检测计时
    burnTicks: number //灼烧剩余帧数
    burnDps: number //灼烧每秒伤害
    _dmgText: any = null //当前合并中的受击飘字
    _pendingDmg: number = 0
    mirror: boolean = false //联机客机：房主世界的镜像（不做 AI，位置 / 血量来自快照）
    netTx: number = 0 //镜像目标位置（插值用）
    netTy: number = 0
    _nid: number = 0 //联机网络 id
    ghost: boolean = false //幽灵：无视石墙
    slowTimer: number = 0 //霜冻减速剩余帧数
    _lastHitBy: string = "" //最近命中它的武器 id（击杀时累计武器熟练度）

    constructor(ctx: any, x: number, y: number, w?: number, h?: number) {
        const conf = (new.target as typeof Zombie).conf
        super(ctx, x, y, w ?? conf.w, h ?? conf.h)
        this.maxHP = Math.max(1, Math.round(conf.MaxHP * Enemy.hpMul))
        this.HP = this.maxHP
        this.hitDamage = Math.max(1, Math.round(conf.hitDamage * Enemy.dmgMul))
        this.alive = true
        this.knockDistance = conf.knockDistance ?? this.w / 2//击退距离
        this.status = 0 //状态 0游荡/1跟随/2仇恨/3回家

        this.imgp = conf.imgnomal//现在图像位置
        this.alanger = false //已经发出生气声音
        this.staticPosition = JSON.parse(JSON.stringify([this.x, this.y])) //生成时的固定位置
        this.wanderRange = [200, 100]//游荡范围矩形
        this.randomPosition = [0, 0] //随机产生的目标点
        this.angreTimer = 0
        this.path = []
        this.pathIndex = 0
        this.repathTimer = 0
        this.pathTargetX = -9999
        this.pathTargetY = -9999
        this.wanderTimer = 0
        this.knockVx = 0
        this.knockVy = 0
        this.hitFlash = 0
        this.fuseTimer = -1 // >=0 表示自爆读条中
        this.hunter = false
        this.stuckTicks = 0
        this.burnTicks = 0
        this.burnDps = 0
        this.netTx = this.x
        this.netTy = this.y
    }
    /** 点燃（烬火之心饰品的弹幕灼烧效果） */
    ignite(dps: number, ticks = 180) {
        this.burnDps = Math.max(this.burnDps, dps)
        this.burnTicks = Math.max(this.burnTicks, ticks)
    }
    /** 霜冻减速（霜冻护符）：移速降低 35%，持续 ticks 帧 */
    chill(ticks = 90) {
        if (this.mirror) return
        this.slowTimer = Math.max(this.slowTimer, ticks)
    }
    /** 接触伤害附带的负面状态（子类重写） */
    get hitDebuff(): string {
        return ""
    }
    /**
     * 固有属性
     */
    static conf: EnemyConfig = {
        names: "僵尸",
        MaxHP: 300,
        speed: 5.5,
        hitDamage: 22,
        knockDistance: 20,
        guardingRadius: 300,
        chasingDistance: 450,
        angreTime: 50,
        w: 100,
        h: 100,
        imgnomal: [7, 0],
        imgrage: [7, 1],
        score: 10,
        drops: { heal: 0.14, supply: 0.16 },
        particleColor: "#84cc16",
        xp: 2,
    }

    get conf(): EnemyConfig {
        return (this.constructor as typeof Zombie).conf
    }

    /** 狂暴（残血）时的速度倍率 */
    get rageMul(): number {
        return 1
    }

    /** 击退抗性（体型越大越难被击退） */
    get knockMul(): number {
        return 1
    }

    /**
     * 子类专用 AI 钩子：返回 true 表示本帧已接管移动（不执行默认状态机）
     */
    specialAI(_target: { x: number; y: number }, _rage: number): boolean {
        return false
    }
    /**
     * 子类可重写的绘制后钩子
     */
    onDraw() { }
    /**
     * 同时绘制名字
     * @returns self
     */
    draw() {
        if (this.alive) {
            if (this.mirror) {
                // 镜像怪物：AI / 寻路 / 结算由房主负责，这里只播放受击与引爆表现
                if (this.hitFlash > 0) this.hitFlash--
                if (this.fuseTimer > 0) this.fuseTimer--
            } else {
                this.checkHP()
                if (!this.alive) return this
                this.guardingCircle()
                if (!this.ghost) Wall.checkWall(this)
            }
            var coordinate = ""
            if (config.displayPosition) {
                coordinate = `(${Math.floor(this.x)},${Math.floor(this.y)})`
            }
            const enraged = this.HP <= this.maxHP * 0.3
            this.imgp = (this.status == 2 || enraged) ? this.conf.imgrage : this.conf.imgnomal
            super.drawImg(this.imgp, this.w, this.h)
            // 受击闪白 / 自爆读条闪烁
            if (this.hitFlash > 0) {
                super.drawImgTinted(this.imgp, this.w, this.h, "#ffffff", Math.min(1, this.hitFlash / 6) * 0.55)
            } else if (this.fuseTimer >= 0 && (this.fuseTimer >> 2) % 2 === 0) {
                super.drawImgTinted(this.imgp, this.w, this.h, "#ffffff", 0.7)
            }
            super.showName(this.conf.names + coordinate)
            this.showRealTimeHP()
            this.onDraw()
        }
        return this
    }
    showRealTimeHP() {
        var maxHP = this.maxHP
        var HPpercent
        if (this.HP < 0) {
            HPpercent = 0
        } else if (this.HP > maxHP) {
            HPpercent = 1
        } else {
            HPpercent = this.HP / maxHP
        }
        if (this.isOutOfRange()) {//超出边界
            return
        }
        var barW = Math.max(this.w, 100)
        var barX = this.x - barW / 2
        var barY = this.y + this.h / 2 + 10
        this.ctx.fillStyle = "rgba(0,0,0,0.55)";
        this.ctx.fillRect(barX, barY, barW, 15);
        this.ctx.fillStyle = "#f71c1c";
        this.ctx.fillRect(barX, barY, barW * HPpercent, 15);

        this.ctx.beginPath();//边框
        this.ctx.rect(barX, barY, barW, 15);
        this.ctx.closePath();
        ctx.strokeStyle = "black";
        this.ctx.stroke();

        if (config.showHPMPtext) {//血条文字
            this.ctx.font = "16px sans-serif"
            this.ctx.fillStyle = "black";
            this.ctx.fillText(Math.floor(this.HP).toString(),
                barX + 20,
                barY + 14)
            this.ctx.fillText("/ " + maxHP,
                barX + 50,
                barY + 14)
        }

    }
    /**
     * 检查血量并且纠正
     */
    checkHP() {
        if (Number.isNaN(this.HP)) {
            this.HP = 0
            this.alive = false
        }

        if (this.HP <= 0) {
            this.HP = 0
            this.alive = false
        } else if (this.HP >= this.maxHP) {
            this.HP = this.maxHP
        }
    }
    wander() {
        const tx = this.staticPosition[0] + this.randomPosition[0]
        const ty = this.staticPosition[1] + this.randomPosition[1]
        const arrived = Math.hypot(tx - this.x, ty - this.y) < 8
        if (this.wanderTimer <= 0 || arrived) {
            this.randomPosition[0] = (Math.random() * 2 - 1) * this.wanderRange[0]
            this.randomPosition[1] = (Math.random() * 2 - 1) * this.wanderRange[1]
            this.wanderTimer = 90 + Math.floor(Math.random() * 120)
        }
        this.wanderTimer--
        const gx = this.staticPosition[0] + this.randomPosition[0]
        const gy = this.staticPosition[1] + this.randomPosition[1]
        this.moveTo(gx, gy, 1.2)
        Effects.linkto({ x: gx, y: gy }, this, 0, "yellow")
    }
    setStatus(s: number) {
        if (this.status !== s) {
            this.status = s
            this.pathIndex = 0
            this.repathTimer = 0
            this.pathTargetX = -9999
            this.pathTargetY = -9999
        }
    }
    /** 寻路安全距离：体型大于 110 的怪物（如僵尸王）需要更大的贴墙余量 */
    get pathPad(): number {
        return Math.max(0, this.w / 2 - 55)
    }
    /**
     * 沿寻路路径移动到目标点
     * @returns 是否已经到达目标附近
     */
    followPath(target: { x: number, y: number }, speed: number, color = "blue"): boolean {
        const pad = this.pathPad
        const arriveDist = Math.max(30, speed * 3)
        const prevX = this.x
        const prevY = this.y
        // 直线可达：直接走
        if (Wall.hasSight(this.x, this.y, target.x, target.y, pad)) {
            this.path = []
            this.pathIndex = 0
            this.stuckTicks = 0
            Effects.linkto(target, this, 0, color)
            super.moveTo(target.x, target.y, speed)
            return P2Pdistance(this.x, this.y, target.x, target.y) <= arriveDist
        }
        // 按需重新寻路：冷却到期 / 目标移动较远 / 路径已走完
        const targetMoved = Math.hypot(target.x - this.pathTargetX, target.y - this.pathTargetY)
        const exhausted = this.path.length > 0 && this.pathIndex >= this.path.length
        if (this.repathTimer <= 0 || targetMoved > 70 || exhausted) {
            const found = Wall.findPath(this, target, pad)
            this.path = found ?? []
            this.pathIndex = 0
            this.repathTimer = 24
            this.pathTargetX = target.x
            this.pathTargetY = target.y
        }
        if (this.path.length === 0) {
            // 无法寻路：朝目标直线移动，靠碰撞贴墙滑行
            super.moveTo(target.x, target.y, speed)
            Effects.linkto(target, this, 0, color)
            return P2Pdistance(this.x, this.y, target.x, target.y) <= arriveDist
        }
        // 跳过已走到的路径点
        while (this.pathIndex < this.path.length) {
            const n = Wall.nodeCoords[this.path[this.pathIndex]]
            if (!n || Math.hypot(n[0] - this.x, n[1] - this.y) <= arriveDist) this.pathIndex++
            else break
        }
        if (this.pathIndex >= this.path.length) {
            this.path = []
            this.pathIndex = 0
            super.moveTo(target.x, target.y, speed)
            return false
        }
        // 路径拉直：能直接看到更靠后的路径点就跳过中间点
        for (let i = this.path.length - 1; i > this.pathIndex; i--) {
            const n = Wall.nodeCoords[this.path[i]]
            if (n && Wall.hasSight(this.x, this.y, n[0], n[1], pad)) {
                this.pathIndex = i
                break
            }
        }
        const wp = Wall.nodeCoords[this.path[this.pathIndex]]
        if (config.showLink) {
            for (let i = this.pathIndex; i < this.path.length - 1; i++) {
                const a = Wall.nodeCoords[this.path[i]]
                const b = Wall.nodeCoords[this.path[i + 1]]
                if (a && b) Effects.linkto({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, 0, color)
            }
            Effects.linkto(this, { x: wp[0], y: wp[1] }, 0, color)
        }
        super.moveTo(wp[0], wp[1], speed)
        // 卡住检测：连续多帧几乎没动 → 清空路径并向侧面轻推挣脱
        if (Math.hypot(this.x - prevX, this.y - prevY) < Math.max(0.5, speed * 0.3)) {
            this.stuckTicks++
            if (this.stuckTicks > 25) {
                this.stuckTicks = 0
                this.path = []
                this.pathIndex = 0
                this.repathTimer = 0
                this.pathTargetX = -9999
                const dx = wp[0] - this.x
                const dy = wp[1] - this.y
                const len = Math.hypot(dx, dy) || 1
                const side = Math.random() < 0.5 ? 1 : -1
                this.knockVx += -dy / len * 3 * side
                this.knockVy += dx / len * 3 * side
            }
        } else {
            this.stuckTicks = 0
        }
        return false
    }
    /**
     * 警卫圈
     */
    guardingCircle() {
        var conf = this.conf
        // 计时器与击退惯性
        if (this.hitFlash > 0) this.hitFlash--
        if (this.repathTimer > 0) this.repathTimer--
        if (this.slowTimer > 0) this.slowTimer--
        if (this.burnTicks > 0) {
            this.burnTicks--
            if (this.burnTicks % 30 === 0 && this.burnDps > 0) {
                this.HP -= this.burnDps
                Effects.burst(this.x, this.y, 3, ["#fb923c", "#f97316", "#fde68a"], { speed: 2.5, life: 16, size: 4, additive: true, glow: true })
            }
        }
        if (this.knockVx !== 0 || this.knockVy !== 0) {
            this.x += this.knockVx
            this.y += this.knockVy
            this.knockVx *= 0.78
            this.knockVy *= 0.78
            if (Math.abs(this.knockVx) < 0.15) this.knockVx = 0
            if (Math.abs(this.knockVy) < 0.15) this.knockVy = 0
        }
        const aggro = nearestTarget(this.x, this.y)
        const distToPlayer = P2Pdistance(aggro.x, aggro.y, this.x, this.y)
        // 场地放大 1.8 倍，警戒圈与追击圈同步放大，避免隔墙追一半就放弃
        const RANGE_SCALE = 1.8
        const guardR = conf.guardingRadius * RANGE_SCALE
        const chaseR = conf.chasingDistance * RANGE_SCALE
        // 怪物潮追猎者：始终处于追击状态，直到进入正常状态机
        if (this.hunter && this.status !== 1 && this.status !== 2) {
            this.setStatus(1)
        }
        // 玩家进入警卫圈  游荡/回家->跟随
        if ((this.status == 0 || this.status == 3) && distToPlayer <= guardR) {
            this.setStatus(1)//跟随
        }
        // 玩家逃出追击圈  跟随->回家（追猎者不会放弃；正在沿寻路路径绕墙时也不放弃）
        const followingPath = this.path.length > 0 && this.pathIndex < this.path.length
        if (!this.hunter && this.status == 1 && distToPlayer >= chaseR && !followingPath) {
            this.setStatus(3) //回家
        }
        // 仇恨->回家
        if (this.status == 2 && this.angreTimer >= conf.angreTime) {
            this.alanger = false
            this.setStatus(3)//脱离仇恨 回家
        }
        if (this.fuseTimer >= 0) {
            // 自爆读条中原地不动，由 Creeper.onDraw 触发爆炸
            if (this.fuseTimer > 0) this.fuseTimer--
        } else {
            // 沙暴机制：沙暴期间敌人移速 +20%
            const rage = this.rageMul * (this.slowTimer > 0 ? 0.65 : 1) * (levelMod.sandstorm ? 1.2 : 1) * traps.slowFactorAt(this.x, this.y)
            const target = nearestTarget(this.x, this.y)
            if (!this.specialAI(target, rage)) {
                switch (this.status) {
                    case 0://游荡
                        this.wander()
                        break;
                    case 1://跟随
                        this.followPath(target, conf.speed * rage, "blue")
                        break;
                    case 2://仇恨  //寻路
                        if (!this.alanger) { audio.anger.play() }
                        this.alanger = true// 发声音flag
                        if (frame.c == 0) { this.angreTimer++ }//仇恨计时
                        this.followPath(target, conf.speed * 1.5 * rage, "red")
                        break;
                    case 3://回家 //寻路
                        if (this.followPath({ x: this.staticPosition[0], y: this.staticPosition[1] }, conf.speed, "green")) {
                            this.setStatus(0)
                        }
                        break;
                    default:
                        break;
                }
            }
        }
        if (config.showGuardingCircle) {
            this.ctx.beginPath();//警戒圈
            this.ctx.strokeStyle = 'red';
            this.ctx.arc(this.x, this.y, conf.guardingRadius, 0, Math.PI * 2);
            this.ctx.stroke();

            this.ctx.beginPath();//追击圈
            this.ctx.strokeStyle = 'blue';
            this.ctx.arc(this.x, this.y, conf.chasingDistance, 0, Math.PI * 2);
            this.ctx.stroke();
            this.ctx.strokeStyle = 'black';
        }
        if (config.showwanderRange) {
            this.ctx.beginPath();//游荡圈
            this.ctx.fillStyle = 'rgba(200,200,100,0.2)';
            this.ctx.rect(this.staticPosition[0] - this.wanderRange[0],
                this.staticPosition[1] - this.wanderRange[1],
                this.wanderRange[0] * 2, 2 * this.wanderRange[1]);
            this.ctx.fill();
        }
    }
    hurt(damage: number, knockDistance: number = 20, dirX: number = -1, dirY: number = 0) {//伤害值，击退距离，击退方向
        if (!this.alive) return
        if (this.mirror) {
            // 客机镜像：本地只做受击反馈，实际伤害 / 击杀由房主结算
            const wasAlive = this.HP > 0
            this.HP = Math.max(0, this.HP - damage)
            if (wasAlive && this.HP <= 0) {
                addWeaponXp(this._lastHitBy || currentWeapon().id, 1)
            }
            this.hitFlash = 6
            const now = performance.now()
            if (now - lastHitSoundAt >= 45) {
                lastHitSoundAt = now
                audio.behit.play()
            }
            Effects.burst(this.x, this.y, 8, ["#fecaca", "#fca5a5", "#ffffff"], { speed: 5, life: 12, size: 5, additive: true })
            Effects.ring(this.x, this.y, 14, 48, "#fecaca", 10, 3)
            if (this._dmgText && !this._dmgText.dead) {
                this._pendingDmg += Math.round(damage)
                this._dmgText.text = "-" + this._pendingDmg
                this._dmgText.x = this.x
                this._dmgText.y = this.y - this.h / 2
                this._dmgText.life = this._dmgText.maxLife
            } else {
                this._pendingDmg = Math.round(damage)
                this._dmgText = Effects.text(this.ctx, this.x, this.y - this.h / 2, "-" + this._pendingDmg, 700, "#fecaca")
            }
            if (this._nid) mpClientHooks.hit?.(this._nid, damage, dirX, dirY)
            return
        }
        this.HP -= damage
        // 受击音效节流，避免高频命中时叠加大量音源造成卡顿
        const now = performance.now()
        if (now - lastHitSoundAt >= 45) {
            lastHitSoundAt = now
            audio.behit.play()
        }
        this.hitFlash = 6
        this.status = 2 //产生仇恨
        this.angreTimer = 0 //刷新仇恨计时
        this.repathTimer = 0
        this.pathIndex = 0
        const len = Math.sqrt(dirX * dirX + dirY * dirY) || 1
        this.knockVx += dirX / len * knockDistance / 4 * this.knockMul
        this.knockVy += dirY / len * knockDistance / 4 * this.knockMul
        Effects.burst(this.x, this.y, 8, ["#fecaca", "#fca5a5", "#ffffff"], { speed: 5, life: 12, size: 5, additive: true })
        Effects.ring(this.x, this.y, 14, 48, "#fecaca", 10, 3)
        // 同一敌人连续受击时合并到一个飘字，避免高射速下飘字爆炸式增长拖慢渲染
        if (this._dmgText && !this._dmgText.dead) {
            this._pendingDmg += Math.round(damage)
            this._dmgText.text = "-" + this._pendingDmg
            this._dmgText.x = this.x
            this._dmgText.y = this.y - this.h / 2
            this._dmgText.life = this._dmgText.maxLife
        } else {
            this._pendingDmg = Math.round(damage)
            this._dmgText = Effects.text(this.ctx, this.x, this.y - this.h / 2, "-" + this._pendingDmg, 700, "#fecaca")
        }
    }
    dei() {
        const dieNow = performance.now()
        if (dieNow - lastDieSoundAt >= 50) {
            lastDieSoundAt = dieNow
            audio.die.play()
        }
        const color = this.conf.particleColor ?? "#84cc16"
        Effects.burst(this.x, this.y, 20, [color, "#ffffff", color], { speed: 7, life: 26, size: 7, gravity: 0.08, friction: 0.92 })
        Effects.burst(this.x, this.y, 8, [color, "#a3a3a3"], { speed: 3, life: 36, size: 10, friction: 0.9, shape: "circle" })
        Effects.ring(this.x, this.y, this.w * 0.2, this.w * 0.85, color, 20, 5)
        // 掉落经验宝石
        items.list.push(new items.gem(this.x + (Math.random() - 0.5) * 40, this.y + (Math.random() - 0.5) * 40, this.conf.xp))
        // 稀有掉落饰品
        const accChance = this.conf.names === "僵尸王" ? 1 : this.conf.names === "苦力怕" ? 0.08 : this.conf.names === "骷髅" ? 0.05 : 0.03
        if (Math.random() < accChance) {
            const accId = rollAccessoryDrop()
            if (accId) items.list.push(new items.relic(this.x + (Math.random() - 0.5) * 50, this.y + (Math.random() - 0.5) * 50, accId))
        }
        var drops = this.conf.drops
        // 血蓝掉落按怪物强度概率掉落：<1 为概率，>=1 为必掉数量 + 小数概率额外掉 1 个
        const rollDrop = (chance: number): number => {
            if (chance <= 0) return 0
            if (chance >= 1) {
                const whole = Math.floor(chance)
                return whole + (Math.random() < chance - whole ? 1 : 0)
            }
            return Math.random() < chance ? 1 : 0
        }
        const healDrops = rollDrop(drops.heal)
        const supplyDrops = rollDrop(drops.supply)
        for (let i = 0; i < healDrops; i++) {
            items.list.push(new items.heal(this.x + (Math.random() - 0.5) * 60, this.y + (Math.random() - 0.5) * 60))
        }
        for (let i = 0; i < supplyDrops; i++) {
            items.list.push(new items.supply(this.x + (Math.random() - 0.5) * 60, this.y + (Math.random() - 0.5) * 60))
        }
    }
}

/**
 * 骷髅---速度快、血量低
 */
class Skeleton extends Zombie {
    static conf: EnemyConfig = {
        ...Zombie.conf,
        names: "骷髅",
        MaxHP: 170,
        speed: 8.5,
        hitDamage: 26,
        guardingRadius: 400,
        chasingDistance: 550,
        angreTime: 40,
        imgnomal: [4, 0],
        imgrage: [4, 0],
        score: 15,
        drops: { heal: 0.16, supply: 0.2 },
        particleColor: "#e2e8f0",
        xp: 3,
    }
}

/**
 * 苦力怕---贴近玩家后读条自爆
 */
class Creeper extends Zombie {
    static conf: EnemyConfig = {
        ...Zombie.conf,
        names: "苦力怕",
        MaxHP: 100,
        speed: 6.5,
        hitDamage: 65,
        knockDistance: 60,
        guardingRadius: 350,
        chasingDistance: 500,
        angreTime: 30,
        imgnomal: [3, 0],
        imgrage: [3, 0],
        score: 20,
        drops: { heal: 0, supply: 0 },
        particleColor: "#22c55e",
        xp: 4,
    }
    static explodeRadius = 170
    static fuseRadius = 150
    static fuseTime = 34 // 读条帧数（约 0.57 秒，给玩家反应时间）
    get rageMul() {
        // 连锁引爆关卡：苦力怕移速 +15%
        return levelMod.id === "chain" ? 1.15 : 1
    }
    onDraw() {
        if (!this.alive) return
        const target = nearestTarget(this.x, this.y)
        const d = P2Pdistance(target.x, target.y, this.x, this.y)
        if (this.mirror) {
            // 客机镜像：引爆读条由房主决定，这里只绘制预警圈
            if (this.fuseTimer >= 0) this.drawFuseRing()
            return
        }
        if (this.fuseTimer < 0) {
            if (d <= Creeper.fuseRadius && (player1.alive || remotePlayers.size > 0)) {
                this.fuseTimer = Creeper.fuseTime
                audio.anger.play()
                // 预警圈：外圈就是爆炸范围
                Effects.ring(this.x, this.y, 20, Creeper.explodeRadius, "#fb923c", Creeper.fuseTime, 4)
            }
        } else if (this.fuseTimer === 0) {
            this.explode()
        } else {
            this.drawFuseRing()
        }
    }
    /** 读条时持续显示爆炸范围 */
    drawFuseRing() {
        if (this.isOutOfRange()) return
        const p = 1 - this.fuseTimer / Creeper.fuseTime
        this.ctx.save()
        this.ctx.globalAlpha = 0.18 + 0.32 * p
        this.ctx.strokeStyle = "#fb923c"
        this.ctx.lineWidth = 3
        this.ctx.setLineDash([10, 8])
        this.ctx.beginPath()
        this.ctx.arc(this.x, this.y, Creeper.explodeRadius, 0, Math.PI * 2)
        this.ctx.stroke()
        this.ctx.restore()
    }
    explode() {
        this.alive = false
        audio.die.play()
        Effects.explosion(this.x, this.y, Creeper.explodeRadius)
        Effects.text(this.ctx, this.x, this.y - 40, "BOOM!", 800, "orange")
        if (P2Pdistance(player1.x, player1.y, this.x, this.y) <= Creeper.explodeRadius) {
            player1.takeDamage(this.hitDamage, this.x, this.y, this.knockDistance)
        }
        // 爆炸也会波及周围的其他怪物
        for (const e of Enemy.list) {
            if (e === this || !e.alive) continue
            if (P2Pdistance(e.x, e.y, this.x, this.y) <= Creeper.explodeRadius) {
                e.hurt(this.hitDamage / 2, 40, e.x - this.x, e.y - this.y)
            }
        }
        // 连锁引爆机制：引爆范围内的其他苦力怕
        if (levelMod.id === "chain") {
            for (const e of Enemy.list) {
                if (e === this || !e.alive || e.mirror) continue
                if (!(e instanceof Creeper) || e.fuseTimer >= 0) continue
                if (P2Pdistance(e.x, e.y, this.x, this.y) <= Creeper.explodeRadius + 40) {
                    e.fuseTimer = 9
                    Effects.ring(e.x, e.y, 14, Creeper.explodeRadius, "#fb923c", 14, 4)
                }
            }
        }
    }
    dei() {
        //自爆后不留掉落物
    }
}

/**
 * 僵尸王---Boss
 */
class ZombieKing extends Zombie {
    static conf: EnemyConfig = {
        ...Zombie.conf,
        names: "僵尸王",
        MaxHP: 1800,
        speed: 4.2,
        hitDamage: 55,
        knockDistance: 6,
        guardingRadius: 450,
        chasingDistance: 600,
        angreTime: 999,
        w: 150,
        h: 150,
        imgnomal: [7, 0],
        imgrage: [7, 1],
        score: 100,
        drops: { heal: 2, supply: 2 },
        particleColor: "#a855f7",
        xp: 20,
    }
    get rageMul() {
        return this.HP <= this.maxHP * 0.3 ? 1.4 : 1
    }
    get knockMul() {
        return 0.15
    }
    summonCd = 300 // 王者召唤机制：每 14 秒召唤随从
    orbCd = 150 // 终焉弹幕机制：每 6 秒环形魔弹
    specialAI(target: { x: number; y: number }, _rage: number): boolean {
        if (this.mirror) return false
        if (levelMod.id === "summon") {
            if (this.summonCd > 0) this.summonCd--
            if (this.summonCd <= 0) {
                this.summonCd = 840
                for (let i = 0; i < 2; i++) {
                    const a = Math.random() * Math.PI * 2
                    const x = Math.max(140, Math.min(WORLD.W - 140, this.x + Math.cos(a) * 150))
                    const y = Math.max(140, Math.min(WORLD.H - 140, this.y + Math.sin(a) * 150))
                    const z = Enemy.spawn(Math.random() < 0.5 ? "Zombie" : "Skeleton", x, y)
                    if (z) {
                        z.hunter = true
                        z.setStatus(1)
                        Effects.ring(x, y, 10, 72, "#a855f7", 20, 4)
                        Effects.burst(x, y, 8, ["#c084fc", "#7e22ce", "#ffffff"], { speed: 4, life: 16, size: 5, additive: true, glow: true })
                    }
                }
                Effects.ring(this.x, this.y, 30, 190, "#a855f7", 24, 8)
                Effects.text(ctx, this.x, this.y - 110, "王者召唤！", 1100, "#c084fc")
                shakeCamera(7, 18)
                mpClientHooks.fx?.("boss", { x: this.x, y: this.y, s: 0 })
                audio.anger.play()
            }
        }
        if (levelMod.id === "orbs") {
            if (this.orbCd > 0) this.orbCd--
            if (this.orbCd <= 0) {
                const d = P2Pdistance(this.x, this.y, target.x, target.y)
                if (d <= 1200) {
                    this.orbCd = 360
                    const n = 12
                    const off = Math.atan2(target.y - this.y, target.x - this.x)
                    for (let i = 0; i < n; i++) {
                        const a = off + (i / n) * Math.PI * 2
                        spawnEBullet(
                            this.x + Math.cos(a) * 70, this.y + Math.sin(a) * 70,
                            Math.cos(a) * 6.4, Math.sin(a) * 6.4,
                            Math.round(14 * Enemy.dmgMul), 160, "orb"
                        )
                    }
                    Effects.ring(this.x, this.y, 40, 150, "#f472b6", 22, 7)
                    Effects.burst(this.x, this.y, 16, ["#f9a8d4", "#f472b6", "#ffffff"], { speed: 6, life: 20, size: 5, additive: true, glow: true })
                    Effects.text(ctx, this.x, this.y - 110, "终焉弹幕！", 1100, "#f472b6")
                    shakeCamera(6, 16)
                    mpClientHooks.fx?.("boss", { x: this.x, y: this.y, s: 1 })
                    audio.anger.play()
                }
            }
        }
        return false
    }
}

/**
 * 巨型僵尸---高血量、抗击退的精英
 */
class Brute extends Zombie {
    static conf: EnemyConfig = {
        ...Zombie.conf,
        names: "巨型僵尸",
        MaxHP: 620,
        speed: 4.2,
        hitDamage: 32,
        knockDistance: 8,
        guardingRadius: 340,
        chasingDistance: 500,
        angreTime: 60,
        w: 130,
        h: 130,
        imgnomal: [8, 0],
        imgrage: [8, 0],
        score: 30,
        drops: { heal: 0.55, supply: 0.6 },
        particleColor: "#64748b",
        xp: 6,
    }
    get knockMul() {
        return 0.3
    }
    get hitDebuff(): string {
        return "vuln"
    }
    get rageMul() {
        return this.HP <= this.maxHP * 0.3 ? 1.25 : 1
    }
}

/**
 * 冲锋野猪---短暂蓄力后直线冲锋
 */
class Charger extends Zombie {
    static conf: EnemyConfig = {
        ...Zombie.conf,
        names: "冲锋野猪",
        MaxHP: 260,
        speed: 4.6,
        hitDamage: 28,
        knockDistance: 40,
        guardingRadius: 520,
        chasingDistance: 800,
        angreTime: 999,
        w: 104,
        h: 104,
        imgnomal: [2, 0],
        imgrage: [2, 0],
        score: 25,
        drops: { heal: 0.12, supply: 0.25 },
        particleColor: "#f9a8d4",
        xp: 5,
    }
    chargeState = 0 // 0 待机 / 1 蓄力 / 2 冲锋
    chargeTimer = 0
    chargeCd = 40
    chargeVx = 0
    chargeVy = 0
    get knockMul() {
        return 0.5
    }
    get hitDebuff(): string {
        return "vuln"
    }
    specialAI(target: { x: number; y: number }, _rage: number): boolean {
        if (this.chargeCd > 0) this.chargeCd--
        if (this.chargeState === 0) {
            if (this.chargeCd <= 0 && this.status !== 3 && this.status !== 0) {
                const d = P2Pdistance(target.x, target.y, this.x, this.y)
                if (d <= 640 && d > 90 && Wall.hasSight(this.x, this.y, target.x, target.y, 20)) {
                    const len = Math.hypot(target.x - this.x, target.y - this.y) || 1
                    this.chargeVx = (target.x - this.x) / len
                    this.chargeVy = (target.y - this.y) / len
                    this.chargeState = 1
                    this.chargeTimer = 30
                    audio.anger.play()
                    Effects.ring(this.x, this.y, 16, 72, "#f472b6", 18, 4)
                    return true
                }
            }
            return false
        }
        if (this.chargeState === 1) {
            this.chargeTimer--
            if (this.chargeTimer <= 0) {
                this.chargeState = 2
                this.chargeTimer = 34
            }
            return true
        }
        this.chargeTimer--
        const sp = 15
        const px = this.x
        const py = this.y
        this.x += this.chargeVx * sp
        this.y += this.chargeVy * sp
        noOut(this)
        Wall.checkWall(this)
        if (frame.c % 2 === 0) Effects.dust(this.x - this.chargeVx * 26, this.y + 26, "#f9a8d4")
        const blocked = Math.hypot(this.x - px, this.y - py) < sp * 0.4
        if (this.chargeTimer <= 0 || blocked) {
            this.chargeState = 0
            this.chargeCd = 110
            this.repathTimer = 0
            if (blocked) Effects.burst(this.x, this.y, 8, ["#cbd5e1", "#f9a8d4"], { speed: 4, life: 14, size: 4 })
        }
        return true
    }
    onDraw() {
        if (this.mirror) return
        if (this.chargeState === 1 && !this.isOutOfRange()) {
            const c = this.ctx
            c.save()
            c.strokeStyle = "rgba(244,114,182,0.78)"
            c.lineWidth = 4
            c.setLineDash([14, 10])
            c.beginPath()
            c.moveTo(this.x, this.y)
            c.lineTo(this.x + this.chargeVx * 470, this.y + this.chargeVy * 470)
            c.stroke()
            c.restore()
        }
    }
}

/**
 * 幽灵---无视石墙直线飘向玩家，血量低但难以甩开
 */
class Ghost extends Zombie {
    static conf: EnemyConfig = {
        ...Zombie.conf,
        names: "幽灵",
        MaxHP: 150,
        speed: 6.8,
        hitDamage: 20,
        knockDistance: 10,
        guardingRadius: 700,
        chasingDistance: 1300,
        angreTime: 999,
        w: 96,
        h: 96,
        imgnomal: [4, 0],
        imgrage: [4, 0],
        score: 25,
        drops: { heal: 0.06, supply: 0.08 },
        particleColor: "#a5f3fc",
        xp: 4,
    }
    constructor(ctx: any, x: number, y: number, w?: number, h?: number) {
        super(ctx, x, y, w, h)
        this.ghost = true
    }
    get hitDebuff(): string {
        return "slow"
    }
    followPath(target: { x: number; y: number }, speed: number, _color = "blue"): boolean {
        super.moveTo(target.x, target.y, speed)
        return P2Pdistance(this.x, this.y, target.x, target.y) <= Math.max(30, speed * 3)
    }
    onDraw() {
        if (this.isOutOfRange()) return
        const fluid = 0.4 + 0.2 * Math.sin(performance.now() / 170 + this.x * 0.01)
        this.drawImgTinted(this.imgp, this.w, this.h, "#67e8f9", fluid)
    }
}

/**
 * 骷髅射手---保持中距离放箭，靠太近会后撤
 */
class Archer extends Zombie {
    static conf: EnemyConfig = {
        ...Zombie.conf,
        names: "骷髅射手",
        MaxHP: 160,
        speed: 5.4,
        hitDamage: 18,
        knockDistance: 14,
        guardingRadius: 640,
        chasingDistance: 980,
        angreTime: 999,
        imgnomal: [4, 0],
        imgrage: [4, 0],
        score: 30,
        drops: { heal: 0.12, supply: 0.28 },
        particleColor: "#fde68a",
        xp: 5,
    }
    shootCd = 50
    aimAngle = 0
    get knockMul() {
        return 0.8
    }
    specialAI(target: { x: number; y: number }, _rage: number): boolean {
        if (this.shootCd > 0) this.shootCd--
        if (this.status === 0 || this.status === 3) return false
        const dx = target.x - this.x
        const dy = target.y - this.y
        const d = Math.hypot(dx, dy) || 1
        this.aimAngle = Math.atan2(dy, dx)
        const sight = Wall.hasSight(this.x, this.y, target.x, target.y, 10)
        if (sight && this.shootCd <= 0 && d <= 860) {
            this.shootCd = 112
            // 高难度关卡三连射
            const triple = Enemy.dmgMul >= 1.2
            const spread = 0.24
            for (let i = 0; i < (triple ? 3 : 1); i++) {
                const a = this.aimAngle + (triple ? -spread + spread * i : 0)
                spawnEBullet(
                    this.x + Math.cos(a) * 42, this.y + Math.sin(a) * 42,
                    Math.cos(a) * 9.5, Math.sin(a) * 9.5,
                    Math.round(16 * Enemy.dmgMul), 120, "arrow"
                )
            }
            audio.bui.play()
            Effects.ring(this.x, this.y, 8, 36, "#fde68a", 10, 3)
        }
        if (d < 330 && sight) {
            // 玩家靠太近：后撤
            super.moveTo(this.x - dx / d * 240, this.y - dy / d * 240, this.conf.speed * 1.5)
            return true
        }
        if (d <= 720 && sight) {
            // 中距离：侧向游走保持射界
            const side = Math.sin(this.x * 0.013 + this.y * 0.017) > 0 ? 1 : -1
            super.moveTo(this.x - dy / d * 130 * side, this.y + dx / d * 130 * side, this.conf.speed * 0.6)
            return true
        }
        return false
    }
    onDraw() {
        if (this.mirror || this.isOutOfRange()) return
        const c = this.ctx
        c.save()
        c.strokeStyle = "rgba(253,230,138,0.88)"
        c.lineWidth = 4
        const bx = this.x + Math.cos(this.aimAngle) * 46
        const by = this.y + Math.sin(this.aimAngle) * 46
        c.beginPath()
        c.arc(bx, by, 18, this.aimAngle - 1.25, this.aimAngle + 1.25)
        c.stroke()
        c.restore()
    }
}

const EnemyMap = {
    Zombie,
    Skeleton,
    Creeper,
    ZombieKing,
    Brute,
    Charger,
    Ghost,
    Archer,
}

class Enemy {
    static list: Zombie[] = []
    static hpMul = 1
    static dmgMul = 1
    /** 按关卡难度缩放怪物血量 / 伤害（房主与客机镜像使用同一关卡难度，保持一致） */
    static setDifficulty(diff: number) {
        const d = Math.max(1, diff || 1)
        Enemy.hpMul = 1 + 0.12 * (d - 1)
        Enemy.dmgMul = 1 + 0.07 * (d - 1)
    }
    static craet(enemylist: Array<{ names: string, x: number, y: number }>) {
        enemylist.forEach(e => {
            const Ctor = EnemyMap[e.names as EnemyKind]
            if (Ctor) {
                Enemy.list.push(new (Ctor as any)(ctx, e.x, e.y))
            }
        })
    }
    static spawn(name: EnemyKind, x: number, y: number): Zombie | null {
        const Ctor = EnemyMap[name]
        if (!Ctor) return null
        const z = new (Ctor as any)(ctx, x, y)
        Enemy.list.push(z)
        return z
    }
    static random(n: number) {
        // 首次初始化时 player1 尚未赋值，此时不做远离玩家的判断
        const px = (player1 as any)?.x ?? -99999
        const py = (player1 as any)?.y ?? -99999
        for (let i = 0; i < n; i++) {
            let x = 0
            let y = 0
            for (let tries = 0; tries < 40; tries++) {
                x = 120 + Math.floor(Math.random() * (WORLD.W - 240))
                y = 120 + Math.floor(Math.random() * (WORLD.H - 240))
                if (P2Pdistance(x, y, px, py) < 300) continue
                const inWall = (Wall.walllist as any[]).some(w =>
                    Math.abs(w.x - x) < (w.w + 100) / 2 + 20 && Math.abs(w.y - y) < (w.h + 100) / 2 + 20
                )
                if (!inWall) break
            }
            Enemy.list.push(new Zombie(ctx, x, y))
        }
    }
    /** 敌人之间互相推开，避免完全重叠 */
    static separate() {
        const list = Enemy.list
        for (let i = 0; i < list.length; i++) {
            const a = list[i]
            if (!a.alive) continue
            for (let j = i + 1; j < list.length; j++) {
                const b = list[j]
                if (!b.alive) continue
                const dx = b.x - a.x
                const dy = b.y - a.y
                const minDist = (a.w + b.w) * 0.36
                const d2 = dx * dx + dy * dy
                if (d2 > 1e-4 && d2 < minDist * minDist) {
                    const d = Math.sqrt(d2)
                    const push = (minDist - d) * 0.12
                    const nx = dx / d
                    const ny = dy / d
                    a.x -= nx * push
                    a.y -= ny * push
                    b.x += nx * push
                    b.y += ny * push
                }
            }
        }
    }
    static movement() {
        Enemy.separate()
        // 横风走廊机制：周期横风推动场上的敌人（只作用于非镜像的真实敌人）
        const windX = levelMod.windX
        for (let i = Enemy.list.length - 1; i >= 0; i--) {
            const e = Enemy.list[i]
            if (e.mirror) continue // 客机镜像由 drawMirrors 负责
            if (e.alive) {
                if (windX !== 0 && !e.ghost) {
                    e.x = Math.max(60, Math.min(WORLD.W - 60, e.x + windX))
                    e.y = Math.max(60, Math.min(WORLD.H - 60, e.y + levelMod.windY))
                }
                e.draw()
            } else {
                e.dei()
                Enemy.list.splice(i, 1)
                // 击杀震动：普通敌人轻微顿挫，精英 / Boss 更明显
                if (e.w >= 140) shakeCamera(11, 22)
                else if (e.w >= 125) shakeCamera(4, 10)
                gameState.kills++
                gameState.combo++
                gameState.comboTimer = 180
                const mult = 1 + (gameState.combo - 1) * 0.1
                const gained = Math.round(e.conf.score * mult)
                gameState.score += gained
                addWeaponXp((e as any)._lastHitBy || currentWeapon().id, 1)
                Effects.text(ctx, e.x, e.y - e.h / 2 - 30,
                    "+" + gained + (gameState.combo >= 2 ? "  x" + gameState.combo : ""), 900, "#fde047")
                // 连杀奖励：每 10 连杀在击杀处掉落奖励
                if (gameState.combo > 0 && gameState.combo % 10 === 0) {
                    const rx = Math.max(120, Math.min(WORLD.W - 120, e.x))
                    const ry = Math.max(120, Math.min(WORLD.H - 120, e.y))
                    Effects.ring(rx, ry, 18, 130, "#fde047", 24, 6)
                    Effects.text(ctx, rx, ry - 76, "连杀奖励！", 1100, "#fde047")
                    items.list.push(new items.gem(rx, ry, 6))
                    items.list.push(new items.heal(rx + 26, ry + 18))
                    items.list.push(new items.supply(rx - 26, ry + 18))
                }
                // 嗜血强化：击杀回复生命
                if (player.lifesteal > 0 && player1.alive) {
                    player1.HP = Math.min(player.MaxHP, player1.HP + player.lifesteal)
                    Effects.burst(player1.x, player1.y, 5, ["#f43f5e", "#fb7185", "#ffffff"], { speed: 2.5, life: 16, size: 4, additive: true, glow: true })
                }
            }
        }
    }
    /** 客机：插值并绘制房主同步来的镜像怪物（不做 AI、不结算击杀） */
    static drawMirrors() {
        for (const e of Enemy.list) {
            if (!e.mirror || !e.alive) continue
            e.x += (e.netTx - e.x) * 0.4
            e.y += (e.netTy - e.y) * 0.4
            e.draw()
        }
    }
}

export { Enemy, Zombie, Skeleton, Creeper, ZombieKing, Brute, Charger, Ghost, Archer }
