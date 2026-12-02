// i18n.jsx —— 中英切换：占位键词典、zh→key 反查桥、数字格式、标识替换、语言订阅
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import { T, getLang, isEn, setLang, useLang, LangToggle } from '../src/i18n';
import ZH from '../src/i18n/zh.json';
import EN from '../src/i18n/en.json';

beforeEach(() => {
  setLang('zh');
  localStorage.clear();
});
afterEach(() => setLang('zh'));

describe('词条解析（zh）', () => {
  it('按占位键取中文文案；未知键原样返回', () => {
    expect(T('btn.pause')).toBe(ZH['btn.pause']);
    expect(T('log.title')).toBe(ZH['log.title']);
    expect(T('不存在的键')).toBe('不存在的键');
  });

  it('非字符串/null 原样返回（数字/对象/undefined）', () => {
    expect(T(null)).toBeNull();
    expect(T(undefined)).toBeUndefined();
    expect(T(12)).toBe(12);
    const o = { a: 1 };
    expect(T(o)).toBe(o);
  });

  it('中文语境下中文原文不改写（设计稿烤入文案）', () => {
    expect(T('已完成')).toBe('已完成');
    expect(T('10条')).toBe('10条');
  });
});

describe('词条解析（en）', () => {
  beforeEach(() => setLang('en'));

  it('按占位键取英文文案', () => {
    expect(isEn()).toBe(true);
    expect(T('btn.pause')).toBe(EN['btn.pause']);
    expect(T('agent.lc')).toBe(EN['agent.lc']);
  });

  it('中文原文经反查桥定位键后英文化', () => {
    expect(T(ZH['log.title'])).toBe(EN['log.title']);
    expect(T(ZH['step.1'])).toBe(EN['step.1']);
  });

  it('动态数字格式：条数/分秒/用时分钟', () => {
    expect(T('10条')).toBe('10 items');
    expect(T('2分18秒')).toBe('2m 18s');
    expect(T('10-24 02:18:05｜用时173分钟')).toBe('10-24 02:18:05｜173 min');
  });

  it('业务标识替换（substitutions 有序长串优先）', () => {
    expect(T('NE-2003-')).toBe('NE-2003');
    expect(T('P10001-A01-1-1-ETH')).toBe('P10001-A01-1-1-ETH');
  });

  it('未知且无法反查的文案原样返回（不抛错）', () => {
    expect(T('完全未知文案')).toBe('完全未知文案');
  });
});

describe('setLang（切换与持久化）', () => {
  it('切换有效值并写入 localStorage、更新 <html> 类与文档标题', () => {
    setLang('en');
    expect(getLang()).toBe('en');
    expect(document.documentElement.classList.contains('lang-en')).toBe(true);
    expect(document.title).toBe(EN['doc.title']);
    expect(localStorage.getItem('obs-lang')).toBe('en');
    setLang('zh');
    expect(document.documentElement.classList.contains('lang-en')).toBe(false);
    expect(document.title).toBe(ZH['doc.title']);
  });

  it('非法值与同值切换被忽略（不写存储）', () => {
    localStorage.clear();
    setLang('fr');
    expect(getLang()).toBe('zh');
    expect(localStorage.getItem('obs-lang')).toBeNull();
    setLang('zh');
    expect(localStorage.getItem('obs-lang')).toBeNull();
  });

  it('持久化失败不影响内存态切换', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => setLang('en')).not.toThrow();
    expect(getLang()).toBe('en');
    spy.mockRestore();
    setLang('zh');
  });
});

describe('语言订阅与切换按钮', () => {
  it('useLang 订阅语言变化触发重渲染', () => {
    function Label() {
      const l = useLang();
      return <span data-testid="lang">{l}</span>;
    }
    render(<Label />);
    expect(screen.getByTestId('lang').textContent).toBe('zh');
    act(() => setLang('en'));
    expect(screen.getByTestId('lang').textContent).toBe('en');
    act(() => setLang('zh'));
    expect(screen.getByTestId('lang').textContent).toBe('zh');
  });

  it('LangToggle 按钮切换语言并高亮当前项', () => {
    render(<LangToggle />);
    const zhBtn = screen.getByRole('button', { name: '中' });
    const enBtn = screen.getByRole('button', { name: 'EN' });
    expect(zhBtn).toHaveStyle({ fontWeight: '600' });
    expect(enBtn).toHaveStyle({ fontWeight: '400' });
    act(() => enBtn.click());
    expect(getLang()).toBe('en');
    expect(screen.getByRole('button', { name: 'EN' })).toHaveStyle({ fontWeight: '600' });
    act(() => screen.getByRole('button', { name: '中' }).click());
    expect(getLang()).toBe('zh');
  });

  it('组件内文案随语言切换即时更新', () => {
    function Txt() {
      useLang();
      return <span data-testid="txt">{T('btn.replay')}</span>;
    }
    render(<Txt />);
    expect(screen.getByTestId('txt').textContent).toBe(ZH['btn.replay']);
    act(() => setLang('en'));
    expect(screen.getByTestId('txt').textContent).toBe(EN['btn.replay']);
  });
});

describe('模块初始化', () => {
  it('localStorage 不可用（抛错）时回落中文并正常导出接口', async () => {
    vi.resetModules();
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const mod = await import('../src/i18n.jsx');
    expect(mod.getLang()).toBe('zh');
    expect(mod.T('btn.pause')).toBe(ZH['btn.pause']);
    spy.mockRestore();
    vi.resetModules();
  });

  it('localStorage 记录 en 时导入即英文', async () => {
    vi.resetModules();
    localStorage.setItem('obs-lang', 'en');
    const mod = await import('../src/i18n.jsx');
    expect(mod.getLang()).toBe('en');
    expect(mod.isEn()).toBe(true);
    expect(document.documentElement.classList.contains('lang-en')).toBe(true);
    localStorage.clear();
    vi.resetModules();
  });
});
