// remjsx —— react/jsx-runtime 别名包装：内联 style px→rem 中央换算
import { describe, it, expect } from 'vitest';
import { remStyle, remStyleFor, remSvgAttrs } from '../src/remjsx/convert.js';
import { jsx, jsxs, Fragment as ProdFragment } from '../src/remjsx/jsx-runtime.js';
import { jsxDEV, Fragment as DevFragment } from '../src/remjsx/jsx-dev-runtime.js';

describe('remStyle（样式对象换算）', () => {
  it('数字型长度属性按 1rem=16px 换算', () => {
    expect(remStyle({ width: 16, height: 32 })).toEqual({ width: '1rem', height: '2rem' });
    expect(remStyle({ left: 8, top: 24, marginTop: 4 })).toEqual({ left: '0.5rem', top: '1.5rem', marginTop: '0.25rem' });
    expect(remStyle({ fontSize: 12, borderRadius: 4, gap: 6 })).toEqual({ fontSize: '0.75rem', borderRadius: '0.25rem', gap: '0.375rem' });
  });

  it('无单位属性（透明度/行高倍数/层叠序/字重）保持原值', () => {
    expect(remStyle({ opacity: 0.5, lineHeight: 1.5, zIndex: 2, fontWeight: 700 })).toEqual({
      opacity: 0.5, lineHeight: 1.5, zIndex: 2, fontWeight: 700,
    });
  });

  it('字符串中的 px 全部换算（含复合变换/内联背景）', () => {
    expect(remStyle({ transform: 'translate(10px, -20px)' })).toEqual({ transform: 'translate(0.625rem, -1.25rem)' });
    expect(remStyle({ backgroundPosition: '-12px -24px' })).toEqual({ backgroundPosition: '-0.75rem -1.5rem' });
    expect(remStyle({ transition: 'left 0.25s ease' })).toEqual({ transition: 'left 0.25s ease' });
    expect(remStyle({ color: '#FFF' })).toEqual({ color: '#FFF' });
  });

  it('无需换算时返回原对象（引用不变，避免多余分配）', () => {
    const s = { color: 'red', zIndex: 1 };
    expect(remStyle(s)).toBe(s);
    const mixed = { width: 16, color: 'red' };
    const out = remStyle(mixed);
    expect(out).not.toBe(mixed);
    expect(mixed.width).toBe(16);
  });

  it('非对象/空值原样返回', () => {
    expect(remStyle(null)).toBeNull();
    expect(remStyle(undefined)).toBeUndefined();
    expect(remStyle('10px')).toBe('10px');
  });
});

describe('remStyleFor（SVG 内部坐标不换算）', () => {
  it('SVG 子元素 style 视为用户单位，不换算', () => {
    const s = { left: '10px', width: '14px' };
    for (const tag of ['g', 'circle', 'path', 'rect', 'text', 'linearGradient', 'clipPath']) {
      expect(remStyleFor(tag, s)).toBe(s);
    }
  });

  it('HTML 元素 / 组件类型 / svg 根照常换算', () => {
    expect(remStyleFor('div', { width: 16 })).toEqual({ width: '1rem' });
    expect(remStyleFor('svg', { width: '16px' })).toEqual({ width: '1rem' });
    const Comp = () => null;
    expect(remStyleFor(Comp, { height: 32 })).toEqual({ height: '2rem' });
    expect(remStyleFor('div', null)).toBeNull();
  });
});

describe('remSvgAttrs（svg 根 width/height 属性换算）', () => {
  it('数字/纯数字字符串换算为 rem', () => {
    expect(remSvgAttrs('svg', { width: 160, height: '1080' })).toEqual({ width: '10rem', height: '67.5rem' });
  });

  it('已带单位或百分比不动', () => {
    const props = { width: '120rem', height: '67.5rem' };
    expect(remSvgAttrs('svg', props)).toBe(props);
    const pct = { width: '100%' };
    expect(remSvgAttrs('svg', pct)).toBe(pct);
  });

  it('非 svg 元素或空属性原样返回', () => {
    const props = { width: 160 };
    expect(remSvgAttrs('div', props)).toBe(props);
    expect(remSvgAttrs('svg', null)).toBeNull();
    expect(remSvgAttrs('svg', undefined)).toBeUndefined();
  });
});

describe('jsx-runtime 包装器', () => {
  it('HTML 元素 style 换算，SVG 内部元素不换算', () => {
    const a = jsx('div', { style: { left: '10px' }, id: 'x' });
    expect(a.props.style).toEqual({ left: '0.625rem' });
    expect(a.props.id).toBe('x');
    const b = jsx('g', { style: { left: '10px' } });
    expect(b.props.style).toEqual({ left: '10px' });
  });

  it('svg 根 width/height 属性换算', () => {
    const el = jsx('svg', { width: 160, height: 1080, viewBox: '0 0 1920 1080' });
    expect(el.props.width).toBe('10rem');
    expect(el.props.height).toBe('67.5rem');
    expect(el.props.viewBox).toBe('0 0 1920 1080');
  });

  it('空 props 对象照常透传（编译器产出的 props 恒为对象）', () => {
    const el = jsx('div', {});
    expect(el.type).toBe('div');
    expect(el.props).toEqual({});
  });

  it('无需换算时返回同一元素结果（不复制 props）', () => {
    const el = jsxs('div', { children: ['a', 'b'] });
    expect(el.props.children).toEqual(['a', 'b']);
    expect(ProdFragment).toBeTruthy();
  });

  it('jsx-dev-runtime 包装器行为一致', () => {
    const el = jsxDEV('div', { style: { height: 32 } }, undefined, false, undefined, undefined);
    expect(el.props.style).toEqual({ height: '2rem' });
    const svg = jsxDEV('svg', { width: 32 }, undefined, false, undefined, undefined);
    expect(svg.props.width).toBe('2rem');
    const plain = jsxDEV('div', {}, undefined, false, undefined, undefined);
    expect(plain.props).toEqual({});
    const same = jsxDEV('g', { style: { top: '4px' } }, undefined, false, undefined, undefined);
    expect(same.props.style).toEqual({ top: '4px' });
    expect(DevFragment).toBeTruthy();
  });
});
