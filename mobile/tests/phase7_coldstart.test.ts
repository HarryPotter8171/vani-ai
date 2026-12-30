import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { darkColors } from '../src/theme/colors.ts';

const mobileRoot = path.resolve(import.meta.dirname, '..');

describe('Android cold-start & splash configuration', () => {
  it('aligns app.json splash, adaptive icon, and window background with dark canvas', () => {
    const appJson = JSON.parse(
      fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8')
    );
    const expo = appJson.expo;
    assert.equal(expo.version, '1.1.6');
    assert.equal(expo.backgroundColor, darkColors.background);
    assert.equal(expo.android.backgroundColor, darkColors.background);
    assert.equal(expo.android.adaptiveIcon.backgroundColor, darkColors.background);

    const splashEntry = expo.plugins.find(
      (p: unknown) => Array.isArray(p) && p[0] === 'expo-splash-screen'
    );
    assert.ok(splashEntry, 'expo-splash-screen plugin must be configured');
    const splashCfg = splashEntry[1];
    assert.equal(splashCfg.backgroundColor, darkColors.background);
    assert.equal(splashCfg.image, './assets/splash-icon.png');
    assert.equal(splashCfg.dark.backgroundColor, darkColors.background);
    assert.equal(splashCfg.dark.image, './assets/splash-icon.png');
    assert.ok(
      fs.existsSync(path.join(mobileRoot, splashCfg.image)),
      'splash-icon.png must exist on disk'
    );
  });

  it('keeps AuthContext hydration non-blocking with background /health warm-up', () => {
    const authSource = fs.readFileSync(
      path.join(mobileRoot, 'src/context/AuthContext.tsx'),
      'utf8'
    );
    const unblocksAt = authSource.indexOf('setIsHydrating(false)');
    const fetchMeAt = authSource.indexOf('await fetchMe(');
    const healthAt = authSource.indexOf('/health');
    assert.ok(unblocksAt > 0, 'setIsHydrating(false) must exist');
    assert.ok(fetchMeAt > unblocksAt, 'fetchMe must run AFTER setIsHydrating(false)');
    assert.ok(healthAt > unblocksAt, 'non-blocking /health warm-up must run after unblocking');
  });

  it('gates SplashScreen.hideAsync on auth hydration, theme readiness, and root layout', () => {
    const layoutSource = fs.readFileSync(
      path.join(mobileRoot, 'src/app/_layout.tsx'),
      'utf8'
    );
    assert.match(layoutSource, /SplashScreen\.preventAutoHideAsync\(\)/);
    assert.match(layoutSource, /!isHydrating\s*&&\s*isThemeReady/);
    assert.match(layoutSource, /onLayout=\{handleRootLayout\}/);
    assert.match(layoutSource, /SplashScreen\.hideAsync\(\)/);
  });
});
