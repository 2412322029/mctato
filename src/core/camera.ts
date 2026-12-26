import { WORLD } from "./config"

/** 逻辑视口尺寸（画布 2000x1125） */
export const VIEW_W = 2000
export const VIEW_H = 1125

/** 摄像机左上角在世界中的坐标 */
export const camera = { x: 0, y: 0 }

/** 镜头震动偏移（屏幕像素），由 shakeCamera 触发、每渲染帧衰减 */
export const shake = { x: 0, y: 0 }
let shakeT = 0
let shakeDur = 1
let shakePower = 0

/** 触发镜头震动：power 为初始偏移像素，frames 为持续帧数（60 帧 = 1 秒）。取当前更强的一次 */
export function shakeCamera(power: number, frames = 12) {
    if (power <= 0 || frames <= 0) return
    const cur = shakeT > 0 ? shakePower * (shakeT / shakeDur) : 0
    if (power < cur) return
    shakePower = power
    shakeDur = frames
    shakeT = frames
}

/** 每渲染帧更新震动偏移 */
export function updateShake() {
    if (shakeT <= 0) {
        shake.x = 0
        shake.y = 0
        return
    }
    shakeT--
    const k = shakePower * (shakeT / shakeDur)
    const a = Math.random() * Math.PI * 2
    let sx = Math.round(Math.cos(a) * k * 10) / 10
    let sy = Math.round(Math.sin(a) * k * 10) / 10
    // 镜头贴边时不把画面震出世界边界，避免露出黑边
    sx = Math.max(0, Math.min(WORLD.W - VIEW_W, camera.x + sx)) - camera.x
    sy = Math.max(0, Math.min(WORLD.H - VIEW_H, camera.y + sy)) - camera.y
    shake.x = sx
    shake.y = sy
    if (shakeT <= 0) {
        shake.x = 0
        shake.y = 0
    }
}

export function resetShake() {
    shakeT = 0
    shakeDur = 1
    shakePower = 0
    shake.x = 0
    shake.y = 0
}

export function clampCamera() {
    camera.x = Math.max(0, Math.min(WORLD.W - VIEW_W, camera.x))
    camera.y = Math.max(0, Math.min(WORLD.H - VIEW_H, camera.y))
}

/** 立即把镜头对准世界坐标 (cx, cy) */
export function snapCamera(cx: number, cy: number) {
    camera.x = cx - VIEW_W / 2
    camera.y = cy - VIEW_H / 2
    clampCamera()
}

/** 平滑跟随世界坐标 (cx, cy) */
export function updateCamera(cx: number, cy: number, k = 0.14) {
    camera.x += (cx - VIEW_W / 2 - camera.x) * k
    camera.y += (cy - VIEW_H / 2 - camera.y) * k
    clampCamera()
}
