// storyline/overlays + 交互层 —— 连线/激光/胶囊/协商面板/子步骤面板/工具条/日志表/圆点
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import StorylineOverlays from '../src/storyline/overlays/StorylineOverlays';
import ConnectionFlow from '../src/storyline/overlays/ConnectionFlow';
import ConnectionLines, {
  applyCaseGeometry, snapshotLinesWorld, flowPick, flowPickRev, reversePath,
} from '../src/storyline/overlays/ConnectionLines';
import NegotiationPanel from '../src/storyline/overlays/NegotiationPanel';
import SubStepPanels from '../src/storyline/overlays/SubStepPanels';
import StepDesc from '../src/storyline/overlays/StepDesc';
import MiniCircles from '../src/storyline/overlays/MiniCircles';
import LogTable from '../src/storyline/overlays/LogTable';
import Toolbar from '../src/storyline/overlays/Toolbar';
import ZoomToolbar from '../src/storyline/overlays/ZoomToolbar';
import PanelHandles from '../src/storyline/overlays/PanelHandles';
import LeftSearch from '../src/storyline/overlays/LeftSearch';
import OrderFilter from '../src/storyline/overlays/OrderFilter';
import WorkOrderSel from '../src/storyline/overlays/WorkOrderSel';
import NegotiationDialog from '../src/components/negotiation/NegotiationDialog';
import { CASES, foldWorld, initialWorld } from '../src/storyline/cases';
import { LINES, ORDERS, ORDER_SLOT } from '../src/storyline/roles';
import { FLOWS } from '../src/storyline/paths';
import { cardRect } from '../src/storyline/flow/geometry';
import { T, setLang } from '../src/i18n';
import ZH from '../src/i18n/zh.json';
import EN from '../src/i18n/en.json';
import { makePub, makeApi, renderWithStory } from './helpers';

afterEach(() => {
  setLang('zh');
  vi.useRealTimers();
});

// 覆盖层锚定在 .screen-canvas 上（平移拖拽读取其盒尺寸）
function inCanvas(ui) {
  const r = render(<div className="screen-canvas">{ui}</div>);
  r.container.querySelector('.screen-canvas').getBoundingClientRect = () => ({
    width: 1920, height: 1080, top: 0, left: 0, right: 1920, bottom: 1080, x: 0, y: 0,
  });
  return r;
}

describe('ConnectionLines（连线 SVG 覆盖层）', () => {
  it('完成态：全部登场节点间连线呈现', () => {
    const world = foldWorld(CASES.c1, 820);
    const { container } = render(<ConnectionLines world={world} pub={makePub({ caseId: 'c1', t: 820, world })} />);
    expect(container.querySelectorAll('g[data-key]')).toHaveLength(10);
    expect(container.querySelectorAll('marker').length).toBeGreaterThan(1);
  });

  it('未登场节点的连线不呈现（案二粤西早期）', () => {
    const world = foldWorld(CASES.c2, 100);
    const { container } = render(<ConnectionLines world={world} pub={makePub({ caseId: 'c2', t: 100, world })} />);
    const keys = [...container.querySelectorAll('g[data-key]')].map((g) => g.getAttribute('data-key'));
    expect(keys).toEqual(['lc-waimo-fetch']);
    const w2 = { ...world, seenLines: Object.fromEntries(Object.keys(FLOWS).map((k) => [k, true])) };
    const r2 = render(<ConnectionLines world={w2} pub={makePub({ caseId: 'c2', t: 100, world: w2 })} />);
    const keys2 = [...r2.container.querySelectorAll('g[data-key]')].map((g) => g.getAttribute('data-key'));
    expect(keys2).not.toContain('zx-yx-task');
    expect(keys2).not.toContain('zx-yx-neg');
    expect(keys2).toContain('waimo-zx-task');
  });

  it('拆段路径：暗段 + 亮段两条 path，箭头按方向挂接', () => {
    const world = { caseDone: false, visible: { WAIMO: true, ZX: true, YD: true, YX: true }, seenLines: { 'zx-yd-task': true }, desc: {} };
    const { container } = render(<ConnectionLines world={world} pub={makePub({ caseId: 'c1', world })} />);
    const g = container.querySelector('g[data-key="zx-yd-task"]');
    expect(g.querySelectorAll('path')).toHaveLength(2);
    expect(g.querySelectorAll('path')[1].getAttribute('marker-end')).toBeTruthy();
  });

  it('未见连线时不渲染', () => {
    const world = { caseDone: false, visible: { WAIMO: true, ZX: false, YD: false, YX: false }, seenLines: {}, desc: {} };
    const { container } = render(<ConnectionLines world={world} pub={makePub({ caseId: 'c1', world })} />);
    expect(container.innerHTML).toBe('');
  });

  it('applyCaseGeometry：按案重算连线端点/胶囊位置（幂等记忆化）', () => {
    applyCaseGeometry('c1');
    const lcR = 441 + 80 / 2;
    const w = cardRect('WAIMO', 'c1');
    expect(FLOWS['lc-waimo-fetch'].d).toContain('M' + lcR + ' 534H');
    expect(FLOWS['lc-waimo-fetch'].d).toContain(String(Math.round(w.x * 10) / 10));
    expect(LINES['waimo-zx-notif'].box.y).toBeCloseTo(574.5, 6);
    const before = LINES['waimo-zx-notif'];
    applyCaseGeometry('c1');
    expect(LINES['waimo-zx-notif']).toBe(before); // 同案同语言直接命中缓存
    applyCaseGeometry('c2');
    expect(LINES['waimo-zx-notif']).not.toBe(before);
  });

  it('快照伪世界：全部连线可见（供收起态 SVG 接管）', () => {
    const w = snapshotLinesWorld();
    expect(w.caseDone).toBe(false);
    expect(Object.keys(w.seenLines)).toHaveLength(Object.keys(FLOWS).length);
    expect(w.visible).toEqual({ WAIMO: true, ZX: true, YD: true, YX: true });
  });

  it('路径反转：正向 path 逆序，激光自目标流向源端', () => {
    expect(reversePath('M0 0H10V20')).toBe('M10 20L10 0L0 0');
    expect(reversePath('M0 0Q5 5 10 10')).toBe('M10 10Q5 5 0 0');
    expect(reversePath('M0 0')).toBe('M0 0');
    const world = foldWorld(CASES.c1, 820);
    expect(flowPickRev(world, 'zx-yx-task', null)).toBe(reversePath(FLOWS['zx-yx-task'].d));
  });

  it('flowPick：按世界态描述选择增高变体，并可选端点重映射', () => {
    const world = foldWorld(CASES.c1, 820);
    expect(flowPick(world, 'zx-yx-task', null)).toBe(FLOWS['zx-yx-task'].d);
    const remapped = flowPick(world, 'zx-yx-task', { ordersHidden: true, zoom: 1 });
    expect(remapped).not.toBe(FLOWS['zx-yx-task'].d);
    expect(remapped).toMatch(/^M/);
  });
});

describe('ConnectionFlow（连线激光 + 协议胶囊 + 连线消息）', () => {
  const flowWorld = (flows, extra = {}) => ({
    ...initialWorld(CASES.c1),
    visible: { WAIMO: true, ZX: true, YD: true, YX: true },
    flows,
    ...extra,
  });

  it('无激活连线时返回空（不渲染 SVG）', () => {
    const { container } = render(<ConnectionFlow world={flowWorld({})} pub={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('激活连线：六层激光 + 设计标签胶囊 + 连线消息', () => {
    const world = flowWorld({ 'waimo-zx-task': { msg: 'msg.diagTask', label: null, result: null, rev: false } });
    const { container } = render(<ConnectionFlow world={world} pub={makePub({ caseId: 'c1', t: 200, world })} />);
    const g = container.querySelector('g[data-key="waimo-zx-task"]');
    expect(g).toBeTruthy();
    expect(g.getAttribute('data-dir')).toBe('fwd');
    expect(g.querySelectorAll('path')).toHaveLength(6);
    expect(g.querySelector('.st-pill')).toBeTruthy();
    expect(g.querySelector('.st-pill').textContent).toBe(T('Task-T'));
    // 面板在场时消息文字抑制（Task-T 面板承载）
    expect(g.querySelector('.st-flow-msg')).toBeNull();
  });

  it('事件标签覆盖：Task-T请求 / Authorization-T 配色与文案', () => {
    const world = flowWorld({ 'zx-yx-task': { label: 'Task-T请求', msg: 'msg.supplement', result: null, rev: false } });
    const { container } = render(<ConnectionFlow world={world} pub={makePub({ caseId: 'c1', t: 504, world })} />);
    const pill = container.querySelector('g[data-key="zx-yx-task"] .st-pill');
    expect(pill.textContent).toBe(T('Task-T请求'));
    const authWorld = flowWorld({ 'zx-yx-task': { label: 'Authorization-T', msg: 'msg.authNew', result: null, rev: false } });
    const r2 = render(<ConnectionFlow world={authWorld} pub={makePub({ caseId: 'c2', t: 700, world: authWorld })} />);
    const authPill = r2.container.querySelector('g[data-key="zx-yx-task"] .st-pill rect');
    expect(authPill.getAttribute('fill')).toBe('rgba(168,159,249,0.15)');
  });

  it('响应方向：逆向激光 + 响应变体胶囊', () => {
    const world = flowWorld({ 'zx-yd-neg': { label: null, msg: 'msg.diagResult', result: null, rev: true } });
    const { container } = render(<ConnectionFlow world={world} pub={makePub({ caseId: 'c1', t: 550, world })} />);
    const g = container.querySelector('g[data-key="zx-yd-neg"]');
    expect(g.getAttribute('data-dir')).toBe('rev');
    expect(g.querySelector('.st-pill').textContent).toBe(T('Negotiation-T响应'));
  });

  it('检索线：胶囊居线左侧、9.6px 字号、青色系，并展示命中结果', () => {
    const world = flowWorld({ 'reg-waimo-search': { label: null, msg: null, result: 'hit.zx', rev: false } });
    const { container } = render(<ConnectionFlow world={world} pub={makePub({ caseId: 'c1', t: 160, world })} />);
    const g = container.querySelector('g[data-key="reg-waimo-search"]');
    const text = g.querySelector('.st-pill text');
    expect(text.getAttribute('font-size')).toBe('9.6');
    expect(text.getAttribute('fill')).toBe('#55CCD9');
    // 检索面板在场时不展示命中结果文字（信息由检索面板承载）
    expect(g.querySelector('.st-flow-result')).toBeNull();
    const r2 = render(<ConnectionFlow world={world} pub={null} />);
    expect(r2.container.querySelector('.st-flow-result')).toBeNull();
  });

  it('连线消息：超出连线跨度时按实测字宽截断并以省略号结尾', () => {
    // 取长报文键 + 窄跨度连线（专线—WAIMO 通知线水平跨度约 143px）
    const crafted = flowWorld({ 'waimo-zx-notif': { label: null, msg: 'msg.c1.155', result: null, rev: false } });
    const { container } = render(<ConnectionFlow world={crafted} pub={makePub({ caseId: 'c1', t: 640, world: crafted })} />);
    const msg = container.querySelector('.st-flow-msg');
    expect(msg).toBeTruthy();
    expect(msg.textContent.endsWith('……')).toBe(true);
    expect(msg.textContent.length).toBeLessThan(T('msg.c1.155').length);
  });

  it('连线消息：EN 不截断（展示全文）', () => {
    setLang('en');
    applyCaseGeometry('c1');
    const crafted = flowWorld({ 'waimo-zx-notif': { label: null, msg: 'msg.c1.155', result: null, rev: false } });
    const { container } = render(<ConnectionFlow world={crafted} pub={makePub({ caseId: 'c1', t: 640, world: crafted })} />);
    const msg = container.querySelector('.st-flow-msg');
    expect(msg.textContent).toBe(T('msg.c1.155'));
    expect(msg.textContent.endsWith('……')).toBe(false);
    setLang('zh');
    applyCaseGeometry('c1');
  });

  it('非检索连线的命中结果标注在胶囊右侧', () => {
    const world = flowWorld({ 'waimo-zx-task': { label: null, msg: null, result: 'hit.zx', rev: false } });
    const { container } = render(<ConnectionFlow world={world} pub={null} />);
    const result = container.querySelector('.st-flow-result');
    expect(result).toBeTruthy();
    expect(result.textContent).toBe(T('hit.zx'));
  });

  it('协商窗口内：协商两条线仅展示胶囊、不展示消息', () => {
    const world = flowWorld(
      { 'zx-yx-neg': { label: null, msg: 'msg.diagResult', result: null, rev: false } },
      { negotiation: 'request' },
    );
    const { container } = render(<ConnectionFlow world={world} pub={makePub({ caseId: 'c1', t: 470, world })} />);
    expect(container.querySelector('.st-flow-msg')).toBeNull();
    expect(container.querySelector('.st-pill')).toBeTruthy();
  });

  it('面板驻留：窗口内无激活流也展示设计标签胶囊（held）', () => {
    const world = flowWorld({});
    const { container } = render(<ConnectionFlow world={world} pub={makePub({ caseId: 'c1', t: 200, world })} />);
    const held = container.querySelectorAll('.st-pill[data-held="1"]');
    expect(held.length).toBeGreaterThanOrEqual(1);
    const keys = [...held].map((n) => n.getAttribute('data-key'));
    expect(keys).toContain('waimo-zx-task');
  });

  it('无 pub 时 held 为空、激光时长按导出长度估算', () => {
    const world = flowWorld({ 'lc-waimo-fetch': { label: null, msg: null, result: null, rev: false } });
    const { container } = render(<ConnectionFlow world={world} pub={null} />);
    expect(container.querySelector('.st-pill[data-held="1"]')).toBeNull();
    const animate = container.querySelector('animate');
    expect(animate.getAttribute('dur')).toMatch(/s$/);
  });

  it('协商态下 zx-yx-neg 无激活流时按 held 呈现', () => {
    const world = flowWorld({}, { negotiation: 'accept' });
    const { container } = render(<ConnectionFlow world={world} pub={makePub({ caseId: 'c1', t: 520, world })} />);
    const heldKeys = [...container.querySelectorAll('.st-pill[data-held="1"]')].map((n) => n.getAttribute('data-key'));
    expect(heldKeys).toContain('zx-yx-neg');
  });
});

describe('NegotiationDialog / NegotiationPanel（协商面板）', () => {
  it('请求阶段仅展示 Propose 气泡', () => {
    const { container } = render(<NegotiationDialog />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Negotiation-T')).toBeInTheDocument();
    expect(screen.getByText(T('lbl.interactDetails'))).toBeInTheDocument();
    expect(container.querySelectorAll('.nd-bubble')).toHaveLength(1);
    expect(screen.getByText(ZH['neg.propose'], { exact: false })).toBeInTheDocument();
  });

  it('accept 阶段追加响应气泡与 cvlan 选项，光束定射后自动选中默认 cvlan', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { container } = render(<NegotiationDialog accepted defaultSelected="cvlan1208" />);
    expect(container.querySelectorAll('.nd-bubble')).toHaveLength(2);
    const radios = container.querySelectorAll('[role="radio"]');
    expect(radios).toHaveLength(5);
    // 光束落定（1900ms）前未选中，之后默认选中 cvlan1208
    expect(container.querySelectorAll('[aria-checked="true"]')).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const checked = container.querySelectorAll('[aria-checked="true"]');
    expect(checked).toHaveLength(1);
    expect(checked[0].textContent).toContain('cvlan1208');
  });

  it('手动选择 cvlan 后光束不覆盖用户选择；禁用项不可选', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { container } = render(<NegotiationDialog accepted defaultSelected="cvlan1208" />);
    const radios = [...container.querySelectorAll('[role="radio"]')];
    fireEvent.click(radios[1]); // cvlan100
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(container.querySelector('[aria-checked="true"]').textContent).toContain('cvlan100');
    const ellipsis = radios[3];
    expect(ellipsis.disabled).toBe(true);
    fireEvent.click(ellipsis);
    expect(container.querySelector('[aria-checked="true"]').textContent).toContain('cvlan100');
  });

  it('案二选项末枚为 cvlan409；EN 文案替换', () => {
    const zh = render(<NegotiationDialog accepted options={[{ id: 'cvlan409', label: 'cvlan409' }]} defaultSelected="cvlan409" />);
    expect(zh.container.querySelector('[role="radio"]').textContent).toContain('cvlan409');
    zh.unmount();
    setLang('en');
    const en = render(<NegotiationDialog accepted defaultSelected="cvlan409" />);
    expect(en.container.textContent).toContain('Accept: vlan info obtained via the asset-query Skill');
    expect(en.container.textContent).toContain('Propose: ');
    setLang('zh');
  });

  it('面板随世界态协商阶段挂载/淡出卸载', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const request = { ...initialWorld(CASES.c1), negotiation: 'request' };
    const pub = makePub({ caseId: 'c1', t: 470, world: request });
    const { container, rerender } = render(<NegotiationPanel world={request} pub={pub} />);
    expect(container.querySelector('.st-neglayer')).toBeTruthy();
    expect(container.querySelector('.st-neg-item')).not.toHaveClass('st-neg-out');
    const closed = { ...initialWorld(CASES.c1), negotiation: null };
    rerender(<NegotiationPanel world={closed} pub={{ ...pub, world: closed, t: 545 }} />);
    expect(container.querySelector('.st-neg-item')).toHaveClass('st-neg-out');
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(container.innerHTML).toBe('');
  });

  it('案二协商面板使用 cvlan409 选项组', () => {
    const accept = { ...initialWorld(CASES.c2), negotiation: 'accept' };
    const { container } = render(<NegotiationPanel world={accept} pub={makePub({ caseId: 'c2', t: 520, world: accept })} />);
    expect(container.querySelectorAll('[role="radio"]')).toHaveLength(5);
  });
});

describe('SubStepPanels（子步骤详情面板挂载窗口）', () => {
  const mounted = (caseId, t, world = foldWorld(CASES[caseId], t)) =>
    render(<SubStepPanels world={world} pub={makePub({ caseId, t, world })} />).container;

  it('快照态无子步骤面板', () => {
    const { container } = render(<SubStepPanels world={null} pub={makePub({ world: null })} />);
    expect(container.innerHTML).toBe('');
  });

  it('Task-T 面板在任务下发窗口内挂载', () => {
    expect(mounted('c1', 200).querySelector('.tt-panel')).toBeTruthy();
    expect(mounted('c1', 100).querySelector('.tt-panel')).toBeNull();
  });

  it('检索面板按连线窗口挂载（WAIMO 检索 / 专线检索）', () => {
    expect(mounted('c1', 160).querySelectorAll('.search-panel')).toHaveLength(1);
    expect(mounted('c1', 400).querySelectorAll('.search-panel')).toHaveLength(1);
    expect(mounted('c1', 100).querySelectorAll('.search-panel')).toHaveLength(0);
  });

  it('动态编排面板在编排窗口内挂载', () => {
    expect(mounted('c1', 430).textContent).toContain(T('oc.title'));
    expect(mounted('c1', 100).textContent).not.toContain(T('oc.title'));
  });

  it('调度处置面板仅案一挂载（案二显式关闭）', () => {
    expect(mounted('c1', 700).textContent).toContain(T('dp.title'));
    expect(mounted('c2', 680).textContent).not.toContain(T('dp.title'));
  });

  it('Notification-T 面板仅案二挂载', () => {
    expect(mounted('c2', 910).textContent).toContain('Notification-T');
    expect(mounted('c1', 910).textContent).not.toContain('Notification-T');
  });

  it('Authorization-T 面板在授权请求窗口内挂载（仅案二）', () => {
    expect(mounted('c2', 700).textContent).toContain('Authorization-T');
    expect(mounted('c2', 600).textContent).not.toContain('Authorization-T');
    expect(mounted('c1', 700).textContent).not.toContain('Authorization-T');
  });

  it('面板盒随语言/卡几何重算（EN 检索面板加高）', () => {
    const zh = mounted('c1', 160).querySelector('.search-panel');
    expect(zh.style.height).toBe('12.125rem');
    setLang('en');
    applyCaseGeometry('c1');
    // EN 时间线识别窗压缩 48 业务秒，检索窗口随之前移
    const en = mounted('c1', 120).querySelector('.search-panel');
    expect(en.style.height).toBe('12.75rem');
    setLang('zh');
    applyCaseGeometry('c1');
  });
});

describe('MiniCircles（迷你步骤圆点）', () => {
  it('快照态：设计烤入状态全量呈现，执行中槽位由静态切图承载', () => {
    const pub = makePub({ caseId: 'c1', world: null });
    const { container } = render(<MiniCircles world={null} pub={pub} />);
    const groups = container.querySelectorAll('.st-mc');
    expect(groups.length).toBeGreaterThan(4);
    expect(container.querySelector('.st-mc-active')).toBeNull();
    expect(container.querySelector('.st-mc-todo')).toBeTruthy();
  });

  it('回放态：未登场/未执行槽位不渲染，执行中呈旋转弧', () => {
    const world = foldWorld(CASES.c1, 430);
    const { container } = render(<MiniCircles world={world} pub={makePub({ caseId: 'c1', t: 430, world })} />);
    // 粤东/粤西已登场，专线 mini0 完成、mini1 执行中
    expect(container.querySelector('.st-mc-active')).toBeTruthy();
    expect(container.querySelector('.st-mc-spin')).toBeTruthy();
  });

  it('完成态：使用集内槽位全部点亮为对勾', () => {
    const world = foldWorld(CASES.c1, 820);
    const { container } = render(<MiniCircles world={world} pub={makePub({ caseId: 'c1', t: 820, world })} />);
    expect(container.querySelectorAll('.st-mc-done')).toHaveLength(10);
    expect(container.querySelector('.st-mc-todo')).toBeNull();
  });

  it('全部子步骤未执行时不渲染 SVG', () => {
    const world = initialWorld(CASES.c1);
    const { container } = render(<MiniCircles world={world} pub={makePub({ caseId: 'c1', t: 0, world })} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('StepDesc（执行中步骤描述，历史版本组件）', () => {
  it('新描述延迟 600ms 释放，清除后 400ms 卸载', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const world = { ...initialWorld(CASES.c1), visible: { WAIMO: true, ZX: false, YD: false, YX: false } };
    world.desc = { WAIMO: '执行中描述', ZX: null, YD: null, YX: null };
    const pub = makePub({ caseId: 'c1', world });
    const { container, rerender } = render(<StepDesc world={world} pub={pub} />);
    // 延迟期内不可见（先看 loading 旋转一小会）
    expect(container.querySelector('.st-desc')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(container.querySelector('.st-desc').textContent).toBe('执行中描述');
    const cleared = { ...world, desc: { WAIMO: null, ZX: null, YD: null, YX: null } };
    rerender(<StepDesc world={cleared} pub={pub} />);
    expect(container.querySelector('.st-desc')).toHaveClass('st-desc-out');
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(container.innerHTML).toBe('');
  });

  it('延迟期内被清除则静默丢弃（不闪现）', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const world = { ...initialWorld(CASES.c1), visible: { WAIMO: true, ZX: false, YD: false, YX: false } };
    world.desc = { WAIMO: '短描述', ZX: null, YD: null, YX: null };
    const pub = makePub({ caseId: 'c1', world });
    const { container, rerender } = render(<StepDesc world={world} pub={pub} />);
    const cleared = { ...world, desc: { WAIMO: null, ZX: null, YD: null, YX: null } };
    rerender(<StepDesc world={cleared} pub={pub} />);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(container.querySelector('.st-desc')).toBeNull();
  });

  it('淡出期内容保留（下一段描述变化时仍按淡出态呈现）', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const world = { ...initialWorld(CASES.c1), visible: { WAIMO: true, ZX: true, YD: false, YX: false } };
    world.desc = { WAIMO: '第一段描述', ZX: null, YD: null, YX: null };
    const pub = makePub({ caseId: 'c1', world });
    const { container, rerender } = render(<StepDesc world={world} pub={pub} />);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(container.querySelector('.st-desc').textContent).toBe('第一段描述');
    // 另一节点出现新描述、本节点描述不变：既有描述原样保留（不重播入场）
    const same = { ...world, desc: { WAIMO: '第一段描述', ZX: '专线描述', YD: null, YX: null } };
    rerender(<StepDesc world={same} pub={pub} />);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    const kept = [...container.querySelectorAll('.st-desc')].map((n) => n.textContent);
    expect(kept).toContain('第一段描述');
    expect(kept).toContain('专线描述');
    // WAIMO 描述清除（进入淡出）
    const next = { ...world, desc: { WAIMO: null, ZX: '专线描述', YD: null, YX: null } };
    rerender(<StepDesc world={next} pub={pub} />);
    const nodes = [...container.querySelectorAll('.st-desc')].map((n) => n.textContent);
    expect(nodes).toContain('第一段描述');
    // 淡出期内再次变化：仍在淡出的条目原样保留（不重复入场）
    const third = { ...world, desc: { WAIMO: null, ZX: '专线描述更新', YD: null, YX: null } };
    rerender(<StepDesc world={third} pub={pub} />);
    expect([...container.querySelectorAll('.st-desc')].map((n) => n.textContent)).toContain('第一段描述');
    act(() => {
      vi.advanceTimersByTime(700);
    });
    const shown = [...container.querySelectorAll('.st-desc')].map((n) => n.textContent);
    expect(shown).toContain('专线描述更新');
  });
});

describe('LogTable（实时日志表）', () => {
  const logs = CASES.c1.logs;

  it('逐条渲染徽章/时钟/路由/摘要；内部步骤只显示节点名', () => {
    const { container } = render(<LogTable logs={logs} anchor="top" pub={makePub({ caseId: 'c1' })} />);
    expect(container.querySelectorAll('.st-lrow')).toHaveLength(10);
    const first = container.querySelector('.st-lrow');
    expect(first.querySelector('.st-lbadge').textContent).toBe(T(logs[0].badge));
    expect(first.querySelector('.st-ltime').textContent).toBe(logs[0].clock);
    expect(first.querySelector('.st-lroute').textContent).toContain(T(logs[0].from));
    expect(first.querySelector('.st-lsum').textContent).toBe(T(logs[0].summary));
  });

  it('点击行展开完整报文，再点收起', () => {
    const { container } = render(<LogTable logs={logs} anchor="top" pub={makePub({ caseId: 'c1' })} />);
    const row = container.querySelectorAll('.st-lrow')[2];
    fireEvent.click(row);
    expect(container.querySelector('.st-lprompt').textContent).toBe(T(logs[2].prompt));
    expect(container.querySelector('.st-lrow-open')).toBeTruthy();
    fireEvent.click(container.querySelectorAll('.st-lrow')[2]);
    expect(container.querySelector('.st-lprompt')).toBeNull();
  });

  it('内部自环节点行显示节点名（无接收方箭头）', () => {
    const internalLogs = [{ ...logs[0], from: 'agent.waimo', to: 'agent.waimo', badge: 'badge.internal', step: 'step.1' }];
    const { container } = render(<LogTable logs={internalLogs} anchor="top" pub={makePub({ caseId: 'c1' })} />);
    const route = container.querySelector('.st-lroute');
    expect(route.querySelector('i')).toBeNull();
    expect(route.querySelector('.st-ltag').textContent).toBe(T('step.1'));
  });

  it('高度随面板高度（默认 198 → 表体 120）', () => {
    const { container } = render(<LogTable logs={logs} anchor="bottom" pub={makePub({ caseId: 'c1' })} />);
    expect(container.querySelector('.st-logtable').style.height).toBe('7.5rem');
    const r2 = render(<LogTable logs={logs} anchor="bottom" pub={makePub({ caseId: 'c1', logH: 600 })} />);
    expect(r2.container.querySelector('.st-logtable').style.height).toBe('32.625rem');
  });

  it('新增日志行自动滚到底部', () => {
    const scrollTops = [];
    const { rerender, container } = render(<LogTable logs={logs.slice(0, 2)} anchor="bottom" pub={makePub({ caseId: 'c1' })} />);
    const el = container.querySelector('.st-logtable');
    Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => scrollTops[scrollTops.length - 1] || 0, set: (v) => scrollTops.push(v) });
    rerender(<LogTable logs={logs.slice(0, 5)} anchor="bottom" pub={makePub({ caseId: 'c1' })} />);
    expect(scrollTops.length).toBeGreaterThan(0);
    expect(scrollTops[scrollTops.length - 1]).toBe(200);
  });
});

describe('Toolbar（回放工具栏）', () => {
  it('四个按钮回调对应 API', () => {
    const api = makeApi();
    const { container } = render(<Toolbar pub={makePub({ api, world: null })} />);
    const btns = container.querySelectorAll('.st-tbtn');
    expect(btns).toHaveLength(4);
    fireEvent.click(btns[0]);
    fireEvent.click(btns[1]);
    fireEvent.click(btns[3]);
    expect(api.play).toHaveBeenCalled();
    expect(api.stepOnce).toHaveBeenCalled();
    expect(api.stop).toHaveBeenCalled();
    expect(btns[0].getAttribute('title')).toBe(T('btn.replay'));
  });

  it('播放态显示暂停图标与暂停标题', () => {
    const { container } = render(<Toolbar pub={makePub({ mode: 'playing', world: null })} />);
    expect(container.querySelector('.st-pauseicon')).toBeTruthy();
    expect(container.querySelector('.st-tbtn').getAttribute('title')).toBe(T('btn.pause'));
  });

  it('EN 播放态暂停图标左移居中', () => {
    const zh = render(<Toolbar pub={makePub({ mode: 'playing', world: null })} />);
    const zhLeft = zh.container.querySelector('.st-pauseicon').style.left;
    zh.unmount();
    setLang('en');
    const en = render(<Toolbar pub={makePub({ mode: 'playing', world: null })} />);
    const enLeft = en.container.querySelector('.st-pauseicon').style.left;
    expect(parseFloat(zhLeft)).toBeGreaterThan(parseFloat(enLeft));
    setLang('zh');
  });

  it('倍速菜单：展开、标记当前档、选择后回调并收起', () => {
    const api = makeApi();
    const { container } = render(<Toolbar pub={makePub({ api, speed: 2, world: null })} />);
    fireEvent.click(container.querySelectorAll('.st-tbtn')[2]);
    const items = container.querySelectorAll('.st-speeditem');
    expect(items).toHaveLength(6);
    expect(container.querySelector('.st-speeditem-cur').textContent).toContain('2x');
    fireEvent.click(items[5]);
    expect(api.setSpeed).toHaveBeenCalledWith(16);
    expect(container.querySelector('.st-speedmenu')).toBeNull();
  });
});

describe('ZoomToolbar（缩放工具条）', () => {
  it('适应/放/缩按钮回调，边界落 disabled', () => {
    const api = makeApi();
    const { container, rerender } = render(<ZoomToolbar pub={makePub({ api, zoom: 1.5, world: null })} />);
    const btns = container.querySelectorAll('button');
    expect(btns).toHaveLength(3);
    fireEvent.click(btns[0]);
    fireEvent.click(btns[1]);
    fireEvent.click(btns[2]);
    expect(api.zoomFit).toHaveBeenCalled();
    expect(api.zoomIn).toHaveBeenCalled();
    expect(api.zoomOut).toHaveBeenCalled();
    expect(btns[1].disabled).toBe(false);
    rerender(<ZoomToolbar pub={makePub({ api, zoom: 2, world: null })} />);
    expect(container.querySelectorAll('button')[1].disabled).toBe(true);
    rerender(<ZoomToolbar pub={makePub({ api, zoom: 0.5, world: null })} />);
    expect(container.querySelectorAll('button')[2].disabled).toBe(true);
  });

  it('＋/－ 字形以 CSS 重建（设计切图隐藏后仍可见）', () => {
    const { container } = render(<ZoomToolbar pub={makePub({ world: null })} />);
    expect(container.querySelectorAll('.st-zoombar > div')).toHaveLength(2);
  });
});

describe('PanelHandles（收起态展开把手）', () => {
  it('两栏均展开时无把手', () => {
    const { container } = render(<PanelHandles pub={makePub({ world: null })} />);
    expect(container.querySelectorAll('.st-panelhandle')).toHaveLength(0);
  });

  it('左栏收起：左缘把手可重新展开', () => {
    const api = makeApi();
    const { container } = render(<PanelHandles pub={makePub({ api, ordersHidden: true, world: null })} />);
    const btn = container.querySelector('.st-panelhandle');
    expect(btn.getAttribute('title')).toBe(T('order.expand'));
    fireEvent.click(btn);
    expect(api.toggleOrders).toHaveBeenCalled();
  });

  it('日志收起：底缘把手可重新展开，且左栏收起时随日志面板拉伸映射', () => {
    const api = makeApi();
    const { container } = render(<PanelHandles pub={makePub({ api, logHidden: true, world: null })} />);
    const btn = container.querySelector('.st-panelhandle');
    expect(btn.getAttribute('title')).toBe(T('log.expand'));
    fireEvent.click(btn);
    expect(api.toggleLog).toHaveBeenCalled();
    const centered = parseFloat(btn.style.left) * 16;
    const r2 = render(<PanelHandles pub={makePub({ api, logHidden: true, ordersHidden: true, world: null })} />);
    const handles = [...r2.container.querySelectorAll('.st-panelhandle')];
    const logHandle = handles.find((h) => h.getAttribute('title') === T('log.expand'));
    const stretched = parseFloat(logHandle.style.left) * 16;
    // 左栏收起时日志把手向左映射（右缘 1920 锚定，x<1920 的点向中间收）
    expect(stretched).toBeLessThan(centered);
  });
});

describe('LeftSearch（工单搜索框）', () => {
  it('受控输入：输入即回调过滤；Esc 清空', () => {
    const api = makeApi();
    const { container, rerender } = render(<LeftSearch pub={makePub({ api, search: '', world: null })} />);
    const input = container.querySelector('input');
    expect(input.placeholder).toBe(T('lp.searchPh'));
    fireEvent.change(input, { target: { value: '医院' } });
    expect(api.setSearch).toHaveBeenCalledWith('医院');
    rerender(<LeftSearch pub={makePub({ api, search: '医院', world: null })} />);
    expect(container.querySelector('input').value).toBe('医院');
    fireEvent.keyDown(container.querySelector('input'), { key: 'Escape' });
    expect(api.setSearch).toHaveBeenCalledWith('');
  });

  it('无搜索内容时 Esc 不清空', () => {
    const api = makeApi();
    const { container } = render(<LeftSearch pub={makePub({ api, search: '', world: null })} />);
    fireEvent.keyDown(container.querySelector('input'), { key: 'Escape' });
    expect(api.setSearch).not.toHaveBeenCalled();
  });

  it('点击框内非输入区自动聚焦输入框', () => {
    const { container } = render(<LeftSearch pub={makePub({ world: null })} />);
    const input = container.querySelector('input');
    const wrap = container.querySelector('.st-search');
    fireEvent.pointerDown(wrap);
    expect(document.activeElement).toBe(input);
  });
});

describe('OrderFilter（状态筛选/空态提示）', () => {
  it('点击筛选区展开选项，选择后回调并收起', () => {
    const api = makeApi();
    const { container } = render(<OrderFilter pub={makePub({ api, world: null })} />);
    expect(container.querySelector('.st-ofilter-menu')).toBeNull();
    fireEvent.click(container.querySelector('.st-ofilter'));
    const items = container.querySelectorAll('.st-speeditem');
    expect(items).toHaveLength(3);
    expect(container.querySelector('.st-speeditem-cur').textContent).toBe(T('全部状态'));
    fireEvent.click(items[2]);
    expect(api.setStatus).toHaveBeenCalledWith('已完成');
    expect(container.querySelector('.st-ofilter-menu')).toBeNull();
  });

  it('选择当前项不重复回调；遮罩点击收起', () => {
    const api = makeApi();
    const { container } = render(<OrderFilter pub={makePub({ api, world: null })} />);
    fireEvent.click(container.querySelector('.st-ofilter'));
    fireEvent.click(container.querySelectorAll('.st-speeditem')[0]);
    expect(api.setStatus).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector('.st-ofilter'));
    fireEvent.click(container.querySelector('.st-ofilter-backdrop'));
    expect(container.querySelector('.st-ofilter-menu')).toBeNull();
  });

  it('过滤后无可见工单时展示空态提示', () => {
    const { container } = render(<OrderFilter pub={makePub({ world: null, search: '不存在' })} />);
    expect(container.querySelector('.st-oempty').textContent).toBe(T('filter.empty'));
    const r2 = render(<OrderFilter pub={makePub({ world: null })} />);
    expect(r2.container.querySelector('.st-oempty')).toBeNull();
  });
});

describe('WorkOrderSel（工单卡对号角标，历史版本组件）', () => {
  it('选中卡随对调后槽位定位', () => {
    const { container } = render(<WorkOrderSel pub={makePub({ caseId: 'c1', world: null })} />);
    const b = ORDERS[ORDER_SLOT.c1].box;
    const check = container.querySelector('.st-check');
    expect(parseFloat(check.style.left) * 16).toBeGreaterThan(b.x);
    expect(container.querySelector('img').getAttribute('src')).toBe('/icons/ic_selected.svg');
  });

  it('选中卡被过滤隐藏时角标同步隐藏', () => {
    const { container } = render(<WorkOrderSel pub={makePub({ caseId: 'c1', world: null, search: '不存在' })} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('StorylineOverlays（覆盖层总装）', () => {
  const renderOverlays = (pub) =>
    renderWithStory(pub, <div className="screen-canvas"><StorylineOverlays /></div>);

  it('无 pub 上下文时不渲染', () => {
    const { container } = render(<StorylineOverlays />);
    expect(container.innerHTML).toBe('');
  });

  it('快照态：步骤条/工单/日志/工具条/房间条齐备，无连线激光与详情面板', () => {
    const pub = makePub({ caseId: 'c1', world: null });
    const { container } = renderOverlays(pub);
    expect(container.querySelectorAll('.fl-chip')).toHaveLength(7);
    expect(container.querySelectorAll('.fl-order')).toHaveLength(7);
    expect(container.querySelectorAll('.st-lrow')).toHaveLength(10);
    expect(container.querySelectorAll('.st-tbtn')).toHaveLength(4);
    expect(container.querySelector('.st-zoombar')).toBeTruthy();
    expect(container.querySelector('.platform-card')).toBeTruthy();
    expect(container.querySelector('.fl-lc')).toBeTruthy();
    expect(container.querySelector('.fl-card')).toBeTruthy();
    // 快照且无收起：连线位图仍由设计层呈现，SVG 覆盖层不接管
    expect(container.querySelector('.st-clines')).toBeNull();
    expect(container.querySelector('.st-flow')).toBeNull();
    expect(container.querySelector('.st-neglayer')).toBeNull();
    // 房间条五胶囊全量（快照态不按步骤裁剪）
    expect(container.querySelectorAll('.st-roompill')).toHaveLength(5);
    expect(container.querySelectorAll('.st-roomline').length).toBeGreaterThan(4);
    expect(container.querySelectorAll('.st-roomsep')).toHaveLength(6);
  });

  it('收起态快照：设计连线位图隐藏 → SVG 连线接管，搜索/筛选随左栏收起卸载', () => {
    const pub = makePub({ caseId: 'c1', world: null, ordersHidden: true });
    const { container } = renderOverlays(pub);
    expect(container.querySelector('.st-clines')).toBeTruthy();
    expect(container.querySelectorAll('.st-clines g[data-key]')).toHaveLength(10);
    expect(container.querySelector('.st-search')).toBeNull();
    expect(container.querySelector('.st-ofilter')).toBeNull();
  });

  it('回放态：按已执行步骤揭示步骤条与房间条，连线激光随激活流出现', () => {
    const world = foldWorld(CASES.c1, 0);
    const pub = makePub({ caseId: 'c1', t: 0, world, mode: 'paused' });
    const { container } = renderOverlays(pub);
    expect(container.querySelectorAll('.fl-chip')).toHaveLength(1);
    // gate 0 的两枚胶囊常驻，其余随步骤揭示
    expect(container.querySelectorAll('.st-roompill')).toHaveLength(2);
    expect(container.querySelectorAll('.st-roomsep')).toHaveLength(2);
    expect(container.querySelector('.st-flow')).toBeTruthy();
  });

  it('组间光点：窗口内播放态带滑行动画类，完成态静态常驻', () => {
    const w = foldWorld(CASES.c1, 2);
    const playing = renderOverlays(makePub({ caseId: 'c1', t: 2, world: w, mode: 'playing' }));
    expect(playing.container.querySelectorAll('.st-glidebar')).toHaveLength(1);
    expect(playing.container.querySelector('.st-glide0')).toBeTruthy();
    playing.unmount();
    const done = foldWorld(CASES.c1, 820);
    const finished = renderOverlays(makePub({ caseId: 'c1', t: 820, world: done }));
    expect(finished.container.querySelectorAll('.st-glidebar')).toHaveLength(4);
    expect(finished.container.querySelector('.st-glide0')).toBeNull();
  });

  it('拓扑平移：空白区拖拽按画布缩放换算后回调 setPan', () => {
    const api = makeApi();
    const pub = makePub({ caseId: 'c1', t: 820, api });
    const { container } = renderOverlays(pub);
    const canvas = container.querySelector('.screen-canvas');
    canvas.getBoundingClientRect = () => ({ width: 1920, height: 1080, top: 0, left: 0 });
    const clip = container.querySelector('.st-canvasclip');
    fireEvent.pointerDown(clip, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(clip, { clientX: 160, clientY: 130 });
    expect(api.setPan).toHaveBeenCalledWith(60, 30);
    fireEvent.pointerUp(clip);
    fireEvent.pointerMove(clip, { clientX: 300, clientY: 300 });
    expect(api.setPan).toHaveBeenCalledTimes(1);
  });

  it('拓扑平移：从卡片/步骤条/平台卡按下不启动拖拽', () => {
    const api = makeApi();
    const pub = makePub({ caseId: 'c1', t: 820, api });
    const { container } = renderOverlays(pub);
    const canvas = container.querySelector('.screen-canvas');
    canvas.getBoundingClientRect = () => ({ width: 1920, height: 1080, top: 0, left: 0 });
    const clip = container.querySelector('.st-canvasclip');
    const card = container.querySelector('.fl-card');
    fireEvent.pointerDown(card, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(clip, { clientX: 160, clientY: 130 });
    expect(api.setPan).not.toHaveBeenCalled();
  });

  it('画布点击暂停/继续：仅 playing/paused 响应，且拖拽超阈值/选中文本不触发', () => {
    const api = makeApi();
    const world = foldWorld(CASES.c1, 100);
    const pub = makePub({ caseId: 'c1', t: 100, world, mode: 'playing', api });
    const { container } = renderOverlays(pub);
    const clip = container.querySelector('.st-canvasclip');
    fireEvent.pointerDown(clip, { clientX: 10, clientY: 10 });
    fireEvent.click(clip, { clientX: 12, clientY: 12 });
    expect(api.play).toHaveBeenCalledTimes(1);
    // 拖动超阈值不触发
    fireEvent.pointerDown(clip, { clientX: 10, clientY: 10 });
    fireEvent.click(clip, { clientX: 40, clientY: 10 });
    expect(api.play).toHaveBeenCalledTimes(1);
    // 选中文本不触发
    const selSpy = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => '选中' });
    fireEvent.pointerDown(clip, { clientX: 10, clientY: 10 });
    fireEvent.click(clip, { clientX: 10, clientY: 10 });
    expect(api.play).toHaveBeenCalledTimes(1);
    selSpy.mockRestore();
    // 完成态不触发
    api.play.mockClear();
    const donePub = makePub({ caseId: 'c1', t: 820, mode: 'ended', api });
    const r2 = renderOverlays(donePub);
    const clip2 = r2.container.querySelector('.st-canvasclip');
    fireEvent.pointerDown(clip2, { clientX: 10, clientY: 10 });
    fireEvent.click(clip2, { clientX: 10, clientY: 10 });
    expect(api.play).not.toHaveBeenCalled();
  });

  it('日志面板收起时不渲染日志面板；协商面板随世界态挂载', () => {
    const hidden = renderOverlays(makePub({ caseId: 'c1', world: null, logHidden: true }));
    expect(hidden.container.querySelector('.fl-logpanel')).toBeNull();
    hidden.unmount();
    const w = foldWorld(CASES.c1, 480);
    const open = renderOverlays(makePub({ caseId: 'c1', t: 480, world: w }));
    expect(open.container.querySelector('.st-neglayer')).toBeTruthy();
  });

  it('EN：房间胶囊按译名重算宽度并重居中', () => {
    const zh = renderOverlays(makePub({ caseId: 'c1', world: null }));
    const zhPills = [...zh.container.querySelectorAll('.st-roompill')].map((n) => n.style.width);
    zh.unmount();
    setLang('en');
    applyCaseGeometry('c1');
    const en = renderOverlays(makePub({ caseId: 'c1', world: null }));
    const enPills = [...en.container.querySelectorAll('.st-roompill')].map((n) => n.style.width);
    expect(enPills).not.toEqual(zhPills);
    expect(en.container.querySelectorAll('.st-roompill')).toHaveLength(5);
    setLang('zh');
    applyCaseGeometry('c1');
  });
});
