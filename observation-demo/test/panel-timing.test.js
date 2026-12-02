// panel-timing.js —— 面板窗口 / 分步节奏边界（纯函数）
import { describe, it, expect } from 'vitest';
import {
  INTENT_WEIGHTS, TASKT_STEPS, ORCH_WEIGHTS, AUTH_WEIGHTS, AUTHZ_WEIGHTS, NOTIF_WEIGHTS,
  DISPATCH_WEIGHTS, miniWindowOf, taskTWindowOf, searchWindowOf, orchestrationWindowOf,
  notifWindowOf, authorizationWindowOf, dispatchWindowOf, panelStageBeats,
} from '../src/storyline/panel-timing';
import { CASES } from '../src/storyline/cases';

const c1 = CASES.c1;
const c2 = CASES.c2;

describe('权重常量', () => {
  it('各面板权重和为 1', () => {
    for (const w of [INTENT_WEIGHTS, ORCH_WEIGHTS, AUTH_WEIGHTS, AUTHZ_WEIGHTS, NOTIF_WEIGHTS, DISPATCH_WEIGHTS]) {
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    }
    expect(TASKT_STEPS).toBe(8);
  });
});

describe('miniWindowOf', () => {
  it('取子步骤 active→done 窗口', () => {
    expect(miniWindowOf(c1, 'WAIMO', 0)).toEqual({ t0: 24, t1: 84 });
    expect(miniWindowOf(c1, 'ZX', 1)).toEqual({ t0: 420, t1: 444 });
    expect(miniWindowOf(c2, 'WAIMO', 2)).toEqual({ t0: 676, t1: 688 });
  });

  it('未使用的槽位退化为 {0,0}', () => {
    expect(miniWindowOf(c1, 'YX', 2)).toEqual({ t0: 0, t1: 0 });
  });

  it('只有 active 无 done 时 t1 = t0', () => {
    const fake = { events: [{ type: 'mini', k: 'X', i: 0, st: 'active', t: 10 }] };
    expect(miniWindowOf(fake, 'X', 0)).toEqual({ t0: 10, t1: 10 });
  });
});

describe('taskTWindowOf', () => {
  it('窗口 = 任务下发 → 专线数据关联开始', () => {
    expect(taskTWindowOf(c1)).toEqual({ t0: 180, t1: 372 });
    expect(taskTWindowOf(c2)).toEqual({ t0: 180, t1: 372 });
  });

  it('缺失子步骤时保底 16 业务秒', () => {
    const fake = { events: [{ type: 'flow', line: 'waimo-zx-task', on: true, t: 100 }] };
    expect(taskTWindowOf(fake)).toEqual({ t0: 100, t1: 116 });
  });

  it('子步骤过早时仍保底 16 业务秒', () => {
    const fake = {
      events: [
        { type: 'flow', line: 'waimo-zx-task', on: true, t: 100 },
        { type: 'mini', k: 'ZX', i: 0, st: 'active', t: 104 },
      ],
    };
    expect(taskTWindowOf(fake)).toEqual({ t0: 100, t1: 116 });
  });
});

describe('searchWindowOf', () => {
  it('WAIMO 检索窗口截断至 Task-T 面板起点', () => {
    expect(searchWindowOf(c1, 'reg-waimo-search')).toEqual({ t0: 156, t1: 180 });
    expect(searchWindowOf(c2, 'reg-waimo-search')).toEqual({ t0: 156, t1: 180 });
  });

  it('专线检索窗口尾段与动态编排面板同拍（取小）', () => {
    expect(searchWindowOf(c1, 'reg-zx-search')).toEqual({ t0: 396, t1: 420 });
    expect(searchWindowOf(c2, 'reg-zx-search')).toEqual({ t0: 396, t1: 420 });
  });

  it('尾段晚于编排起点时仍取编排起点', () => {
    const fake = {
      events: [
        { type: 'flow', line: 'reg-zx-search', on: true, t: 100 },
        { type: 'flow', line: 'reg-zx-search', on: false, t: 200 },
        { type: 'mini', k: 'ZX', i: 1, st: 'active', t: 190 },
        { type: 'mini', k: 'ZX', i: 2, st: 'active', t: 260 },
      ],
    };
    // flowWindow 100..200；尾段 206；编排起点 190 < 200 → 不截断 → 206
    expect(searchWindowOf(fake, 'reg-zx-search')).toEqual({ t0: 100, t1: 206 });
  });

  it('缺失连线时窗口为 0..1', () => {
    expect(searchWindowOf({ events: [] }, 'reg-zx-search')).toEqual({ t0: 0, t1: 7 });
  });
});

describe('orchestrationWindowOf', () => {
  it('窗口 = 动态编排子步骤激活 → 任务诊断子步骤激活', () => {
    expect(orchestrationWindowOf(c1)).toEqual({ t0: 420, t1: 444 });
    expect(orchestrationWindowOf(c2)).toEqual({ t0: 420, t1: 444 });
  });
});

describe('notifWindowOf', () => {
  it('案一该线无 Notification-T 标签流 → 面板不挂载', () => {
    expect(notifWindowOf(c1)).toEqual({ t0: 0, t1: 0 });
  });

  it('案二窗口 = 通知流起点 → WAIMO 投诉闭环激活', () => {
    expect(notifWindowOf(c2)).toEqual({ t0: 906, t1: 978 });
  });

  it('无后续子步骤时保底 8 业务秒', () => {
    const fake = {
      events: [
        { type: 'flow', line: 'waimo-zx-notif', on: true, label: 'Notification-T', t: 50 },
      ],
    };
    expect(notifWindowOf(fake)).toEqual({ t0: 50, t1: 58 });
  });
});

describe('authorizationWindowOf', () => {
  it('案一无授权流 → 不挂载', () => {
    expect(authorizationWindowOf(c1)).toEqual({ t0: 0, t1: 0 });
  });

  it('案二窗口 = 授权请求流 → 授权响应流结束', () => {
    expect(authorizationWindowOf(c2)).toEqual({ t0: 688, t1: 736 });
  });

  it('有请求无响应时退化为单点窗口', () => {
    const fake = {
      events: [{ type: 'flow', line: 'zx-yx-task', on: true, label: 'Authorization-T', t: 30 }],
    };
    expect(authorizationWindowOf(fake)).toEqual({ t0: 30, t1: 30 });
  });

  it('响应流未收线时窗口止于响应起点', () => {
    const fake = {
      events: [
        { type: 'flow', line: 'zx-yx-task', on: true, label: 'Authorization-T', t: 30 },
        { type: 'flow', line: 'zx-yx-neg', on: true, label: 'Authorization-T', t: 54 },
      ],
    };
    expect(authorizationWindowOf(fake)).toEqual({ t0: 30, t1: 54 });
  });
});

describe('dispatchWindowOf', () => {
  it('案一窗口 = 调度处置子步骤全窗', () => {
    expect(dispatchWindowOf(c1)).toEqual({ t0: 677, t1: 729 });
  });

  it('案二显式关闭面板', () => {
    expect(dispatchWindowOf(c2)).toEqual({ t0: 0, t1: 0 });
  });

  it('无该子步骤时窗口置零', () => {
    expect(dispatchWindowOf({ events: [] })).toEqual({ t0: 0, t1: 0 });
  });
});

describe('panelStageBeats', () => {
  it('返回各面板分步边界（不含窗口起点，含 0.01 容差）', () => {
    const beats = panelStageBeats(c1);
    expect(beats.length).toBeGreaterThan(10);
    for (const b of beats) expect(Number.isFinite(b)).toBe(true);
    // Task-T 面板 8 段：24 业务秒一段
    const taskT = [];
    for (let k = 1; k < 8; k++) taskT.push(180 + 192 * (k / 8) + 0.01);
    for (const b of taskT) expect(beats).toContain(b);
  });

  it('案二额外并入授权面板中点边界', () => {
    const beats = panelStageBeats(c2);
    // 授权窗口 688..736 中点 712 + 0.01
    expect(beats).toContain(712.01);
    // 通知面板窗口 906..978 两段边界 930.01
    expect(beats).toContain(930.01);
  });

  it('边界不越出所属窗口', () => {
    for (const b of panelStageBeats(c2)) {
      expect(b).toBeGreaterThan(0);
      expect(b).toBeLessThanOrEqual(c2.total);
    }
  });
});
