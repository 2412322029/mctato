<template>
    <div v-if="gameState.status === 'bag'" class="bag-overlay" :class="{ 'mp-live': mp.playing }" @click.self="close()">
        <div class="bag-panel">
            <div class="bag-head">
                <div>
                    <h1>背包</h1>
                    <div class="bag-sub">Lv.{{ runState.level }} · {{ gameState.levelName }} · {{ mp.playing ? '联机中不暂停：背包已收起到右侧，左侧战场可继续移动 / 瞄准射击' : '打开背包时游戏已暂停' }}</div>
                </div>
                <button class="close-btn" @click="close()">{{ even.userAgent_pc ? '关闭（B / ESC）' : '关闭' }}</button>
            </div>

            <div class="bag-body">
                <!-- 武器 -->
                <section class="bag-section">
                    <h2>武器 <small>{{ even.userAgent_pc ? '攻击中按 Q / E 或滚动鼠标滚轮也可切换（自动跳过未解锁武器）' : '点击卡片切换武器，也可用 HUD 左侧箭头切换' }}</small></h2>
                    <div class="weapon-list">
                        <button v-for="(w, i) in weaponList" :key="w.id" class="weapon-card"
                            :class="{ active: w.id === weapon.id, locked: !w.unlocked }" :style="{ '--c': w.color }"
                            :disabled="!w.unlocked" @click="choose(i)">
                            <span class="glyph small">{{ w.unlocked ? w.glyph : '锁' }}</span>
                            <div class="c-info">
                                <div class="c-name">
                                    {{ w.name }}
                                    <b v-if="w.id === weapon.id">使用中</b>
                                    <b v-if="w.unlocked && w.level > 1" class="w-lv">熟练度 Lv.{{ w.level }}</b>
                                </div>
                                <div v-if="w.unlocked" class="c-desc">{{ w.desc }}</div>
                                <div v-else class="c-desc locked-tip">未解锁：{{ w.req }}</div>
                                <div class="w-stats">
                                    <template v-if="w.unlocked">
                                        伤害 {{ w.damage }}
                                        <template v-if="w.melee"> · 近战范围 {{ w.melee }} · 横扫</template>
                                        <template v-else> · 间隔 {{ w.interval }}ms · 弹数 {{ w.count }} · 射程 {{ w.range }}</template>
                                        <template v-if="w.explosive"> · 爆裂 {{ w.explosive }}</template>
                                        <template v-if="w.homing"> · 追踪</template>
                                        <template v-if="w.pierce && !w.boomerang"> · 穿透 {{ w.pierce }}</template>
                                        <template v-if="w.boomerang"> · 回旋</template>
                                        <span v-if="w.next > 0" class="w-xp"> · 熟练度 {{ w.xp }}/{{ w.next }}</span>
                                        <span v-else class="w-xp"> · 已满级</span>
                                    </template>
                                    <template v-else>解锁后可查看属性</template>
                                </div>
                            </div>
                        </button>
                    </div>
                </section>

                <!-- 消耗品 -->
                <section class="bag-section">
                    <h2>消耗品 <small>{{ even.userAgent_pc ? '按 1-6 或点击使用' : '点击使用' }}</small></h2>
                    <div class="consumables">
                        <div v-for="(type, i) in CONSUMABLE_ORDER" :key="type" class="consumable"
                            :class="{ empty: bagState.counts[type] <= 0 }"
                            :style="{ '--c': CONSUMABLE_INFO[type].color }">
                            <span class="key">{{ i + 1 }}</span>
                            <span class="glyph">{{ CONSUMABLE_INFO[type].glyph }}</span>
                            <div class="c-info">
                                <div class="c-name">{{ CONSUMABLE_INFO[type].name }} <b>×{{ bagState.counts[type] }}</b></div>
                                <div class="c-desc">{{ CONSUMABLE_INFO[type].desc }}</div>
                            </div>
                            <button class="mini-btn" :disabled="bagState.counts[type] <= 0" @click="use(type)">使用</button>
                        </div>
                    </div>
                </section>

                <!-- 饰品 -->
                <section class="bag-section">
                    <h2>饰品 <small>最多佩戴 3 件，击败敌人有概率掉落</small></h2>
                    <div class="slots">
                        <div v-for="(slot, i) in equipment.slots" :key="i" class="slot" :class="{ filled: !!slot }"
                            :style="{ '--c': acc(slot).color }">
                            <template v-if="slot">
                                <img class="acc-icon" :src="accIcon(slot, acc(slot).color)" :alt="acc(slot).name">
                                <div class="c-name">{{ acc(slot).name }}</div>
                                <div class="c-desc">{{ acc(slot).desc }}</div>
                                <button class="mini-btn ghost" @click="unequip(i)">卸下</button>
                            </template>
                            <span v-else class="empty-slot">空槽位</span>
                        </div>
                    </div>
                    <div v-if="unequipped.length" class="accessory-list">
                        <div v-for="a in unequipped" :key="a.id" class="acc-row" :style="{ '--c': a.color }">
                            <img class="acc-icon small" :src="accIcon(a.id, a.color)" :alt="a.name">
                            <div class="c-info">
                                <div class="c-name">{{ a.name }}</div>
                                <div class="c-desc">{{ a.desc }}</div>
                            </div>
                            <button class="mini-btn" @click="equip(a.id)">佩戴</button>
                        </div>
                    </div>
                    <div v-if="!equipment.owned.length" class="hint">还没有饰品：苦力怕 / 骷髅 / 僵尸王等敌人有概率掉落</div>
                </section>

                <!-- 强化与属性 -->
                <section class="bag-section">
                    <h2>本局强化 <small>共 {{ upgradeList.length }} 种</small></h2>
                    <div v-if="upgradeList.length" class="upgrade-list">
                        <div v-for="u in upgradeList" :key="u.id" class="upg-row" :style="{ '--c': u.color }">
                            <span class="glyph small">{{ u.glyph }}</span>
                            <div class="c-info">
                                <div class="c-name">{{ u.name }} <b>Lv.{{ u.level }}</b></div>
                                <div class="c-desc">{{ u.desc }}</div>
                            </div>
                        </div>
                    </div>
                    <div v-else class="hint">通关或升级后可选择强化</div>

                    <h2 class="stats-title">当前属性</h2>
                    <div class="stats">
                        <span v-for="s in statList" :key="s.label">{{ s.label }} <b>{{ s.value }}</b></span>
                    </div>
                </section>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { gameState, runState } from "../core/state"
import {
    equipment, runUpgrades, getAccessory, getUpgrade, equipAccessory, unequipAccessory,
} from "../core/upgrades"
import { bagState, CONSUMABLE_ORDER, CONSUMABLE_INFO, useConsumable, ConsumableType } from "../core/bag"
import { toggleBag } from "../core/flow"
import { saveRun, saveSettings } from "../core/save"
import { player } from "../core/entities/myself"
import { WEAPONS, currentWeapon, selectWeapon, weaponState } from "../core/weapons"
import {
    isWeaponUnlocked, weaponLevel, weaponXp, weaponLevelBounds, WEAPON_UNLOCKS, weaponProgress,
} from "../core/weaponProgress"
import { even } from "../core/config"
import { mp } from "../core/remote"
import { accIcon } from "../core/utils/accessoryIcons"

const weapon = computed(() => {
    void weaponState.index
    return currentWeapon()
})
const weaponList = computed(() => {
    void weaponState.index
    void weaponProgress.xp
    return WEAPONS.map(w => {
        const bounds = weaponLevelBounds(w.id)
        return {
            ...w,
            unlocked: isWeaponUnlocked(w.id),
            level: bounds.level,
            xp: weaponXp(w.id),
            next: bounds.next,
            req: WEAPON_UNLOCKS[w.id]?.text ?? "",
        }
    })
})
function choose(i: number) {
    if (!selectWeapon(i)) return
    saveSettings()
    saveRun()
}

function acc(id: string | null) {
    return (id ? getAccessory(id) : undefined) ?? { id: "", name: "", desc: "", glyph: "", color: "#64748b" }
}

const unequipped = computed(() =>
    equipment.owned.filter(id => !equipment.slots.includes(id)).map(id => getAccessory(id)).filter((a): a is NonNullable<typeof a> => !!a)
)

const upgradeList = computed(() =>
    Object.entries(runUpgrades.owned).map(([id, level]) => {
        const def = getUpgrade(id)!
        return { id, level, name: def.name, desc: def.desc, glyph: def.glyph, color: def.color }
    })
)

const statList = computed(() => {
    // 依赖强化 / 装备 / 武器变化以触发重新计算
    void runUpgrades.owned; void equipment.slots; void weaponState.index; void weaponProgress.xp
    const w = weapon.value
    return [
        { label: "当前武器", value: w.name },
        { label: "生命上限", value: player.MaxHP },
        { label: "蓝量上限", value: player.MaxMP },
        { label: "体力上限", value: player.Maxstamina },
        { label: "基础移速", value: player.baseSpeed },
        { label: "射程倍率", value: Math.round(player.rangeMul * 100) + "%" },
        { label: "近战伤害", value: Math.round(player.meleeMul * 100) + "%" },
        { label: "单发伤害", value: Math.round(weapon.value.damage * player.damageMul) },
        { label: "攻击间隔", value: (weapon.value.melee ? weapon.value.interval : Math.round(weapon.value.interval * player.ShootInterval / 100)) + "ms" },
        { label: "每秒回蓝", value: Math.round(player.MPRegenRate * 10) / 10 },
        { label: "最大弹幕", value: player.Maxshot },
        { label: "吸附范围", value: player.adsorbentPosition },
        { label: "额外弹幕", value: player.extraShots },
        { label: "穿透", value: player.pierce },
        { label: "击杀回血", value: player.lifesteal },
        { label: "每秒回血", value: Math.round(player.hpRegen * 10) / 10 },
        { label: "减伤", value: Math.round((1 - player.damageTakenMul) * 100) + "%" },
        { label: "经验加成", value: "+" + Math.round((player.xpMul - 1) * 100) + "%" },
        { label: "霜冻减速", value: player.frost > 0 ? "35% / 1.5s" : "无" },
        { label: "冲刺消耗", value: player.dashCost },
        { label: "冲刺冷却", value: Math.round(player.dashCooldownTime / 60 * 1000) + "ms" },
    ]
})

function use(type: ConsumableType) {
    if (useConsumable(type)) saveRun()
}
function equip(id: string) {
    if (equipAccessory(id)) saveRun()
}
function unequip(slot: number) {
    unequipAccessory(slot)
    saveRun()
}
function close() {
    toggleBag()
}
</script>

<style scoped>
.bag-overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.62);
    backdrop-filter: blur(5px);
    z-index: 2400;
}

/* 联机中世界不会暂停：背包改为右侧抽屉，不遮挡左侧战场，可继续移动 / 瞄准射击 */
.bag-overlay.mp-live {
    justify-content: flex-end;
    align-items: stretch;
    padding: 10px;
    box-sizing: border-box;
    background: linear-gradient(90deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.12) 45%, rgba(0, 0, 0, 0.5) 100%);
    backdrop-filter: none;
    pointer-events: none;
}

.bag-overlay.mp-live .bag-panel {
    pointer-events: auto;
    width: 400px;
    max-width: 44vw;
    max-height: 100%;
    background: rgba(14, 16, 22, 0.88);
    backdrop-filter: blur(3px);
}

.acc-icon {
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    image-rendering: pixelated;
    filter: drop-shadow(0 0 6px color-mix(in srgb, var(--c, #94a3b8) 55%, transparent));
}

.acc-icon.small {
    width: 32px;
    height: 32px;
}

.bag-panel {
    width: 980px;
    max-width: 94vw;
    max-height: 88vh;
    box-sizing: border-box;
    overflow-y: auto;
    padding: 20px 24px 24px;
    border-radius: 12px;
    background: rgba(18, 20, 26, 0.97);
    border: 1px solid rgba(1, 183, 255, 0.45);
    box-shadow: 0 12px 50px rgba(0, 0, 0, 0.55);
    color: #e2e8f0;
}

.bag-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 8px;
}

.bag-head h1 {
    margin: 0;
    font-size: 26px;
    letter-spacing: 3px;
    color: #7dd3fc;
}

.bag-sub {
    margin-top: 2px;
    font-size: 12px;
    color: #94a3b8;
}

.close-btn {
    padding: 8px 16px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.06);
    color: #e2e8f0;
    font-family: inherit;
    font-size: 13px;
    cursor: pointer;
}

.close-btn:hover {
    border-color: #01b7ff;
    background: rgba(1, 183, 255, 0.14);
}

.bag-section {
    margin-top: 14px;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid rgba(255, 255, 255, 0.07);
}

.bag-section h2 {
    margin: 0 0 10px;
    font-size: 15px;
    letter-spacing: 1px;
    color: #f1f5f9;
}

.bag-section h2 small {
    margin-left: 6px;
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0;
    color: #94a3b8;
}

.bag-section .stats-title {
    margin-top: 14px;
}

.consumables {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
}

.consumable,
.acc-row,
.upg-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--c, #38bdf8) 8%, rgba(255, 255, 255, 0.03));
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 35%, transparent);
}

.consumable.empty {
    opacity: 0.45;
}

.consumable .key {
    width: 18px;
    height: 18px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
    color: #cbd5e1;
    background: rgba(0, 0, 0, 0.4);
    border: 1px solid rgba(255, 255, 255, 0.12);
    flex-shrink: 0;
}

.glyph {
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: 900;
    color: #0b1220;
    background: var(--c, #38bdf8);
    box-shadow: 0 0 10px color-mix(in srgb, var(--c, #38bdf8) 50%, transparent);
}

.glyph.small {
    width: 28px;
    height: 28px;
    font-size: 14px;
    box-shadow: none;
}

.c-info {
    flex: 1;
    min-width: 0;
}

.c-name {
    font-size: 13px;
    font-weight: 700;
    color: #f1f5f9;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.c-name b {
    color: var(--c, #7dd3fc);
}

.c-desc {
    font-size: 11px;
    line-height: 1.5;
    color: #94a3b8;
}

.mini-btn {
    flex-shrink: 0;
    padding: 5px 12px;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
    background: color-mix(in srgb, var(--c, #38bdf8) 20%, rgba(255, 255, 255, 0.04));
    color: #e2e8f0;
    font-family: inherit;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
}

.mini-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--c, #38bdf8) 38%, rgba(255, 255, 255, 0.06));
}

.mini-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
}

.mini-btn.ghost {
    border-color: rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.05);
}

.slots {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
}

.slot {
    min-height: 92px;
    padding: 8px;
    border-radius: 10px;
    border: 1px dashed rgba(255, 255, 255, 0.16);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    text-align: center;
}

.slot.filled {
    border-style: solid;
    border-color: color-mix(in srgb, var(--c, #38bdf8) 55%, transparent);
    background: color-mix(in srgb, var(--c, #38bdf8) 9%, rgba(255, 255, 255, 0.02));
}

.empty-slot {
    font-size: 12px;
    color: #64748b;
}

.accessory-list,
.upgrade-list {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    margin-top: 8px;
}

.weapon-list {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
}

.weapon-card {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    text-align: left;
    font-family: inherit;
    cursor: pointer;
    color: inherit;
    background: color-mix(in srgb, var(--c, #38bdf8) 7%, rgba(255, 255, 255, 0.03));
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 28%, transparent);
    transition: background 0.15s, border-color 0.15s;
}

.weapon-card:hover {
    background: color-mix(in srgb, var(--c, #38bdf8) 16%, rgba(255, 255, 255, 0.04));
    border-color: color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
}

.weapon-card.active {
    border-color: var(--c, #38bdf8);
    background: color-mix(in srgb, var(--c, #38bdf8) 20%, rgba(255, 255, 255, 0.04));
    box-shadow: 0 0 14px color-mix(in srgb, var(--c, #38bdf8) 30%, transparent);
}

.w-stats {
    margin-top: 3px;
    font-size: 10.5px;
    line-height: 1.5;
    color: color-mix(in srgb, var(--c, #38bdf8) 70%, #94a3b8);
    font-variant-numeric: tabular-nums;
}

.weapon-card.locked {
    cursor: not-allowed;
    opacity: 0.55;
    filter: grayscale(0.6);
    border-style: dashed;
}

.weapon-card.locked:hover {
    background: color-mix(in srgb, var(--c, #38bdf8) 7%, rgba(255, 255, 255, 0.03));
    border-color: color-mix(in srgb, var(--c, #38bdf8) 28%, transparent);
}

.weapon-card .w-lv {
    color: #fde047;
}

.weapon-card .w-xp {
    color: #94a3b8;
}

.weapon-card .locked-tip {
    color: #fbbf24;
}

.hint {
    margin-top: 8px;
    font-size: 12px;
    color: #64748b;
}

.stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    font-size: 12px;
    color: #94a3b8;
}

.stats b {
    color: #f8fafc;
    font-variant-numeric: tabular-nums;
}

/* 手机横屏等矮屏紧凑排版 */
@media (max-height: 480px), (max-width: 760px) {
    .bag-panel {
        max-height: 94vh;
        padding: 10px 12px 12px;
    }
    .bag-head {
        margin-bottom: 2px;
    }
    .bag-head h1 {
        font-size: 19px;
    }
    .close-btn {
        padding: 7px 12px;
        touch-action: manipulation;
    }
    .bag-section {
        margin-top: 8px;
        padding: 8px 10px;
    }
    .bag-section h2 {
        margin-bottom: 6px;
        font-size: 13px;
    }
    .consumables {
        grid-template-columns: repeat(2, 1fr);
        gap: 6px;
    }
    .weapon-list,
    .accessory-list,
    .upgrade-list {
        grid-template-columns: 1fr;
        gap: 6px;
    }
    .slots {
        gap: 6px;
    }
    .slot {
        min-height: 74px;
    }
    .weapon-card,
    .mini-btn {
        touch-action: manipulation;
    }
    .mini-btn {
        padding: 8px 14px;
    }
    .bag-overlay.mp-live {
        padding: 6px;
    }
    .bag-overlay.mp-live .bag-panel {
        width: 300px;
        max-width: 52vw;
        padding: 10px 12px 12px;
    }
}
</style>
