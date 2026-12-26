/**
 * 敌方弹幕（骷髅射手等）：
 * - 房主 / 单人：本地模拟、绘制并结算对玩家的伤害
 * - 联机客机：由房主快照同步位置，客机本地移动并结算对自己角色的伤害
 */
import { ctx, player1 } from "../world"
import { Effects } from "../effects"
import { P2Pdistance } from "../math"
import { Wall } from "./wall"
import { WORLD } from "../config"
import { mp } from "../remote"

export type EBulletKind = "arrow" | "orb"
export type EBulletDebuff = "" | "vuln" | "slow"

export interface EBullet {
    _nid: number
    x: number
    y: number
    vx: number
    vy: number
    dmg: number
    life: number
    kind: EBulletKind
    debuff: EBulletDebuff
    w: number
    h: number
    alive: boolean
    hitLocal: boolean
}

const KIND_INDEX: Record<EBulletKind, number> = { arrow: 0, orb: 1 }
const KIND_NAMES: EBulletKind[] = ["arrow", "orb"]

let nextBulletNid = 1

/** 房主 / 单人：真实存在的敌方弹幕 */
export const enemyBullets: EBullet[] = []
/** 客机：镜像的敌方弹幕 */
const mirrorBullets = new Map<number, EBullet>()

function makeBullet(x: number, y: number, vx: number, vy: number, dmg: number, life: number, kind: EBulletKind, debuff: EBulletDebuff, nid = 0): EBullet {
    return {
        _nid: nid, x, y, vx, vy, dmg, life, kind, debuff,
        w: kind === "orb" ? 34 : 26, h: kind === "orb" ? 34 : 26,
        alive: true, hitLocal: false,
    }
}

/** 房主 / 单人：生成一发敌方弹幕 */
export function spawnEBullet(x: number, y: number, vx: number, vy: number, dmg: number, life = 120, kind: EBulletKind = "arrow", debuff: EBulletDebuff = "") {
    if (enemyBullets.length >= 140) return
    enemyBullets.push(makeBullet(x, y, vx, vy, dmg, life, kind, debuff, nextBulletNid++))
}

export function resetEnemyBullets() {
    enemyBullets.length = 0
    mirrorBullets.clear()
    nextBulletNid = 1
}

function drawBullet(b: EBullet) {
    const c = ctx
    const angle = Math.atan2(b.vy, b.vx)
    c.save()
    c.translate(Math.round(b.x), Math.round(b.y))
    if (b.kind === "orb") {
        const gs = 64
        c.save()
        c.globalCompositeOperation = "lighter"
        c.globalAlpha = 0.8
        c.drawImage(Effects.glowSprite("#c084fc"), -gs / 2, -gs / 2, gs, gs)
        c.restore()
        c.fillStyle = "#c084fc"
        c.beginPath()
        c.arc(0, 0, 13, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = "#ffffff"
        c.beginPath()
        c.arc(0, 0, 6, 0, Math.PI * 2)
        c.fill()
    } else {
        c.rotate(angle)
        // 箭杆
        c.strokeStyle = "#fde68a"
        c.lineWidth = 5
        c.lineCap = "round"
        c.beginPath()
        c.moveTo(-18, 0)
        c.lineTo(14, 0)
        c.stroke()
        // 箭簇
        c.fillStyle = "#ffffff"
        c.beginPath()
        c.moveTo(22, 0)
        c.lineTo(8, -8)
        c.lineTo(8, 8)
        c.closePath()
        c.fill()
        // 尾羽
        c.strokeStyle = "#fb923c"
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(-18, 0)
        c.lineTo(-26, -7)
        c.moveTo(-18, 0)
        c.lineTo(-26, 7)
        c.stroke()
    }
    c.restore()
}

/** 房主 / 单人：推进敌方弹幕，撞墙消失，命中玩家结算伤害与负面状态 */
export function updateHostBullets() {
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
        const b = enemyBullets[i]
        b.x += b.vx
        b.y += b.vy
        b.life--
        if (b.life <= 0 || b.x < 40 || b.x > WORLD.W - 40 || b.y < 40 || b.y > WORLD.H - 40) {
            enemyBullets.splice(i, 1)
            continue
        }
        if (Wall.walllist.length) {
            let hitWall = false
            for (const w of Wall.walllist as any[]) {
                if (Math.abs(b.x - w.x) <= (b.w + w.w) / 2 && Math.abs(b.y - w.y) <= (b.h + w.h) / 2) {
                    hitWall = true
                    break
                }
            }
            if (hitWall) {
                Effects.burst(b.x, b.y, 4, ["#fde68a", "#ffffff"], { speed: 3, life: 9, size: 3, additive: true })
                enemyBullets.splice(i, 1)
                continue
            }
        }
        if (player1.alive && P2Pdistance(b.x, b.y, player1.x, player1.y) <= 46 + b.w * 0.3) {
            player1.takeDamage(b.dmg, b.x - b.vx * 8, b.y - b.vy * 8, 14, b.debuff)
            Effects.burst(b.x, b.y, 6, ["#fde68a", "#fb923c", "#ffffff"], { speed: 4, life: 12, size: 4, additive: true })
            enemyBullets.splice(i, 1)
            continue
        }
        if (!b.hitLocal) drawBullet(b)
    }
}

/** 房主快照里的敌方弹幕数据：[nid, x, y, vx, vy, dmg, kind, life, debuff] */
export function snapshotBullets(): any[] {
    const out: any[] = []
    for (const b of enemyBullets) {
        if (!b.alive) continue
        out.push([
            b._nid,
            Math.round(b.x),
            Math.round(b.y),
            Math.round(b.vx * 10) / 10,
            Math.round(b.vy * 10) / 10,
            Math.round(b.dmg),
            KIND_INDEX[b.kind] ?? 0,
            b.life,
            b.debuff === "vuln" ? 1 : b.debuff === "slow" ? 2 : 0,
        ])
        if (out.length >= 120) break
    }
    return out
}

/** 客机：应用房主快照中的敌方弹幕 */
export function applySnapshotBullets(list: any) {
    if (!Array.isArray(list)) return
    const seen = new Set<number>()
    for (const arr of list) {
        if (!Array.isArray(arr) || arr.length < 6) continue
        const nid = arr[0] | 0
        seen.add(nid)
        let b = mirrorBullets.get(nid)
        if (!b) {
            const kind = KIND_NAMES[arr[6] | 0] ?? "arrow"
            const debuff: EBulletDebuff = arr[8] === 1 ? "vuln" : arr[8] === 2 ? "slow" : ""
            b = makeBullet(Number(arr[1]) || 0, Number(arr[2]) || 0, Number(arr[3]) || 0, Number(arr[4]) || 0,
                Number(arr[5]) || 0, arr[7] | 0 || 90, kind, debuff, nid)
            mirrorBullets.set(nid, b)
        } else {
            b.x = Number(arr[1]) || b.x
            b.y = Number(arr[2]) || b.y
            b.vx = Number(arr[3]) || b.vx
            b.vy = Number(arr[4]) || b.vy
            b.dmg = Number(arr[5]) || b.dmg
            b.life = arr[7] | 0 || b.life
        }
    }
    for (const [nid] of mirrorBullets) {
        if (!seen.has(nid)) mirrorBullets.delete(nid)
    }
}

/** 客机：本地推进镜像弹幕并结算对自己角色的伤害 */
export function updateMirrorBullets() {
    for (const [nid, b] of mirrorBullets) {
        b.x += b.vx
        b.y += b.vy
        b.life--
        if (b.life <= 0) {
            mirrorBullets.delete(nid)
            continue
        }
        if (!b.hitLocal && player1.alive && P2Pdistance(b.x, b.y, player1.x, player1.y) <= 46 + b.w * 0.3) {
            b.hitLocal = true
            player1.takeDamage(b.dmg, b.x - b.vx * 8, b.y - b.vy * 8, 14, b.debuff)
            Effects.burst(b.x, b.y, 6, ["#fde68a", "#fb923c", "#ffffff"], { speed: 4, life: 12, size: 4, additive: true })
            continue
        }
        if (!b.hitLocal) drawBullet(b)
    }
}

/** 调试信息 */
export function ebulletDebug() {
    return { host: enemyBullets.length, mirror: mirrorBullets.size }
}
