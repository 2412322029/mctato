/**
 * 主动能力：由玩家在「成长」页签解锁并装备，对局中按 R / 点击 HUD 按钮释放
 */
import { reactive } from "vue"
import { player } from "./entities/myself"
import { player1, ctx, catapultspeedcontrol } from "./world"
import { Enemy } from "./entities/enemy"
import { Effects } from "./effects"
import { audio } from "./utils/audio"
import { P2Pdistance, noOut } from "./math"
import { Wall } from "./entities/wall"
import { mp, mpClientHooks } from "./remote"
import { ABILITY_DEFS, talentState, type AbilityDef } from "./talents"
import { isSimLive } from "./state"
import { shakeCamera } from "./camera"

export const abilityState = reactive({
    cd: 0, // 剩余冷却帧数
    max: 0,
})

const NOVA_RADIUS = 340
const NOVA_DAMAGE = 140
const NOVA_KNOCK = 90
const BLINK_DIST = 430
const AEGIS_FRAMES = 240

export function currentAbility(): AbilityDef | undefined {
    if (!talentState.ability) return undefined
    return ABILITY_DEFS.find(a => a.id === talentState.ability)
}

export function tickAbility() {
    if (abilityState.cd > 0) abilityState.cd--
}

export function resetAbility() {
    abilityState.cd = 0
    const def = currentAbility()
    abilityState.max = def?.cooldown ?? 0
}

export function castAbility(): boolean {
    const def = currentAbility()
    if (!def) return false
    if (!player1.alive || abilityState.cd > 0) return false
    if (!isSimLive()) return false

    switch (def.id) {
        case "nova": castNova(); break
        case "blink": castBlink(); break
        case "aegis": castAegis(); break
        case "purify": castPurify(); break
    }
    abilityState.cd = def.cooldown
    abilityState.max = def.cooldown
    audio.bui.play()
    return true
}

function castNova() {
    shakeCamera(8, 16)
    Effects.ring(player1.x, player1.y, 30, NOVA_RADIUS, "#7dd3fc", 22, 10)
    Effects.ring(player1.x, player1.y, 10, NOVA_RADIUS * 0.7, "#e0f2fe", 16, 5)
    Effects.burst(player1.x, player1.y, 30, ["#e0f2fe", "#7dd3fc", "#38bdf8"], {
        speed: 12, life: 26, size: 6, friction: 0.9, additive: true, glow: true,
    })
    Effects.text(ctx, player1.x, player1.y - 100, "霜爆新星", 900, "#7dd3fc")
    mpClientHooks.fx?.("nova", { x: player1.x, y: player1.y })
    for (const e of Enemy.list) {
        if (!e.alive) continue
        const d = P2Pdistance(e.x, e.y, player1.x, player1.y)
        if (d > NOVA_RADIUS) continue
        const dx = e.x - player1.x
        const dy = e.y - player1.y
        if (mp.guest) {
            // 客机：镜像敌人由房主结算，逐个上报命中
            if (e._nid) mpClientHooks.hit?.(e._nid, NOVA_DAMAGE, dx, dy)
        } else {
            e.hurt(NOVA_DAMAGE, NOVA_KNOCK, dx, dy)
        }
    }
}

function castBlink() {
    let dx = player1.aimDirX
    let dy = player1.aimDirY
    if (catapultspeedcontrol.on && (catapultspeedcontrol.vx || catapultspeedcontrol.vy)) {
        dx = catapultspeedcontrol.vx
        dy = catapultspeedcontrol.vy
    } else if (!dx && !dy) {
        dx = player1.lastDirX
        dy = player1.lastDirY
    }
    const len = Math.hypot(dx, dy) || 1
    dx /= len
    dy /= len
    const steps = 10
    const step = BLINK_DIST / steps
    const fromX = player1.x
    const fromY = player1.y
    for (let i = 0; i < steps; i++) {
        const px = player1.x
        const py = player1.y
        player1.x += dx * step
        player1.y += dy * step
        noOut(player1)
        Wall.checkWall(player1)
        if (Math.hypot(player1.x - px, player1.y - py) < step * 0.25) break
    }
    // 拖尾
    for (let i = 1; i <= 6; i++) {
        Effects.trail(fromX + (player1.x - fromX) * i / 6, fromY + (player1.y - fromY) * i / 6, "#c084fc")
    }
    Effects.ring(player1.x, player1.y, 16, 100, "#c084fc", 16, 5)
    Effects.burst(player1.x, player1.y, 14, ["#e9d5ff", "#c084fc", "#ffffff"], {
        speed: 6, life: 18, size: 5, additive: true, glow: true,
    })
    player.isInvincible = true
    player.invincibleTimer = Math.max(player.invincibleTimer, 80)
    player1.dashCooldown = 0
    Effects.text(ctx, player1.x, player1.y - 90, "相位闪现", 800, "#c084fc")
    mpClientHooks.fx?.("blink", { x: Math.round(fromX), y: Math.round(fromY), c: Math.round(player1.x), d: Math.round(player1.y) })
}

function castAegis() {
    player1.shieldTimer = Math.max(player1.shieldTimer, AEGIS_FRAMES)
    Effects.ring(player1.x, player1.y, 24, 150, "#facc15", 20, 8)
    Effects.burst(player1.x, player1.y, 20, ["#fef08a", "#facc15", "#ffffff"], {
        speed: 5, life: 24, size: 5, additive: true, glow: true,
    })
    Effects.text(ctx, player1.x, player1.y - 90, "圣光壁垒", 900, "#facc15")
    mpClientHooks.fx?.("aegis", { x: player1.x, y: player1.y })
}

function castPurify() {
    player1.HP = Math.min(player.MaxHP, player1.HP + Math.round(player.MaxHP * 0.3))
    player1.vulnTimer = 0
    player1.slowTimer = 0
    player.isInvincible = true
    player.invincibleTimer = Math.max(player.invincibleTimer, Math.round(player.invincibleTime / 1000 * 60) + 30)
    Effects.ring(player1.x, player1.y, 24, 170, "#34d399", 22, 8)
    Effects.burst(player1.x, player1.y, 24, ["#a7f3d0", "#34d399", "#ffffff"], {
        speed: 5, life: 26, size: 5, additive: true, glow: true,
    })
    Effects.text(ctx, player1.x, player1.y - 90, "净化祷言", 900, "#34d399")
    mpClientHooks.fx?.("purify", { x: player1.x, y: player1.y })
}
