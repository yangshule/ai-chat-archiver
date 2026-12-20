import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  extensionApi: 'chrome',
  vite: () => ({
    esbuild: {
      charset: 'ascii'
    }
  }),
  manifest: {
    name: 'AI 对话管家',
    short_name: 'AI对话管家',
    description: '纯本地运行的 AI 对话大纲导航、精准部分勾选、批量导出与跨对话交接工具（支持 DeepSeek、Kimi、豆包）',
    version: '1.0.0',
    permissions: ['storage', 'sidePanel', 'tabs'],
    host_permissions: [
      'https://chat.deepseek.com/*',
      'https://*.deepseek.com/*',
      'https://kimi.moonshot.cn/*',
      'https://www.kimi.com/*',
      'https://*.moonshot.cn/*',
      'https://www.doubao.com/*',
      'https://*.doubao.com/*',
      'https://*.aliyuncs.com/*',
      'https://*.volces.com/*',
      'https://*.byteimg.com/*',
      'https://*.ibyteimg.com/*',
      'https://*.myqcloud.com/*',
      'https://*.qiniucdn.com/*',
      'https://*.bcebos.com/*'
    ],
    optional_host_permissions: ['https://*/*'],
    action: {
      default_title: '打开 AI 对话管家',
      default_icon: {
        '16': 'icons/icon-16.png',
        '48': 'icons/icon-48.png',
        '128': 'icons/icon-128.png'
      }
    },
    icons: {
      '16': 'icons/icon-16.png',
      '48': 'icons/icon-48.png',
      '128': 'icons/icon-128.png'
    },
    side_panel: {
      default_path: 'sidepanel.html'
    }
  }
});
