<script setup lang="ts">
import { withBase } from "vitepress"

// A row of minions hopping one after another: one blueprint, many repos.
const minions = Array.from({ length: 7 }, (_, i) => i)
</script>

<template>
  <section class="parade" aria-label="Minions at work">
    <div class="track">
      <div
        v-for="i in minions"
        :key="i"
        class="minion"
        :style="{ animationDelay: `${i * 0.18}s` }"
      >
        <img :src="withBase('/icon.svg')" alt="" />
        <span class="repo">repo {{ i + 1 }}</span>
        <span class="check" :style="{ animationDelay: `${1.2 + i * 0.18}s` }">✓</span>
      </div>
    </div>
    <p class="caption">One blueprint, every repo. Checked before anything lands.</p>
  </section>
</template>

<style scoped>
.parade {
  max-width: 1152px;
  margin: 56px auto 32px;
  padding: 0 24px;
  text-align: center;
}

.track {
  display: flex;
  justify-content: center;
  gap: clamp(8px, 2.5vw, 28px);
  flex-wrap: wrap;
}

.minion {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: hop 2.4s ease-in-out infinite;
}

.minion img {
  width: clamp(36px, 6vw, 64px);
  height: auto;
  filter: drop-shadow(0 6px 6px rgba(8, 26, 64, 0.18));
}

:global(.dark) .minion img {
  filter: drop-shadow(0 0 1.5px rgba(255, 255, 255, 0.85))
    drop-shadow(0 0 8px rgba(255, 188, 0, 0.25));
}

.repo {
  margin-top: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--vp-c-text-2);
}

.check {
  position: absolute;
  top: -6px;
  right: -8px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--fleets-yellow);
  color: var(--fleets-navy);
  font-size: 12px;
  font-weight: 800;
  line-height: 20px;
  opacity: 0;
  transform: scale(0.4);
  animation: pop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}

.caption {
  margin-top: 16px;
  font-size: 15px;
  color: var(--vp-c-text-2);
}

@keyframes hop {
  0%, 60%, 100% { transform: translateY(0); }
  20% { transform: translateY(-14px) rotate(-4deg); }
  35% { transform: translateY(0) rotate(2deg); }
}

@keyframes pop {
  to { opacity: 1; transform: scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .minion { animation: none; }
  .check { animation: none; opacity: 1; transform: none; }
}
</style>
