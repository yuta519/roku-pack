const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sharedDomainRoot = path.resolve(projectRoot, '../packages/domain');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [...(config.watchFolders || []), sharedDomainRoot];
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  '@roku-pack/domain': path.resolve(sharedDomainRoot, 'src'),
};

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@roku-pack/domain') {
    return {
      type: 'sourceFile',
      filePath: path.resolve(sharedDomainRoot, 'src/index.ts'),
    };
  }
  if (moduleName.startsWith('@roku-pack/domain/')) {
    const subpath = moduleName.slice('@roku-pack/domain/'.length);
    const target = subpath.endsWith('.ts') ? subpath : `${subpath}.ts`;
    return {
      type: 'sourceFile',
      filePath: path.resolve(sharedDomainRoot, 'src', target),
    };
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
