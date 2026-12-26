import { camera } from "./camera"

/**
 * 鼠标输入状态（x/y 为逻辑视口坐标 0..2000 / 0..1125）
 */
export const mouse = {
    x: 1000,
    y: 560,
    down: false,   // 左键按住 = 朝准星连续射击
    active: false, // 最近在使用鼠标（决定角色朝向与准星显示）
    lastMove: 0,
}

/** 鼠标在世界坐标中的位置 */
export function getMouseWorld() {
    return { x: mouse.x + camera.x, y: mouse.y + camera.y }
}

export function resetMouse() {
    mouse.down = false
    mouse.active = false
}
