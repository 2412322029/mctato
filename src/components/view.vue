<template>
    <div id="shupin">
        <div class="rotate-icon">⟳</div>
        <div class="rotate-title">请横屏显示</div>
        <div class="rotate-sub">旋转设备后即可开始游戏</div>
    </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeMount } from "vue"
import { imgload } from '../core/utils/imgloader'
import '../core/utils/gui'
import { reloadconfig } from "../core/utils/gui"

onBeforeMount(() => {
    imgload.init().catch((e) => console.error(e))
})

onMounted(() => {
    reloadconfig()
    // 页面变为可见 / 图片加载完成后重新适配一次（移动端浏览器地址栏显隐会改变视口高度）
    window.addEventListener("orientationchange", () => setTimeout(reloadconfig, 150))
})

</script>

<style scoped>
#shupin {
    z-index: 10000;
    background-color: #05070b;
    color: #e2e8f0;
    position: fixed;
    inset: 0;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-family: inherit;
}

.rotate-icon {
    font-size: 54px;
    line-height: 1;
    color: #38bdf8;
    animation: rotate-hint 1.8s ease-in-out infinite;
}

.rotate-title {
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 4px;
}

.rotate-sub {
    font-size: 13px;
    color: #94a3b8;
    letter-spacing: 1px;
}

@keyframes rotate-hint {
    0%, 20% { transform: rotate(0deg); }
    60%, 100% { transform: rotate(90deg); }
}

@media screen and (orientation: portrait) {

    /*竖屏 css*/
    #shupin {
        display: flex;
    }
}

@media screen and (orientation: landscape) {

    /*横屏 css*/
    #shupin {
        display: none;
    }
}
</style>
