<template>
    <div v-if="gameState.status === 'levelup'" class="levelup-overlay" :class="{ live: mp.playing }">
        <div class="levelup-panel">
            <div class="levelup-head">
                <span class="levelup-badge">Lv.{{ runState.level }}</span>
                <h1>升级！选择一项强化</h1>
            </div>
            <p class="levelup-sub" :class="{ warn: mp.playing }">
                {{ mp.playing ? '联机中时间不会暂停，选择时仍会被攻击！（数字键 1 / 2 / 3 快速选择）' : '效果将持续到本局结束（数字键 1 / 2 / 3 快速选择）' }}
            </p>
            <div v-if="choiceDefs.length" class="upgrade-cards">
                <button v-for="(u, i) in choiceDefs" :key="u.id" class="upgrade-card"
                    :style="{ '--c': u.color }" @click="pick(u.id)">
                    <span class="upgrade-glyph">{{ u.glyph }}</span>
                    <span class="upgrade-name">{{ u.name }}</span>
                    <span class="upgrade-desc">{{ u.desc }}</span>
                    <span class="upgrade-level"><kbd>{{ i + 1 }}</kbd> Lv.{{ getUpgradeLevel(u.id) + 1 }} / {{ u.maxLevel }}</span>
                </button>
            </div>
            <div v-else class="levelup-empty">
                <p>所有强化都已满级，恢复少量生命后继续战斗。</p>
                <button class="continue-btn" @click="resume">继续</button>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import { gameState, runState } from "../core/state";
import { runUpgrades, getUpgrade, getUpgradeLevel, pickUpgrade, rollUpgradeChoices } from "../core/upgrades";
import { startLoop } from "../core/game";
import { player1 } from "../core/world";
import { saveRun } from "../core/save";
import { mp } from "../core/remote";

const choiceDefs = computed(() =>
    runUpgrades.choices.map(id => getUpgrade(id)).filter((u): u is NonNullable<typeof u> => !!u)
)

function resume() {
    gameState.status = "playing"
    if (!mp.playing) {
        player1.shieldTimer = Math.max(player1.shieldTimer, 90)
    }
    saveRun()
    startLoop()
}

function pick(id: string) {
    if (runUpgrades.picked) return
    pickUpgrade(id)
    if (runState.pendingLevels > 0) {
        rollUpgradeChoices()
    } else {
        resume()
    }
}

function onKey(e: KeyboardEvent) {
    if (gameState.status !== "levelup" || e.repeat) return
    const idx = ["1", "2", "3"].indexOf(e.key)
    if (idx >= 0 && choiceDefs.value[idx]) {
        e.preventDefault()
        pick(choiceDefs.value[idx].id)
    }
}
onMounted(() => window.addEventListener("keydown", onKey))
onBeforeUnmount(() => window.removeEventListener("keydown", onKey))
</script>

<style scoped>
.levelup-overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(5px);
    z-index: 2500;
}

.levelup-panel {
    width: 720px;
    max-width: 92vw;
    max-height: 92vh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 26px 30px 30px;
    border-radius: 12px;
    background: rgba(20, 20, 24, 0.96);
    border: 1px solid rgba(250, 204, 21, 0.5);
    box-shadow: 0 10px 50px rgba(0, 0, 0, 0.55), 0 0 40px rgba(250, 204, 21, 0.12);
    text-align: center;
    color: #fff;
    animation: levelup-in 0.2s ease-out;
}

@keyframes levelup-in {
    0% { transform: scale(0.92); opacity: 0.4; }
    100% { transform: scale(1); opacity: 1; }
}

.levelup-head {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
}

.levelup-head h1 {
    margin: 0;
    font-size: 30px;
    letter-spacing: 2px;
    background: linear-gradient(180deg, #ffffff, #fde047);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
}

.levelup-badge {
    padding: 4px 12px;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 900;
    color: #422006;
    background: linear-gradient(135deg, #fde047, #f59e0b);
    box-shadow: 0 0 16px rgba(250, 204, 21, 0.5);
}

.levelup-sub {
    margin: 6px 0 14px;
    font-size: 12px;
    color: #94a3b8;
}

.levelup-sub.warn {
    color: #fca5a5;
    font-weight: 700;
}

.levelup-level kbd {
    display: inline-block;
    padding: 0 5px;
    border-radius: 4px;
    font-size: 10px;
    font-family: inherit;
    color: #fde047;
    border: 1px solid rgba(250, 204, 21, 0.4);
    background: rgba(250, 204, 21, 0.1);
}

/* 联机实时模式：不遮挡全屏、不拦截摇杆，选强化时战斗继续 */
.levelup-overlay.live {
    align-items: flex-start;
    justify-content: center;
    padding-top: max(6px, env(safe-area-inset-top, 0px));
    background: transparent;
    backdrop-filter: none;
    pointer-events: none;
}

.levelup-overlay.live .levelup-panel {
    pointer-events: auto;
    width: auto;
    max-width: 94vw;
    max-height: 58vh;
    padding: 8px 14px 10px;
    background: rgba(16, 18, 24, 0.84);
    border-color: rgba(250, 204, 21, 0.45);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.45);
}

.levelup-overlay.live .levelup-head h1 {
    font-size: 20px;
}

.levelup-overlay.live .levelup-sub {
    margin: 2px 0 8px;
}

.levelup-overlay.live .upgrade-card {
    padding: 8px 10px 8px;
    gap: 3px;
}

.levelup-overlay.live .upgrade-glyph {
    width: 30px;
    height: 30px;
    font-size: 15px;
}

.levelup-overlay.live .upgrade-name {
    font-size: 14px;
}

.levelup-overlay.live .upgrade-desc {
    font-size: 11px;
    min-height: 0;
}

.upgrade-cards {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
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
    font-family: inherit;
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

.levelup-empty {
    padding: 18px 0 4px;
    color: #cbd5e1;
    font-size: 14px;
}

.continue-btn {
    margin-top: 10px;
    padding: 10px 28px;
    border-radius: 8px;
    border: 1px solid #01b7ff;
    background: linear-gradient(135deg, #38bdf8, #01b7ff);
    color: #06202b;
    font-size: 16px;
    font-weight: 700;
    cursor: pointer;
    font-family: inherit;
}

/* 手机横屏等矮屏紧凑排版 */
@media (max-height: 480px), (max-width: 760px) {
    .levelup-panel {
        padding: 10px 14px 12px;
    }
    .levelup-head h1 {
        font-size: 19px;
        letter-spacing: 1px;
    }
    .levelup-badge {
        padding: 2px 9px;
        font-size: 12px;
    }
    .levelup-sub {
        margin: 2px 0 8px;
        font-size: 11px;
    }
    .upgrade-cards {
        gap: 8px;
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
    .upgrade-level {
        font-size: 10px;
    }
}
</style>
