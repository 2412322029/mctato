<template>
    <div id="phone" v-show="even.showcontroler">
        <!-- 左半屏 = 移动安全区，右半屏 = 瞄准安全区；摇杆在安全区内跟随触控落点生成 -->
        <div id="leftControler" ref="leftZone" class="stick-zone" @pointerdown="onDown($event, 'left')">
            <div class="stick" :class="{ active: left.active }" :style="stickStyle('left')">
                <div class="stick-back"></div>
                <div class="stick-front" :style="knobStyle(left)"></div>
                <div class="stick-label">移动</div>
            </div>
        </div>
        <div id="rightControler" ref="rightZone" class="stick-zone" @pointerdown="onDown($event, 'right')">
            <div class="stick" :class="{ active: right.active }" :style="stickStyle('right')">
                <div class="stick-back"></div>
                <div class="stick-front" :style="knobStyle(right)"></div>
                <div class="stick-label">瞄准射击</div>
            </div>
        </div>
    </div>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { config, even, stickHome } from '../core/config'
import { onPressKey, playerspeedcontrol, catapultspeedcontrol, player1, ctx } from "../core/world";
import { Direction, player } from "../core/entities/myself";
import { mouse, getMouseWorld } from "../core/input";
import { gameState } from "../core/state";
import { toggleBag, showMenu } from "../core/flow";
import { useConsumableSlot } from "../core/bag";
import { currentWeapon, cycleWeapon, weaponState } from "../core/weapons";
import { saveSettings } from "../core/save";
import { Effects } from "../core/effects";
import { sfx } from "../core/utils/audio";
import { VIEW_W, VIEW_H } from "../core/camera";
import { mp, mpClientHooks } from "../core/remote";
import { castAbility } from "../core/ability";

/** 联机中升级选择 / 背包 / 菜单不暂停世界，操作保持可用 */
function canPlay(): boolean {
    return gameState.status === "playing" || (mp.playing && (gameState.status === "levelup" || gameState.status === "bag" || gameState.status === "mpmenu"))
}
/** 联机阵亡后以幽灵形态移动观战（只允许移动，不能射击 / 技能） */
function canGhost(): boolean {
    return mp.playing && gameState.status === "dead" && !player1.alive
}
/** 联机中背包为侧栏，不挡视野，可继续用鼠标瞄准射击 */
function canAim(): boolean {
    return gameState.status === "playing" || (mp.playing && gameState.status === "bag")
}

type Side = "left" | "right"
interface StickState {
    pointerId: number
    active: boolean
    baseX: number // 摇杆底盘中心（相对安全区左上角）
    baseY: number
    kx: number // 摇杆头偏移
    ky: number
}

/** 摇杆底盘半径 / 摇杆头最大行程 / 死区（px） */
const BASE_R = 54
const TRAVEL = 46
const DEAD_ZONE = 5
/** 摇杆底盘与屏幕安全边缘的留白，以及顶部避让 HUD 的距离 */
const EDGE_PAD = 10
const TOP_PAD = 56

const leftZone = ref<HTMLElement | null>(null)
const rightZone = ref<HTMLElement | null>(null)
const left = reactive<StickState>({ pointerId: -1, active: false, baseX: 0, baseY: 0, kx: 0, ky: 0 })
const right = reactive<StickState>({ pointerId: -1, active: false, baseX: 0, baseY: 0, kx: 0, ky: 0 })
const home = reactive({ lx: 0, ly: 0, rx: 0, ry: 0, ready: false })
/** 触控开始时缓存的安全区位置，移动过程中不再反复读取布局 */
const origin: Record<Side, { left: number; top: number }> = {
    left: { left: 0, top: 0 },
    right: { left: 0, top: 0 },
}

function getZone(side: Side): HTMLElement | null {
    return side === "left" ? leftZone.value : rightZone.value
}

/** 把摇杆底盘限制在安全区内部，保证整个底盘都在屏幕安全范围内 */
function clampBase(r: DOMRect, x: number, y: number) {
    const minX = BASE_R + EDGE_PAD
    const maxX = Math.max(minX, r.width - BASE_R - EDGE_PAD)
    const minY = BASE_R + EDGE_PAD + Math.min(TOP_PAD, r.height * 0.1)
    const maxY = Math.max(minY, r.height - BASE_R - EDGE_PAD)
    return {
        x: Math.round(Math.max(minX, Math.min(maxX, x))),
        y: Math.round(Math.max(minY, Math.min(maxY, y))),
    }
}

/** 按视口与设置计算左右摇杆静止时的提示位置（随安全区与 safe-area 自适应） */
function layoutHome() {
    const vw = window.innerWidth || 1
    const vh = window.innerHeight || 1
    const lz = getZone("left")
    const rz = getZone("right")
    if (lz) {
        const r = lz.getBoundingClientRect()
        origin.left = { left: r.left, top: r.top }
        const p = clampBase(r, vw * stickHome.L.left / 100 - r.left, vh - vh * stickHome.L.bottom / 100 - r.top)
        home.lx = p.x
        home.ly = p.y
    }
    if (rz) {
        const r = rz.getBoundingClientRect()
        origin.right = { left: r.left, top: r.top }
        const p = clampBase(r, vw - vw * stickHome.R.right / 100 - r.left, vh - vh * stickHome.R.bottom / 100 - r.top)
        home.rx = p.x
        home.ry = p.y
    }
    home.ready = true
}

function stickStyle(side: Side) {
    const st = side === "left" ? left : right
    const x = st.active ? st.baseX : (side === "left" ? home.lx : home.rx)
    const y = st.active ? st.baseY : (side === "left" ? home.ly : home.ry)
    return { transform: `translate3d(${x}px, ${y}px, 0)` }
}
function knobStyle(st: StickState) {
    return { transform: `translate3d(${st.kx}px, ${st.ky}px, 0)` }
}

/** 根据移动方向切换朝向贴图（纯斜向保持居中，与旧摇杆行为一致） */
function faceMoveDir(nx: number, ny: number) {
    const ax = Math.abs(nx)
    const ay = Math.abs(ny)
    if (ax > ay * 1.6) player.showimgdirection(nx > 0 ? Direction.R : Direction.L)
    else if (ay > ax * 1.6) player.showimgdirection(ny > 0 ? Direction.D : Direction.U)
    else player.showimgdirection(Direction.C)
}

function updateStick(side: Side, clientX: number, clientY: number) {
    const st = side === "left" ? left : right
    const o = origin[side]
    const dx = (clientX - o.left) - st.baseX
    const dy = (clientY - o.top) - st.baseY
    const dist = Math.hypot(dx, dy)
    const nx = dist > 0.001 ? dx / dist : 0
    const ny = dist > 0.001 ? dy / dist : 0
    const k = Math.min(dist, TRAVEL)
    st.kx = nx * k
    st.ky = ny * k
    if (side === "left") {
        // 左摇杆：移动
        if (dist < DEAD_ZONE) {
            playerspeedcontrol.set(0, 0)
            return
        }
        const forc = config.Stick_offset_affects_speed ? Math.min(1, dist / TRAVEL) : 1
        const angle = Math.atan2(-dy, dx)
        const vx = Math.floor(Math.cos(angle) * player.moveSpeed * forc)
        const vy = -Math.floor(Math.sin(angle) * player.moveSpeed * forc)
        playerspeedcontrol.set(vx, vy)
        faceMoveDir(nx, ny)
    } else {
        // 右摇杆：手动瞄准并射击（射速 / 散射 / 耗蓝由当前武器决定）
        if (dist < DEAD_ZONE) {
            catapultspeedcontrol.on = false
            catapultspeedcontrol.set(0, 0)
            return
        }
        catapultspeedcontrol.on = true
        catapultspeedcontrol.set(nx, ny)
    }
}

function endStick(side: Side) {
    const st = side === "left" ? left : right
    if (!st.active) return
    st.active = false
    st.pointerId = -1
    st.kx = 0
    st.ky = 0
    if (side === "left") {
        playerspeedcontrol.set(0, 0)
        player.showimgdirection(Direction.C)
    } else {
        catapultspeedcontrol.on = false
        catapultspeedcontrol.set(0, 0)
    }
}

/** 手指落在安全区任意位置 → 摇杆出现在落点（自动夹在安全区内） */
function onDown(e: PointerEvent, side: Side) {
    // 幽灵观战只开放左摇杆移动；右摇杆（瞄准）需要存活
    if (side === "left" ? !(canPlay() || canGhost()) : !canPlay()) return
    const st = side === "left" ? left : right
    if (st.active) return
    const zone = getZone(side)
    if (!zone) return
    const r = zone.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return
    e.preventDefault()
    origin[side] = { left: r.left, top: r.top }
    const p = clampBase(r, e.clientX - r.left, e.clientY - r.top)
    st.pointerId = e.pointerId
    st.active = true
    st.baseX = p.x
    st.baseY = p.y
    st.kx = 0
    st.ky = 0
    updateStick(side, e.clientX, e.clientY)
}

function onMove(e: PointerEvent) {
    let handled = false
    if (left.active && left.pointerId === e.pointerId) {
        updateStick("left", e.clientX, e.clientY)
        handled = true
    }
    if (right.active && right.pointerId === e.pointerId) {
        updateStick("right", e.clientX, e.clientY)
        handled = true
    }
    if (handled) e.preventDefault()
}

function onUp(e: PointerEvent) {
    if (left.active && left.pointerId === e.pointerId) endStick("left")
    if (right.active && right.pointerId === e.pointerId) endStick("right")
}

/** 松开所有移动端摇杆（切后台 / 失焦 / 暂停时防止角色一直走） */
function releaseSticks() {
    endStick("left")
    endStick("right")
}

/** 切换武器并给出反馈（HUD 同步更新，选择会写入存档） */
function switchWeapon(dir: number) {
    cycleWeapon(dir)
    player.lastShootTime = 0
    const def = currentWeapon()
    Effects.ring(player1.x, player1.y, 20, 95, def.color, 16, 5)
    Effects.text(ctx, player1.x, player1.y - 80, def.name, 900, def.color)
    mpClientHooks.fx?.("wp", { x: player1.x, y: player1.y, s: weaponState.index })
    sfx("click")
    saveSettings()
}

const showPhoneControlers = () => {
    window.addEventListener("pointermove", onMove, { passive: false })
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    const relayout = () => layoutHome()
    window.addEventListener("resize", relayout)
    window.addEventListener("orientationchange", () => setTimeout(relayout, 150))
    if (window.visualViewport) window.visualViewport.addEventListener("resize", relayout)
    watch(stickHome, () => nextTick(layoutHome), { deep: true })
    watch(() => even.showcontroler, (show) => {
        if (show) setTimeout(layoutHome, 30)
    })
}
const showPCcontrolers = () => {
    function m() {
        //人物移动
        var vx = 0
        var vy = 0
        var sp = player.moveSpeed / Math.sqrt(2)
        if (onPressKey.has("a") && onPressKey.has("w") && onPressKey.has("d")) {
            vy = -player.moveSpeed
        } else if (onPressKey.has("a") && onPressKey.has("s") && onPressKey.has("d")) {
            vy = player.moveSpeed
        } else if (onPressKey.has("a") && onPressKey.has("w")) {
            vx = -sp
            vy = -sp
        } else if (onPressKey.has("w") && onPressKey.has("d")) {
            vx = sp
            vy = -sp
        } else if (onPressKey.has("d") && onPressKey.has("s")) {
            vx = sp
            vy = sp
        } else if (onPressKey.has("s") && onPressKey.has("a")) {
            vx = -sp
            vy = sp
        } else if (onPressKey.has("s") && onPressKey.has("w")) {
            vy = 0
        } else if (onPressKey.has("a") && onPressKey.has("d")) {
            vx = 0
        } else if (onPressKey.has("w")) {
            player.imgp = player.imgup
            vy = -player.moveSpeed
        } else if (onPressKey.has("s")) {
            player.imgp = player.imgdown
            vy = player.moveSpeed
        } else if (onPressKey.has("a")) {
            player.imgp = player.imgleft
            vx = -player.moveSpeed
        } else if (onPressKey.has("d")) {
            player.imgp = player.imgright
            vx = player.moveSpeed
        } else {
            player.imgp = player.imgcenter
        }
        playerspeedcontrol.set(vx, vy)
    }
    window.addEventListener("keydown", function (e: KeyboardEvent) {
        const k = e.key.toLowerCase()
        // 阻止方向键 / 空格滚动页面
        if (k === " " || k.startsWith("arrow")) e.preventDefault()
        if (k === " ") {
            if (!e.repeat && canPlay()) player1.tryDash(0, 0)
            return
        }
        // 主动能力：R
        if (k === "r") {
            if (!e.repeat && canPlay()) castAbility()
            return
        }
        // 背包：B / Tab
        if (k === "tab" || k === "b") {
            if (k === "tab") e.preventDefault()
            if (!e.repeat && (gameState.status === "playing" || gameState.status === "bag")) toggleBag()
            return
        }
        // 快捷使用消耗品：1-7
        if (k.length === 1 && k >= "1" && k <= "7") {
            if (!e.repeat && gameState.status === "playing") useConsumableSlot(Number(k) - 1)
            return
        }
        // 切换武器：Q 上一把 / E 下一把
        if (k === "q" || k === "e") {
            if (!e.repeat && gameState.status === "playing") switchWeapon(k === "q" ? -1 : 1)
            return
        }
        if (!onPressKey.has(k)) {
            onPressKey.add(k)
            // 键盘移动 / 方向键射击时切回键盘朝向
            if ("wasd".includes(k) || k.startsWith("arrow")) mouse.active = false
        }
        m()
    })
    window.addEventListener("keyup", function (e: KeyboardEvent) {
        onPressKey.delete('alt')
        onPressKey.delete(e.key.toLowerCase())
        m()
    })
    window.addEventListener("blur", function () {
        onPressKey.clear()
        mouse.down = false
        releaseSticks()
        m()
    })

    // ---------- 鼠标：瞄准 / 左键射击 / 右键冲刺 ----------
    const canvasEl = document.getElementById("canvas") as HTMLCanvasElement
    const toCanvas = (e: MouseEvent) => {
        const r = canvasEl.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0) return
        // 画布内部分辨率可能被缩放，鼠标坐标统一映射到 2000x1125 逻辑视口
        mouse.x = (e.clientX - r.left) / r.width * VIEW_W
        mouse.y = (e.clientY - r.top) / r.height * VIEW_H
    }
    window.addEventListener("pointermove", function (e: PointerEvent) {
        if (!canAim()) return
        if (e.pointerType === "touch") return
        toCanvas(e)
        mouse.active = true
        mouse.lastMove = performance.now()
    })
    window.addEventListener("pointerdown", function (e: PointerEvent) {
        if (!canAim()) return
        if (e.pointerType === "touch") return
        const target = e.target as HTMLElement | null
        if (target && target.closest && target.closest("button")) {
            sfx("click")
            return
        }
        toCanvas(e)
        mouse.active = true
        mouse.lastMove = performance.now()
        if (e.button === 0) {
            mouse.down = true
        } else if (e.button === 2) {
            // 冲刺方向使用世界坐标（鼠标视口坐标 + 摄像机偏移）
            const mw = getMouseWorld()
            player1.tryDash(mw.x - player1.x, mw.y - player1.y)
        }
    })
    window.addEventListener("pointerup", function (e: PointerEvent) {
        if (e.button === 0 && e.pointerType !== "touch") mouse.down = false
    })
    window.addEventListener("pointercancel", function () {
        mouse.down = false
    })
    window.addEventListener("contextmenu", function (e: MouseEvent) {
        if (gameState.status === "playing") e.preventDefault()
    })
    // 鼠标滚轮切换武器（触控板连续滚动做节流，避免一次手势切好几把）
    let lastWheelAt = 0
    window.addEventListener("wheel", function (e: WheelEvent) {
        if (gameState.status !== "playing" || e.deltaY === 0) return
        const now = performance.now()
        if (now - lastWheelAt < 90) return
        lastWheelAt = now
        switchWeapon(e.deltaY > 0 ? 1 : -1)
    }, { passive: true })

    // 移动端切后台 / 锁屏：松开摇杆并自动暂停（存档）；联机中世界不会暂停
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) return
        onPressKey.clear()
        mouse.down = false
        releaseSticks()
        if (gameState.status === "playing" && !mp.playing) showMenu()
    })

    watch(() => gameState.status, (s) => {
        const hide = s === "playing" && even.userAgent_pc
        canvasEl.style.cursor = hide ? "none" : ""
        // #app 覆盖在 canvas 之上，需同时隐藏 body 光标，否则准星旁还会出现系统鼠标
        document.body.style.cursor = hide ? "none" : ""
        // 联机实时界面（升级选择 / 背包 / 菜单）不松开摇杆，保持操作连续
        if (!canPlay()) releaseSticks()
    })
}
onMounted(() => {
    showPhoneControlers()
    showPCcontrolers()
    layoutHome()
    requestAnimationFrame(layoutHome)
})
onBeforeUnmount(() => {
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onUp)
    releaseSticks()
})

</script>
<style scoped>
#phone {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: 550;
    pointer-events: none;
    touch-action: none;
}

/* 左右安全区：只占两侧 38%，中间留给快捷栏、顶部留给 HUD，并避开刘海 / 圆角 / 底部手势条（safe-area） */
.stick-zone {
    position: absolute;
    top: env(safe-area-inset-top, 0px);
    bottom: env(safe-area-inset-bottom, 0px);
    width: 38%;
    pointer-events: auto;
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
}

#leftControler {
    left: env(safe-area-inset-left, 0px);
}

#rightControler {
    right: env(safe-area-inset-right, 0px);
}

.stick {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    pointer-events: none;
    opacity: 0.5;
    transition: opacity 0.16s ease;
    will-change: transform;
}

.stick.active {
    opacity: 1;
    transition: none;
}

.stick-back {
    position: absolute;
    left: -54px;
    top: -54px;
    width: 108px;
    height: 108px;
    border-radius: 50%;
    box-sizing: border-box;
    background: radial-gradient(circle, rgba(56, 189, 248, 0.2), rgba(10, 14, 20, 0.55) 72%);
    border: 2px solid rgba(125, 211, 252, 0.55);
    box-shadow: 0 0 18px rgba(56, 189, 248, 0.18), inset 0 0 24px rgba(56, 189, 248, 0.12);
}

.stick.active .stick-back {
    border-color: rgba(186, 230, 253, 0.9);
    background: radial-gradient(circle, rgba(56, 189, 248, 0.28), rgba(10, 14, 20, 0.62) 72%);
    box-shadow: 0 0 24px rgba(56, 189, 248, 0.32), inset 0 0 26px rgba(56, 189, 248, 0.18);
}

.stick-front {
    position: absolute;
    left: -24px;
    top: -24px;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    box-sizing: border-box;
    background: rgba(125, 211, 252, 0.72);
    border: 2px solid rgba(224, 242, 254, 0.95);
    box-shadow: 0 0 14px rgba(56, 189, 248, 0.55);
}

.stick:not(.active) .stick-front {
    opacity: 0.6;
}

.stick-label {
    position: absolute;
    left: 0;
    top: 64px;
    transform: translateX(-50%);
    font-size: 11px;
    letter-spacing: 2px;
    color: rgba(186, 230, 253, 0.78);
    white-space: nowrap;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}

.stick.active .stick-label {
    opacity: 0.55;
}

#start {
    user-select: none;
    cursor: pointer;
}
</style>
