// roles.js —— 语义角色注册表：适配系数 / 覆盖层变换 / 连线路径重映射 /
// 工单搜索筛选 / UI 补丁 / 世界态补丁
import { describe, it, expect } from 'vitest';
import {
  CARDS, CHEVRONS, LINES, LOGS, ORDERS, ORDER_SLOT, ZOOM, ROOMS,
  fitFactors, viewFactors, totalFactors, regionFitStyle, overlayFitStyle, overlayZoomStyle,
  logFitStyle, logStretchX, overlayFitParams, satCssStyle, satSvgTransform, pillCounterTransform,
  remapPathEnds, pathLength, orderMatches, statusMatches, orderVisible,
  ORDER_STATUS_OPTIONS, buildUiPatches, buildPatches,
} from '../src/storyline/roles';
import { CASES, foldWorld, initialWorld } from '../src/storyline/cases';
import { FLOWS } from '../src/storyline/paths';

const ctxBase = {
  caseId: 'c1', mode: 'ended', t: 0, speed: 1, zoom: 1, logLive: true, logHidden: false,
  ordersHidden: false, vscale: { x: 1, y: 1 }, search: '', status: '全部状态',
};

const ctxOf = (over = {}) => ({ ...ctxBase, ...over });

describe('适配系数与样式', () => {
  it('默认展开态系数恒 1，样式为 undefined', () => {
    const ctx = ctxOf();
    expect(fitFactors(ctx)).toEqual({ fx: 1, fy: 1 });
    expect(viewFactors(ctx)).toEqual({ sx: 1, sy: 1 });
    expect(totalFactors(ctx)).toEqual({ fx: 1, fy: 1 });
    expect(regionFitStyle(ctx)).toBeUndefined();
    expect(overlayFitStyle(ctx)).toBeUndefined();
    expect(overlayZoomStyle(ctx)).toBeUndefined();
    expect(logFitStyle(ctx, 0)).toBeUndefined();
    expect(pillCounterTransform(ctx, LINES['waimo-zx-task'].pillBox)).toBeUndefined();
  });

  it('左栏收起：横向拉伸，锚点右缘 1920', () => {
    const ctx = ctxOf({ ordersHidden: true });
    const fx = 1920 / 1615;
    expect(fitFactors(ctx).fx).toBeCloseTo(fx, 10);
    expect(regionFitStyle(ctx)).toEqual({
      transform: 'scale(' + fx + ', 1)', transformOrigin: '1615px 0px',
    });
    expect(overlayFitStyle(ctx).transformOrigin).toBe('1920px 48px');
    expect(logFitStyle(ctx, 305)).toEqual({
      transform: 'scale(' + fx + ', 1)', transformOrigin: '1615px 0px',
    });
    // 映射：x=1920 不动，x=305 → 1920 + (305−1920)×fx
    expect(logStretchX(ctx, 1920)).toBe(1920);
    expect(logStretchX(ctx, 305)).toBeCloseTo(1920 + (305 - 1920) * fx, 6);
    expect(logStretchX(ctxOf(), 305)).toBe(305);
  });

  it('日志面板收起：纵向拉伸，锚点上缘 48', () => {
    const ctx = ctxOf({ logHidden: true });
    expect(fitFactors(ctx).fy).toBeCloseTo(1032 / 845, 10);
    expect(overlayFitStyle(ctx).transform).toContain('scale(1, ');
  });

  it('用户缩放：绕画布中心缩放', () => {
    const ctx = ctxOf({ zoom: 1.5 });
    expect(overlayZoomStyle(ctx)).toEqual({
      transform: 'scale(1.5)', transformOrigin: '1112.5px 470.5px',
    });
  });

  it('overlayFitParams：z=1 且 f=1 退化为绕锚点 F；z≠1 为绕画布中心 Z', () => {
    const plain = overlayFitParams(ctxOf());
    expect(plain).toEqual({ zx: 1, zy: 1, ox: 1920, oy: 48 });
    const zoomed = overlayFitParams(ctxOf({ zoom: 2 }));
    expect(zoomed.zx).toBe(2);
    expect(zoomed.zy).toBe(2);
    expect(zoomed.ox).toBeCloseTo(1112.5, 6);
    expect(zoomed.oy).toBeCloseTo(470.5, 6);
    const fit = overlayFitParams(ctxOf({ ordersHidden: true, logHidden: true }));
    expect(fit.zx).toBeCloseTo(1920 / 1615, 10);
    expect(fit.zy).toBeCloseTo(1032 / 845, 10);
    // 复合（收起 + 缩放）：系数相乘
    const both = overlayFitParams(ctxOf({ ordersHidden: true, zoom: 1.25 }));
    expect(both.zx).toBeCloseTo((1920 / 1615) * 1.25, 10);
  });

  it('satCssStyle：以集群中心为原点反向缩放', () => {
    const ctx = ctxOf({ ordersHidden: true });
    const s = satCssStyle(ctx, { x: 100, y: 200, w: 10, h: 10 }, { x: 130, y: 190 });
    expect(s.transform).toContain('scale(' + 1615 / 1920);
    expect(s.transformOrigin).toBe('30px -10px');
    expect(s.transition).toContain('transform');
    expect(satCssStyle(ctxOf(), { x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0 }).transform).toBe('scale(1, 1)');
  });

  it('satSvgTransform：展开态退化为 translate(设计坐标)', () => {
    const t = satSvgTransform(ctxOf(), { x: 10, y: 20, w: 14, h: 14 }, { x: 500, y: 600 });
    expect(t).toBe('translate(10px, 20px) scale(1, 1)');
    const t2 = satSvgTransform(ctxOf({ ordersHidden: true }), { x: 10, y: 20, w: 14, h: 14 }, { x: 500, y: 600 });
    expect(t2).toContain('scale(' + Math.round((1615 / 1920) * 1e5) / 1e5);
    expect(t2).not.toBe(t);
  });

  it('pillCounterTransform：拉伸时以胶囊中心反向缩放', () => {
    const box = { x: 100, y: 200, w: 52, h: 24 };
    const t = pillCounterTransform(ctxOf({ ordersHidden: true }), box);
    expect(t).toContain('translate(126px, 212px)');
    expect(t).toContain('translate(-126px, -212px)');
    expect(pillCounterTransform(null, box)).toBeUndefined();
  });
});

describe('remapPathEnds（连线端点重映射）', () => {
  const ctx = ctxOf({ ordersHidden: true });

  it('无上下文或恒等系数时原样返回', () => {
    const d = 'M481 532.5H717';
    expect(remapPathEnds(null, d, 'LC', 'WAIMO')).toBe(d);
    expect(remapPathEnds(ctxOf(), d, 'LC', 'WAIMO')).toBe(d);
  });

  it('水平末段：末端点取目标轴分量，拐角段吸收正交分量', () => {
    // 末段 H，前一段为 M（单段水平线）
    const a = remapPathEnds(ctx, 'M481 532.5H717', 'LC', 'WAIMO');
    expect(a.startsWith('M')).toBe(true);
    expect(a).toMatch(/^M[\d.\- ]+H[\d.\- ]+$/);
    // 末段 H，前一段 V：前段 y 吸收末端纵向位移
    const b = remapPathEnds(ctx, 'M0 0V10H20', 'LC', 'ZX');
    expect(b).toMatch(/V/);
    // 末段 V，前一段 H
    const c = remapPathEnds(ctx, 'M0 0H10V20', 'ZX', 'YD');
    expect(c).toMatch(/H/);
  });

  it('末段为 Q/L/M 时端点整体平移', () => {
    // 末段 V，前段 Q
    const a = remapPathEnds(ctx, 'M0 0H10Q15 10 15 20V30', 'LC', 'ZX');
    expect(a).toMatch(/Q/);
    // 末段 Q
    const b = remapPathEnds(ctx, 'M0 0H10Q15 10 15 20', 'LC', 'ZX');
    expect(b).toMatch(/Q[\d.\- ]+[\d.\- ]+$/);
    // 末段 L
    const c = remapPathEnds(ctx, 'M0 0H10L20 20', 'LC', 'ZX');
    expect(c).toMatch(/L[\d.\- ]+$/);
    // 末段 H，前段 Q
    const d = remapPathEnds(ctx, 'M0 0V10Q5 15 10 15H20', 'LC', 'ZX');
    expect(d).toMatch(/Q/);
    // 末段 V，前段 L
    const e = remapPathEnds(ctx, 'M0 0H10L15 20V30', 'LC', 'ZX');
    expect(e).toMatch(/L/);
  });

  it('单段路径（仅 M）末端点取目标端点', () => {
    const out = remapPathEnds(ctx, 'M10 20', 'LC', 'ZX');
    expect(out).toMatch(/^M[\d.\- ]+$/);
    expect(out).not.toBe('M10 20');
  });

  it('无末端锚点时只重映射首点；空路径返回空串', () => {
    expect(remapPathEnds(ctx, 'M10 20H30', 'LC', null)).toMatch(/^M/);
    expect(remapPathEnds(ctx, '', 'LC', 'ZX')).toBe('');
  });

  it('真实设计路径全部可重映射为合法命令序列', () => {
    for (const key of Object.keys(FLOWS)) {
      const f = FLOWS[key];
      const out = remapPathEnds(ctx, f.d, f.src, f.dst);
      expect(out).toMatch(/^M/);
      expect(out).toMatch(/^[MHVQL0-9.\- ]+$/);
    }
  });
});

describe('pathLength', () => {
  it('折线长度：H/V/L 取欧氏距离，Q 取弦长', () => {
    expect(pathLength('M0 0H100')).toBeCloseTo(100, 6);
    expect(pathLength('M0 0V50')).toBeCloseTo(50, 6);
    expect(pathLength('M0 0L30 40')).toBeCloseTo(50, 6);
    expect(pathLength('M0 0H10V10')).toBeCloseTo(20, 6);
    // Q: 弦长 50（3-4-5）
    expect(pathLength('M0 0Q15 20 30 40')).toBeCloseTo(50, 6);
    expect(pathLength('')).toBe(0);
  });

  it('设计连线路径长度与导出 len 同量级', () => {
    for (const key of Object.keys(FLOWS)) {
      const len = pathLength(FLOWS[key].d);
      expect(len).toBeGreaterThan(10);
      expect(len).toBeLessThan(2000);
    }
  });
});

describe('工单搜索与筛选', () => {
  it('空串/全空格匹配全部', () => {
    expect(orderMatches('c1', '')).toBe(true);
    expect(orderMatches('c1', '   ')).toBe(true);
    expect(orderMatches('c1', null)).toBe(true);
  });

  it('工单号/客户/描述子串匹配，忽略大小写', () => {
    expect(orderMatches('c1', 'WO-20261024')).toBe(true);
    expect(orderMatches('c1', 'wo-20261024')).toBe(true);
    expect(orderMatches('c1', '某医院')).toBe(true);
    expect(orderMatches('c1', 'case.desc.c1')).toBe(true);
    expect(orderMatches('c1', '不存在的关键字')).toBe(false);
    expect(orderMatches('c2', '某医院')).toBe(false);
  });

  it('状态筛选：全部状态恒真，其余按卡片状态', () => {
    expect(statusMatches('c1', '全部状态')).toBe(true);
    expect(statusMatches('c1', '')).toBe(true);
    expect(statusMatches('c1', null)).toBe(true);
    expect(statusMatches('c1', '已完成')).toBe(true);
    expect(statusMatches('c1', '处理中')).toBe(false);
  });

  it('复合可见性 = 搜索 ∧ 状态', () => {
    expect(orderVisible('c1', ctxOf({ search: '医院' }))).toBe(true);
    expect(orderVisible('c1', ctxOf({ search: '医院', status: '处理中' }))).toBe(false);
    expect(ORDER_STATUS_OPTIONS).toEqual(['全部状态', '处理中', '已完成']);
  });
});

describe('buildUiPatches（快照/回放共用的纯 UI 补丁）', () => {
  it('设计子树整组隐藏：卡片内容/徽标、步骤条、工单卡、日志标题由覆盖层接管', () => {
    const P = buildUiPatches(ctxOf());
    for (const k of ['WAIMO', 'ZX', 'YD', 'YX']) {
      expect(P.get(CARDS[k].bgId)).toEqual({ hide: true });
      expect(P.get(CARDS[k].badgePillId)).toEqual({ hide: true });
    }
    expect(P.get(CARDS.YX.glowId)).toEqual({ hide: true });
    for (const ch of CHEVRONS) {
      for (const id of [ch.chipId, ch.iconId, ch.nameId, ch.durId]) expect(P.get(id)).toEqual({ hide: true });
    }
    expect(P.get(ORDERS.c1.id)).toEqual({ hide: true });
    expect(P.get(ORDERS.c2.id)).toEqual({ hide: true });
    expect(P.get(LOGS.titleTextId)).toEqual({ hide: true });
    expect(P.get(LOGS.countTextId)).toEqual({ hide: true });
    for (const id of ['23:137186', '23:137187', '23:137189', 'I23:137190;2:325077', '23:137098', 'I23:137099;2:325077', '23:136979', '23:135676', '23:135678', '23:135683', '23:135685', '23:135682', '23:135684']) {
      expect(P.get(id)).toEqual({ hide: true });
    }
    expect(P.get('23:135642')).toEqual({ hide: true });   // 点阵背景
    expect(P.get('23:135660')).toEqual({ hide: true });   // 放大图标子树
    expect(P.get('23:135668')).toEqual({ hide: true });   // 缩小图标子树
    expect(P.get('23:136963')).toMatchObject({ hide: true }); // 注册中心设计节点
  });

  it('工单卡号/客户名写入对调后槽位（第一卡展示案二）', () => {
    const P = buildUiPatches(ctxOf({ caseId: 'c1' }));
    expect(P.get('23:137160')).toEqual({ text: CASES.c1.orderNo });
    expect(P.get('23:137124')).toEqual({ text: CASES.c2.orderNo });
    const cust = P.get('23:137171');
    expect(cust.text).toBe(CASES.c1.customer);
    expect(cust.title).toBe(CASES.c1.customer);
    expect(cust.s.textOverflow).toBe('ellipsis');
    expect(cust.s.fontSize).toBe('1rem');
    expect(cust.s.lineHeight).toBe('1.5rem');
  });

  it('工单卡图标统一换成医院切图；搜索占位文字与设计标题装饰隐藏', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get('23:137127')).toEqual({ src: '/icons/ic_ebg_hospital.svg' });
    expect(P.get('I23:137118;2:356130')).toEqual({ hide: true });
    expect(P.get('23:137654')).toEqual({ hide: true });
  });

  it('筛选状态文字随所选状态，非法值回落「全部状态」', () => {
    const id = 'I23:137104;3:27462;2:295964';
    expect(buildUiPatches(ctxOf()).get(id)).toEqual({ text: '全部状态' });
    expect(buildUiPatches(ctxOf({ status: '处理中' })).get(id)).toEqual({ text: '处理中' });
    expect(buildUiPatches(ctxOf({ status: '未知' })).get(id)).toEqual({ text: '全部状态' });
  });

  it('搜索/状态过滤不匹配的工单卡整卡隐藏（同一 orderVisible 口径）', () => {
    // 设计工单卡整组已隐藏，过滤口径由 orderVisible 决定（覆盖层 OrderPanel 消费）
    const P = buildUiPatches(ctxOf({ search: '不存在' }));
    expect(P.get(ORDERS[ORDER_SLOT.c1].id)).toEqual({ hide: true });
    expect(P.get(ORDERS[ORDER_SLOT.c2].id)).toEqual({ hide: true });
    expect(orderVisible('c1', ctxOf({ search: '不存在' }))).toBe(false);
    expect(orderVisible('c1', ctxOf({ search: '医院' }))).toBe(true);
  });

  it('粤东/粤西技能胶囊：合并为「业务抢通」、4 字收窄、双胶囊居中留白 40', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get('23:136705')).toEqual({ text: '业务抢通', s: { width: '48px' } });
    expect(P.get('23:136830')).toEqual({ text: '业务抢通', s: { width: '48px' } });
    expect(P.get('23:136691')).toMatchObject({ s: { width: '80px', left: '147px' } });
    expect(P.get('23:136672').s.left).toBe('27px');
    expect(P.get('23:136816').s.left).toBe('147px');
    expect(P.get('23:136797').s.left).toBe('27px');
    // 技能胶囊行 top 随卡内容重排补丁合并
    expect(P.get('23:136691').s.top).toBe('112px');
  });

  it('粤东/粤西迷你步骤标题改写为根因定位/抢通执行', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get(CARDS.YD.mini[0].titleId)).toMatchObject({ text: '根因定位' });
    expect(P.get(CARDS.YX.mini[1].titleId)).toMatchObject({ text: '抢通执行' });
  });

  it('服务卡（编排中心/注册中心子卡）样式与尺寸', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get('23:136490').s).toMatchObject({
      backgroundColor: 'rgba(168,159,249,0.4)',
      border: '1px solid rgba(113,90,251,1)',
      borderRadius: '8px',
      height: '32px',
    });
    expect(P.get('23:136491').s).toMatchObject({ top: '4px', width: '24px', height: '24px' });
    expect(P.get('23:136500').s.top).toBe('5px');
  });

  it('顶部导航图标换 SVG 切图并隐藏位图子层', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get('23:137665').s.backgroundImage).toBe('url(/icons/ic_ict_highlight_inter_domain_links_textured.svg)');
    expect(P.get('23:137666')).toEqual({ hide: true });
    expect(P.get('23:137692').s.backgroundImage).toBe('url(/icons/ic_public_moon.svg)');
    expect(P.get('23:137697')).toEqual({ hide: true });
    expect(P.get('23:137698').s.backgroundImage).toBe('url(/icons/ic_public_refresh_clockwise.svg)');
    expect(P.get('23:137700')).toEqual({ hide: true });
    expect(P.get('23:137670').s.fontWeight).toBe('700');
  });

  it('主标题上移加宽、步骤标题加粗补丁合并（后写不覆盖前写）', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get('23:137645').s.top).toBe('61px');
    expect(P.get('23:137645').s.width).toBe('396px');
    expect(P.get('23:137645').s.left).toBe('923.5px');
    expect(P.get('23:137645').s.transition).toBe('left 0.25s ease');
  });

  it('工单列表收起：左栏根隐藏、标题单元左移至画布中心', () => {
    const P = buildUiPatches(ctxOf({ ordersHidden: true }));
    expect(P.get('23:137094')).toEqual({ hide: true });
    expect(P.get('23:137645').s.left).toBe('771px');
    expect(P.get('deco:title-band').s.left).toBe('777.72px');
    expect(P.get('deco:title-trapezoid').s.left).toBe('501.5px');
  });

  it('返回按钮组描边改 inset box-shadow（布局不位移）', () => {
    const P = buildUiPatches(ctxOf());
    for (const id of ['23:137029', '23:137058', '23:137063']) {
      expect(P.get(id).s).toEqual({ border: 'none', boxShadow: 'inset 0 0 0 1px rgba(119,119,119,1)' });
    }
  });

  it('倍速文案：0.5x 由设计烤入不动，其余倍速改写文字', () => {
    expect(buildUiPatches(ctxOf({ speed: 0.5 })).get('I23:137058;6:8067')).toBeUndefined();
    expect(buildUiPatches(ctxOf({ speed: 2 })).get('I23:137058;6:8067')).toEqual({ text: '2x' });
    expect(buildUiPatches(ctxOf({ speed: 16 })).get('I23:137058;6:8067')).toEqual({ text: '16x' });
  });

  it('缩放：百分比文字、固定节点按 W=Z 反向变换（工具栏底色与变换合并）', () => {
    const P = buildUiPatches(ctxOf({ zoom: 2 }));
    expect(P.get(ZOOM.labelId)).toEqual({ text: '200%' });
    const bar = P.get(ZOOM.barId);
    expect(bar.s.background).toBe('rgba(0,0,0,0.5)');
    expect(bar.s.transform).toBe('scale(0.5, 0.5)');
    for (const f of ZOOM.fixedNodes) expect(P.get(f.id).s.transform).toContain('scale(');
  });

  it('收起（无缩放）时同样反向变换固定节点，但不改百分比文字', () => {
    const P = buildUiPatches(ctxOf({ ordersHidden: true, zoom: 1 }));
    expect(P.get(ZOOM.labelId)).toBeUndefined();
    expect(P.get(ZOOM.barId).s.transform).toBe('scale(0.8411458333333334, 1)');
  });

  it('日志面板收起：日志区域根隐藏', () => {
    expect(buildUiPatches(ctxOf({ logHidden: true })).get('23:137185')).toEqual({ hide: true });
    expect(buildUiPatches(ctxOf()).get('23:137185')).toBeUndefined();
  });

  it('集群/卫星节点恒等保比例补丁常驻（scale(1,1) 不改变像素）', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get(CARDS.WAIMO.bgId)).toEqual({ hide: true });
    const line = P.get(LINES['waimo-zx-task'].pillId);
    expect(line.s.transform).toBe('scale(1, 1)');
    expect(line.s.transformOrigin).toBe('50% 50%');
    // 步骤条 chip 收窄 2.67px 并给出箭头造型
    const chip = buildUiPatches(ctxOf());
    expect(chip.get(CHEVRONS[0].chipId)).toEqual({ hide: true });
  });

  it('卡内容分段重排：技能标签/迷你圆点行 top+left 补丁', () => {
    const P = buildUiPatches(ctxOf());
    expect(P.get('23:136502').s).toMatchObject({ top: '150px', left: '16px' });
    expect(P.get('23:136535').s.left).toBe('122px');
    expect(P.get('23:136547').s.left).toBe('228px');
    expect(P.get('23:136110').s.width).toBe('48px');
  });

  it('工单卡悬浮提示补丁被末尾「设计卡整组隐藏」覆盖（现状：提示由覆盖层承载）', () => {
    const P = buildUiPatches(ctxOf({ caseId: 'c1' }));
    const patch = P.get(ORDERS[ORDER_SLOT.c1].id);
    expect(patch).toEqual({ hide: true });
    expect(patch.c).toBeUndefined();
    expect(patch.title).toBeUndefined();
    // 但补丁表里工单号/客户名文字节点仍按槽位写完（设计树隐藏不影响覆盖层读取案例数据）
    expect(P.get('23:137160').text).toBe(CASES.c1.orderNo);
  });
});

describe('buildPatches（快照态）', () => {
  it('点亮日志：计数、静态行隐藏、斑马纹位图换单元格底色', () => {
    const P = buildPatches(null, ctxOf({ caseId: 'c1', logLive: true }));
    expect(P.get(LOGS.countTextId)).toEqual({ text: '10条' });
    expect(P.get(LOGS.zebraSpriteId)).toEqual({ hide: true });
    // 单元格补丁在 logLive 下被隐藏覆盖（静态行整组隐藏）
    expect(P.get(LOGS.zebraCellId)).toEqual({ hide: true });
    expect(P.get(LOGS.scrollbarId)).toEqual({ hide: true });
    expect(P.get('23:137200')).toEqual({ hide: true });
  });

  it('未点亮日志：静态行文案修正但保留呈现，斑马纹底色补回', () => {
    const P = buildPatches(null, ctxOf({ caseId: 'c1', logLive: false }));
    expect(P.get(LOGS.countTextId)).toBeUndefined();
    expect(P.get(LOGS.zebraCellId)).toEqual({ s: { backgroundColor: 'rgba(119,119,119,0.15)' } });
    expect(P.get(LOGS.rowTexts.row1Summary).text).toContain('广深VC-7301');
    expect(P.get(LOGS.rowTexts.row2To)).toEqual({ text: '粤西SPN网络智能' });
    expect(P.get(LOGS.rowTexts.row2Summary).text).toContain('P10001-A01-1-1-ETH');
    expect(P.get(LOGS.rowTexts.row3From)).toEqual({ text: '粤西SPN网络智能' });
  });

  it('粤西内嵌描述写真实文案、房间高亮底隐藏、登场光点不呈现', () => {
    const P = buildPatches(null, ctxOf({ caseId: 'c1' }));
    expect(P.get(CARDS.YX.descTextId)).toEqual({ text: 'd1.yx0' });
    expect(P.get(ROOMS.bgId)).toEqual({ hide: true });
    for (const g of ROOMS.glides) expect(P.get(g.id)).toEqual({ hide: true });
    expect(P.get('23:135680')).toEqual({ hide: true });
  });

  it('传输室连线宽度按案分支（c1 251.92 / c2 473.21）', () => {
    expect(buildPatches(null, ctxOf({ caseId: 'c1' })).get('23:135685')).toEqual({ s: { width: '251.92px' } });
    expect(buildPatches(null, ctxOf({ caseId: 'c2' })).get('23:135685')).toEqual({ s: { width: '473.21px' } });
  });

  it('收起/非 16:9 时设计连线位图整组隐藏（改由 SVG 覆盖层呈现）', () => {
    const P = buildPatches(null, ctxOf({ caseId: 'c1', ordersHidden: true }));
    for (const L of Object.values(LINES)) expect(P.get(L.spriteId)).toEqual({ hide: true });
    const normal = buildPatches(null, ctxOf({ caseId: 'c1' }));
    expect(normal.get(LINES['waimo-zx-task'].spriteId)).toBeUndefined();
  });

  it('静态占位文案/样式修正（标题加粗、回放按钮文字）', () => {
    const P = buildPatches(null, ctxOf({ caseId: 'c1', mode: 'paused' }));
    expect(P.get('23:135918').s.fontWeight).toBe('700');
    expect(P.get('23:136488').s.fontWeight).toBe('700');
    expect(P.get(CARDS.YD.nameTextId)).toEqual({ text: '粤东SPN网络智能', s: { fontWeight: '700' } });
    expect(P.get(CARDS.YX.glowNameTextId)).toEqual({ text: '粤西SPN网络智能', s: { fontWeight: '700' } });
    expect(P.get('23:137028')).toEqual({ text: '回放' });
    expect(buildPatches(null, ctxOf({ mode: 'playing' })).get('23:137028')).toEqual({ text: '暂停' });
    expect(P.get(ORDERS[ORDER_SLOT.c1].descTextId).text).toBe(CASES.c1.desc);
    expect(P.get('23:137152').s.fontSize).toBe('0.75rem');
  });
});

describe('buildPatches（回放态）', () => {
  it('t=0：受理执行中、后续步骤未执行即隐藏、计数 0 条、回放按钮文字「暂停」', () => {
    const P = buildPatches(foldWorld(CASES.c1, 0), ctxOf({ caseId: 'c1', t: 0, mode: 'playing' }));
    expect(P.get(CHEVRONS[0].chipId)).toMatchObject({ c: 'st-chip-active' });
    expect(P.get(CHEVRONS[0].chipId).s.backgroundColor).toBe('rgba(0,103,209,0.4)');
    expect(P.get(CHEVRONS[0].chipId).s.clipPath).toBe('polygon(0 0, 100% 0, 100% 100%, 0 100%)');
    expect(P.get(CHEVRONS[1].chipId)).toEqual({ hide: true });
    expect(P.get(LOGS.countTextId)).toEqual({ text: '0条' });
    expect(P.get('23:137028')).toEqual({ text: '暂停' });
    // 选中工单卡显示「回放中」（蓝系）
    expect(P.get(ORDERS[ORDER_SLOT.c1].pillTextId)).toEqual({ text: '回放中', s: { color: 'rgba(92,172,255,1)' } });
    expect(P.get(ORDERS[ORDER_SLOT.c1].pillId).s.backgroundColor).toBe('rgba(92,172,255,0.15)');
    expect(P.get(ORDERS[ORDER_SLOT.c1].id).s.border).toBe('1px solid rgba(46,134,222,1)');
    expect(P.get(ORDERS[ORDER_SLOT.c2].id).s.border).toBe('1px solid rgba(119,119,119,1)');
  });

  it('t=100：已完成步骤中性底色、首个未执行步骤前一枚 chip 右缘收尖', () => {
    const P = buildPatches(foldWorld(CASES.c1, 100), ctxOf({ caseId: 'c1', t: 100, mode: 'paused' }));
    expect(P.get(CHEVRONS[0].chipId).s.backgroundColor).toBe('rgba(243,243,243,0.2)');
    expect(P.get(CHEVRONS[1].chipId).s.backgroundColor).toBe('rgba(243,243,243,0.2)');
    expect(P.get(CHEVRONS[2].chipId).c).toBe('st-chip-active');
    expect(P.get(CHEVRONS[3].chipId)).toEqual({ hide: true });
    expect(P.get(CHEVRONS[2].chipId).s.clipPath).toContain('10px 50%');
    expect(P.get('23:137028')).toEqual({ text: '回放' });
  });

  it('t=200：专线卡进行中（徽标 + 描边 + 固定卡高），传输室未揭示', () => {
    const P = buildPatches(foldWorld(CASES.c1, 200), ctxOf({ caseId: 'c1', t: 200, mode: 'playing' }));
    expect(P.get(CARDS.ZX.bgId)).toMatchObject({ c: 'st-running' });
    expect(P.get(CARDS.ZX.bgId).s.border).toBe('1px solid rgba(0,103,209,1)');
    expect(P.get(CARDS.ZX.bgId).s.height).toBe('286px');
    expect(P.get(CARDS.ZX.badgeTextId)).toEqual({ text: '进行中', s: { color: 'rgba(255,255,255,1)' } });
    expect(P.get(CARDS.ZX.badgePillId).s.backgroundColor).toBe('rgba(89,144,253,1)');
    expect(P.get('23:135685').s.width).toBe('251.92px');
    expect(P.get(ROOMS.glides[1].id).hide).toBe(true);
  });

  it('t=600：粤西卡完成态徽标', () => {
    const P = buildPatches(foldWorld(CASES.c1, 600), ctxOf({ caseId: 'c1', t: 600 }));
    expect(P.get(CARDS.YX.badgeTextId)).toEqual({ text: '已完成', s: { color: 'rgba(255,255,255,1)' } });
    expect(P.get(CARDS.YX.badgePillId).s.backgroundColor).toBe('rgba(13,148,88,1)');
  });

  it('未登场节点整卡隐藏（案一早期粤东/粤西）', () => {
    const P = buildPatches(foldWorld(CASES.c1, 100), ctxOf({ caseId: 'c1', t: 100 }));
    expect(P.get(CARDS.YD.bgId)).toEqual({ hide: true });
    expect(P.get(CARDS.YD.badgeTextId)).toEqual({ hide: true });
    expect(P.get(CARDS.YX.glowId)).toEqual({ hide: true });
    expect(P.get(CARDS.WAIMO.bgId).hide).toBeUndefined();
  });

  it('迷你步骤：执行中脉冲样式、未执行标题/连接线隐藏', () => {
    const P = buildPatches(foldWorld(CASES.c1, 24), ctxOf({ caseId: 'c1', t: 24 }));
    const t0 = P.get(CARDS.WAIMO.mini[0].titleId);
    expect(t0.c).toBe('st-mini-active');
    expect(t0.s.backgroundColor).toBe('#002E6A');
    expect(t0.s.transform).toBe('translateX(78px)');
    expect(P.get(CARDS.WAIMO.mini[1].titleId)).toEqual({ hide: true });
    expect(P.get(CARDS.WAIMO.mini[0].connId)).toEqual({ hide: true });
    expect(P.get(CARDS.WAIMO.mini[1].connId)).toEqual({ hide: true });
  });

  it('迷你步骤完成态：连接线绿色、紧凑平移归零', () => {
    const P = buildPatches(foldWorld(CASES.c1, 820), ctxOf({ caseId: 'c1', t: 820 }));
    expect(P.get(CARDS.WAIMO.mini[0].connId).s.backgroundColor).toBe('rgba(54,193,141,1)');
    expect(P.get(CARDS.WAIMO.mini[0].connId).s.transform).toBe('translateX(0px)');
    // 案一粤西仅用槽位 0：槽位 1 标题隐藏
    expect(P.get(CARDS.YX.mini[1].titleId)).toEqual({ hide: true });
  });

  it('完成态：连线/胶囊/静态装饰隐藏、日志计数全量、不再显示回放中', () => {
    const P = buildPatches(foldWorld(CASES.c2, 1019), ctxOf({ caseId: 'c2', t: 1019 }));
    for (const L of Object.values(LINES)) {
      expect(P.get(L.spriteId)).toEqual({ hide: true });
      expect(P.get(L.pillId)).toEqual({ hide: true });
    }
    expect(P.get('23:137088')).toEqual({ hide: true });
    expect(P.get(LOGS.countTextId)).toEqual({ text: '15条' });
    expect(P.get(ORDERS[ORDER_SLOT.c2].pillTextId)).toBeUndefined();
    expect(P.get(ORDERS[ORDER_SLOT.c2].id).s.border).toBe('1px solid rgba(46,134,222,1)');
  });

  it('完成态三条组间光点静态常驻（既不隐藏也不加动画类）', () => {
    const P = buildPatches(foldWorld(CASES.c1, 820), ctxOf({ caseId: 'c1', t: 820 }));
    expect(P.get(ROOMS.glides[0].id)).toBeUndefined();
    // g1 位置补丁仍在（滑块随线左端重定位）
    expect(P.get(ROOMS.glides[1].id)).toEqual({ s: { left: '601.54px' } });
  });

  it('组间光点窗口：窗口内播放加强动画类、暂停只静态呈现、窗口外隐藏', () => {
    const playing = buildPatches(foldWorld(CASES.c1, 2), ctxOf({ caseId: 'c1', t: 2, mode: 'playing' }));
    expect(playing.get(ROOMS.glides[0].id)).toEqual({ c: 'st-glide0' });
    const paused = buildPatches(foldWorld(CASES.c1, 2), ctxOf({ caseId: 'c1', t: 2, mode: 'paused' }));
    expect(paused.get(ROOMS.glides[0].id)).toBeUndefined();
    const out = buildPatches(foldWorld(CASES.c1, 100), ctxOf({ caseId: 'c1', t: 100, mode: 'playing' }));
    expect(out.get(ROOMS.glides[0].id)).toEqual({ hide: true });
  });

  it('传输室元素随对齐步骤揭示（案一 步骤3 / 案二 步骤4），滑块随线左端重定位', () => {
    const c1On = buildPatches(foldWorld(CASES.c1, 180), ctxOf({ caseId: 'c1', t: 180 }));
    expect(c1On.get('23:135685')).toEqual({ s: { width: '251.92px' } });
    expect(c1On.get(ROOMS.glides[1].id)).toMatchObject({ s: { left: '601.54px' } });
    const c1Off = buildPatches(foldWorld(CASES.c1, 100), ctxOf({ caseId: 'c1', t: 100 }));
    expect(c1Off.get('23:135685')).toEqual({ hide: true });
    const c2On = buildPatches(foldWorld(CASES.c2, 676), ctxOf({ caseId: 'c2', t: 676, mode: 'playing' }));
    expect(c2On.get('23:135685')).toEqual({ s: { width: '473.21px' } });
    expect(c2On.get(ROOMS.glides[1].id)).toMatchObject({ s: { left: '712.19px' } });
    // 案二 步骤4 未激活（步骤3 阶段）时仍隐藏
    const c2Early = buildPatches(foldWorld(CASES.c2, 200), ctxOf({ caseId: 'c2', t: 200 }));
    expect(c2Early.get('23:135685')).toEqual({ hide: true });
  });

  it('粤西内嵌描述与发光容器在回放态隐藏（由覆盖层呈现）', () => {
    const P = buildPatches(foldWorld(CASES.c1, 500), ctxOf({ caseId: 'c1', t: 500 }));
    expect(P.get(CARDS.YX.descTextId)).toEqual({ hide: true });
    expect(P.get(CARDS.YX.glowId)).toEqual({ hide: true });
  });

  it('人工构造世界态：可见但 idle 的节点打 idle 样式；完成态 idle 归一为 success', () => {
    const idleWorld = {
      ...initialWorld(CASES.c1),
      visible: { WAIMO: true, ZX: true, YD: true, YX: true },
      nodes: { WAIMO: 'idle', ZX: 'idle', YD: 'idle', YX: 'idle' },
    };
    const P = buildPatches(idleWorld, ctxOf({ caseId: 'c1' }));
    expect(P.get(CARDS.ZX.bgId)).toMatchObject({ c: 'st-idle' });
    expect(P.get(CARDS.ZX.badgePillId)).toEqual({ hide: true });
    const P2 = buildPatches({ ...idleWorld, caseDone: true }, ctxOf({ caseId: 'c1' }));
    expect(P2.get(CARDS.ZX.bgId).c).toBeUndefined();
    expect(P2.get(CARDS.ZX.badgeTextId).text).toBe('已完成');
  });
});
