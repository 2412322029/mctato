<script setup lang="ts">
import views from './components/view.vue'
import controler from './components/controler.vue';
import ui from './components/ui.vue';
import result from './components/result.vue';
import hud from './components/hud.vue';
import levelup from './components/LevelUp.vue';
import backpack from './components/Backpack.vue';
import levelintro from './components/LevelIntro.vue';
</script>

<template>
  <views/>
  <controler/>
  <hud/>
  <ui/>
  <backpack/>
  <levelup/>
  <levelintro/>
  <result/>
</template>

<style scoped>

</style>
