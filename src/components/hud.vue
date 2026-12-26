<template>
    <div v-if="hudVisible" class="hud"
        :class="{ mobile: !even.userAgent_pc }">
        <div class="hud-left">
            <div class="bar-row">
                <span class="bar-label hp">HP</span>
                <div class="bar">
                    <div class="bar-fill hp" :style="{ width: hpPct }"></div>
                    <span class="bar-text">{{ hud.hp }} / {{ player.MaxHP }}</span>
                </div>
            </div>
            <div class="bar-row">
                <span class="bar-label mp">MP</span>
                <div class="bar">
                    <div class="bar-fill mp" :style="{ width: mpPct }"></div>
                    <span class="bar-text">{{ hud.mp }} / {{ player.MaxMP }}</span>
                </div>
            </div>
            <div class="bar-row small">
                <span class="bar-label sta">体力</span>
                <div class="bar">
                    <div class="bar-fill sta" :style="{ width: staPct }"></div>
                </div>
            </div>
        </div>

        <!-- 当前武器 -->
        <div class="hud-weapon" :style="{ '--c': weapon.color }">
            <button class="wpn-arrow" title="上一把武器（Q）" @click="switchWeapon(-1)">‹</button>
            <div class="wpn-core" :title="weapon.desc">
                <span class="wpn-glyph">{{ weapon.glyph }}</span>
                <div class="wpn-text">
                    <span class="wpn-name">{{ weapon.name }} <em v-if="weaponLv > 1" class="wpn-lv">Lv.{{ weaponLv }}</em></span>
                    <span class="wpn-hint"><kbd>Q</kbd><kbd>E</kbd> / 滚轮</span>
                </div>
            </div>
            <button class="wpn-arrow" title="下一把武器（E）" @click="switchWeapon(1)">›</button>
        </div>

        <div class="hud-center">
            <div class="hud-level">{{ gameState.levelName }}</div>
            <div class="hud-meta">
                <span>剩余敌人 <b>{{ gameState.enemiesLeft }}</b></span>
                <span>击杀 <b>{{ gameState.kills }}</b></span>
                <span>得分 <b>{{ gameState.score }}</b></span>
                <span>用时 <b>{{ timeText }}</b></span>
            </div>
            <div class="xp-row">
                <span class="xp-level">Lv.{{ runState.level }}</span>
                <div class="xp-bar">
                    <div class="xp-fill" :style="{ width: xpPct }"></div>
                </div>
                <span class="xp-text">{{ runState.xp }} / {{ runState.xpNeed }}</span>
            </div>
            <div v-if="mech" class="hud-mech" :style="{ '--c': mech.color }" :title="mech.name + '：' + mech.desc">
                <b>{{ mech.glyph }} {{ mech.name }}</b>
                <span v-if="mechStatus">{{ mechStatus }}</span>
            </div>
        </div>

        <div v-if="hud.bossName" class="hud-boss">
            <div class="boss-head">
                <span class="boss-name">{{ hud.bossName }}<template v-if="hud.bossCount > 1"> ×{{ hud.bossCount }}</template></span>
                <span class="boss-num">{{ hud.bossHp }} / {{ hud.bossMax }}</span>
            </div>
            <div class="boss-bar">
                <div class="boss-fill" :style="{ width: percent(hud.bossHp, hud.bossMax) }"></div>
            </div>
        </div>

        <div v-if="ownedList.length" class="hud-upgrades">
            <span v-for="u in ownedList" :key="u.id" class="upg-chip" :style="{ '--c': u.color }"
                :title="u.name + '：' + u.desc">
                {{ u.glyph }}<b v-if="u.level > 1">×{{ u.level }}</b>
            </span>
        </div>

        <div v-if="equipList.length" class="hud-equip">
            <div v-for="e in equipList" :key="e.id" class="equip-slot" :style="{ '--c': e.color }" :title="e.name + '：' + e.desc">
                <img class="equip-icon" :src="accIcon(e.id, e.color)" alt="">
                <span class="equip-name">{{ e.name }}</span>
            </div>
        </div>

        <div v-if="gameState.combo >= 2" class="hud-combo">
            <div class="combo-main">
                <span class="combo-count">{{ gameState.combo }}</span>
                <span class="combo-label">连杀</span>
                <span class="combo-mult">得分 ×{{ comboMult }}</span>
            </div>
            <div class="combo-bar">
                <div class="combo-fill" :style="{ width: comboPct }"></div>
            </div>
        </div>

        <div class="hud-bag">
            <button v-for="(type, i) in CONSUMABLE_ORDER" :key="type" class="bag-slot"
                :class="{ empty: bagState.counts[type] <= 0 }"
                :style="{ '--c': CONSUMABLE_INFO[type].color }"
                :title="CONSUMABLE_INFO[type].name + '：' + CONSUMABLE_INFO[type].desc + '（按 ' + (i + 1) + ' 使用）'"
                @click="useConsumableSlot(i)">
                <span class="bag-key">{{ i + 1 }}</span>
                <span class="bag-glyph">{{ CONSUMABLE_INFO[type].glyph }}</span>
                <span class="bag-count">×{{ bagState.counts[type] }}</span>
            </button>
        </div>

        <div class="hud-buttons">
            <button class="hud-btn" @click="toggleBag()">背包 <kbd>B</kbd></button>
            <button class="hud-btn" @click="showMenu()">{{ mp.playing ? '菜单' : '暂停' }}</button>
        </div>

        <!-- 主动能力 -->
        <button v-if="abilityDef" class="hud-ability" :class="{ cooling: abilityState.cd > 0 }"
            :style="{ '--c': abilityDef.color }"
            :title="abilityDef.name + '：' + abilityDef.desc + (even.userAgent_pc ? '（R）' : '')"
            @click="releaseAbility()">
            <span class="ab-glyph">{{ abilityDef.glyph }}</span>
            <span class="ab-name">{{ abilityDef.name }}</span>
            <span v-if="abilityState.cd > 0" class="ab-cd">{{ Math.ceil(abilityState.cd / 60) }}</span>
            <span v-else class="ab-key">{{ even.userAgent_pc ? 'R' : '释放' }}</span>
        </button>

        <div v-if="net.playing" class="hud-net" title="联机房间">
            <span class="net-dot"></span>
            <span>联机 {{ net.room }}</span>
            <span class="net-sep">·</span>
            <span>{{ net.players.length }} 人</span>
            <template v-if="net.ping > 0">
                <span class="net-sep">·</span>
                <span>{{ net.ping }}ms</span>
            </template>
        </div>

        <!-- 增益 / 负面状态 -->
        <div v-if="buffs.length" class="hud-buffs">
            <span v-for="b in buffs" :key="b.id" class="buff-chip" :class="b.kind" :style="{ '--c': b.color }">{{ b.label }}</span>
        </div>

        <!-- 移动端：闪避按钮（放在右摇杆上方，避免和摇杆区域冲突） -->
        <button v-if="!even.userAgent_pc" class="mobile-dash" :class="{ cooling: dashCooldown > 0 }"
            @click="dash()">
            <span class="dash-icon">闪</span>
            <span class="dash-label">闪避</span>
            <span v-if="dashCooldown > 0" class="dash-cd">{{ dashCooldown }}</span>
        </button>

        <div v-if="weaponToast" class="hud-toast">{{ weaponToast }}</div>
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { gameState, hud, runState } from "../core/state";
import { player } from "../core/entities/myself";
import { showMenu, toggleBag } from "../core/flow";
import { runUpgrades, getUpgrade, equipment, getAccessory } from "../core/upgrades";
import { accIcon } from "../core/utils/accessoryIcons";
import { bagState, CONSUMABLE_ORDER, CONSUMABLE_INFO, useConsumableSlot } from "../core/bag";
import { currentWeapon, cycleWeapon, weaponState, WEAPONS } from "../core/weapons";
import { saveSettings } from "../core/save";
import { even } from "../core/config";
import { player1, ctx } from "../core/world";
import { Effects } from "../core/effects";
import { sfx } from "../core/utils/audio";
import { net } from "../core/net";
import { mp, mpClientHooks } from "../core/remote";
import { abilityState, castAbility, currentAbility } from "../core/ability";
import { weaponProgress, weaponLevel } from "../core/weaponProgress";
import { levelMod, mechanicFor } from "../core/levelMods";

const mech = computed(() => {
    void levelMod.index
    return mechanicFor(levelMod.index)
})
const mechStatus = computed(() => {
    void buffTick.value
    const id = levelMod.id
    if (id === "wind") return levelMod.windX > 0.2 ? "→ 吹向右" : levelMod.windX < -0.2 ? "← 吹向左" : "风停"
    if (id === "sandstorm") return levelMod.sandstorm ? `沙暴中 ${levelMod.sandLeft}s` : "风平浪静"
    if (id === "dark") return "视野受限"
    if (id === "erupt") return "小心喷发预警"
    return ""
})

// 状态 chip 每 250ms 刷新一次
const buffTick = ref(0)
const buffs = computed(() => {
    void buffTick.value
    const list: { id: string; label: string; color: string; kind: string }[] = []
    if (player1.rangeBuffTimer > 0) list.push({ id: "range", label: "鹰眼 " + Math.ceil(player1.rangeBuffTimer / 60) + "s", color: "#fde047", kind: "buff" })
    if (player1.frenzyTimer > 0) list.push({ id: "frenzy", label: "狂暴 " + Math.ceil(player1.frenzyTimer / 60) + "s", color: "#f472b6", kind: "buff" })
    if (player1.shieldTimer > 0) list.push({ id: "shield", label: "护盾 " + Math.ceil(player1.shieldTimer / 60) + "s", color: "#facc15", kind: "buff" })
    if (player1.vulnTimer > 0) list.push({ id: "vuln", label: "易伤 " + Math.ceil(player1.vulnTimer / 60) + "s", color: "#f87171", kind: "debuff" })
    if (player1.slowTimer > 0) list.push({ id: "slow", label: "减速 " + Math.ceil(player1.slowTimer / 60) + "s", color: "#86efac", kind: "debuff" })
    return list
})

// 武器熟练度提升提示
const weaponToast = ref("")
let weaponToastTimer = 0
watch(() => weaponProgress.celebrate.at, () => {
    const c = weaponProgress.celebrate
    if (!c.id) return
    const def = WEAPONS.find(w => w.id === c.id)
    weaponToast.value = "武器熟练度提升！" + (def ? def.name : c.id) + " → Lv." + c.level
    if (weaponToastTimer) window.clearTimeout(weaponToastTimer)
    weaponToastTimer = window.setTimeout(() => { weaponToast.value = "" }, 2600)
})

const hudVisible = computed(() => {
    const s = gameState.status
    return s === "playing" || s === "levelup" || s === "bag"
        || (mp.playing && (s === "mpmenu" || s === "dead"))
})

const abilityDef = computed(() => {
    void abilityState.cd
    return currentAbility()
})
function releaseAbility() {
    castAbility()
}

const weapon = computed(() => {
    void weaponState.index
    return currentWeapon()
})
const weaponLv = computed(() => {
    void weaponState.index
    void weaponProgress.xp
    return weaponLevel(weapon.value.id)
})
function switchWeapon(dir: number) {
    cycleWeapon(dir)
    saveSettings()
    sfx("click")
    if (gameState.status === "playing") {
        const def = currentWeapon()
        Effects.ring(player1.x, player1.y, 20, 95, def.color, 16, 5)
        Effects.text(ctx, player1.x, player1.y - 80, def.name, 900, def.color)
        mpClientHooks.fx?.("wp", { x: player1.x, y: player1.y, s: weaponState.index })
    }
}

// 闪避按钮冷却（每 100ms 刷新一次用于倒计时显示）
const dashCooldown = ref(0)
let dashTimer = 0
onMounted(() => {
    dashTimer = window.setInterval(() => {
        dashCooldown.value = Math.max(0, player1.dashCooldown)
        buffTick.value++
    }, 100)
})
onUnmounted(() => {
    if (dashTimer) window.clearInterval(dashTimer)
})
function dash() {
    if (gameState.status !== "playing" && !(mp.playing && gameState.status === "levelup")) return
    player1.tryDash(0, 0)
}

const ownedList = computed(() =>
    Object.entries(runUpgrades.owned).map(([id, level]) => {
        const def = getUpgrade(id)!
        return { id, level, name: def.name, desc: def.desc, glyph: def.glyph, color: def.color }
    })
)

/** 已装备的护符 / 饰品（HUD 右侧显示） */
const equipList = computed(() => {
    void equipment.slots
    return equipment.slots
        .filter((id): id is string => !!id)
        .map(id => getAccessory(id))
        .filter((a): a is NonNullable<typeof a> => !!a)
})

const percent = (value: number, max: number) => Math.max(0, Math.min(100, value / max * 100)) + "%"
const hpPct = computed(() => percent(hud.hp, player.MaxHP))
const mpPct = computed(() => percent(hud.mp, player.MaxMP))
const staPct = computed(() => percent(hud.stamina, player.Maxstamina))
const comboPct = computed(() => percent(gameState.comboTimer, 180))
const comboMult = computed(() => (1 + (gameState.combo - 1) * 0.1).toFixed(1))
const xpPct = computed(() => percent(runState.xp, runState.xpNeed))
const timeText = computed(() => {
    const t = gameState.time
    return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0")
})
</script>

<style scoped>
.hud {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 600;
    font-variant-numeric: tabular-nums;
}

.hud-left {
    position: absolute;
    top: 14px;
    left: 14px;
    width: 260px;
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(12, 14, 18, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.08);
    backdrop-filter: blur(4px);
    display: flex;
    flex-direction: column;
    gap: 7px;
}

.bar-row {
    display: flex;
    align-items: center;
    gap: 8px;
}

.bar-label {
    width: 34px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #cbd5e1;
}

.bar-label.hp { color: #4ade80; }
.bar-label.mp { color: #38bdf8; }
.bar-label.sta { color: #fbbf24; }

.bar {
    position: relative;
    flex: 1;
    height: 16px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
}

.bar-row.small .bar {
    height: 8px;
}

.bar-fill {
    height: 100%;
    border-radius: 6px;
    transition: width 0.12s linear;
}

.bar-fill.hp { background: linear-gradient(90deg, #16a34a, #4ade80); }
.bar-fill.mp { background: linear-gradient(90deg, #0284c7, #38bdf8); }
.bar-fill.sta { background: linear-gradient(90deg, #d97706, #fbbf24); }

.bar-text {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
    color: #fff;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}

.hud-center {
    position: absolute;
    top: 14px;
    left: 50%;
    transform: translateX(-50%);
    padding: 8px 18px;
    border-radius: 10px;
    background: rgba(12, 14, 18, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.08);
    backdrop-filter: blur(4px);
    text-align: center;
    white-space: nowrap;
}

.hud-level {
    font-size: 16px;
    font-weight: 700;
    color: #e0f2fe;
    letter-spacing: 1px;
}

.hud-meta {
    margin-top: 4px;
    display: flex;
    gap: 14px;
    font-size: 12px;
    color: #94a3b8;
}

.hud-meta b {
    color: #f8fafc;
    font-weight: 700;
}

.xp-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 7px;
}

.xp-level {
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 900;
    color: #422006;
    background: linear-gradient(135deg, #fde047, #f59e0b);
    white-space: nowrap;
}

.xp-bar {
    flex: 1;
    height: 7px;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
}

.xp-fill {
    height: 100%;
    border-radius: 4px;
    background: linear-gradient(90deg, #f59e0b, #fde047);
    box-shadow: 0 0 8px rgba(250, 204, 21, 0.6);
    transition: width 0.12s linear;
}

.xp-text {
    font-size: 11px;
    color: #fcd34d;
    white-space: nowrap;
}

.hud-mech {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 5px;
    padding: 1px 9px;
    border-radius: 999px;
    font-size: 11px;
    color: #cbd5e1;
    background: color-mix(in srgb, var(--c, #38bdf8) 14%, rgba(12, 14, 18, 0.7));
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 50%, transparent);
    white-space: nowrap;
}

.hud-mech b {
    color: var(--c, #38bdf8);
    font-weight: 800;
}

.hud-mech span {
    color: #fde68a;
    font-weight: 700;
}

.hud-upgrades {
    position: absolute;
    left: 14px;
    bottom: 16px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 300px;
}

.upg-chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 800;
    color: var(--c, #e2e8f0);
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
    background: rgba(12, 14, 18, 0.72);
    text-shadow: 0 0 8px color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
}

.upg-chip b {
    font-size: 11px;
}
.hud-combo {
    position: absolute;
    left: 50%;
    bottom: 100px;
    transform: translateX(-50%);
    min-width: 190px;
    padding: 8px 16px 10px;
    border-radius: 10px;
    background: rgba(12, 14, 18, 0.72);
    border: 1px solid rgba(251, 191, 36, 0.45);
    text-align: center;
    animation: combo-pop 0.18s ease-out;
}

.combo-main {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 8px;
}

.combo-count {
    font-size: 30px;
    font-weight: 900;
    line-height: 1;
    color: #fde047;
    text-shadow: 0 0 12px rgba(251, 191, 36, 0.7);
}

.combo-label {
    font-size: 14px;
    font-weight: 700;
    color: #fbbf24;
    letter-spacing: 2px;
}

.combo-mult {
    font-size: 12px;
    color: #fcd34d;
}

.combo-bar {
    margin-top: 6px;
    height: 4px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
}

.combo-fill {
    height: 100%;
    background: linear-gradient(90deg, #f59e0b, #fde047);
    transition: width 0.08s linear;
}

@keyframes combo-pop {
    0% { transform: translateX(-50%) scale(1.18); }
    100% { transform: translateX(-50%) scale(1); }
}

.hud-boss {
    position: absolute;
    top: 128px;
    left: 50%;
    transform: translateX(-50%);
    width: min(440px, 46vw);
    padding: 6px 12px 8px;
    border-radius: 10px;
    background: rgba(12, 14, 18, 0.78);
    border: 1px solid rgba(239, 68, 68, 0.5);
    box-shadow: 0 0 18px rgba(239, 68, 68, 0.18);
    backdrop-filter: blur(4px);
}

.boss-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 5px;
}

.boss-name {
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 1px;
    color: #fecaca;
}

.boss-num {
    font-size: 11px;
    color: #fca5a5;
}

.boss-bar {
    height: 10px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
}

.boss-fill {
    height: 100%;
    border-radius: 5px;
    background: linear-gradient(90deg, #b91c1c, #ef4444 60%, #fb923c);
    box-shadow: 0 0 10px rgba(239, 68, 68, 0.6);
    transition: width 0.12s linear;
}

.hud-buttons {
    position: absolute;
    top: 14px;
    right: 14px;
    display: flex;
    gap: 8px;
}

/* 右侧已装备护符 / 饰品 */
.hud-equip {
    position: absolute;
    right: 14px;
    top: 104px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
}

.equip-slot {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 4px 10px 4px 5px;
    border-radius: 8px;
    background: rgba(12, 14, 18, 0.74);
    border: 1px solid color-mix(in srgb, var(--c, #94a3b8) 55%, transparent);
    backdrop-filter: blur(4px);
}

.equip-icon {
    width: 30px;
    height: 30px;
    image-rendering: pixelated;
    filter: drop-shadow(0 0 6px color-mix(in srgb, var(--c, #94a3b8) 55%, transparent));
}

.equip-name {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.5px;
    color: #e2e8f0;
    white-space: nowrap;
}

.hud-btn {
    pointer-events: auto;
    padding: 9px 18px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(12, 14, 18, 0.72);
    color: #e2e8f0;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    font-family: inherit;
    backdrop-filter: blur(4px);
    transition: background 0.2s, border-color 0.2s;
}

.hud-btn kbd {
    display: inline-block;
    margin-left: 4px;
    padding: 0 5px;
    border-radius: 4px;
    font-size: 11px;
    font-family: inherit;
    color: #7dd3fc;
    background: rgba(1, 183, 255, 0.14);
    border: 1px solid rgba(1, 183, 255, 0.35);
}

.hud-btn:hover {
    background: rgba(1, 183, 255, 0.25);
    border-color: #01b7ff;
}

/* 联机房间信息 */
.hud-net {
    position: absolute;
    top: 64px;
    right: 14px;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #bae6fd;
    background: rgba(12, 14, 18, 0.72);
    border: 1px solid rgba(56, 189, 248, 0.4);
    white-space: nowrap;
}

.net-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #4ade80;
    box-shadow: 0 0 6px rgba(74, 222, 128, 0.8);
}

.net-sep {
    color: #64748b;
}

/* 主动能力按钮 */
.hud-ability {
    position: absolute;
    right: 14px;
    bottom: 190px;
    width: 68px;
    height: 68px;
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, var(--c, #7dd3fc) 80%, transparent);
    background: rgba(12, 14, 18, 0.78);
    color: var(--c, #7dd3fc);
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    font-family: inherit;
    cursor: pointer;
    box-shadow: 0 0 18px color-mix(in srgb, var(--c, #7dd3fc) 35%, transparent);
    -webkit-tap-highlight-color: transparent;
}

.hud-ability:active {
    transform: scale(0.94);
}

.hud-ability .ab-glyph {
    font-size: 22px;
    font-weight: 900;
    line-height: 1;
    text-shadow: 0 0 10px color-mix(in srgb, var(--c, #7dd3fc) 70%, transparent);
}

.hud-ability .ab-name {
    font-size: 9px;
    letter-spacing: 0;
    color: #cbd5e1;
    white-space: nowrap;
}

.hud-ability .ab-key {
    position: absolute;
    top: -6px;
    right: -4px;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    border-radius: 6px;
    font-size: 10px;
    font-weight: 800;
    line-height: 18px;
    color: #0b1220;
    background: var(--c, #7dd3fc);
    box-sizing: border-box;
}

.hud-ability.cooling {
    border-color: rgba(148, 163, 184, 0.5);
    color: #94a3b8;
    box-shadow: none;
}

.hud-ability .ab-cd {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.6);
    font-size: 22px;
    font-weight: 900;
    color: #fbbf24;
}

/* 当前武器切换器 */
.hud-weapon {
    position: absolute;
    top: 136px;
    left: 14px;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 5px 6px;
    border-radius: 10px;
    background: rgba(12, 14, 18, 0.72);
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 50%, transparent);
    backdrop-filter: blur(4px);
    pointer-events: auto;
}

.wpn-arrow {
    width: 26px;
    height: 40px;
    border: none;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.06);
    color: #cbd5e1;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
    font-family: inherit;
}

.wpn-arrow:hover {
    background: color-mix(in srgb, var(--c, #38bdf8) 28%, rgba(255, 255, 255, 0.06));
    color: #fff;
}

.wpn-core {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 4px;
    min-width: 132px;
}

.wpn-glyph {
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    font-weight: 900;
    color: #0b1220;
    background: var(--c, #38bdf8);
    box-shadow: 0 0 12px color-mix(in srgb, var(--c, #38bdf8) 55%, transparent);
}

.wpn-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
}

.wpn-name {
    font-size: 14px;
    font-weight: 800;
    color: var(--c, #e2e8f0);
    white-space: nowrap;
}

.wpn-lv {
    margin-left: 4px;
    font-style: normal;
    font-size: 10px;
    font-weight: 800;
    color: #fde047;
}

/* 增益 / 负面状态 chip */
.hud-buffs {
    position: absolute;
    left: 14px;
    top: 200px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
}

.buff-chip {
    padding: 2px 9px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    color: var(--c, #fde047);
    background: rgba(12, 14, 18, 0.72);
    border: 1px solid color-mix(in srgb, var(--c, #fde047) 60%, transparent);
    white-space: nowrap;
}

.buff-chip.debuff {
    border-style: dashed;
    animation: debuff-pulse 0.9s ease-in-out infinite;
}

@keyframes debuff-pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.55; }
}

.hud-toast {
    position: absolute;
    left: 50%;
    top: 132px;
    transform: translateX(-50%);
    padding: 8px 18px;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 800;
    color: #422006;
    background: linear-gradient(135deg, #fde047, #f59e0b);
    box-shadow: 0 4px 18px rgba(250, 204, 21, 0.45);
    white-space: nowrap;
    animation: toast-in 0.2s ease-out;
}

@keyframes toast-in {
    0% { transform: translateX(-50%) translateY(-8px); opacity: 0; }
    100% { transform: translateX(-50%) translateY(0); opacity: 1; }
}

.wpn-hint {
    font-size: 10px;
    color: #94a3b8;
    white-space: nowrap;
}

.wpn-hint kbd {
    display: inline-block;
    padding: 0 4px;
    margin-right: 2px;
    border-radius: 3px;
    font-size: 10px;
    font-family: inherit;
    color: #cbd5e1;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.16);
}

/* 消耗品快捷栏 */
.hud-bag {
    position: absolute;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    display: flex;
    gap: 8px;
    pointer-events: auto;
}

.bag-slot {
    position: relative;
    width: 62px;
    height: 62px;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 55%, transparent);
    background: rgba(12, 14, 18, 0.78);
    color: var(--c, #e2e8f0);
    cursor: pointer;
    font-family: inherit;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    transition: transform 0.1s, border-color 0.2s, background 0.2s, opacity 0.2s;
}

.bag-slot:hover {
    transform: translateY(-2px);
    border-color: var(--c, #38bdf8);
    background: color-mix(in srgb, var(--c, #38bdf8) 18%, rgba(12, 14, 18, 0.85));
}

.bag-slot.empty {
    opacity: 0.38;
}

.bag-key {
    position: absolute;
    top: 2px;
    left: 5px;
    font-size: 10px;
    font-weight: 700;
    color: #94a3b8;
}

.bag-glyph {
    font-size: 22px;
    font-weight: 900;
    line-height: 1;
    text-shadow: 0 0 10px color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
}

.bag-count {
    font-size: 11px;
    font-weight: 700;
    color: #cbd5e1;
    font-variant-numeric: tabular-nums;
}

/* ---------- 移动端闪避按钮 ---------- */
.mobile-dash {
    position: absolute;
    right: calc(10px + env(safe-area-inset-right, 0px));
    bottom: 40%;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    border: 2px solid rgba(125, 211, 252, 0.75);
    background: rgba(12, 20, 30, 0.62);
    color: #e0f2fe;
    pointer-events: auto;
    touch-action: manipulation;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-family: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
}

.mobile-dash:active {
    background: rgba(56, 189, 248, 0.35);
    transform: scale(0.94);
}

.mobile-dash .dash-icon {
    font-size: 24px;
    font-weight: 900;
    line-height: 1;
    text-shadow: 0 0 10px rgba(56, 189, 248, 0.8);
}

.mobile-dash .dash-label {
    font-size: 11px;
    color: #7dd3fc;
    letter-spacing: 1px;
}

.mobile-dash .dash-cd {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.55);
    font-size: 22px;
    font-weight: 900;
    color: #fbbf24;
}

.mobile-dash.cooling {
    border-color: rgba(148, 163, 184, 0.45);
}

/* ---------- 移动端紧凑 HUD ---------- */
.hud.mobile .hud-left {
    top: calc(6px + env(safe-area-inset-top, 0px));
    left: calc(8px + env(safe-area-inset-left, 0px));
    width: 168px;
    padding: 5px 8px;
    gap: 4px;
    backdrop-filter: none;
    background: rgba(12, 14, 18, 0.62);
}

.hud.mobile .bar-label {
    width: 26px;
    font-size: 10px;
    letter-spacing: 0;
}

.hud.mobile .bar {
    height: 12px;
}

.hud.mobile .bar-row.small .bar {
    height: 6px;
}

.hud.mobile .bar-text {
    font-size: 9px;
}

.hud.mobile .hud-center {
    top: calc(6px + env(safe-area-inset-top, 0px));
    padding: 4px 10px;
    backdrop-filter: none;
    background: rgba(12, 14, 18, 0.62);
}

.hud.mobile .hud-level {
    font-size: 12px;
}

.hud.mobile .hud-meta {
    margin-top: 2px;
    gap: 8px;
    font-size: 10px;
}

.hud.mobile .xp-row {
    margin-top: 3px;
    gap: 5px;
}

.hud.mobile .xp-level {
    padding: 0 6px;
    font-size: 10px;
}

.hud.mobile .xp-bar {
    height: 5px;
}

.hud.mobile .xp-text {
    font-size: 9px;
}

.hud.mobile .hud-mech {
    margin-top: 2px;
    padding: 0 6px;
    font-size: 9px;
    gap: 4px;
}

.hud.mobile .hud-buttons {
    top: calc(6px + env(safe-area-inset-top, 0px));
    right: calc(8px + env(safe-area-inset-right, 0px));
    gap: 6px;
}

.hud.mobile .hud-boss {
    top: calc(68px + env(safe-area-inset-top, 0px));
    width: min(300px, 42vw);
    padding: 3px 8px 5px;
}

.hud.mobile .boss-name {
    font-size: 10px;
}

.hud.mobile .boss-num {
    font-size: 9px;
}

.hud.mobile .boss-bar {
    height: 7px;
}

.hud.mobile .hud-btn {
    padding: 7px 10px;
    font-size: 12px;
    backdrop-filter: none;
    background: rgba(12, 14, 18, 0.62);
}

.hud.mobile .hud-btn kbd {
    display: none;
}

.hud.mobile .hud-net {
    top: calc(38px + env(safe-area-inset-top, 0px));
    right: calc(8px + env(safe-area-inset-right, 0px));
    padding: 2px 8px;
    font-size: 10px;
    letter-spacing: 0;
    backdrop-filter: none;
    background: rgba(12, 14, 18, 0.62);
}

.hud.mobile .hud-equip {
    top: calc(64px + env(safe-area-inset-top, 0px));
    right: calc(8px + env(safe-area-inset-right, 0px));
    flex-direction: row-reverse;
    gap: 4px;
}

.hud.mobile .equip-slot {
    padding: 3px;
    border-radius: 7px;
    backdrop-filter: none;
}

.hud.mobile .equip-icon {
    width: 26px;
    height: 26px;
}

.hud.mobile .equip-name {
    display: none;
}

.hud.mobile .hud-weapon {
    top: calc(62px + env(safe-area-inset-top, 0px));
    left: calc(8px + env(safe-area-inset-left, 0px));
    gap: 2px;
    padding: 3px;
    backdrop-filter: none;
    background: rgba(12, 14, 18, 0.62);
}

.hud.mobile .wpn-arrow {
    width: 36px;
    height: 42px;
    font-size: 22px;
    touch-action: manipulation;
}

.hud.mobile .wpn-core {
    min-width: 0;
    padding: 0 2px;
    gap: 5px;
}

.hud.mobile .wpn-glyph {
    width: 26px;
    height: 26px;
    font-size: 13px;
    box-shadow: none;
}

.hud.mobile .wpn-name {
    font-size: 12px;
}

.hud.mobile .wpn-hint {
    display: none;
}

/* 强化图标在背包里查看，移动端不占用左下摇杆区域 */
.hud.mobile .hud-upgrades {
    display: none;
}

.hud.mobile .hud-bag {
    bottom: calc(6px + env(safe-area-inset-bottom, 0px));
    gap: 4px;
}

.hud.mobile .bag-slot {
    width: 46px;
    height: 46px;
    border-radius: 8px;
    touch-action: manipulation;
}

.hud.mobile .bag-glyph {
    font-size: 17px;
    text-shadow: none;
}

.hud.mobile .bag-count {
    font-size: 9px;
}

.hud.mobile .bag-key {
    top: 1px;
    left: 3px;
    font-size: 8px;
}

.hud.mobile .hud-combo {
    bottom: 58px;
    min-width: 120px;
    padding: 4px 10px 6px;
}

.hud.mobile .combo-count {
    font-size: 20px;
}

.hud.mobile .combo-label {
    font-size: 11px;
}

.hud.mobile .hud-ability {
    right: calc(12px + env(safe-area-inset-right, 0px));
    bottom: calc(40% + 76px);
    width: 56px;
    height: 56px;
    backdrop-filter: none;
}

.hud.mobile .hud-ability .ab-glyph {
    font-size: 18px;
    text-shadow: none;
}

.hud.mobile .hud-ability .ab-name {
    font-size: 8px;
}

.hud.mobile .hud-ability .ab-cd {
    font-size: 18px;
}

.hud.mobile .hud-buffs {
    left: calc(8px + env(safe-area-inset-left, 0px));
    top: calc(112px + env(safe-area-inset-top, 0px));
    gap: 3px;
}

.hud.mobile .buff-chip {
    padding: 1px 7px;
    font-size: 10px;
    background: rgba(12, 14, 18, 0.62);
}

.hud.mobile .hud-toast {
    top: calc(64px + env(safe-area-inset-top, 0px));
    padding: 5px 12px;
    font-size: 12px;
}
</style>
