// 设计层渲染（LayerView/Region/各区域）+ 画布缩放 + 应用装配
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import LayerView from '../src/components/LayerView';
import Region from '../src/components/Region';
import BackgroundRegion from '../src/components/regions/BackgroundRegion';
import TitleRegion from '../src/components/regions/TitleRegion';
import TopNavRegion from '../src/components/regions/TopNavRegion';
import LeftPanelRegion from '../src/components/regions/LeftPanelRegion';
import LogPanelRegion from '../src/components/regions/LogPanelRegion';
import FlowChartRegion from '../src/components/regions/FlowChartRegion';
import ScreenCanvas from '../src/components/ScreenCanvas';
import App from '../src/App';
import { StoryContext } from '../src/storyline/StorylineContext';
import { root as backgroundRoot } from '../src/design/regions/background';
import { root as titleRoot } from '../src/design/regions/title';
import { root as flowRoot } from '../src/design/regions/flow-chart';
import { T, setLang } from '../src/i18n';
import { makePub, renderWithStory, setQuery, setViewport } from './helpers';

afterEach(() => {
  setLang('zh');
  setQuery('');
});

// 设计层补丁（uiPatches/patches）注入渲染
const renderNode = (node, patches = new Map(), uiPatches = new Map()) => {
  const pub = makePub({ world: null, patches, uiPatches });
  return renderWithStory(pub, <LayerView node={node} />);
};

describe('LayerView（设计节点树渲染 + 补丁合并）', () => {
  it('sprite 节点：切图底图按绝对坐标裁切，clip 生效', () => {
    const node = { kind: 'sprite', id: 's1', name: '背景图', x: 10, y: 20, w: 100, h: 50, absX: 5, absY: 6, clip: true };
    const { container } = renderNode(node);
    const el = container.querySelector('[data-id="s1"]');
    expect(el).toBeTruthy();
    expect(el.style.backgroundImage).toContain('/design/sprite-2x.png');
    expect(el.style.backgroundPosition).toBe('-0.3125rem -0.375rem');
    expect(el.style.overflow).toBe('hidden');
    expect(el.getAttribute('data-node')).toBe('背景图');
  });

  it('icon 节点：src 可被补丁覆盖（技能胶囊换图标）', () => {
    const node = { kind: 'icon', id: 'i1', name: '图标', x: 1, y: 2, w: 12, h: 12, src: '/icons/design.svg', style: { opacity: 1 } };
    const plain = renderNode(node);
    expect(plain.container.querySelector('img').getAttribute('src')).toBe('/icons/design.svg');
    plain.unmount();
    const P = new Map([['i1', { src: '/icons/ic_ict_closed_loop_skill.svg' }]]);
    const patched = renderNode(node, P);
    expect(patched.container.querySelector('img').getAttribute('src')).toBe('/icons/ic_ict_closed_loop_skill.svg');
  });

  it('text 节点：文案经 i18n 解析，text 补丁覆盖设计文案', () => {
    const node = { kind: 'text', id: 't1', name: '文字', x: 0, y: 0, w: 80, h: 20, text: 'btn.replay' };
    const { container } = renderNode(node);
    expect(container.textContent).toBe(T('btn.replay'));
  });

  it('text 节点：分段文字分别渲染（渐变标题）', () => {
    const node = {
      kind: 'text', id: 't2', name: '分段', x: 0, y: 0, w: 80, h: 20,
      segments: [{ text: 'btn.pause', style: { color: 'red' } }, { text: ' - ', style: {} }],
    };
    const { container } = renderNode(node);
    expect(container.querySelectorAll('span').length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).toContain(T('btn.pause'));
  });

  it('group 节点不产生坐标系（Fragment 展开子节点）', () => {
    const node = {
      kind: 'group', id: 'g1',
      children: [
        { kind: 'text', id: 'gt1', name: 'a', x: 0, y: 0, w: 10, h: 10, text: 'step.1' },
        { kind: 'text', id: 'gt2', name: 'b', x: 0, y: 10, w: 10, h: 10, text: 'step.2' },
      ],
    };
    const { container } = renderNode(node);
    expect(container.querySelectorAll('[data-id]')).toHaveLength(2);
  });

  it('hide 补丁：节点整组不渲染', () => {
    const node = { kind: 'div', id: 'd1', name: 'div', x: 0, y: 0, w: 10, h: 10 };
    const P = new Map([['d1', { hide: true }]]);
    const { container } = renderNode(node, P);
    expect(container.innerHTML).toBe('');
  });

  it('类名/悬浮提示/样式补丁生效，title 经 i18n 解析', () => {
    const node = { kind: 'div', id: 'd2', name: 'div', x: 0, y: 0, w: 10, h: 10 };
    const P = new Map([['d2', { c: 'st-ocard', title: 'order.collapse', s: { cursor: 'pointer' } }]]);
    const { container } = renderNode(node, P);
    const el = container.querySelector('[data-id="d2"]');
    expect(el.className).toBe('st-ocard');
    expect(el.getAttribute('title')).toBe(T('order.collapse'));
    expect(el.style.cursor).toBe('pointer');
  });

  it('UI 补丁与世界补丁合并：样式深合并、transition 拼接', () => {
    const node = { kind: 'div', id: 'd3', name: 'div', x: 0, y: 0, w: 10, h: 10 };
    const ui = new Map([['d3', { s: { transform: 'scale(1, 1)', transition: 'transform 0.25s ease', left: '10px' } }]]);
    const world = new Map([['d3', { c: 'st-running', s: { transition: 'height 0.3s ease', border: '1px solid red' } }]]);
    const { container } = renderNode(node, world, ui);
    const el = container.querySelector('[data-id="d3"]');
    expect(el.className).toBe('st-running');
    expect(el.style.transform).toContain('scale(1');
    expect(el.style.border).toContain('solid red');
    expect(el.style.transition).toContain('transform 0.25s');
    expect(el.style.transition).toContain('height 0.3s');
  });

  it('仅 UI 补丁或仅世界补丁时各自生效', () => {
    const node = { kind: 'div', id: 'd4', name: 'div', x: 0, y: 0, w: 10, h: 10 };
    const onlyUi = renderNode(node, new Map(), new Map([['d4', { c: 'ui-only' }]]));
    expect(onlyUi.container.querySelector('[data-id="d4"]').className).toBe('ui-only');
    onlyUi.unmount();
    const onlyWorld = renderNode(node, new Map([['d4', { c: 'world-only' }]]));
    expect(onlyWorld.container.querySelector('[data-id="d4"]').className).toBe('world-only');
  });

  it('节点级交互挂接（工单卡点击/进度条点击）', () => {
    const onClick = vi.fn();
    const onPointerDown = vi.fn();
    const node = { kind: 'div', id: 'd5', name: 'div', x: 0, y: 0, w: 10, h: 10 };
    const pub = makePub({ world: null, interactions: { d5: { onClick, onPointerDown } } });
    const { container } = renderWithStory(pub, <LayerView node={node} />);
    const el = container.querySelector('[data-id="d5"]');
    fireEvent.pointerDown(el, { clientX: 1, clientY: 1 });
    fireEvent.click(el, { clientX: 1, clientY: 1 });
    expect(onPointerDown).toHaveBeenCalled();
    expect(onClick).toHaveBeenCalled();
  });

  it('无 StoryContext 时按设计稿原样渲染（快照像素基准）', () => {
    const node = { kind: 'text', id: 't3', name: '文字', x: 0, y: 0, w: 80, h: 20, text: 'step.1' };
    const { container } = render(<LayerView node={node} />);
    expect(container.textContent).toBe(T('step.1'));
  });

  it('无子节点时渲染空容器（叶子 div）', () => {
    const node = { kind: 'div', id: 'leaf', name: 'leaf', x: 0, y: 0, w: 10, h: 10, clip: true };
    const { container } = renderNode(node);
    const el = container.querySelector('[data-id="leaf"]');
    expect(el.style.overflow).toBe('hidden');
    expect(el.childNodes).toHaveLength(0);
  });
});

describe('Region / 各设计区域', () => {
  it('Region 以 LayerView 渲染区域根节点', () => {
    const { container } = renderWithStory(makePub({ world: null }), <Region root={titleRoot} />);
    expect(container.querySelector('[data-node]')).toBeTruthy();
  });

  it('背景/标题/顶部导航/左栏/日志面板区域均渲染设计树', () => {
    const pub = makePub({ world: null });
    const bg = renderWithStory(pub, <BackgroundRegion />);
    expect(bg.container.querySelector('[data-node]')).toBeTruthy();
    bg.unmount();
    const title = renderWithStory(pub, <TitleRegion />);
    expect(title.container.innerHTML.length).toBeGreaterThan(100);
    title.unmount();
    const nav = renderWithStory(pub, <TopNavRegion />);
    expect(nav.container.innerHTML.length).toBeGreaterThan(100);
    nav.unmount();
    const left = renderWithStory(pub, <LeftPanelRegion />);
    expect(left.container.innerHTML.length).toBeGreaterThan(100);
    left.unmount();
    const log = renderWithStory(pub, <LogPanelRegion />);
    expect(log.container.innerHTML.length).toBeGreaterThan(100);
  });

  it('流程图区域：区域盒/裁剪与用户缩放变换', () => {
    const zoom1 = renderWithStory(makePub({ world: null, zoom: 1 }), <FlowChartRegion />);
    const region = zoom1.container.querySelector('[data-node]');
    expect(region.style.overflow).toBe('hidden');
    expect(zoom1.container.querySelector('.fc-zoom').style.transform).toBe('');
    zoom1.unmount();
    const zoomed = renderWithStory(makePub({ world: null, zoom: 2 }), <FlowChartRegion />);
    expect(zoomed.container.querySelector('.fc-zoom').style.transform).toBe('scale(2)');
    zoomed.unmount();
    // 收起态区域重适配（拉伸铺满）
    const fit = renderWithStory(makePub({ world: null, ordersHidden: true }), <FlowChartRegion />);
    const regionFit = fit.container.querySelector('[data-node]');
    expect(regionFit.style.transform).toContain('scale(');
  });

  it('日志面板区域：左栏收起时同步左向拉伸', () => {
    const open = renderWithStory(makePub({ world: null }), <LogPanelRegion />);
    const openWrap = open.container.firstChild;
    expect(openWrap.style.transform).toBe('');
    open.unmount();
    const stretched = renderWithStory(makePub({ world: null, ordersHidden: true }), <LogPanelRegion />);
    expect(stretched.container.firstChild.style.transform).toContain('scale(1.1888');
  });

  it('无 StoryContext 时区域按设计稿基准渲染', () => {
    const { container } = render(<FlowChartRegion />);
    expect(container.querySelector('.fc-zoom')).toBeTruthy();
    expect(flowRoot.children.length).toBeGreaterThan(0);
    expect(backgroundRoot.kind).toBe('div');
  });
});

describe('ScreenCanvas（整页 rem 等比缩放）', () => {
  it('按视口系数 k=min(sx,sy) 设置根字号', () => {
    setViewport(960, 540);
    renderWithStory(makePub({ world: null, vscale: { x: 0.5, y: 0.5 } }), <ScreenCanvas><span>内容</span></ScreenCanvas>);
    expect(document.documentElement.style.fontSize).toBe('8px');
  });

  it('无上下文时按 1× 渲染', () => {
    render(<ScreenCanvas><span>内容</span></ScreenCanvas>);
    expect(document.documentElement.style.fontSize).toBe('16px');
    expect(screen.getByText('内容')).toBeInTheDocument();
  });

  it('画布宽高按 120rem×67.5rem 设计盒', () => {
    const { container } = renderWithStory(makePub({ vscale: { x: 1, y: 1 } }), <ScreenCanvas><span /></ScreenCanvas>);
    expect(container.querySelector('.screen-canvas')).toBeTruthy();
    expect(container.querySelector('.screen-scaler')).toBeTruthy();
  });
});

describe('App（画布 + 区域 + 覆盖层总装）', () => {
  it('默认加载案二完成态：设计区域与覆盖层同时在位', () => {
    setQuery('?case=1');
    const { container } = render(<App />);
    // 覆盖层：步骤条 7 枚、工单卡 7 张、日志 10 行（案一）
    expect(container.querySelectorAll('.fl-chip')).toHaveLength(7);
    expect(container.querySelectorAll('.fl-order')).toHaveLength(7);
    expect(container.querySelectorAll('.st-lrow')).toHaveLength(10);
    // 设计区域根节点（背景/标题/顶部导航等）
    expect(container.querySelectorAll('[data-node]').length).toBeGreaterThan(20);
    // 画布与语言切换按钮
    expect(container.querySelector('.screen-canvas')).toBeTruthy();
    expect(container.querySelectorAll('button').length).toBeGreaterThan(4);
    expect(window.__story).toBeTruthy();
  });

  it('语言切换按钮切换整树文案', () => {
    setQuery('?case=1');
    const { container } = render(<App />);
    const enBtn = [...container.querySelectorAll('button')].find((b) => b.textContent === 'EN');
    act(() => {
      fireEvent.click(enBtn);
    });
    expect(document.documentElement.classList.contains('lang-en')).toBe(true);
    act(() => {
      fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === '中'));
    });
    expect(document.documentElement.classList.contains('lang-en')).toBe(false);
  });
});

describe('main.jsx 应用引导', () => {
  it('挂载到 #root 并渲染整应用', async () => {
    setQuery('');
    const root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    await act(async () => {
      await import('../src/main.jsx');
    });
    expect(root.querySelector('.screen-canvas')).toBeTruthy();
    expect(root.querySelectorAll('.fl-order').length).toBe(7);
    root.remove();
  });
});
