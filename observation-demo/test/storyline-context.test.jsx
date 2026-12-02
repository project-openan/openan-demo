// StorylineContext.jsx —— 播放头状态机（play/pause/单步/倍速/停止/seek/案例切换）
// + 缩放、日志面板三态、搜索筛选、工单详情等纯 UI 状态
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import {
  StorylineProvider, StoryContext, useStory, ZOOM_STEPS, LOG_H_DEFAULT, LOG_H_MAX,
} from '../src/storyline/StorylineContext';
import { CASES } from '../src/storyline/cases';
import { ORDERS, ORDER_SLOT, CHEVRONS } from '../src/storyline/roles';
import { taskTWindowOf } from '../src/storyline/panel-timing';
import { installRaf, setQuery, setViewport } from './helpers';

function Probe() {
  const pub = useStory();
  if (!pub) return <div>no-provider</div>;
  return (
    <div>
      <span data-testid="mode">{pub.mode}</span>
      <span data-testid="case">{pub.caseId}</span>
      <span data-testid="t">{pub.t}</span>
      <span data-testid="speed">{pub.speed}</span>
      <span data-testid="zoom">{pub.zoom}</span>
      <span data-testid="pan">{pub.pan.x + ',' + pub.pan.y}</span>
      <span data-testid="log">{String(pub.logHidden) + '|' + pub.logH}</span>
      <span data-testid="orders">{String(pub.ordersHidden)}</span>
      <span data-testid="search">{pub.search}</span>
      <span data-testid="status">{pub.status}</span>
      <span data-testid="detail">{String(pub.orderDetail)}</span>
      <span data-testid="world">{pub.world ? 'live' : 'snapshot'}</span>
      <span data-testid="logs">{pub.world ? pub.world.logs.length : -1}</span>
      <span data-testid="vscale">{pub.vscale.x.toFixed(3) + 'x' + pub.vscale.y.toFixed(3)}</span>
      <span data-testid="orderInfo">{pub.world ? String(pub.world.orderInfo) : 'n/a'}</span>
    </div>
  );
}

const mount = () => render(<StorylineProvider><Probe /></StorylineProvider>);
const read = (id) => screen.getByTestId(id).textContent;
let raf;

beforeEach(() => {
  setViewport(1920, 1080);
  setQuery('');
  raf = installRaf();
});

afterEach(() => {
  vi.unstubAllGlobals();
  setQuery('');
  setViewport(1024, 768);
});

describe('默认挂载与查询参数', () => {
  it('无参数：默认选中第二张工单卡（案二）完成态', () => {
    mount();
    expect(read('mode')).toBe('ended');
    expect(read('case')).toBe('c2');
    expect(read('t')).toBe(String(CASES.c2.total));
    expect(read('speed')).toBe('1');
    expect(read('zoom')).toBe('1');
    expect(read('world')).toBe('live');
    expect(read('logs')).toBe('15');
  });

  it('?case=1 显式指定案例一（其余取值仍为案二）', () => {
    setQuery('?case=1');
    const first = mount();
    expect(read('case')).toBe('c1');
    expect(read('t')).toBe('820');
    first.unmount();
    setQuery('?case=2');
    mount();
    expect(read('case')).toBe('c2');
  });

  it('?story=seek&t=100 进入暂停态并定位时刻', () => {
    setQuery('?story=seek&t=100');
    mount();
    expect(read('mode')).toBe('paused');
    expect(read('t')).toBe('100');
  });

  it('?t 非法或负数回落到 0', () => {
    setQuery('?story=seek&t=abc');
    const first = mount();
    expect(read('t')).toBe('0');
    first.unmount();
    setQuery('?story=seek&t=-5');
    mount();
    expect(read('t')).toBe('0');
  });

  it('?speed 覆盖初始倍速', () => {
    setQuery('?speed=4');
    mount();
    expect(read('speed')).toBe('4');
  });

  it('?story=auto 挂载即自动回放', () => {
    setQuery('?story=auto');
    mount();
    expect(read('mode')).toBe('playing');
    expect(read('t')).toBe('0');
    expect(raf.pending).toBeGreaterThan(0);
  });

  it('视口尺寸换算为 vscale（rem 缩放的单一来源）', () => {
    setViewport(960, 540);
    mount();
    expect(read('vscale')).toBe('0.500x0.500');
  });

  it('挂载后 window.__story 暴露播放 API', () => {
    mount();
    expect(typeof window.__story).toBe('object');
    expect(typeof window.__story.play).toBe('function');
    expect(typeof window.__story.replayStep).toBe('function');
  });
});

describe('播放/暂停/停止/单步', () => {
  it('play：完成态从头播放；再次 play 暂停', () => {
    mount();
    act(() => window.__story.play());
    expect(read('mode')).toBe('playing');
    expect(read('t')).toBe('0');
    act(() => window.__story.play());
    expect(read('mode')).toBe('paused');
  });

  it('play：暂停态从当前时刻继续', () => {
    setQuery('?story=seek&t=200');
    mount();
    act(() => window.__story.play());
    expect(read('mode')).toBe('playing');
    expect(read('t')).toBe('200');
  });

  it('播放循环按帧推进业务时间，到达总时长后自动结束', () => {
    mount();
    act(() => window.__story.setSpeed(16));
    act(() => window.__story.play());
    act(() => raf.stepMany(400, 100));
    expect(read('mode')).toBe('ended');
    expect(Number(read('t'))).toBe(CASES.c2.total);
  });

  it('播放循环只在世界态签名变化时发布（同一窗口内 t 不逐帧刷新）', () => {
    mount();
    act(() => window.__story.setSpeed(1));
    act(() => window.__story.play());
    act(() => raf.stepMany(2, 16));
    expect(read('t')).toBe('0');
    // 推进到首个事件边界之后（24 业务秒 ≈ 60 帧 @1x/0.25）
    act(() => raf.stepMany(120, 100));
    expect(Number(read('t'))).toBeGreaterThanOrEqual(24);
    expect(read('mode')).toBe('playing');
  });

  it('播放中暂停后残留帧回调不再推进（防御分支）', () => {
    const leaky = installRaf({ leaky: true });
    mount();
    act(() => window.__story.play());
    act(() => window.__story.play()); // 暂停：stopLoop 取消（此处 cancel 故意失效）
    const tBefore = read('t');
    act(() => leaky.stepMany(3, 16));
    expect(read('t')).toBe(tBefore);
    expect(leaky.pending).toBe(0);
  });

  it('stepOnce：完成态从首个节拍重新开始', () => {
    mount();
    act(() => window.__story.stepOnce());
    expect(read('mode')).toBe('paused');
    expect(read('t')).toBe(String(CASES.c2.beats[0]));
  });

  it('stepOnce：暂停态推进到下一个节拍', () => {
    setQuery('?story=seek&t=0');
    mount();
    act(() => window.__story.stepOnce());
    const beats = CASES.c2.beats;
    const expectNext = beats.find((b) => b > 0.001);
    expect(read('t')).toBe(String(expectNext));
  });

  it('stepOnce：无后续节拍时落到总时长', () => {
    setQuery('?story=seek&t=' + (CASES.c2.total - 4));
    mount();
    act(() => window.__story.stepOnce());
    expect(read('t')).toBe(String(CASES.c2.total));
    expect(read('mode')).toBe('paused');
  });

  it('stop：直接呈现完成态并点亮日志', () => {
    setQuery('?story=seek&t=100');
    mount();
    act(() => window.__story.stop());
    expect(read('mode')).toBe('ended');
    expect(read('t')).toBe(String(CASES.c2.total));
    expect(Number(read('logs'))).toBe(15);
  });

  it('selectCase：切换案例并呈现该案完成态', () => {
    mount();
    act(() => window.__story.selectCase('c1'));
    expect(read('case')).toBe('c1');
    expect(read('mode')).toBe('ended');
    expect(read('t')).toBe('820');
    expect(Number(read('logs'))).toBe(10);
  });

  it('seek：钳制到 [0, total]', () => {
    mount();
    act(() => window.__story.seek(500));
    expect(read('t')).toBe('500');
    expect(read('mode')).toBe('paused');
    act(() => window.__story.seek(-100));
    expect(read('t')).toBe('0');
    act(() => window.__story.seek(99999));
    expect(read('t')).toBe(String(CASES.c2.total));
  });

  it('setSpeed：更新倍速标签状态', () => {
    mount();
    act(() => window.__story.setSpeed(0.5));
    expect(read('speed')).toBe('0.5');
    act(() => window.__story.setSpeed(16));
    expect(read('speed')).toBe('16');
  });

  it('工单信息补充事件（协商后 cvlan 补充）随世界态发布', () => {
    setQuery('?story=seek&t=510');
    mount();
    expect(read('orderInfo')).toBe('true');
    act(() => window.__story.seek(500));
    expect(read('orderInfo')).toBe('false');
  });
});

describe('进度条 chip 回放（replayStep）', () => {
  it('按步骤时长前缀和定位并开始播放', () => {
    mount();
    act(() => window.__story.replayStep(0));
    expect(read('mode')).toBe('playing');
    expect(read('t')).toBe('0');
    act(() => window.__story.replayStep(2));
    expect(read('t')).toBe('84');
    act(() => window.__story.replayStep(5));
    expect(read('t')).toBe(String(24 + 60 + 96 + 496 + 180));
  });

  it('步骤3（根因定位）从 Task-T 面板起始时刻回放', () => {
    mount();
    act(() => window.__story.replayStep(3));
    expect(read('t')).toBe(String(taskTWindowOf(CASES.c2).t0));
    expect(read('mode')).toBe('playing');
  });

  it('越界索引退化为从头/到尾', () => {
    mount();
    act(() => window.__story.replayStep(7));
    expect(read('t')).toBe(String(CASES.c2.total));
  });
});

describe('画布缩放与平移', () => {
  it('zoomIn/zoomOut 按预设档位逐级变化并钳制上下限', () => {
    mount();
    act(() => window.__story.zoomIn());
    expect(read('zoom')).toBe('1.25');
    act(() => window.__story.zoomOut());
    expect(read('zoom')).toBe('1');
    act(() => window.__story.zoomOut());
    expect(read('zoom')).toBe('0.75');
    act(() => window.__story.zoomOut());
    expect(read('zoom')).toBe('0.5');
    act(() => window.__story.zoomOut());
    expect(read('zoom')).toBe('0.5');
    for (let i = 0; i < 10; i++) act(() => window.__story.zoomIn());
    expect(read('zoom')).toBe(String(ZOOM_STEPS[ZOOM_STEPS.length - 1]));
  });

  it('zoomFit：复位缩放与平移', () => {
    mount();
    act(() => window.__story.zoomIn());
    act(() => window.__story.setPan(120, -80));
    act(() => window.__story.zoomFit());
    expect(read('zoom')).toBe('1');
    expect(read('pan')).toBe('0,0');
  });

  it('setPan：坐标取整', () => {
    mount();
    act(() => window.__story.setPan(10.6, -3.4));
    expect(read('pan')).toBe('11,-3');
  });
});

describe('日志面板三态（收起 / 默认高 / 拖拽调高）', () => {
  it('默认高度点击收起，收起态点击回默认位置', () => {
    mount();
    act(() => window.__story.toggleLog());
    expect(read('log')).toBe('true|' + LOG_H_DEFAULT);
    act(() => window.__story.toggleLog());
    expect(read('log')).toBe('false|' + LOG_H_DEFAULT);
  });

  it('拖高后点击回默认高度（不收起）', () => {
    mount();
    act(() => window.__story.setLogH(600));
    expect(read('log')).toBe('false|600');
    act(() => window.__story.toggleLog());
    expect(read('log')).toBe('false|' + LOG_H_DEFAULT);
  });

  it('setLogH 钳制在 [默认高, 遮盖拓扑顶]', () => {
    mount();
    act(() => window.__story.setLogH(10));
    expect(read('log')).toBe('false|' + LOG_H_DEFAULT);
    act(() => window.__story.setLogH(99999));
    expect(read('log')).toBe('false|' + LOG_H_MAX);
    act(() => window.__story.setLogH(300.7));
    expect(read('log')).toBe('false|301');
  });

  it('activateLog 已点亮时不产生新状态变更（幂等）', () => {
    mount();
    act(() => window.__story.activateLog());
    expect(read('log')).toBe('false|' + LOG_H_DEFAULT);
  });
});

describe('面板收起/搜索/筛选/详情（纯 UI 状态）', () => {
  it('toggleOrders 切换工单列表收起', () => {
    mount();
    act(() => window.__story.toggleOrders());
    expect(read('orders')).toBe('true');
    act(() => window.__story.toggleOrders());
    expect(read('orders')).toBe('false');
  });

  it('setSearch 归一化为字符串（null → 空串）', () => {
    mount();
    act(() => window.__story.setSearch('医院'));
    expect(read('search')).toBe('医院');
    act(() => window.__story.setSearch(null));
    expect(read('search')).toBe('');
    act(() => window.__story.setSearch(42));
    expect(read('search')).toBe('42');
  });

  it('setStatus 设置状态筛选项', () => {
    mount();
    act(() => window.__story.setStatus('已完成'));
    expect(read('status')).toBe('已完成');
  });

  it('setOrderDetail 展开/收起工单详情（null 归一）', () => {
    mount();
    act(() => window.__story.setOrderDetail('c1'));
    expect(read('detail')).toBe('c1');
    act(() => window.__story.setOrderDetail(null));
    expect(read('detail')).toBe('null');
    act(() => window.__story.setOrderDetail(undefined));
    expect(read('detail')).toBe('null');
  });
});

describe('节点级交互挂接（interactions）', () => {
  it('通过 provider 发布的 interactions 触发案例切换与回放', () => {
    let pub;
    function Snapshot() {
      pub = useStory();
      return null;
    }
    render(<StorylineProvider><Snapshot /></StorylineProvider>);
    const cardId = ORDERS[ORDER_SLOT.c1].id;
    const inter = pub.interactions[cardId];
    act(() => inter.onPointerDown({ clientX: 10, clientY: 10 }));
    act(() => inter.onClick({ clientX: 12, clientY: 11 }));
    expect(pub.caseId).toBe('c1');
    // 拖动超阈值（>5px）不触发
    act(() => inter.onPointerDown({ clientX: 10, clientY: 10 }));
    act(() => inter.onClick({ clientX: 40, clientY: 10 }));
    expect(pub.caseId).toBe('c1');
    // 存在选中文本时不触发
    const selSpy = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => '已选中' });
    act(() => inter.onPointerDown({ clientX: 1, clientY: 1 }));
    act(() => inter.onClick({ clientX: 1, clientY: 1 }));
    expect(pub.caseId).toBe('c1');
    selSpy.mockRestore();
    // 工单卡二（槽位对调后挂在第一卡）
    const card2 = pub.interactions[ORDERS[ORDER_SLOT.c2].id];
    act(() => card2.onPointerDown({ clientX: 5, clientY: 5 }));
    act(() => card2.onClick({ clientX: 5, clientY: 5 }));
    expect(pub.caseId).toBe('c2');
  });

  it('步骤条 chip / 图标 / 标题 / 时长四类节点均回放对应步骤', () => {
    let pub;
    function Snapshot() {
      pub = useStory();
      return null;
    }
    render(<StorylineProvider><Snapshot /></StorylineProvider>);
    const ch = CHEVRONS[2];
    for (const id of [ch.chipId, ch.iconId, ch.nameId, ch.durId]) {
      const inter = pub.interactions[id];
      expect(inter).toBeTruthy();
      act(() => inter.onPointerDown({ clientX: 0, clientY: 0 }));
      act(() => inter.onClick({ clientX: 0, clientY: 0 }));
      expect(pub.mode).toBe('playing');
      expect(pub.t).toBe(84);
    }
  });

  it('设计面板把手点击收起工单列表/日志', () => {
    let pub;
    function Snapshot() {
      pub = useStory();
      return null;
    }
    render(<StorylineProvider><Snapshot /></StorylineProvider>);
    act(() => pub.interactions['23:137098'].onClick());
    expect(pub.ordersHidden).toBe(true);
    act(() => pub.interactions['I23:137099;2:325077'].onClick());
    expect(pub.ordersHidden).toBe(false);
    act(() => pub.interactions['23:137189'].onClick());
    expect(pub.logHidden).toBe(true);
    act(() => pub.interactions['I23:137190;2:325077'].onClick());
    expect(pub.logHidden).toBe(false);
  });
});

describe('视口自适应', () => {
  it('窗口尺寸变化后重新计算 vscale 并发布', () => {
    let pub;
    function Snapshot() {
      pub = useStory();
      return null;
    }
    render(<StorylineProvider><Snapshot /></StorylineProvider>);
    expect(pub.vscale).toEqual({ x: 1, y: 1 });
    setViewport(960, 540);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(pub.vscale).toEqual({ x: 0.5, y: 0.5 });
  });

  it('尺寸无实质变化时不重复发布', () => {
    let count = 0;
    function Snapshot() {
      const pub = useStory();
      count += pub ? 1 : 0;
      return null;
    }
    render(<StorylineProvider><Snapshot /></StorylineProvider>);
    const before = count;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(count).toBe(before);
  });

  it('卸载后移除 resize 监听与播放帧', () => {
    const { unmount } = mount();
    act(() => window.__story.play());
    unmount();
    expect(raf.pending).toBe(0);
    expect(() => window.dispatchEvent(new Event('resize'))).not.toThrow();
  });
});

describe('useStory 边界', () => {
  it('Provider 之外返回 null（覆盖层据此不渲染）', () => {
    render(<Probe />);
    expect(screen.getByText('no-provider')).toBeInTheDocument();
  });

  it('StoryContext 默认值为 null', () => {
    expect(StoryContext._currentValue === undefined || StoryContext._currentValue === null).toBe(true);
  });
});
