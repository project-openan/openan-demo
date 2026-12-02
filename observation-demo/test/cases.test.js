// cases.js —— 案例剧本数据 / 世界态折叠 / 单步节拍 / 语言变体
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  CASES, AGENTS, TIME_SCALE, KEY_DESCS, initialWorld, foldWorld, worldSig,
} from '../src/storyline/cases';
import { setLang } from '../src/i18n';

const c1 = CASES.c1;
const c2 = CASES.c2;

describe('CASES 剧本元数据', () => {
  it('两案总时长 = 各步骤时长之和', () => {
    expect(c1.total).toBe(820);
    expect(c2.total).toBe(1019);
    expect(TIME_SCALE).toBe(0.25);
    expect(c1.durations.reduce((a, b) => a + b, 0)).toBe(820);
  });

  it('边界 = 时长前缀和', () => {
    expect(c1.boundaries).toEqual([24, 84, 180, 676, 740, 764, 820]);
    expect(c2.boundaries).toEqual([24, 84, 180, 676, 856, 906, 1019]);
  });

  it('步骤名/标称时长与步骤数一致', () => {
    for (const c of [c1, c2]) {
      expect(c.steps).toHaveLength(7);
      expect(c.bdur).toHaveLength(7);
      expect(c.steps[0]).toBe('step.1');
    }
  });

  it('日志时钟按 CLOCKS 冻结覆盖，且条数与日志事件数一致', () => {
    const logEvents = (c) => c.events.filter((e) => e.type === 'log');
    expect(logEvents(c1)).toHaveLength(10);
    expect(logEvents(c2)).toHaveLength(15);
    expect(c1.logs).toHaveLength(10);
    expect(c2.logs).toHaveLength(15);
    expect(c1.logs[0].clock).toBe('02:29:13.889');
    expect(c2.logs[0].clock).toBe('10:31:18.526');
    // 每条日志都有语料键与路由
    for (const l of c2.logs) {
      expect(l.badge).toMatch(/^badge\./);
      expect(l.prompt).toMatch(/^msg\.c2\./);
      expect(l.from).toMatch(/^agent\./);
    }
  });

  it('单步节拍升序去重且包含总时长与面板阶段边界', () => {
    for (const c of [c1, c2]) {
      expect(c.beats).toContain(0);
      expect(c.beats).toContain(c.total);
      const sorted = [...c.beats].sort((a, b) => a - b);
      expect(c.beats).toEqual(sorted);
      expect(new Set(c.beats).size).toBe(c.beats.length);
      // Task-T 面板 8 段边界（180+24k）并入
      expect(c.beats.some((b) => Math.abs(b - 204.01) < 1e-6)).toBe(true);
    }
  });

  it('消息映射与关键描述集', () => {
    expect(c1.flowMsgs['waimo-zx-task']).toBe('msg.diagTask');
    expect(c1.flowMsgs['zx-yx-task:Task-T请求']).toBe('msg.supplement');
    expect(c2.flowMsgs['zx-yx-neg:Notification-T·成功']).toBe('msg.execOk');
    expect(KEY_DESCS.has('d1.zg')).toBe(true);
    expect(KEY_DESCS.has('d2.hf')).toBe(false);
    expect(AGENTS).toEqual(['WAIMO', 'ZX', 'YD', 'YX']);
  });

  it('案二调度处置面板关闭，案一默认挂载', () => {
    expect(c2.dispatchPanel).toBe(false);
    expect(c1.dispatchPanel).toBeUndefined();
  });
});

describe('initialWorld', () => {
  it('初始世界态：全部待办、仅 WAIMO 可见', () => {
    const w = initialWorld(c1);
    expect(w.steps).toEqual(Array(7).fill('todo'));
    expect(w.nodes).toEqual({ WAIMO: 'idle', ZX: 'idle', YD: 'idle', YX: 'idle' });
    expect(w.visible).toEqual({ WAIMO: true, ZX: false, YD: false, YX: false });
    expect(w.mini.WAIMO).toHaveLength(4);
    expect(w.mini.ZX).toHaveLength(6);
    expect(w.mini.YD).toHaveLength(3);
    expect(w.mini.YX).toHaveLength(3);
    expect(w.desc).toEqual({ WAIMO: null, ZX: null, YD: null, YX: null });
    expect(w.flows).toEqual({});
    expect(w.seenLines).toEqual({});
    expect(w.orderInfo).toBe(false);
    expect(w.negotiation).toBeNull();
    expect(w.logs).toEqual([]);
    expect(w.caseDone).toBe(false);
  });
});

describe('foldWorld（案例一）', () => {
  it('t=0：抓取工单连线激活、WAIMO 进行中、受理步骤执行中', () => {
    const w = foldWorld(c1, 0);
    expect(w.flows['lc-waimo-fetch']).toMatchObject({ rev: false, label: null, result: null, msg: null });
    expect(w.nodes.WAIMO).toBe('running');
    expect(w.steps[0]).toBe('active');
    expect(w.seenLines['lc-waimo-fetch']).toBe(true);
    expect(w.caseDone).toBe(false);
  });

  it('t=24：受理完成、识别子步骤激活并展示输出行描述', () => {
    const w = foldWorld(c1, 24);
    expect(w.flows['lc-waimo-fetch']).toBeNull();
    expect(w.steps[0]).toBe('done');
    expect(w.steps[1]).toBe('active');
    expect(w.mini.WAIMO[0]).toBe('active');
    expect(w.desc.WAIMO).toBe('d1.sb');
  });

  it('t=84：识别完成进入定界定位（三句描述依次替换）', () => {
    const w = foldWorld(c1, 84);
    expect(w.mini.WAIMO[0]).toBe('done');
    expect(w.desc.WAIMO).toBe('dj.status');
    expect(foldWorld(c1, 108).desc.WAIMO).toBe('dj.network');
    expect(foldWorld(c1, 132).desc.WAIMO).toBe('dj.conclusion');
  });

  it('t=156：定界描述清空、检索注册中心连线激活（带命中结果）', () => {
    const w = foldWorld(c1, 156);
    expect(w.desc.WAIMO).toBeNull();
    expect(w.flows['reg-waimo-search']).toMatchObject({ result: 'hit.zx' });
  });

  it('t=180：检索收线、专线卡登场进行中、Task-T 连线带默认消息', () => {
    const w = foldWorld(c1, 180);
    expect(w.flows['reg-waimo-search']).toBeNull();
    expect(w.visible.ZX).toBe(true);
    expect(w.nodes.ZX).toBe('running');
    expect(w.flows['waimo-zx-task'].msg).toBe('msg.diagTask');
    expect(w.steps[3]).toBe('active');
  });

  it('t=186 后日志逐条追加', () => {
    expect(foldWorld(c1, 161).logs).toHaveLength(0);
    expect(foldWorld(c1, 162).logs).toHaveLength(1);
    expect(foldWorld(c1, 186).logs).toHaveLength(2);
    expect(foldWorld(c1, 820).logs).toHaveLength(10);
  });

  it('t=420：粤东/粤西登场进行中，动态编排子步骤无描述', () => {
    const w = foldWorld(c1, 420);
    expect(w.visible.YD).toBe(true);
    expect(w.visible.YX).toBe(true);
    expect(w.nodes.YD).toBe('running');
    expect(w.mini.ZX[1]).toBe('active');
    expect(w.desc.ZX).toBeNull();
  });

  it('t=468：协商请求开启，双侧任务线收线、专线描述清空', () => {
    const w = foldWorld(c1, 468);
    expect(w.negotiation).toBe('request');
    expect(w.flows['zx-yx-task']).toBeNull();
    expect(w.flows['zx-yx-neg']).toMatchObject({ label: null });
    expect(w.desc.ZX).toBeNull();
    expect(w.mini.YD[0]).toBe('active');
    expect(w.desc.YD).toBe('d1.yd0');
  });

  it('t=504：协商进入 accept、工单信息补充、Task-T请求 标签覆盖', () => {
    const w = foldWorld(c1, 504);
    expect(w.negotiation).toBe('accept');
    expect(w.orderInfo).toBe(true);
    expect(w.flows['zx-yx-task']).toMatchObject({ label: 'Task-T请求', msg: 'msg.supplement' });
  });

  it('t=540：协商窗口结束、粤东响应经回程线', () => {
    const w = foldWorld(c1, 540);
    expect(w.negotiation).toBeNull();
    expect(w.flows['zx-yd-neg']).toMatchObject({ label: 'Task-T响应', msg: 'msg.diagResult' });
  });

  it('t=592：双侧结论齐备，粤西卡完成、专线根因总结', () => {
    const w = foldWorld(c1, 592);
    expect(w.nodes.YX).toBe('success');
    expect(w.mini.ZX[3]).toBe('active');
    expect(w.desc.ZX).toBe('d1.zg');
    expect(foldWorld(c1, 591).nodes.YX).toBe('running');
  });

  it('t=660：根因回传带「工单根因」标签且无消息文案（工单类消息不展示）', () => {
    const w = foldWorld(c1, 660);
    expect(w.flows['lc-waimo-report']).toMatchObject({ label: '工单根因', msg: null });
  });

  it('t=676：问题处置步骤开始', () => {
    const w = foldWorld(c1, 676);
    expect(w.steps[3]).toBe('done');
    expect(w.steps[4]).toBe('active');
    expect(w.flows['lc-waimo-report']).toBeNull();
  });

  it('t=740：修复验证描述', () => {
    expect(foldWorld(c1, 740).desc.WAIMO).toBe('d1.fix');
  });

  it('完成态：全部步骤完成、节点 success、caseDone', () => {
    const w = foldWorld(c1, 820);
    expect(w.steps).toEqual(Array(7).fill('done'));
    expect(w.nodes.WAIMO).toBe('success');
    expect(w.nodes.ZX).toBe('success');
    expect(w.caseDone).toBe(true);
    expect(w.negotiation).toBeNull();
  });
});

describe('foldWorld（案例二）', () => {
  it('协商补充 cvlan409 与 Task-T请求 覆盖', () => {
    const w = foldWorld(c2, 504);
    expect(w.negotiation).toBe('accept');
    expect(w.flows['zx-yx-task'].msg).toBe('msg.supplement');
  });

  it('授权请求/响应经 task/neg 两条线，标签 Authorization-T', () => {
    expect(foldWorld(c2, 700).flows['zx-yx-task']).toMatchObject({ label: 'Authorization-T', msg: 'msg.authNew' });
    const w = foldWorld(c2, 720);
    expect(w.flows['zx-yx-neg']).toMatchObject({ label: 'Authorization-T', msg: 'msg.authOk' });
  });

  it('Notification-T 四段接力（上报/成功）', () => {
    expect(foldWorld(c2, 770).flows['zx-yx-neg']).toMatchObject({ label: 'Notification-T·上报', msg: 'msg.planReport' });
    expect(foldWorld(c2, 790).flows['waimo-zx-notif']).toMatchObject({ label: 'Notification-T·上报', msg: 'msg.planReport' });
    expect(foldWorld(c2, 820).flows['zx-yx-neg']).toMatchObject({ label: 'Notification-T·成功', msg: 'msg.execOk' });
    expect(foldWorld(c2, 840).flows['waimo-zx-notif']).toMatchObject({ label: 'Notification-T·成功', msg: 'msg.resultReport' });
  });

  it('粤西抢通执行子步骤与完成态', () => {
    expect(foldWorld(c2, 740).mini.YX[1]).toBe('active');
    expect(foldWorld(c2, 740).desc.YX).toBe('d2.yx1');
    expect(foldWorld(c2, 856).mini.YX[1]).toBe('done');
    expect(foldWorld(c2, 856).nodes.YX).toBe('success');
  });

  it('修复验证两个子步骤与结果回复', () => {
    expect(foldWorld(c2, 860).mini.ZX[4]).toBe('active');
    expect(foldWorld(c2, 860).desc.ZX).toBe('d2.xf');
    expect(foldWorld(c2, 885).mini.ZX[5]).toBe('active');
    expect(foldWorld(c2, 885).desc.ZX).toBe('d2.hf');
  });

  it('投诉报结 Notification-T 段与完成', () => {
    expect(foldWorld(c2, 910).flows['waimo-zx-notif']).toMatchObject({ label: 'Notification-T', msg: 'msg.restoreDone' });
    const done = foldWorld(c2, 1019);
    expect(done.caseDone).toBe(true);
    expect(done.logs).toHaveLength(15);
  });
});

describe('worldSig', () => {
  it('同一时刻折叠结果签名稳定，状态变化时签名变化', () => {
    const a = worldSig(foldWorld(c1, 300));
    expect(worldSig(foldWorld(c1, 300))).toBe(a);
    expect(worldSig(foldWorld(c1, 500))).not.toBe(a);
    expect(worldSig(initialWorld(c1))).not.toBe(a);
  });

  it('签名包含协商态/工单信息/完成态', () => {
    const before = worldSig(foldWorld(c1, 460));
    const after = worldSig(foldWorld(c1, 470));
    expect(before).not.toBe(after);
    expect(worldSig(foldWorld(c1, 820))).toContain('|1');
  });
});

describe('语言变体（EN 识别窗压缩）', () => {
  beforeEach(() => setLang('zh'));
  afterEach(() => setLang('zh'));

  it('切到 EN 后识别窗压缩到 12 业务秒，其后事件前移 48 秒', () => {
    expect(CASES.c1.total).toBe(820);
    setLang('en');
    const en1 = CASES.c1;
    expect(en1.total).toBe(772);
    expect(en1.durations[1]).toBe(12);
    expect(en1.boundaries[1]).toBe(36);
    // 84 → 36：识别完成事件同步前移
    const w = foldWorld(en1, 36);
    expect(w.steps[1]).toBe('done');
    expect(w.mini.WAIMO[0]).toBe('done');
    // 边界与节拍按新时间线重算
    expect(en1.beats).toContain(en1.total);
    expect(Math.max(...en1.beats)).toBe(772);
    setLang('zh');
    expect(CASES.c1.total).toBe(820);
  });

  it('EN 变体不修改 zh 原始剧本对象', () => {
    const rawEvents = CASES.c1.events.length;
    setLang('en');
    expect(CASES.c1.events).toHaveLength(rawEvents);
    setLang('zh');
    expect(CASES.c1.events.find((e) => e.type === 'mini' && e.t === 84)).toBeTruthy();
  });
});
