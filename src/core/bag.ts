/**
 * 背包：消耗品（场地道具拾取入包，按 1-6 或点击使用）
 */
import { reactive } from "vue"
import { Effects } from "./effects"
import { ctx, player1 } from "./world"
import { player } from "./entities/myself"
import { Enemy } from "./entities/enemy"
import { items } from "./entities/Items"
import { P2Pdistance } from "./math"
import { mpClientHooks } from "./remote"
import { sfx } from "./utils/audio"

export type ConsumableType = "heal" | "mana" | "magnet" | "bomb" | "shield" | "frenzy" | "range"

export const CONSUMABLE_ORDER: ConsumableType[] = ["heal", "mana", "bomb", "shield", "frenzy", "range", "magnet"]

export const CONSUMABLE_INFO: Record<ConsumableType, { glyph: string; color: string; name: string; desc: string }> = {
    heal: { glyph: "十", color: "#4ade80", name: "治疗药剂", desc: "回复 35% 生命" },
    mana: { glyph: "蓝", color: "#38bdf8", name: "法力结晶", desc: "回满蓝量" },
    bomb: { glyph: "爆", color: "#fb923c", name: "炸弹", desc: "重创周围敌人" },
    shield: { glyph: "盾", color: "#facc15", name: "护盾", desc: "5 秒无敌" },
    frenzy: { glyph: "狂", color: "#f472b6", name: "狂暴药剂", desc: "6 秒极速射击" },
    range: { glyph: "鹰", color: "#fde047", name: "鹰眼药剂", desc: "12 秒内弹幕射程与近战范围 +50%" },
    magnet: { glyph: "磁", color: "#c084fc", name: "磁铁", desc: "吸附全场宝石与掉落" },
}

export const BAG_STACK_MAX = 9
const BOMB_RADIUS = 560

export const bagState = reactive({
    counts: { heal: 0, mana: 0, magnet: 0, bomb: 0, shield: 0, frenzy: 0, range: 0 } as Record<ConsumableType, number>,
})

/** 收入背包，超出堆叠上限返回 false */
export function addConsumable(type: ConsumableType): boolean {
    if (bagState.counts[type] >= BAG_STACK_MAX) return false
    bagState.counts[type]++
    return true
}

/** 直接生效（不消耗背包数量） */
export function applyConsumableEffect(type: ConsumableType) {
    const info = CONSUMABLE_INFO[type]
    Effects.ring(player1.x, player1.y, 20, 110, info.color, 22, 6)
    Effects.burst(player1.x, player1.y, 16, [info.color, "#ffffff", info.color], { speed: 6, life: 22, size: 5, additive: true, glow: true })
    Effects.text(ctx, player1.x, player1.y - 60, info.name, 900, info.color)
    mpClientHooks.fx?.("use", { x: player1.x, y: player1.y, s: CONSUMABLE_ORDER.indexOf(type), col: info.color })
    sfx(type === "bomb" ? "explode" : type === "shield" ? "shield" : type === "frenzy" ? "ability" : "pickup")
    switch (type) {
        case "heal":
            player1.HP = Math.min(player.MaxHP, player1.HP + Math.round(player.MaxHP * 0.35))
            break
        case "mana":
            player1.MP = player.MaxMP
            break
        case "magnet":
            for (const it of items.list) {
                if (it && "magnet" in it) it.magnet = true
            }
            Effects.ring(player1.x, player1.y, 40, 420, "#c084fc", 26, 5)
            break
        case "bomb": {
            Effects.ring(player1.x, player1.y, 40, BOMB_RADIUS, "#fb923c", 28, 12)
            Effects.ring(player1.x, player1.y, 20, BOMB_RADIUS * 0.7, "#fff7ed", 18, 6)
            Effects.burst(player1.x, player1.y, 36, ["#fff7ed", "#fdba74", "#fb923c", "#f97316"], { speed: 16, life: 28, size: 7, friction: 0.9, additive: true, glow: true })
            for (const e of Enemy.list) {
                if (!e.alive) continue
                if (P2Pdistance(e.x, e.y, player1.x, player1.y) <= BOMB_RADIUS) {
                    e.hurt(140, 40, e.x - player1.x, e.y - player1.y)
                    Effects.burst(e.x, e.y, 8, ["#ffedd5", "#fb923c"], { speed: 6, life: 16, size: 5, additive: true, glow: true })
                }
            }
            break
        }
        case "shield":
            player1.shieldTimer = Math.max(player1.shieldTimer, 300)
            break
        case "frenzy":
            player1.frenzyTimer = Math.max(player1.frenzyTimer, 360)
            break
        case "range":
            player1.rangeBuffTimer = Math.max(player1.rangeBuffTimer, 720)
            break
    }
}

/** 使用一个消耗品 */
export function useConsumable(type: ConsumableType): boolean {
    if (!player1.alive) return false
    if (bagState.counts[type] <= 0) return false
    bagState.counts[type]--
    applyConsumableEffect(type)
    return true
}

/** 快捷栏按序号使用（0-5） */
export function useConsumableSlot(index: number): boolean {
    const type = CONSUMABLE_ORDER[index]
    if (!type) return false
    return useConsumable(type)
}

export function resetBag() {
    for (const k of CONSUMABLE_ORDER) bagState.counts[k] = 0
}

export function setBagCounts(counts: Partial<Record<ConsumableType, number>>) {
    resetBag()
    for (const k of CONSUMABLE_ORDER) {
        const v = counts?.[k] ?? 0
        bagState.counts[k] = Math.max(0, Math.min(BAG_STACK_MAX, Math.floor(v)))
    }
}
