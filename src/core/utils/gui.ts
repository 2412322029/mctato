import * as dat from "dat.gui";
import $ from 'jquery';
import { config, even } from "../config";
import { canvas } from '../world';
import { VIEW_W, VIEW_H } from "../camera";

/** 按视口等比适配画布：横竖屏 / 手机浏览器地址栏显隐 / 窗口缩放都会重新布局 */
const fitCanvas = () => {
    const vw = window.innerWidth || document.documentElement.clientWidth || 1
    const vh = window.innerHeight || document.documentElement.clientHeight || 1
    const c = <HTMLCanvasElement>canvas
    const scale = Math.min(vw / VIEW_W, vh / VIEW_H) * (config.zoomRatio || 1)
    const w = Math.max(1, Math.round(VIEW_W * scale))
    const h = Math.max(1, Math.round(VIEW_H * scale))
    c.style.transform = "none"
    c.style.width = w + "px"
    c.style.height = h + "px"
    c.style.left = Math.round((vw - w) / 2) + "px"
    c.style.top = Math.round((vh - h) / 2) + "px"
    const b = <HTMLElement>document.getElementById("backg")
    if (b) b.style.transform = "none"
}

const reloadconfig = () => {
    fitCanvas()
    if (!even.showcontroler) {
        $("#phone").hide()
    } else {
        $("#phone").show()
    }
}

if (typeof window !== "undefined") {
    reloadconfig()
    window.addEventListener("resize", reloadconfig)
    window.addEventListener("orientationchange", () => setTimeout(reloadconfig, 120))
    // 移动端浏览器地址栏收起/展开会触发 visualViewport 变化
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", reloadconfig)
    }
    window.addEventListener("load", reloadconfig)
    setTimeout(reloadconfig, 300)
}

const gui = new dat.GUI({ closed: true });
// gui.hide()
gui.add(config, "zoomRatio", 0.3, 1.5).name("缩放比").onChange(() => { reloadconfig() })
gui.add(config, "showdebug").name("调试信息")
gui.add(config, "displayPosition").name("显示坐标")
gui.add(config, "showNameAbove").name("显示名字")
gui.add(config, "showHPMPtext").name("显示血条文字")
gui.add(config, "showHitBox").name("显示碰撞箱")
gui.add(config, "showGuardingCircle").name("显示警戒圈")
gui.add(config, "showLink").name("显示路径连线")
gui.add(config, "showpath").name("显示节点图(刷新生效)")
gui.add(config, "showwanderRange").name("显示游荡区域")
gui.add(config, "Stick_offset_affects_speed").name("摇杆偏移量影响速度")
gui.add(even, "showcontroler").name("显示遥杆").onChange(() => { reloadconfig() })


var ccc = {
    full: () => {
        //@ts-ignore
        document.documentElement.webkitRequestFullScreen();
        console.log(1);
    }
}
gui.add(ccc, "full",).name("全屏")



export { gui, reloadconfig };
