import {resolve} from 'node:path';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

const intelligencePreview = process.env.BUILD_INTELLIGENCE_PREVIEW === '1';
const comparePreview = process.env.BUILD_COMPARE_PREVIEW === '1';
const lifecyclePreview = process.env.BUILD_EVENT_LIFECYCLE_PREVIEW === '1';
const realtimePreview = process.env.BUILD_REALTIME_PREVIEW === '1';
const plannersV3Preview = process.env.BUILD_PLANNERS_V3_PREVIEW === '1';
const foundryProgrammePreview = process.env.BUILD_FOUNDRY_PROGRAMME_PREVIEW === '1';
const includeProfilePreview = process.env.VERCEL_ENV === 'preview' || process.env.BUILD_PROFILE_FIXTURE === '1';

export default defineConfig({
  plugins:[react()],
  define:{'import.meta.env.VITE_ROSTER_API':JSON.stringify('true'),
    // The live app exposes only the first two planner stages (strategy and registration). The demo preview build sets its own limit.
    'import.meta.env.VITE_FD_MAX_STAGE':JSON.stringify(process.env.VITE_FD_MAX_STAGE ?? (process.env.BUILD_FROSTDRAGON_PREVIEW === '1' ? '' : '2'))},
  build:{
    outDir:'dist',
    assetsInlineLimit:file=>file.includes('/registrationAvatars/')?false:undefined,
    // Isolated profile preview: only the sample profile page, no live app.
    ...(process.env.BUILD_PROFILE_PREVIEW==='1'?{rollupOptions:{input:resolve('profile-preview.html')}}:process.env.BUILD_PAST_PREVIEW==='1'?{rollupOptions:{input:resolve('past-preview.html')}}:foundryProgrammePreview ? {
      rollupOptions:{input:resolve('foundry-preview.html')},
    } : plannersV3Preview ? {
      rollupOptions:{input:resolve('event-planners-v3-preview.html')},
    } : realtimePreview ? {
      rollupOptions:{input:resolve('realtime-preview.html')},
    } : lifecyclePreview ? {
      rollupOptions:{input:resolve('event-lifecycle-preview.html')},
    } : comparePreview ? {
      rollupOptions:{input:{comparePreview:resolve('compare-preview.html')}},
    } : intelligencePreview ? {
      rollupOptions:{input:{intelligencePreview:resolve('intelligence-preview.html')}},
    } : process.env.BUILD_FROSTDRAGON_PREVIEW === '1' ? {
      rollupOptions:{input:resolve('frostdragon-preview.html')},
    } : includeProfilePreview ? {
      rollupOptions:{input:{pastPreview:resolve('past-preview.html'),index:resolve('index.html'),registrationPreview:resolve('registration-preview.html'),statePreview:resolve('state-preview.html'),profilePreview:resolve('profile-preview.html'),eventPreview:resolve('event-preview.html')}},
    } : {}),
  },
});
