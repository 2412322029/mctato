<template>
    <!-- 联机阵亡：不挡视野的幽灵观战条，阵亡者可以幽灵形态自由移动观战 -->
    <div v-if="visible && ghostMode" class="ghost-bar">
        <div class="ghost-title"><span class="ghost-dot"></span>你已阵亡 · 幽灵观战</div>
        <div class="ghost-sub">{{ even.userAgent_pc ? 'WASD 移动幽灵视角（可穿墙），不参与战斗' : '左摇杆移动幽灵视角（可穿墙），不参与战斗' }}</div>
        <div class="ghost-actions">
            <template v-if="isHost">
                <button class="primary" @click="mpStartLevel(gameState.levelIndex)">重开本关</button>
                <button @click="mpReturnToLobby()">返回房间</button>
                <button @click="leaveRoom()">离开联机</button>
            </template>
            <template v-else>
                <span class="ghost-wait">等待房主重开本关或选择下一关…</span>
                <button @click="leaveRoom()">离开房间</button>
            </template>
        </div>
        <div v-if="isHost" class="ghost-sub">重开本关后所有队友会满状态重新开始本关。</div>
    </div>
    <div v-else-if="visible" class="result-overlay">
        <div class="result-panel" :class="{ wide: showChoices }">
            <h1>{{ gameState.status === 'dead' ? '你死了' : '关卡完成' }}</h1>
            <p class="level-name">{{ gameState.levelName }}</p>
            <p class="stats-line">
                <span>击杀 <b>{{ gameState.kills }} / {{ gameState.totalEnemies }}</b></span>
                <span>得分 <b>{{ gameState.score }}</b></span>
                <span>用时 <b>{{ timeText }}</b></span>
            </p>

            <!-- 通关强化三选一 -->
            <div v-if="showChoices" class="upgrade-section">
                <div class="upgrade-title">选择一项强化 <small>（效果将持续到本局结束）</small></div>
                <div class="upgrade-cards">
                    <button v-for="(u, i) in choiceDefs" :key="u.id" class="upgrade-card"
                        :style="{ '--c': u.color }" @click="pick(u.id)">
                        <span class="upgrade-glyph">{{ u.glyph }}</span>
                        <span class="upgrade-name">{{ u.name }}</span>
                        <span class="upgrade-desc">{{ u.desc }}</span>
                        <span class="upgrade-level"><kbd>{{ i + 1 }}</kbd> Lv.{{ getUpgradeLevel(u.id) + 1 }} / {{ u.maxLevel }}</span>
                    </button>
                </div>
            </div>
            <div v-else-if="!dead && runUpgrades.picked && pickedDef" class="upgrade-picked">
                <span class="upgrade-glyph small" :style="{ background: pickedDef.color }">{{ pickedDef.glyph }}</span>
                已获得强化：<b>{{ pickedDef.name }}</b>
            </div>

            <div v-if="ownedList.length" class="owned-row">
                <span class="owned-label">本局强化</span>
                <span v-for="u in ownedList" :key="u.id" class="owned-chip" :style="{ '--c': u.color }"
                    :title="u.name + '：' + u.desc">
                    {{ u.glyph }}<b v-if="u.level > 1">×{{ u.level }}</b>
                </span>
            </div>

            <!-- 通关奖励：天赋点 & 传承强化 -->
            <template v-if="!mpPlaying && gameState.status === 'clear'">
                <div v-if="metaReward.points > 0" class="reward-line">
                    获得天赋点 <b>+{{ metaReward.points }}</b>（可在主菜单「成长」页签提升永久天赋、解锁能力）
                </div>
                <div v-if="metaReward.unlockedWeapons.length" class="reward-line weapon-unlock-line">
                    解锁新武器：
                    <b v-for="id in metaReward.unlockedWeapons" :key="id">{{ weaponName(id) }}</b>
                </div>
                <div v-if="ownedList.length" class="legacy-row">
                    <span class="owned-label">传承到下局（开局自带 Lv.1）</span>
                    <button v-for="u in ownedList" :key="u.id" class="owned-chip legacy-chip"
                        :class="{ on: talentState.legacy === u.id }" :style="{ '--c': u.color }"
                        :title="u.name + '：' + u.desc" @click="setLegacy(u.id)">
                        {{ u.glyph }} {{ u.name }}
                    </button>
                    <button class="owned-chip legacy-chip" :class="{ on: !talentState.legacy }" @click="setLegacy('')">
                        不传承
                    </button>
                </div>
            </template>

            <div class="result-buttons">
                <!-- 联机对局 -->
                <template v-if="mpPlaying">
                    <template v-if="dead">
                        <template v-if="isHost">
                            <button class="primary" @click="mpStartLevel(gameState.levelIndex)">重开本关</button>
                            <button @click="mpReturnToLobby()">返回房间</button>
                            <button @click="leaveRoom()">离开联机</button>
                        </template>
                        <template v-else>
                            <span class="mp-wait">你已阵亡，等待房主重开本关或选择下一关…</span>
                            <button @click="leaveRoom()">离开房间</button>
                        </template>
                    </template>
                    <template v-else>
                        <template v-if="isHost">
                            <button v-if="hasNext" class="primary" @click="mpStartLevel(gameState.levelIndex + 1)">下一关</button>
                            <button :class="{ primary: !hasNext }" @click="mpStartLevel(gameState.levelIndex)">重玩本关</button>
                            <button @click="mpReturnToLobby()">返回房间</button>
                            <button @click="leaveRoom()">离开联机</button>
                        </template>
                        <template v-else>
                            <span class="mp-wait">等待房主选择下一关或返回房间…</span>
                            <button @click="leaveRoom()">离开房间</button>
                        </template>
                    </template>
                </template>
                <!-- 单人 -->
                <template v-else>
                    <template v-if="gameState.status === 'dead'">
                        <button class="primary" @click="Stage.retry()">重开本关</button>
                    </template>
                    <template v-else>
                        <button v-if="hasNext" class="primary" :disabled="showChoices" @click="Stage.next()">下一关</button>
                        <button :class="{ primary: !hasNext }" @click="Stage.retry()">重玩本关</button>
                    </template>
                    <button @click="showMenu()">返回菜单</button>
                </template>
            </div>
            <p v-if="dead && !mpPlaying" class="death-tip">没有原地复活：按 Enter 或点击「重开本关」会保留本局已获得的强化与饰品，关卡敌人与计时重置。</p>
            <p v-else-if="dead && mpPlaying && isHost" class="death-tip">重开本关后所有队友会满状态重新开始本关。</p>
            <p v-else-if="!dead && !mpPlaying && !showChoices" class="death-tip">按 Enter {{ hasNext ? '进入下一关' : '重玩本关' }}</p>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import { gameState, metaReward } from "../core/state";
import { Stage } from "../core/stage";
import { stageMaps } from "../core/utils/stageloader";
import { showMenu } from "../core/flow";
import { runUpgrades, getUpgrade, getUpgradeLevel, pickUpgrade } from "../core/upgrades";
import { saveRun } from "../core/save";
import { net, mpStartLevel, mpReturnToLobby, leaveRoom } from "../core/net";
import { mp } from "../core/remote";
import { even } from "../core/config";
import { talentState, setLegacy } from "../core/talents";
import { WEAPONS } from "../core/weapons";

function weaponName(id: string) {
    const w = WEAPONS.find(x => x.id === id)
    return w ? `${w.glyph} ${w.name}` : id
}

const visible = computed(() => gameState.status === "dead" || gameState.status === "clear")
const dead = computed(() => gameState.status === "dead")
const hasNext = computed(() => gameState.levelIndex + 1 < stageMaps.maplist.length)
const mpPlaying = computed(() => net.playing && mp.playing)
const isHost = computed(() => net.host)
/** 联机阵亡：不弹出全屏结算，改为幽灵观战条 */
const ghostMode = computed(() => dead.value && mpPlaying.value)
const showChoices = computed(() =>
    gameState.status === "clear" && !mp.playing && !runUpgrades.picked && runUpgrades.choices.length > 0
)
const choiceDefs = computed(() =>
    runUpgrades.choices.map(id => getUpgrade(id)).filter((u): u is NonNullable<typeof u> => !!u)
)
const pickedDef = computed(() => runUpgrades.lastPicked ? getUpgrade(runUpgrades.lastPicked) : undefined)
const ownedList = computed(() =>
    Object.entries(runUpgrades.owned).map(([id, level]) => {
        const def = getUpgrade(id)!
        return { id, level, name: def.name, desc: def.desc, glyph: def.glyph, color: def.color }
    })
)
function pick(id: string) {
    pickUpgrade(id)
    // 通关后进度记到下一关（若存在）
    saveRun(hasNext.value ? gameState.levelIndex + 1 : gameState.levelIndex)
}
// 结算界面键盘操作：1/2/3 选强化，Enter / R 快速重开或进入下一关（仅单人）
function onKey(e: KeyboardEvent) {
    if (e.repeat) return
    if (showChoices.value) {
        const idx = ["1", "2", "3"].indexOf(e.key)
        if (idx >= 0 && choiceDefs.value[idx]) {
            e.preventDefault()
            pick(choiceDefs.value[idx].id)
        }
        return
    }
    if (mpPlaying.value) return
    const confirm = e.key === "Enter" || e.key === "r" || e.key === "R"
    if (!confirm) return
    if (gameState.status === "dead") {
        e.preventDefault()
        Stage.retry()
    } else if (gameState.status === "clear") {
        e.preventDefault()
        if (hasNext.value) Stage.next()
        else Stage.retry()
    }
}
onMounted(() => window.addEventListener("keydown", onKey))
onBeforeUnmount(() => window.removeEventListener("keydown", onKey))
const timeText = computed(() => {
    const t = gameState.time
    return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0")
})
</script>

<style scoped>
/* 联机阵亡后的幽灵观战条：左下角悬浮，不遮挡战场 */
.ghost-bar {
    position: fixed;
    left: 14px;
    bottom: 14px;
    z-index: 1900;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 14px;
    max-width: 400px;
    border-radius: 10px;
    background: rgba(10, 16, 26, 0.84);
    border: 1px solid rgba(125, 211, 252, 0.45);
    box-shadow: 0 0 22px rgba(56, 189, 248, 0.18);
    color: #e0f2fe;
    backdrop-filter: blur(4px);
}

.ghost-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 1px;
    color: #bae6fd;
}

.ghost-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #7dd3fc;
    box-shadow: 0 0 10px #38bdf8;
    animation: ghost-pulse 1.4s ease-in-out infinite;
}

@keyframes ghost-pulse {
    0%, 100% { opacity: 0.45; transform: scale(0.85); }
    50% { opacity: 1; transform: scale(1.15); }
}

.ghost-sub {
    font-size: 12px;
    color: #94a3b8;
}

.ghost-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.ghost-actions button {
    padding: 7px 14px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.06);
    color: #e2e8f0;
    font-family: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
}

.ghost-actions button:hover {
    background: rgba(1, 183, 255, 0.22);
    border-color: #01b7ff;
}

.ghost-actions button.primary {
    background: linear-gradient(135deg, #0ea5e9, #38bdf8);
    border-color: transparent;
    color: #04121e;
}

.ghost-wait {
    font-size: 12px;
    font-weight: 700;
    color: #fca5a5;
}

@media (max-height: 480px), (max-width: 760px) {
    .ghost-bar {
        left: 50%;
        top: calc(104px + env(safe-area-inset-top, 0px));
        bottom: auto;
        transform: translateX(-50%);
        width: max-content;
        max-width: 72vw;
        padding: 6px 10px;
        gap: 4px;
    }
    .ghost-title {
        font-size: 12px;
    }
    .ghost-sub {
        font-size: 10px;
    }
    .ghost-actions button {
        padding: 5px 10px;
        font-size: 12px;
    }
}

.result-overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.65);
    backdrop-filter: blur(6px);
    z-index: 2000;
}

.result-panel {
    min-width: 320px;
    max-width: 92vw;
    max-height: 92vh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 30px 40px;
    border-radius: 10px;
    background: rgba(20, 20, 24, 0.95);
    border: 1px solid rgba(1, 183, 255, 0.4);
    text-align: center;
    color: #fff;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
}

.result-panel.wide {
    width: 720px;
    padding: 26px 30px;
}

.result-panel h1 {
    margin: 0 0 10px;
    font-size: 36px;
    letter-spacing: 2px;
}

.level-name {
    margin: 0 0 12px;
    color: #9ad8ef;
}

.stats-line {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 16px;
    margin: 0;
    font-size: 14px;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
}

.stats-line b {
    color: #f8fafc;
}

.upgrade-section {
    margin-top: 20px;
}

.upgrade-title {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #e2e8f0;
}

.upgrade-title small {
    font-weight: 400;
    font-size: 12px;
    color: #94a3b8;
}

.upgrade-cards {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
    margin-top: 12px;
}

.upgrade-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 16px 12px 12px;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 55%, transparent);
    background: color-mix(in srgb, var(--c, #38bdf8) 10%, rgba(255, 255, 255, 0.03));
    color: #e2e8f0;
    cursor: pointer;
    transition: transform 0.12s, box-shadow 0.2s, border-color 0.2s, background 0.2s;
}

.upgrade-card:hover {
    transform: translateY(-3px);
    border-color: var(--c, #38bdf8);
    box-shadow: 0 8px 24px color-mix(in srgb, var(--c, #38bdf8) 35%, transparent);
    background: color-mix(in srgb, var(--c, #38bdf8) 20%, rgba(255, 255, 255, 0.04));
}

.upgrade-glyph {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    font-weight: 900;
    color: #0b1220;
    background: var(--c, #38bdf8);
    box-shadow: 0 0 16px color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
}

.upgrade-glyph.small {
    width: 24px;
    height: 24px;
    font-size: 13px;
    margin-right: 6px;
    vertical-align: middle;
    box-shadow: none;
}

.upgrade-name {
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 1px;
}

.upgrade-desc {
    font-size: 12px;
    line-height: 1.5;
    color: #cbd5e1;
    min-height: 36px;
}

.upgrade-level {
    font-size: 11px;
    color: var(--c, #94a3b8);
    font-variant-numeric: tabular-nums;
}

.upgrade-level kbd {
    display: inline-block;
    padding: 0 5px;
    margin-right: 3px;
    border-radius: 4px;
    font-size: 10px;
    font-family: inherit;
    color: #fde047;
    border: 1px solid rgba(250, 204, 21, 0.4);
    background: rgba(250, 204, 21, 0.1);
}

.upgrade-picked {
    margin-top: 16px;
    font-size: 14px;
    color: #cbd5e1;
    display: flex;
    align-items: center;
    justify-content: center;
}

.owned-row {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 14px;
}

.owned-label {
    font-size: 12px;
    color: #94a3b8;
    margin-right: 2px;
}

.owned-chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    color: var(--c, #e2e8f0);
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
    background: color-mix(in srgb, var(--c, #38bdf8) 14%, transparent);
}

.owned-chip b {
    font-size: 11px;
}

.reward-line {
    margin-top: 12px;
    font-size: 13px;
    color: #94a3b8;
}

.reward-line b {
    color: #fbbf24;
    font-size: 15px;
}

.weapon-unlock-line b {
    color: #7dd3fc;
    margin-right: 8px;
}

.legacy-row {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
}

.legacy-chip {
    cursor: pointer;
    font-family: inherit;
    opacity: 0.7;
}

.legacy-chip.on {
    opacity: 1;
    background: color-mix(in srgb, var(--c, #38bdf8) 30%, transparent);
    box-shadow: 0 0 0 1px var(--c, #38bdf8);
}

.result-buttons {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 20px;
}

.result-buttons button {
    padding: 10px 20px;
    border-radius: 6px;
    border: 1px solid #555;
    background: #2a2a30;
    color: #fff;
    font-size: 16px;
    cursor: pointer;
    transition: background 0.2s, border-color 0.2s;
}

.result-buttons button:hover {
    border-color: #01b7ff;
    background: #34343c;
}

.result-buttons button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
    border-color: #555;
    background: #2a2a30;
}

.mp-wait {
    align-self: center;
    font-size: 14px;
    color: #7dd3fc;
}

.death-tip {
    margin: 12px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: #94a3b8;
}

.result-buttons button.primary {
    background: #01b7ff;
    border-color: #01b7ff;
    color: #06202b;
    font-weight: bold;
}

.result-buttons button.primary:hover {
    background: #33c6ff;
}

/* 手机横屏等矮屏紧凑排版 */
@media (max-height: 480px), (max-width: 760px) {
    .result-panel {
        padding: 12px 16px;
        min-width: 260px;
    }
    .result-panel.wide {
        padding: 10px 12px;
    }
    .result-panel h1 {
        margin-bottom: 4px;
        font-size: 22px;
    }
    .level-name {
        margin-bottom: 6px;
        font-size: 13px;
    }
    .stats-line {
        gap: 10px;
        font-size: 12px;
    }
    .upgrade-section {
        margin-top: 10px;
    }
    .upgrade-title {
        font-size: 13px;
    }
    .upgrade-cards {
        gap: 8px;
        margin-top: 8px;
    }
    .upgrade-card {
        padding: 8px 6px;
        gap: 3px;
        touch-action: manipulation;
    }
    .upgrade-card:hover {
        transform: none;
    }
    .upgrade-glyph {
        width: 30px;
        height: 30px;
        font-size: 15px;
    }
    .upgrade-name {
        font-size: 13px;
        letter-spacing: 0;
    }
    .upgrade-desc {
        font-size: 10.5px;
        line-height: 1.4;
        min-height: 0;
    }
    .upgrade-picked,
    .owned-row {
        margin-top: 8px;
    }
    .result-buttons {
        gap: 8px;
        margin-top: 10px;
    }
    .result-buttons button {
        padding: 8px 14px;
        font-size: 13px;
        touch-action: manipulation;
    }
}
</style>
