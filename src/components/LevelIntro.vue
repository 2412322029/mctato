<template>
    <Transition name="intro-fade">
        <div v-if="show" class="intro-overlay" :class="{ live: liveMode }">
            <!-- 单人：关卡战备界面（过渡动画 + 标题 + 注意事项 + 换护符 / 武器） -->
            <div v-if="!liveMode" class="prep-panel" :key="seqKey" :style="{ '--c': mech.color }">
                <div class="prep-eyebrow">
                    <span class="prep-no">第 {{ levelIntro.index + 1 }} 关</span>
                    <span class="prep-stars"><i v-for="n in 7" :key="n" :class="{ on: n <= clampedDiff }">★</i></span>
                    <span v-if="levelIntro.difficulty >= 5" class="prep-hard">高难度</span>
                </div>
                <h1 class="prep-title">{{ shortName }}</h1>
                <p v-if="levelIntro.desc" class="prep-desc">{{ levelIntro.desc }}</p>

                <div class="prep-mech">
                    <span class="mech-chip">{{ mech.glyph }} {{ mech.name }}</span>
                    <span class="mech-text">{{ mech.desc }}</span>
                </div>

                <div class="prep-notes">
                    <b>注意事项</b>
                    <ul>
                        <li v-for="t in tips" :key="t">{{ t }}</li>
                    </ul>
                </div>

                <div class="prep-loadout">
                    <div class="prep-col">
                        <div class="prep-sub">护符 / 饰品 <small>点击佩戴或卸下（最多 3 件）</small></div>
                        <div class="prep-slots">
                            <div v-for="(slot, i) in equipment.slots" :key="i" class="prep-slot"
                                :class="{ empty: !slot }" :style="{ '--c': slot ? acc(slot).color : '#475569' }"
                                :title="slot ? acc(slot).name + '：' + acc(slot).desc : '空槽位'">
                                <template v-if="slot">
                                    <img class="prep-icon" :src="accIcon(slot, acc(slot).color)" alt="">
                                    <span class="prep-slot-name">{{ acc(slot).name }}</span>
                                    <button class="prep-x" @click="unequip(i)">卸下</button>
                                </template>
                                <span v-else class="prep-empty-slot">空槽位</span>
                            </div>
                        </div>
                        <div v-if="stored.length" class="prep-acc-list">
                            <button v-for="a in stored" :key="a.id" class="prep-acc" :style="{ '--c': a.color }"
                                :title="a.desc" @click="equipAcc(a.id)">
                                <img class="prep-icon" :src="accIcon(a.id, a.color)" alt="">
                                <span>{{ a.name }}</span>
                            </button>
                        </div>
                        <div v-else-if="!equipment.owned.length" class="prep-empty-tip">还没有护符：击败敌人有概率掉落</div>
                    </div>

                    <div class="prep-col">
                        <div class="prep-sub">武器 <small>点击切换（战斗中 Q / E / 滚轮也可切换）</small></div>
                        <div class="prep-weapons">
                            <button v-for="(w, i) in weaponList" :key="w.id" class="prep-weapon"
                                :class="{ on: w.id === curWeapon.id }" :disabled="!w.unlocked"
                                :style="{ '--c': w.color }" :title="w.desc" @click="chooseWeapon(i)">
                                <b>{{ w.name }}</b>
                                <small>{{ w.unlocked ? (w.level > 1 ? 'Lv.' + w.level : '已解锁') : '未解锁' }}</small>
                            </button>
                        </div>
                    </div>
                </div>

                <div class="prep-foot">
                    <span class="prep-hint">按 Enter 开始战斗</span>
                    <button class="prep-go" @click="confirm">开始战斗</button>
                </div>
            </div>

            <!-- 联机：非阻塞标题横幅（世界不暂停，自动淡出） -->
            <div v-else class="live-banner" :key="seqKey" :style="{ '--c': mech.color }">
                <div class="live-eyebrow">第 {{ levelIntro.index + 1 }} 关 · 联机进行中</div>
                <div class="live-title">{{ shortName }}</div>
                <div class="live-mech"><b>{{ mech.glyph }} {{ mech.name }}</b> {{ mech.desc }}</div>
                <div class="live-hint">按 B 打开背包侧栏可切换护符 / 武器</div>
            </div>
        </div>
    </Transition>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { gameState, levelIntro } from "../core/state";
import { equipment, getAccessory, equipAccessory, unequipAccessory } from "../core/upgrades";
import { WEAPONS, currentWeapon, selectWeapon, weaponState } from "../core/weapons";
import { isWeaponUnlocked, weaponLevel } from "../core/weaponProgress";
import { saveSettings, saveRun } from "../core/save";
import { mp } from "../core/remote";
import { mechanicFor, type LevelMechanicDef } from "../core/levelMods";
import { startLoop, stopLoop } from "../core/game";
import { accIcon } from "../core/utils/accessoryIcons";
import { sfx } from "../core/utils/audio";

const show = ref(false)
const liveMode = ref(false) // 打开时是否为联机横幅模式
const seqKey = ref(0)
let hideTimer = 0

const NO_MECH: LevelMechanicDef = { id: "", name: "无特殊机制", glyph: "·", color: "#94a3b8", desc: "常规战斗" }
const mech = computed<LevelMechanicDef>(() => mechanicFor(levelIntro.index) ?? NO_MECH)
const shortName = computed(() => levelIntro.name.replace(/^第.+?关\s*[·\-—]\s*/, "") || levelIntro.name)
const clampedDiff = computed(() => Math.max(1, Math.min(7, levelIntro.difficulty | 0 || 1)))

const tips = computed(() => {
    const list: string[] = []
    const m = mech.value
    list.push("清空本关全部敌人即可通关，敌人会分批以怪物潮出现")
    if (m.id === "dark") list.push("视野受限：留意小地图，靠近队友互相照亮")
    else if (m.id === "erupt") list.push("熔岩池喷发前会出现预警圈，及时离开")
    else if (m.id === "chain") list.push("苦力怕会连锁引爆，保持距离逐个清理")
    else if (m.id === "wind") list.push("横风会同时推动玩家与敌人，留意 HUD 风向")
    else if (m.id === "sandstorm") list.push("沙暴期间敌人移速提升 20%")
    else if (m.id === "undead" || m.id === "ghost") list.push("会有额外增援不断涌入，尽快清场")
    else if (m.id === "orbs") list.push("僵尸王会释放环形魔弹，注意留出闪避空隙")
    if (levelIntro.difficulty >= 5) list.push("高难度关卡：敌人血量与伤害更高，精英怪比例上升")
    list.push("阵亡后没有原地复活：单人重开本关会保留本局强化与护符")
    return list
})

function acc(id: string | null) {
    return (id ? getAccessory(id) : undefined) ?? { id: "", name: "", desc: "", glyph: "", color: "#64748b" }
}
const stored = computed(() =>
    equipment.owned.filter(id => !equipment.slots.includes(id)).map(id => getAccessory(id)).filter((a): a is NonNullable<typeof a> => !!a)
)
function equipAcc(id: string) {
    if (equipAccessory(id)) {
        saveRun()
        sfx("click")
    }
}
function unequip(slot: number) {
    unequipAccessory(slot)
    saveRun()
    sfx("click")
}

const curWeapon = computed(() => {
    void weaponState.index
    return currentWeapon()
})
const weaponList = computed(() => {
    void weaponState.index
    return WEAPONS.map(w => ({ ...w, unlocked: isWeaponUnlocked(w.id), level: weaponLevel(w.id) }))
})
function chooseWeapon(i: number) {
    if (!selectWeapon(i)) return
    saveSettings()
    saveRun()
    sfx("click")
}

function open() {
    window.clearTimeout(hideTimer)
    seqKey.value = levelIntro.seq
    liveMode.value = mp.playing
    show.value = true
    if (liveMode.value) {
        // 联机中世界不暂停：标题横幅展示一会儿后自动淡出
        hideTimer = window.setTimeout(() => { show.value = false }, 2800)
    } else {
        // 单人：战备界面期间暂停世界，点「开始战斗」再继续
        stopLoop()
    }
}

function confirm() {
    if (!show.value) return
    window.clearTimeout(hideTimer)
    show.value = false
    if (!liveMode.value && gameState.status === "playing") {
        startLoop()
        saveRun()
        sfx("click")
    }
}

watch(() => levelIntro.seq, () => {
    if (levelIntro.seq > 0) open()
})

// 战备界面期间：Enter / Esc 直接出发，并阻止按键传到游戏控制
function onKey(e: KeyboardEvent) {
    if (!show.value || liveMode.value) return
    if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault()
        e.stopImmediatePropagation()
        confirm()
    }
}

// 暂停菜单 / 死亡 / 通关时收起战备界面（交由对应界面处理）
watch(() => gameState.status, (s) => {
    if (show.value && s !== "playing") {
        window.clearTimeout(hideTimer)
        show.value = false
    }
})

onMounted(() => window.addEventListener("keydown", onKey, true))
onBeforeUnmount(() => {
    window.removeEventListener("keydown", onKey, true)
    window.clearTimeout(hideTimer)
})
</script>

<style scoped>
.intro-overlay {
    position: fixed;
    inset: 0;
    z-index: 2600;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
    background: radial-gradient(900px 500px at 50% 35%, rgba(14, 165, 233, 0.14), transparent 65%), rgba(4, 7, 12, 0.86);
    backdrop-filter: blur(5px);
    color: #e2e8f0;
}

/* 入场：帷幕快速压下来；离场：缓慢淡出露出战场（不突兀） */
.intro-fade-enter-active {
    transition: opacity 0.22s ease-out;
}
.intro-fade-leave-active {
    transition: opacity 0.55s ease;
}
.intro-fade-enter-from,
.intro-fade-leave-to {
    opacity: 0;
}

/* ---------------- 单人参战准备面板 ---------------- */
.prep-panel {
    width: 780px;
    max-width: 96vw;
    max-height: 94vh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 22px 28px 22px;
    border-radius: 14px;
    background: rgba(15, 18, 26, 0.96);
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 55%, transparent);
    box-shadow: 0 16px 60px rgba(0, 0, 0, 0.55), 0 0 46px color-mix(in srgb, var(--c, #38bdf8) 16%, transparent);
    text-align: center;
    animation: prep-in 0.28s ease-out;
}

@keyframes prep-in {
    0% { transform: translateY(18px) scale(0.96); opacity: 0; }
    100% { transform: translateY(0) scale(1); opacity: 1; }
}

.prep-eyebrow {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: 13px;
    color: #94a3b8;
    letter-spacing: 1px;
}

.prep-no {
    padding: 2px 10px;
    border-radius: 999px;
    font-weight: 800;
    color: #04121e;
    background: linear-gradient(135deg, #38bdf8, #0ea5e9);
}

.prep-stars i {
    font-style: normal;
    color: rgba(255, 255, 255, 0.16);
    font-size: 13px;
}
.prep-stars i.on {
    color: #fbbf24;
    text-shadow: 0 0 8px rgba(251, 191, 36, 0.55);
}

.prep-hard {
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 800;
    color: #fecaca;
    background: rgba(239, 68, 68, 0.22);
    border: 1px solid rgba(239, 68, 68, 0.55);
}

.prep-title {
    margin: 8px 0 4px;
    font-size: 38px;
    letter-spacing: 6px;
    font-weight: 900;
    background: linear-gradient(180deg, #ffffff 20%, color-mix(in srgb, var(--c, #38bdf8) 80%, #ffffff));
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    animation: title-in 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2);
}

@keyframes title-in {
    0% { transform: scale(0.82); letter-spacing: 16px; opacity: 0; }
    100% { transform: scale(1); letter-spacing: 6px; opacity: 1; }
}

.prep-desc {
    margin: 0 auto 10px;
    max-width: 560px;
    font-size: 13px;
    line-height: 1.6;
    color: #94a3b8;
}

.prep-mech {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    flex-wrap: wrap;
    margin: 8px auto 10px;
    padding: 8px 14px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--c, #38bdf8) 12%, rgba(255, 255, 255, 0.03));
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 45%, transparent);
    font-size: 13px;
}

.mech-chip {
    padding: 2px 10px;
    border-radius: 6px;
    font-weight: 800;
    color: var(--c, #38bdf8);
    background: color-mix(in srgb, var(--c, #38bdf8) 18%, transparent);
    white-space: nowrap;
}

.mech-text {
    color: #cbd5e1;
}

.prep-notes {
    margin: 8px auto 10px;
    padding: 8px 14px 8px 16px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid rgba(255, 255, 255, 0.08);
    text-align: left;
    font-size: 12px;
    color: #cbd5e1;
}

.prep-notes b {
    color: #fde047;
    font-size: 12px;
    letter-spacing: 1px;
}

.prep-notes ul {
    margin: 4px 0 0;
    padding-left: 18px;
    line-height: 1.7;
}

.prep-loadout {
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    gap: 10px;
    margin-top: 8px;
    text-align: left;
}

.prep-col {
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid rgba(255, 255, 255, 0.08);
    min-width: 0;
}

.prep-sub {
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 800;
    color: #f1f5f9;
}

.prep-sub small {
    margin-left: 6px;
    font-size: 11px;
    font-weight: 400;
    color: #94a3b8;
}

.prep-slots {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.prep-slot {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 4px 8px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--c, #64748b) 10%, rgba(12, 14, 20, 0.7));
    border: 1px solid color-mix(in srgb, var(--c, #64748b) 50%, transparent);
}

.prep-slot.empty {
    justify-content: center;
    border-style: dashed;
    border-color: rgba(148, 163, 184, 0.35);
    color: #64748b;
    font-size: 12px;
}

.prep-slot-name {
    flex: 1;
    font-size: 13px;
    font-weight: 700;
    color: #e2e8f0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.prep-icon {
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    image-rendering: pixelated;
    filter: drop-shadow(0 0 6px color-mix(in srgb, var(--c, #94a3b8) 55%, transparent));
}

.prep-x,
.prep-acc,
.prep-weapon {
    font-family: inherit;
    cursor: pointer;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.06);
    color: #e2e8f0;
    transition: background 0.15s, border-color 0.15s;
}

.prep-x {
    padding: 3px 9px;
    font-size: 11px;
}

.prep-x:hover {
    border-color: #ef4444;
    background: rgba(239, 68, 68, 0.18);
}

.prep-acc-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
}

.prep-acc {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px 3px 4px;
    font-size: 12px;
    font-weight: 700;
    border-color: color-mix(in srgb, var(--c, #94a3b8) 50%, transparent);
}

.prep-acc:hover {
    background: color-mix(in srgb, var(--c, #94a3b8) 22%, transparent);
}

.prep-acc .prep-icon {
    width: 24px;
    height: 24px;
}

.prep-empty-tip {
    margin-top: 8px;
    font-size: 12px;
    color: #64748b;
}

.prep-weapons {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
}

.prep-weapon {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 9px;
    font-size: 12px;
    text-align: left;
}

.prep-weapon b {
    color: var(--c, #e2e8f0);
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.prep-weapon small {
    flex-shrink: 0;
    font-size: 10px;
    color: #94a3b8;
}

.prep-weapon.on {
    background: color-mix(in srgb, var(--c, #38bdf8) 24%, transparent);
    border-color: var(--c, #38bdf8);
}

.prep-weapon:disabled {
    opacity: 0.4;
    cursor: not-allowed;
}

.prep-foot {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin-top: 14px;
}

.prep-hint {
    font-size: 12px;
    color: #64748b;
}

.prep-go {
    padding: 10px 34px;
    border-radius: 10px;
    border: none;
    font-family: inherit;
    font-size: 17px;
    font-weight: 900;
    letter-spacing: 3px;
    color: #04121e;
    background: linear-gradient(135deg, #38bdf8, #0ea5e9);
    box-shadow: 0 6px 22px rgba(56, 189, 248, 0.4);
    cursor: pointer;
    transition: transform 0.12s, box-shadow 0.12s;
}

.prep-go:hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 28px rgba(56, 189, 248, 0.55);
}

.prep-go:active {
    transform: scale(0.97);
}

/* ---------------- 联机非阻塞标题横幅 ---------------- */
.intro-overlay.live {
    align-items: flex-start;
    justify-content: center;
    padding-top: 150px;
    background: transparent;
    backdrop-filter: none;
    pointer-events: none;
}

.live-banner {
    padding: 10px 26px 12px;
    border-radius: 12px;
    text-align: center;
    background: rgba(8, 12, 20, 0.82);
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 55%, transparent);
    box-shadow: 0 0 30px color-mix(in srgb, var(--c, #38bdf8) 22%, transparent);
    backdrop-filter: blur(4px);
    animation: banner-in 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2);
}

@keyframes banner-in {
    0% { transform: translateY(-14px) scale(0.94); opacity: 0; }
    100% { transform: translateY(0) scale(1); opacity: 1; }
}

.live-eyebrow {
    font-size: 12px;
    letter-spacing: 2px;
    color: #94a3b8;
}

.live-title {
    margin: 2px 0 4px;
    font-size: 30px;
    font-weight: 900;
    letter-spacing: 5px;
    color: #f8fafc;
    text-shadow: 0 0 18px color-mix(in srgb, var(--c, #38bdf8) 65%, transparent);
}

.live-mech {
    font-size: 12px;
    color: #cbd5e1;
}

.live-mech b {
    color: var(--c, #38bdf8);
    margin-right: 4px;
}

.live-hint {
    margin-top: 3px;
    font-size: 11px;
    color: #64748b;
}

@media (max-height: 520px), (max-width: 760px) {
    .prep-panel {
        padding: 12px 14px;
    }
    .prep-title {
        font-size: 24px;
        letter-spacing: 3px;
        margin: 4px 0 2px;
    }
    .prep-desc {
        display: none;
    }
    .prep-loadout {
        grid-template-columns: 1fr;
        gap: 6px;
    }
    .prep-notes ul {
        line-height: 1.45;
    }
    .prep-go {
        padding: 7px 24px;
        font-size: 14px;
    }
    .intro-overlay.live {
        padding-top: 104px;
    }
    .live-banner {
        padding: 6px 16px 8px;
    }
    .live-title {
        font-size: 20px;
        letter-spacing: 3px;
    }
}
</style>
