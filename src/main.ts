import '@fontsource-variable/schibsted-grotesk/wght.css';
import './style.css';
const start = async (): Promise<void> => {
  // Let the first words paint before the globe is built.
  await new Promise((r) => setTimeout(r, 40));
  try {
    const { App } = await import('./ui/app.ts');
    const app = new App();
    if (import.meta.env.DEV) Object.assign(window, { app });
  } catch (e) {
    console.error(e);
    document.getElementById('app')!.innerHTML = '<p id="boot">This prototype needs WebGL. Try a current version of Chrome, Edge or Safari with hardware acceleration on.</p>';
  }
};
void start();
