// storyline/flow —— 流式布局组件：节点卡、步骤条、工单列表、协作日志面板
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import React from 'react';
import NodeCards from '../src/storyline/flow/NodeCard';
import StepBar from '../src/storyline/flow/StepBar';
import OrderPanel from '../src/storyline/flow/OrderPanel';
import FlowLogPanel from '../src/storyline/flow/FlowLogPanel';
import LogHeader from '../src/storyline/flow/LogHeader';
import { CASES, foldWorld, initialWorld, KEY_DESCS } from '../src/storyline/cases';
import { LOGS } from '../src/storyline/roles';
import { MINI_TITLES } from '../src/storyline/flow/geometry';
import { T, setLang } from '../src/i18n';
import ZH from '../src/i18n/zh.json';
import { makePub, makeApi } from './helpers';

// 节点卡徽标文案（组件内嵌字面量，不走 i18n 键）
const RUNNING = '进行中';
const DONE = '已完成';
const PLAYING = '回放中';

afterEach(() => {
  setLang('zh');
  vi.useRealTimers();
});

describe('NodeCards（四张智能体节点卡）', () => {
  it('快照态：四卡全量呈现设计烤入状态，无徽标无描述', () => {
    const { container } = render(<NodeCards world={null} pub={makePub({ caseId: 'c1', world: null })} />);
    expect(container.querySelectorAll('.fl-card')).toHaveLength(4);
    expect(container.querySelectorAll('.fl-badge')).toHaveLength(0);
    expect(container.querySelectorAll('.fl-desc')).toHaveLength(0);
    // 标题与技能标签按词典呈现
    expect(screen.getByText(ZH['agent.waimo'] || T('agent.waimo'))).toBeInTheDocument();
    // WAIMO 第 4 槽位设计为待办 → 数字 4
    const dots = container.querySelectorAll('.fl-mini__dot');
    expect(dots.length).toBeGreaterThan(8);
  });

  it('回放态：未登场节点不渲染；进行中节点带徽标', () => {
    const world = foldWorld(CASES.c1, 200);
    const { container } = render(<NodeCards world={world} pub={makePub({ caseId: 'c1', t: 200, world })} />);
    expect(container.querySelectorAll('.fl-card')).toHaveLength(2); // WAIMO + ZX
    expect(container.querySelectorAll('.fl-badge')).toHaveLength(2);
    expect(screen.getAllByText(RUNNING)).toHaveLength(2);
  });

  it('完成态：四卡均已完成徽标、子步骤全部点亮', () => {
    const world = foldWorld(CASES.c1, 820);
    const { container } = render(<NodeCards world={world} pub={makePub({ caseId: 'c1', t: 820, world })} />);
    expect(container.querySelectorAll('.fl-card')).toHaveLength(4);
    expect(screen.getAllByText(DONE)).toHaveLength(4);
    expect(container.querySelectorAll('.fl-mini__dot')).toHaveLength(4 + 4 + 1 + 1);
  });

  it('执行中描述延迟释放：暂停态墙钟 600ms 后出现', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const world = foldWorld(CASES.c1, 24);
    const { container } = render(<NodeCards world={world} pub={makePub({ caseId: 'c1', t: 24, world, mode: 'paused' })} />);
    // 延迟期内不渲染（先看 loading 旋转）
    expect(container.querySelectorAll('.fl-desc')).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    const desc = container.querySelector('.fl-desc');
    expect(desc.textContent).toBe(T('d1.sb'));
    expect(desc.getAttribute('title')).toBe(T('d1.sb'));
    expect(desc.getAttribute('data-text')).toBeNull();
  });

  it('播放态按业务秒换算释放延迟（倍速下不缩短可见窗口）', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const world = foldWorld(CASES.c1, 24);
    const pub = makePub({ caseId: 'c1', t: 24, world, mode: 'playing', speed: 1 });
    const { container } = render(<NodeCards world={world} pub={pub} />);
    // 1x：rate = 1/0.25 = 4 → 500/4 = 125ms
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('.fl-desc').textContent).toBe(T('d1.sb'));
  });

  it('关键子步骤结果描述带强调样式与同文案覆层数据', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const world = foldWorld(CASES.c1, 600);
    expect(KEY_DESCS.has(world.desc.ZX)).toBe(true);
    const pub = makePub({ caseId: 'c1', t: 600, world, mode: 'paused' });
    const { container } = render(<NodeCards world={world} pub={pub} />);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    const desc = container.querySelector('.fl-desc--key');
    expect(desc).toBeTruthy();
    expect(desc.getAttribute('data-text')).toBe(T(world.desc.ZX));
  });

  it('描述淡出期：无执行中子步骤时最近完成子步骤保持 loading', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const withDesc = foldWorld(CASES.c1, 740);
    const world = foldWorld(CASES.c1, 764); // desc 被清除
    const pub = makePub({ caseId: 'c1', t: 740, world: withDesc, mode: 'paused' });
    const { container, rerender } = render(<NodeCards world={withDesc} pub={pub} />);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(container.querySelector('.fl-desc').textContent).toBe(T('d1.fix'));
    const pub2 = { ...pub, t: 764 };
    rerender(<NodeCards world={world} pub={pub2} />);
    // 进入淡出期（out）：WAIMO 最近完成子步骤（索引 2）保持执行中样式
    const active = container.querySelectorAll('.fl-mini__title--active');
    expect(active.length).toBeGreaterThanOrEqual(1);
    expect(active[0].textContent).toBe(T(MINI_TITLES.WAIMO[2]));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(container.querySelector('.fl-desc')).toBeNull();
  });

  it('EN 双词技能标签纵向堆叠换行', () => {
    setLang('en');
    const { container } = render(<NodeCards world={null} pub={makePub({ caseId: 'c1', world: null })} />);
    const wrapped = container.querySelectorAll('.fl-pill--wrap');
    expect(wrapped.length).toBeGreaterThan(0);
    expect(wrapped[0].querySelectorAll('.fl-pill__line').length).toBeGreaterThan(1);
    setLang('zh');
  });
});

describe('StepBar（七枚步骤 chip）', () => {
  it('快照态：七枚全部呈现且为完成态，展示步骤名与标称时长', () => {
    const pub = makePub({ caseId: 'c1', world: null });
    const { container } = render(<StepBar world={null} pub={pub} />);
    const chips = container.querySelectorAll('.fl-chip');
    expect(chips).toHaveLength(7);
    expect(chips[0].querySelector('.fl-chip__name').textContent).toBe(T(CASES.c1.steps[0]));
    expect(chips[0].querySelector('.fl-chip__dur').textContent).toBe(T(CASES.c1.bdur[0]));
  });

  it('回放态：未执行到的步骤不渲染，执行中步骤带高亮类', () => {
    const world = foldWorld(CASES.c1, 100);
    const pub = makePub({ caseId: 'c1', t: 100, world });
    const { container } = render(<StepBar world={world} pub={pub} />);
    expect(container.querySelectorAll('.fl-chip')).toHaveLength(3);
    expect(container.querySelectorAll('.fl-chip--active')).toHaveLength(1);
  });

  it('点击 chip 从该步骤回放', () => {
    const api = makeApi();
    const world = foldWorld(CASES.c1, 100);
    const { container } = render(<StepBar world={world} pub={makePub({ caseId: 'c1', t: 100, world, api })} />);
    fireEvent.click(container.querySelectorAll('.fl-chip')[1]);
    expect(api.replayStep).toHaveBeenCalledWith(1);
  });

  it('全部步骤未执行时不渲染', () => {
    const world = initialWorld(CASES.c1);
    const { container } = render(<StepBar world={world} pub={makePub({ caseId: 'c1', t: 0, world })} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('OrderPanel（工单列表 + 详情弹窗）', () => {
  const pubOf = (over = {}) => makePub({ caseId: 'c1', t: 100, ...over });

  it('列表收起时不渲染', () => {
    const { container } = render(<OrderPanel pub={pubOf({ ordersHidden: true })} />);
    expect(container.innerHTML).toBe('');
  });

  it('渲染两张真卡（案二在前）+ 五张静态卡，收起把手可点', () => {
    const api = makeApi();
    const { container } = render(<OrderPanel pub={pubOf({ api, world: null })} />);
    expect(container.querySelectorAll('.fl-order')).toHaveLength(7);
    expect(container.querySelectorAll('.fl-order--static')).toHaveLength(5);
    const cards = container.querySelectorAll('.fl-order:not(.fl-order--static)');
    expect(cards[0].querySelector('.fl-order__no').textContent).toBe(CASES.c2.orderNo);
    expect(cards[1].querySelector('.fl-order__no').textContent).toBe(CASES.c1.orderNo);
    fireEvent.click(container.querySelector('.fl-ordertab'));
    expect(api.toggleOrders).toHaveBeenCalled();
  });

  it('选中卡显示对勾角标；回放中显示「回放中」胶囊，完成态显示「已完成」', () => {
    const world = foldWorld(CASES.c1, 100);
    const { container, unmount } = render(<OrderPanel pub={pubOf({ world, caseId: 'c1' })} />);
    expect(container.querySelectorAll('.fl-order__check')).toHaveLength(1);
    const pills = [...container.querySelectorAll('.fl-order__pill')].map((n) => n.textContent);
    expect(pills[0]).toBe(T('lp.done'));
    expect(pills[1]).toBe(PLAYING);
    unmount();
    const done = foldWorld(CASES.c1, 820);
    const r2 = render(<OrderPanel pub={pubOf({ world: done })} />);
    expect([...r2.container.querySelectorAll('.fl-order__pill')][0].textContent).toBe(T('lp.done'));
  });

  it('搜索过滤只保留命中的工单卡（静态卡不受影响）', () => {
    const { container } = render(<OrderPanel pub={pubOf({ world: null, search: '医院' })} />);
    expect(container.querySelectorAll('.fl-order:not(.fl-order--static)')).toHaveLength(1);
    expect(container.querySelector('.fl-order__no').textContent).toBe(CASES.c1.orderNo);
  });

  it('整卡点击切换案例；拖动超阈值不触发', () => {
    const api = makeApi();
    const { container } = render(<OrderPanel pub={pubOf({ api, world: null })} />);
    const card = container.querySelectorAll('.fl-order:not(.fl-order--static)')[1];
    fireEvent.pointerDown(card, { clientX: 100, clientY: 100 });
    fireEvent.click(card, { clientX: 140, clientY: 100 });
    expect(api.selectCase).not.toHaveBeenCalled();
    fireEvent.pointerDown(card, { clientX: 100, clientY: 100 });
    fireEvent.click(card, { clientX: 101, clientY: 101 });
    expect(api.selectCase).toHaveBeenCalledWith('c1');
  });

  it('静态卡不可点击切换案例', () => {
    const api = makeApi();
    const { container } = render(<OrderPanel pub={pubOf({ api, world: null })} />);
    fireEvent.click(container.querySelector('.fl-order--static'));
    expect(api.selectCase).not.toHaveBeenCalled();
  });

  it('详情按钮开合弹窗且不触发整卡切案', () => {
    const api = makeApi();
    const { container } = render(<OrderPanel pub={pubOf({ api, world: null })} />);
    const detailBtn = container.querySelectorAll('.fl-order__detail')[0];
    fireEvent.click(detailBtn);
    expect(api.setOrderDetail).toHaveBeenCalledWith('c2');
    expect(api.selectCase).not.toHaveBeenCalled();
    // 已展开时再点 → 收起
    api.setOrderDetail.mockClear();
    const r2 = render(<OrderPanel pub={pubOf({ api, world: null, orderDetail: 'c2' })} />);
    fireEvent.click(r2.container.querySelectorAll('.fl-order__detail')[0]);
    expect(api.setOrderDetail).toHaveBeenCalledWith(null);
    expect(r2.container.querySelector('.fl-order__detail--open')).toBeTruthy();
  });

  it('详情弹窗：真卡数据全表单化呈现，遮罩/关闭按钮关闭', () => {
    const api = makeApi();
    const { container } = render(<OrderPanel pub={pubOf({ api, world: null, orderDetail: 'c1' })} />);
    const modal = container.querySelector('.wom');
    expect(modal).toBeTruthy();
    const rows = container.querySelectorAll('.wo-row');
    expect(rows.length).toBe(9);
    expect(within(modal).getByText(CASES.c1.orderNo)).toBeInTheDocument();
    expect(within(modal).getByText(T('om.title'))).toBeInTheDocument();
    expect(within(modal).getByText(CASES.c1.customer)).toBeInTheDocument();
    // 面板内点击不关闭（stopPropagation）
    fireEvent.click(modal);
    expect(api.setOrderDetail).not.toHaveBeenCalled();
    // × 关闭
    fireEvent.click(container.querySelector('.wom-close'));
    expect(api.setOrderDetail).toHaveBeenCalledWith(null);
    // 遮罩点击关闭
    api.setOrderDetail.mockClear();
    fireEvent.click(container.querySelector('.wom-backdrop'));
    expect(api.setOrderDetail).toHaveBeenCalledWith(null);
  });

  it('静态工单详情弹窗按静态数据呈现', () => {
    const api = makeApi();
    const { container } = render(<OrderPanel pub={pubOf({ api, world: null, orderDetail: 's5' })} />);
    expect(within(container.querySelector('.wom')).getByText('WO-20261022-1968')).toBeInTheDocument();
    expect(within(container.querySelector('.wom')).getByText('30122046287')).toBeInTheDocument();
    expect(within(container.querySelector('.wom')).getByText('翠湖区')).toBeInTheDocument();
  });

  it('回放中选中卡的详情状态显示「回放中」', () => {
    const world = foldWorld(CASES.c1, 100);
    const { container } = render(<OrderPanel pub={pubOf({ world, caseId: 'c1', orderDetail: 'c1' })} />);
    const values = [...container.querySelectorAll('.wo-value')].map((n) => n.textContent);
    expect(values[values.length - 1]).toBe('回放中');
  });
});

describe('FlowLogPanel（可拖拽调高的协作日志面板）', () => {
  const withCanvas = (ui) => {
    const r = render(<div className="screen-canvas">{ui}</div>);
    r.container.querySelector('.screen-canvas').getBoundingClientRect = () => ({
      width: 1920, height: 1080, top: 0, left: 0, right: 1920, bottom: 1080, x: 0, y: 0,
    });
    return r;
  };

  it('日志收起时不渲染', () => {
    const { container } = render(<FlowLogPanel pub={makePub({ logHidden: true })} />);
    expect(container.innerHTML).toBe('');
  });

  it('完成态渲染全量日志、计数与标题', () => {
    const pub = makePub({ caseId: 'c1', world: null });
    const { container } = withCanvas(<FlowLogPanel pub={pub} />);
    expect(container.querySelectorAll('.st-lrow')).toHaveLength(10);
    expect(screen.getByText(T('log.title'))).toBeInTheDocument();
    expect(container.querySelector('.fl-loghead__count').textContent).toBe(T('10条'));
  });

  it('回放态日志条数跟随世界态', () => {
    const world = foldWorld(CASES.c1, 200);
    const { container } = withCanvas(<FlowLogPanel pub={makePub({ caseId: 'c1', t: 200, world })} />);
    expect(container.querySelectorAll('.st-lrow')).toHaveLength(2);
    expect(container.querySelector('.fl-loghead__count').textContent).toBe(T('2条'));
  });

  it('拖拽顶缘调整面板高度（位移 >3px 视为拖拽）', () => {
    const api = makeApi();
    const pub = makePub({ caseId: 'c1', world: null, api });
    const { container } = withCanvas(<FlowLogPanel pub={pub} />);
    const drag = container.querySelector('.fl-logdrag');
    fireEvent.pointerDown(drag, { clientY: 882, pointerId: 1 });
    fireEvent.pointerMove(drag, { clientY: 882 });
    expect(api.setLogH).not.toHaveBeenCalled();
    fireEvent.pointerMove(drag, { clientY: 782 });
    expect(api.setLogH).toHaveBeenCalled();
    expect(api.setLogH.mock.calls[0][0]).toBeCloseTo(1080 - 782, 6);
    fireEvent.pointerUp(drag);
  });

  it('把手点击收起（未拖动）；拖高后把手点击回默认高度', () => {
    const api = makeApi();
    const pub = makePub({ caseId: 'c1', world: null, api });
    const { container } = withCanvas(<FlowLogPanel pub={pub} />);
    const tab = container.querySelector('.fl-logtab');
    fireEvent.pointerDown(tab, { clientY: 882, pointerId: 1 });
    fireEvent.pointerUp(tab);
    fireEvent.click(tab);
    expect(api.toggleLog).toHaveBeenCalledTimes(1);
    expect(tab.getAttribute('title')).toBe(T('log.collapse'));
    // 拖高后标题提示改为回默认位置
    api.toggleLog.mockClear();
    const { container: c2 } = withCanvas(<FlowLogPanel pub={{ ...pub, logH: 600 }} />);
    const tab2 = c2.querySelector('.fl-logtab');
    expect(tab2.getAttribute('title')).toBe(T('log.resetPos'));
    fireEvent.pointerDown(tab2, { clientY: 500, pointerId: 1 });
    fireEvent.pointerMove(tab2, { clientY: 400 });
    fireEvent.pointerUp(tab2);
    fireEvent.click(tab2);
    expect(api.toggleLog).not.toHaveBeenCalled();
  });

  it('左栏收起时面板左向拉伸（右缘 1920 锚定）', () => {
    const open = withCanvas(<FlowLogPanel pub={makePub({ world: null })} />);
    const openStyle = open.container.querySelector('.fl-logpanel').style;
    open.unmount();
    const hidden = withCanvas(<FlowLogPanel pub={makePub({ world: null, ordersHidden: true })} />);
    const hiddenStyle = hidden.container.querySelector('.fl-logpanel').style;
    expect(parseFloat(openStyle.width)).toBeGreaterThan(0);
    expect(parseFloat(hiddenStyle.width)).toBeGreaterThan(parseFloat(openStyle.width));
    expect(parseFloat(hiddenStyle.left)).toBeLessThan(parseFloat(openStyle.left));
  });
});

describe('LogHeader（日志面板头，历史版本组件）', () => {
  it('收起态不渲染；展开态渲染标题与实时计数', () => {
    const { container } = render(<LogHeader pub={makePub({ logHidden: true })} />);
    expect(container.innerHTML).toBe('');
    const r = render(<LogHeader pub={makePub({ caseId: 'c2', world: null })} />);
    expect(r.getByText(T('log.title'))).toBeInTheDocument();
    expect(r.container.querySelector('.fl-loghead__count').textContent).toBe(T('15条'));
    const left = parseFloat(r.container.querySelector('.fl-loghead').style.left) * 16;
    expect(left).toBeGreaterThan(LOGS.panelBox.x);
  });

  it('回放态计数跟随世界态、左栏收起时左移展宽', () => {
    const world = foldWorld(CASES.c2, 500);
    const r = render(<LogHeader pub={makePub({ caseId: 'c2', t: 500, world })} />);
    expect(parseFloat(r.container.querySelector('.fl-loghead').style.width)).toBeGreaterThan(0);
    const r2 = render(<LogHeader pub={makePub({ caseId: 'c2', t: 500, world, ordersHidden: true })} />);
    const openLeft = parseFloat(r.container.querySelector('.fl-loghead').style.left);
    const hidLeft = parseFloat(r2.container.querySelector('.fl-loghead').style.left);
    expect(hidLeft).toBeLessThan(openLeft);
  });
});
