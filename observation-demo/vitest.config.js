// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
// vitest 配置：jsdom 环境；测试只放 test/ 目录；覆盖率分母 = 手写源码（src/**/*.js|jsx），
// 排除 codegen 生成的设计稿节点树数据（design/regions 下 6 个 generated 文件）。
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 与 vite.config.js 保持一致的 react/jsx-runtime 别名：全部内联 style 经
// src/remjsx 包装器做 px→rem 换算（覆盖 remjsx 源码，测试口径与生产构建一致）
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: 'react/jsx-runtime', replacement: fileURLToPath(new URL('./src/remjsx/jsx-runtime.js', import.meta.url)) },
      { find: 'react/jsx-dev-runtime', replacement: fileURLToPath(new URL('./src/remjsx/jsx-dev-runtime.js', import.meta.url)) },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{js,jsx}'],
    setupFiles: ['./test/setup.js'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}'],
      exclude: [
        'src/design/regions/{background,flow-chart,left-panel,log-panel,title,top-nav}.js',
      ],
      reporter: ['json-summary', 'text-summary'],
    },
  },
});
