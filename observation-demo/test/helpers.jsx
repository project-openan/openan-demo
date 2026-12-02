// 测试共用工具：pub 上下文构造、StoryContext 注入渲染、RAF 手控、视口设置
import React from 'react';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { StoryContext } from '../src/storyline/StorylineContext';
import { CASES, foldWorld } from '../src/storyline/cases';

export const LOG_H_DEFAULT = 198;

// 覆盖层/面板组件的 api 桩（断言回调参数用）
export function makeApi(over = {}) {
  return {
    play: vi.fn(), stepOnce: vi.fn(), stop: vi.fn(), setSpeed: vi.fn(), selectCase: vi.fn(),
    seek: vi.fn(), replayStep: vi.fn(), zoomIn: vi.fn(), zoomOut: vi.fn(), zoomFit: vi.fn(),
    setPan: vi.fn(), activateLog: vi.fn(), toggleLog: vi.fn(), setLogH: vi.fn(),
    toggleOrders: vi.fn(), setSearch: vi.fn(), setStatus: vi.fn(), setOrderDetail: vi.fn(),
    ...over,
  };
}

// 由真实剧本折叠出的 pub（默认案二完成态）
export function makePub(over = {}) {
  const caseId = over.caseId || 'c2';
  const t = over.t != null ? over.t : CASES[caseId].total;
  const world = 'world' in over ? over.world : foldWorld(CASES[caseId], t);
  return {
    mode: 'ended',
    caseId,
    t,
    speed: 1,
    zoom: 1,
    logLive: true,
    logHidden: false,
    logH: LOG_H_DEFAULT,
    pan: { x: 0, y: 0 },
    ordersHidden: false,
    vscale: { x: 1, y: 1 },
    world,
    api: makeApi(),
    interactions: {},
    search: '',
    status: '全部状态',
    orderDetail: null,
    patches: new Map(),
    uiPatches: new Map(),
    ...over,
  };
}

export function renderWithStory(pub, ui) {
  return render(<StoryContext.Provider value={pub}>{ui}</StoryContext.Provider>);
}

// 请求动画帧手控：返回 step() 逐帧推进；leaky=true 时 cancel 不生效（验证防御分支）
export function installRaf({ leaky = false } = {}) {
  let cbs = new Map();
  let nextId = 1;
  let now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb) => {
    const id = nextId++;
    cbs.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id) => {
    if (!leaky) cbs.delete(id);
  });
  return {
    get pending() {
      return cbs.size;
    },
    step(ms = 16) {
      now += ms;
      const cur = [...cbs.entries()];
      cbs.clear();
      for (const [, cb] of cur) cb(now);
    },
    stepMany(n, ms = 16) {
      for (let i = 0; i < n; i++) this.step(ms);
    },
  };
}

// 视口尺寸（ScreenCanvas/StorylineProvider 读 window.innerWidth/innerHeight）
export function setViewport(w, h) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}

// 查询串（Provider 挂载时读 window.location.search）
export function setQuery(search) {
  window.history.replaceState({}, '', '/' + (search || ''));
}
