const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');
const config = getDefaultConfig(projectRoot);

// Public and store builds set EXPO_PUBLIC_FOUNDER_TOOLS=0 so founder history never enters the bundle.
if (process.env.EXPO_PUBLIC_FOUNDER_TOOLS !== '1') {
  const stub = path.resolve(workspaceRoot, 'packages/seed/src/store-stub.ts');
  const founderOff = path.resolve(projectRoot, 'src/founder-off.tsx');
  const sampleOn = path.resolve(projectRoot, 'src/bag-scan/sample-data.ts');
  const sampleOff = path.resolve(projectRoot, 'src/bag-scan/sample-data-off.ts');
  const seasonOn = path.resolve(projectRoot, 'src/analysis/sample-season.ts');
  const seasonOff = path.resolve(projectRoot, 'src/analysis/sample-season-off.ts');
  const blockedFounderScreens = new Set([
    path.resolve(projectRoot, 'app/swing.tsx'),
    path.resolve(projectRoot, 'app/bag/distances.tsx'),
    path.resolve(projectRoot, 'app/founder/index.tsx'),
    path.resolve(projectRoot, 'app/founder/[demo].tsx'),
  ]);
  const productionSwaps = new Map([
    [path.resolve(projectRoot, 'src/aerial/credits.ts'), path.resolve(projectRoot, 'src/aerial/credits-off.ts')],
    [path.resolve(projectRoot, 'src/aerial/registry.ts'), path.resolve(projectRoot, 'src/aerial/registry-off.ts')],
    [path.resolve(projectRoot, 'src/terrain/entry.tsx'), path.resolve(projectRoot, 'src/terrain/entry-off.tsx')],
    [path.resolve(projectRoot, 'src/terrain/registry.ts'), path.resolve(projectRoot, 'src/terrain/registry.shipped.ts')],
    [path.resolve(projectRoot, 'src/courses/generated/registry.ts'), path.resolve(projectRoot, 'src/courses/public-registry.ts')],
    [path.resolve(projectRoot, 'src/courses/generated/images.ts'), path.resolve(projectRoot, 'src/courses/public-images.ts')],
    [path.resolve(projectRoot, 'src/courses/generated/scorecards.ts'), path.resolve(projectRoot, 'src/courses/generated/scorecards.shipped.ts')],
    [path.resolve(projectRoot, 'src/imagery/fixture-views.tsx'), path.resolve(projectRoot, 'src/imagery/fixture-views-off.tsx')],
  ]);
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (moduleName === '@coopr/seed') {
      return { filePath: stub, type: 'sourceFile' };
    }
    const resolved = context.resolveRequest(context, moduleName, platform);
    if (resolved && resolved.type === 'sourceFile' && resolved.filePath === sampleOn) {
      return { filePath: sampleOff, type: 'sourceFile' };
    }
    if (resolved && resolved.type === 'sourceFile' && resolved.filePath === seasonOn) {
      return { filePath: seasonOff, type: 'sourceFile' };
    }
    if (resolved && resolved.type === 'sourceFile' && blockedFounderScreens.has(resolved.filePath)) {
      return { filePath: founderOff, type: 'sourceFile' };
    }
    if (resolved && resolved.type === 'sourceFile' && productionSwaps.has(resolved.filePath)) {
      return { filePath: productionSwaps.get(resolved.filePath), type: 'sourceFile' };
    }
    return resolved;
  };
}

module.exports = config;
