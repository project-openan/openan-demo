// flow/geometry.js —— 卡片几何单源（宽度按内容度量、流程中心盒随译名增长）
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  CARD_META, MINI_TITLES, pillLines, CARD_H_V62, CARD_W_FIXED, FONT,
  measureText, cardW, cardRect, lcBox,
} from '../src/storyline/flow/geometry';
import { CARDS } from '../src/storyline/roles';
import { setLang, getLang } from '../src/i18n';

afterEach(() => setLang('zh'));

describe('卡片静态内容注册表', () => {
  it('四卡均有图标/标题/技能胶囊', () => {
    for (const k of ['WAIMO', 'ZX', 'YD', 'YX']) {
      expect(CARD_META[k].icon).toMatch(/^\/icons\/.*\.svg$/);
      expect(typeof CARD_META[k].title).toBe('string');
      expect(CARD_META[k].pills.length).toBeGreaterThan(0);
    }
    expect(CARD_META.ZX.center.text).toBe('编排中心');
    expect(CARD_META.YD.pills[1][1]).toBe('业务抢通');
  });

  it('迷你步骤标题键覆盖各卡槽位', () => {
    for (const k of ['WAIMO', 'ZX', 'YD', 'YX']) {
      expect(MINI_TITLES[k]).toHaveLength(CARDS[k].mini.length);
      for (const key of MINI_TITLES[k]) expect(key).toMatch(/^mini\./);
    }
  });

  it('定高/定宽常量', () => {
    expect(CARD_H_V62).toEqual({ WAIMO: 244, ZX: 276, YD: 236, YX: 236 });
    expect(CARD_W_FIXED).toEqual({ YD: 228, YX: 228 });
    expect(FONT).toContain('Microsoft YaHei');
  });

  it('技能标签按空格拆行（EN 双词换行钩子）', () => {
    expect(pillLines('业务抢通')).toEqual(['业务抢通']);
    expect(pillLines('Post-Sale Repair')).toEqual(['Post-Sale', 'Repair']);
    expect(pillLines(123)).toEqual(['123']);
  });
});

describe('measureText（canvas 度量垫片）', () => {
  it('按字号度量：CJK 1em、西文 0.5em，向上取整', () => {
    expect(measureText('ab', '400 12px ' + FONT)).toBe(12);
    expect(measureText('流程中心', '400 14px ' + FONT)).toBe(56);
    expect(measureText('', '400 12px ' + FONT)).toBe(0);
  });
});

describe('cardW（卡片宽度按内容计算）', () => {
  beforeEach(() => setLang('zh'));

  it('粤东/粤西 zh 固定 228（不按内容计算）', () => {
    expect(cardW('YD', 'c1')).toBe(228);
    expect(cardW('YX', 'c2')).toBe(228);
  });

  it('传输卡按子步骤数量计算宽度（案一 4 步 < 案二 6 步）', () => {
    const c1w = cardW('ZX', 'c1');
    const c2w = cardW('ZX', 'c2');
    expect(c1w).toBeGreaterThan(200);
    expect(c2w).toBeGreaterThan(c1w);
    // 记忆化：同参数返回同一值
    expect(cardW('ZX', 'c2')).toBe(c2w);
  });

  it('WAIMO 卡宽取内容最宽行 + 左右 1rem + 边框', () => {
    const w = cardW('WAIMO', 'c1');
    expect(w).toBeGreaterThan(200);
    expect(Number.isInteger(w)).toBe(true);
  });

  it('EN 粤东/粤西按内容计算（双词标签换行后超定宽）', () => {
    setLang('en');
    const w = cardW('YD', 'c1');
    expect(w).not.toBe(228);
    expect(w).toBeGreaterThan(228);
    setLang('zh');
    expect(cardW('YD', 'c1')).toBe(228);
  });
});

describe('cardRect（卡片视觉矩形）', () => {
  it('在旧设计盒内水平居中，高度取 V6.2 定高', () => {
    const r = cardRect('YD', 'c1');
    const box = CARDS.YD.box;
    expect(r.w).toBe(228);
    expect(r.x).toBe(box.x + (box.w - 228) / 2);
    expect(r.y).toBe(box.y);
    expect(r.h).toBe(236);
  });

  it('传输卡两案宽度不同 → 左缘随宽度调整，中心不变', () => {
    const a = cardRect('ZX', 'c1');
    const b = cardRect('ZX', 'c2');
    const cx = (r) => r.x + r.w / 2;
    expect(b.w).toBeGreaterThan(a.w);
    expect(cx(b)).toBeCloseTo(cx(a), 6);
  });
});

describe('lcBox（流程中心卡片盒）', () => {
  it('zh 恒 80 宽、中心 (441,556)', () => {
    const b = lcBox();
    expect(b.w).toBe(80);
    expect(b.x).toBe(401);
    expect(b.x + b.w / 2).toBe(441);
    expect(b.y).toBe(513);
    expect(b.h).toBe(86);
  });

  it('EN 译名更长 → 卡宽增长且仍以 441 为中心', () => {
    setLang('en');
    expect(getLang()).toBe('en');
    const b = lcBox();
    expect(b.w).toBeGreaterThan(80);
    expect(b.x + b.w / 2).toBe(441);
    setLang('zh');
    expect(lcBox().w).toBe(80);
  });
});
