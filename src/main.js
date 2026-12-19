import { ForestPicnicScene } from './scene.js?v=48';

const mountEl = document.getElementById('scene-mount');
if (mountEl) {
  const scene = new ForestPicnicScene(mountEl);
  const statusEl = document.getElementById('scene-status');

  const showStatus = (html) => {
    if (!statusEl) return;
    statusEl.innerHTML = html;
    statusEl.classList.remove('is-hidden');
  };
  const hideStatus = () => {
    if (statusEl) statusEl.classList.add('is-hidden');
  };

  scene
    .mount()
    .then(() => {
      hideStatus();
      const season = new URLSearchParams(window.location.search).get('season');
      if (season) scene.setSeason(season);
    })
    .catch((err) => {
      console.error('Failed to load forest scene:', err);
      showStatus(
        '<span>画面加载失败,请检查网络后重试</span>' +
        '<button type="button" class="scene-status-retry">重新加载</button>'
      );
      const btn = statusEl && statusEl.querySelector('.scene-status-retry');
      if (btn) btn.addEventListener('click', () => window.location.reload());
    });

  // Click "For Jill" -> choose where to save the 300 DPI A5 PNG (QR code is drawn only in the export).
  const exportTrigger = document.getElementById('export-trigger');
  const exportToast = document.getElementById('export-toast');
  if (exportTrigger) {
    let toastTimer = null;
    let exporting = false;
    exportTrigger.addEventListener('click', async () => {
      if (exporting) return;
      exporting = true;
      try {
        const saved = await scene.exportPrintPNG('landscape');
        if (saved && exportToast) {
          exportToast.classList.add('is-visible');
          if (toastTimer) clearTimeout(toastTimer);
          toastTimer = setTimeout(() => exportToast.classList.remove('is-visible'), 1500);
        }
      } catch (err) {
        console.error('Export failed:', err);
      } finally {
        exporting = false;
      }
    });
  }

  // Handy helpers in DevTools:
  //   forestScene.rescatter()
  //   forestScene.reset()
  //   forestScene.getHeartPosition()
  //   forestScene.setSeason('spring' | 'summer' | 'autumn' | 'winter' | 'winter-night')
  //   forestScene.exportPrintPNG('landscape') // or 'portrait' (300 DPI A5)
  window.forestScene = scene;
}
