/**
 * 武器系统：7 种攻击方式（含近战斧与回旋镖），可随时切换（Q / E、鼠标滚轮、HUD 按钮、背包面板）
 * 解锁与熟练度成长见 weaponProgress.ts
 */
import { reactive } from "vue"
import { setting } from "./config"
import { isWeaponUnlocked } from "./weaponProgress"

export interface WeaponDef {
    id: string
    name: string
    desc: string
    glyph: string
    color: string
    interval: number   // 基础射击间隔(ms)，受"急速射击"强化影响
    damage: number     // 单发基础伤害，受"弹幕强化"影响
    speed: number      // 弹速(px/帧)
    range: number      // 射程(px)
    count: number      // 每次射击弹数
    spread: number     // 总散射角度(弧度)，0 表示单发直射（额外弹按固定角散射）
    pierce: number     // 自带额外穿透数
    explosive: number  // 自带爆裂等级
    homing: number     // 追踪转向强度（0 = 不追踪）
    knock: number      // 击退距离
    mpCost: number     // 每次射击耗蓝
    size: number       // 弹体尺寸（绘制与碰撞）
    boomerang?: number // 1 = 掷出后折返（来回均可命中，穿透不消失）
    melee?: number     // 近战攻击半径（>0 表示近战扇形横扫，不发射弹幕）
}

export const WEAPONS: WeaponDef[] = [
    {
        id: "orb", name: "凋零法球", glyph: "球", color: "#38bdf8",
        desc: "均衡的单发法球，射程远、耗蓝低",
        interval: 100, damage: 16, speed: 20, range: 1000, count: 1, spread: 0,
        pierce: 0, explosive: 0, homing: 0, knock: 16, mpCost: 1, size: 36,
    },
    {
        id: "scatter", name: "骨矛散射", glyph: "散", color: "#fbbf24",
        desc: "一次扇形射出 5 发，近距离爆发极高",
        interval: 290, damage: 12, speed: 17, range: 580, count: 5, spread: 0.72,
        pierce: 0, explosive: 0, homing: 0, knock: 22, mpCost: 2, size: 26,
    },
    {
        id: "rapid", name: "迅捷连弩", glyph: "连", color: "#a3e635",
        desc: "超高射速的轻型弹幕，几乎不耗蓝",
        interval: 55, damage: 9, speed: 25, range: 900, count: 1, spread: 0,
        pierce: 0, explosive: 0, homing: 0, knock: 5, mpCost: 0.35, size: 26,
    },
    {
        id: "fireball", name: "烈焰火球", glyph: "火", color: "#fb923c",
        desc: "缓慢的大火球，命中后范围爆炸",
        interval: 340, damage: 30, speed: 13, range: 850, count: 1, spread: 0,
        pierce: 0, explosive: 2, homing: 0, knock: 36, mpCost: 2, size: 42,
    },
    {
        id: "homing", name: "追踪魂弹", glyph: "追", color: "#c084fc",
        desc: "成对发射自动追踪敌人的魂弹",
        interval: 170, damage: 13, speed: 14, range: 1300, count: 2, spread: 0.5,
        pierce: 0, explosive: 0, homing: 0.14, knock: 12, mpCost: 1.5, size: 28,
    },
    {
        id: "boomerang", name: "回旋骨镖", glyph: "镖", color: "#f472b6",
        desc: "掷出后折返，去程与回程都能命中敌人，可越过石墙",
        interval: 270, damage: 18, speed: 18, range: 700, count: 1, spread: 0,
        pierce: 99, explosive: 0, homing: 0, knock: 26, mpCost: 1.5, size: 34,
        boomerang: 1,
    },
    {
        id: "axe", name: "重岩战斧", glyph: "斧", color: "#f59e0b",
        desc: "近战横扫前方扇形范围，高伤害与强击退，可同时命中多个敌人（受射程加成）",
        interval: 400, damage: 46, speed: 0, range: 0, count: 1, spread: 0,
        pierce: 0, explosive: 0, homing: 0, knock: 70, mpCost: 1, size: 40,
        melee: 210,
    },
]

export const weaponState = reactive({
    index: 0,
})

export function currentWeapon(): WeaponDef {
    return WEAPONS[weaponState.index] ?? WEAPONS[0]
}

export function selectWeapon(index: number): boolean {
    if (index < 0 || index >= WEAPONS.length) return false
    if (!isWeaponUnlocked(WEAPONS[index].id)) return false
    weaponState.index = index
    setting.weapon = WEAPONS[index].id
    return true
}

/** 切换到下一把 / 上一把已解锁的武器（跳过未解锁的） */
export function cycleWeapon(dir = 1): boolean {
    const n = WEAPONS.length
    for (let step = 1; step <= n; step++) {
        const idx = (weaponState.index + dir * step + n * step) % n
        if (isWeaponUnlocked(WEAPONS[idx].id)) return selectWeapon(idx)
    }
    return false
}

/** 读档时按存档里的武器 id 恢复选择（未解锁则回退到初始武器） */
export function setWeaponById(id: string) {
    const idx = WEAPONS.findIndex(w => w.id === id)
    const index = idx >= 0 && isWeaponUnlocked(WEAPONS[idx].id) ? idx : 0
    weaponState.index = index
    setting.weapon = WEAPONS[index].id
}

/** 当前武器失效（未解锁）时回退到初始武器 */
export function ensureWeaponUnlocked() {
    if (!isWeaponUnlocked(currentWeapon().id)) selectWeapon(0)
}
