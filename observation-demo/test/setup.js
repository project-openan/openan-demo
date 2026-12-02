// 测试环境垫片（只打浏览器能力边界，不打业务逻辑）：
//  1) jsdom 未实现 canvas 2d —— 本工程用 measureText 做文本量宽（geometry/textWrap/TBubble），
//     提供确定性度量替身（CJK 按 1 em、西文按 0.5 em），避免 jsdom "Not implemented" 噪音；
//  2) jsdom 未实现 ResizeObserver / Element.prototype.scrollTo / setPointerCapture；
//  3) jest-dom 断言扩展 + 每个用例后自动清理 DOM。
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});

// ---- canvas 2d 替身 ----
function fakeMeasureText(text, font) {
  const m = /(\d+(?:\.\d+)?)px/.exec(font || '');
  const fs = m ? parseFloat(m[1]) : 12;
  let w = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    w += code > 0x2e7f ? fs : fs * 0.5;
  }
  return { width: w, actualBoundingBoxAscent: fs * 0.8, actualBoundingBoxDescent: fs * 0.2 };
}
const ctx2d = {
  font: '12px sans-serif',
  measureText(text) {
    return fakeMeasureText(text, this.font);
  },
  fillText: () => {},
  fillRect: () => {},
  clearRect: () => {},
  beginPath: () => {},
  closePath: () => {},
  save: () => {},
  restore: () => {},
  scale: () => {},
  translate: () => {},
  setTransform: () => {},
};
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = function getContext(kind) {
    return kind === '2d' ? ctx2d : null;
  };
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
}

// ---- ResizeObserver 替身（TBubble 依赖；挂载即回调一次，等价「已测量」）----
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(cb) {
      this.cb = cb;
    }
    observe(el) {
      this.cb([{ target: el, contentRect: el.getBoundingClientRect() }], this);
    }
    unobserve() {}
    disconnect() {}
  };
}

// ---- 元素滚动 / 指针捕获 / 布局尺寸替身 ----
// jsdom 无布局引擎（offset*/client*/scroll* 恒 0），而本工程的气泡/时间轴按实测高度绘制，
// 提供确定性替身（与真实浏览器「元素已有内容高度」的语义一致）
if (typeof HTMLElement !== 'undefined') {
  const define = (name, get) => Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get });
  define('offsetHeight', () => 40);
  define('offsetWidth', () => 200);
  define('offsetTop', () => 0);
  define('clientHeight', () => 120);
  define('clientWidth', () => 300);
  define('scrollHeight', () => 200);
  define('scrollWidth', () => 300);
}
if (typeof Element !== 'undefined') {
  Element.prototype.scrollTo = function scrollTo() {};
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  Element.prototype.setPointerCapture = function setPointerCapture() {};
  Element.prototype.releasePointerCapture = function releasePointerCapture() {};
  Element.prototype.hasPointerCapture = function hasPointerCapture() {
    return false;
  };
}
if (typeof window !== 'undefined') {
  window.scrollTo = () => {};
}
