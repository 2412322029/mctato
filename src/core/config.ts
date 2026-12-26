import { reactive } from "vue"

const config = {
    zoomRatio: 1,//默认缩放比
    displayPosition: false, //显示坐标
    showHPMPtext: true,//显示血条文字
    showdebug: false,
    showHitBox: false,//显示碰撞箱
    showGuardingCircle: false,//显示警戒圈
    showNameAbove: false, //显示名字
    showLink: false, //显示路径连线
    showpath: false, //显示路径图
    showwanderRange: false, //显示游荡区域
    Stick_offset_affects_speed: true, //摇杆偏移量影响速度

}

/** 世界（场地）尺寸：逻辑视口 2000x1125，世界为 1.8 倍，由摄像机跟随玩家 */
const WORLD = { W: 3600, H: 2025 }

/** 移动端检测：UA + 粗指针触控（兼容 iPadOS 伪装桌面 UA / 横屏手机） */
function detectMobile(): boolean {
    if (typeof navigator === "undefined") return false
    const ua = navigator.userAgent || ""
    if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua)) return true
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        if (window.matchMedia("(pointer: coarse)").matches && (navigator.maxTouchPoints ?? 0) > 0) return true
    }
    return false
}

const isMobile = detectMobile()

/** 响应式设备标记：切换设备 / 调试面板时可即时更新界面 */
const even = reactive({
    showcontroler: isMobile, //显示虚拟摇杆
    userAgent_pc: !isMobile,
})

/** 画布渲染分辨率倍率：移动端降低到 75%，减少约 44% 填充像素 */
const RENDER_SCALE = isMobile ? 0.75 : 1

/** 虚拟手柄静止时的位置（占视口百分比，距左/右/下边缘）；触控时摇杆会在安全区内跟随落点生成 */
const stickHome = reactive({
    L: { bottom: 22, left: 14 },
    R: { bottom: 28, right: 15 },
})

const setting = {
    debug: true, //dat.gui控件
    volumes: 0.5, //音量
    showHPMPtext: true,//显示血条文字
    Stick_offset_affects_speed: true, //摇杆偏移量影响速度
    fps: 60,
    autoFire: true, //自动瞄准射击（吸血鬼幸存者风格）
    weapon: "orb", //当前武器 id（见 core/weapons.ts）
}

export { config, even, setting, WORLD, RENDER_SCALE, stickHome }
