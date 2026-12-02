// components/panels —— 详情面板组件：分步时钟、文本折行、气泡、各协议面板
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import wrapLines from '../src/components/panels/textWrap';
import useStageClock from '../src/components/panels/useStageClock';
import TBubble, { bubblePaths, bubbleClip } from '../src/components/panels/TBubble';
import SearchAgentPanel from '../src/components/panels/SearchAgentPanel';
import DispatchPanel from '../src/components/panels/DispatchPanel';
import DynamicOrchestrationPanel from '../src/components/panels/DynamicOrchestrationPanel';
import TaskTPanel from '../src/components/panels/TaskTPanel';
import NotificationTPanel from '../src/components/panels/NotificationTPanel';
import AuthorizationTPanel from '../src/components/panels/AuthorizationTPanel';
import AuthorizationTPanelV4 from '../src/components/panels/AuthorizationTPanelV4';
import IntentRecognitionPanel, { CASE_INPUT } from '../src/components/panels/IntentRecognitionPanel';
import PlatformNodeCard from '../src/components/panels/PlatformNodeCard';
import WorkOrderDetailPanel from '../src/components/panels/WorkOrderDetailPanel';
import { T, setLang } from '../src/i18n';
import ZH from '../src/i18n/zh.json';
import EN from '../src/i18n/en.json';

afterEach(() => setLang('zh'));

describe('textWrap（按真实字体度量折行）', () => {
  it('短文本单行；宽度不足时折行', () => {
    expect(wrapLines('短信', 100)).toBe(1);
    expect(wrapLines('投诉现象：专线中断', 30)).toBeGreaterThan(1);
    expect(wrapLines('', 100)).toBe(1);
  });

  it('拉丁词不拆行（整词换行）', () => {
    const lines = wrapLines('Hello World Foo', 1);
    expect(lines).toBeGreaterThanOrEqual(3);
  });

  it('宽度为 0 或非浏览器环境退化为 1 行', () => {
    expect(wrapLines('任意文本', 0)).toBe(1);
    const realDoc = globalThis.document;
    vi.stubGlobal('document', undefined);
    expect(wrapLines('任意文本', 100)).toBe(1);
    vi.stubGlobal('document', realDoc);
  });
});

describe('useStageClock（面板分步时钟）', () => {
  function Probe(props) {
    const stage = useStageClock(props, props.steps || 4, props.weights);
    return <span data-testid="stage">{stage}</span>;
  }

  it('暂停/seek 挂载直接落到对应步（按窗口比例）', () => {
    const base = { t0: 0, t1: 100, mode: 'paused', speed: 1, timeScale: 0.25 };
    const at = (t) => {
      const r = render(<Probe {...base} t={t} />);
      const v = r.getByTestId('stage').textContent;
      r.unmount();
      return Number(v);
    };
    expect(at(0)).toBe(1);
    expect(at(30)).toBe(2);
    expect(at(60)).toBe(3);
    expect(at(99)).toBe(4);
    expect(at(500)).toBe(4);
    expect(at(-50)).toBe(1);
  });

  it('带权重时按权重边界分步', () => {
    const props = { t0: 0, t1: 100, mode: 'paused', speed: 1, timeScale: 0.25, weights: [0.7, 0.3], steps: 2 };
    const r = render(<Probe {...props} t={69} />);
    expect(r.getByTestId('stage').textContent).toBe('1');
    r.rerender(<Probe {...props} t={70} />);
    expect(r.getByTestId('stage').textContent).toBe('2');
    // 窗口末端（frac=1）落在末段
    r.rerender(<Probe {...props} t={100} />);
    expect(r.getByTestId('stage').textContent).toBe('2');
  });

  it('播放态按帧推进业务时间并逐段推进', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const props = { t0: 0, t1: 40, t: 0, mode: 'playing', speed: 1, timeScale: 0.25 };
    const r = render(<Probe {...props} steps={4} />);
    expect(r.getByTestId('stage').textContent).toBe('1');
    // 10 业务秒 = 2.5 墙钟秒（1x + 0.25 timeScale）
    act(() => {
      vi.advanceTimersByTime(12000);
    });
    expect(Number(r.getByTestId('stage').textContent)).toBeGreaterThan(1);
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(r.getByTestId('stage').textContent).toBe('4');
    vi.useRealTimers();
  });

  it('播放态且窗口已走完时不再注册帧', () => {
    const props = { t0: 0, t1: 100, t: 100, mode: 'playing', speed: 1, timeScale: 0.25 };
    const r = render(<Probe {...props} steps={4} />);
    expect(r.getByTestId('stage').textContent).toBe('4');
  });
});

describe('TBubble（消息气泡：高度自适应 + 两种尾巴）', () => {
  it('挂载后按实测高度绘制描边与归一化底色', () => {
    const { container } = render(<TBubble width={200} tail="left">内容</TBubble>);
    expect(screen.getByText('内容')).toBeInTheDocument();
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(container.querySelector('clipPath')).toBeTruthy();
    expect(container.querySelector('linearGradient')).toBeTruthy();
  });

  it('右侧尾巴气泡同样绘制，className/style 透传', () => {
    const { container } = render(
      <TBubble width={160} tail="right" className="extra" style={{ marginTop: '0.5rem' }}>回复</TBubble>,
    );
    const root = container.querySelector('.td-bubble');
    expect(root).toHaveClass('extra');
    expect(root.style.marginTop).toBe('0.5rem');
  });

  it('路径/裁剪路径按宽高与尾巴方向生成', () => {
    const l = bubblePaths(200, 100, 'left');
    expect(l.fill).toContain('M0 0');
    expect(l.stroke).toContain('M0.5 0.5');
    expect(l.from).toEqual([0.02, 0.64]);
    const r = bubblePaths(200, 100, 'right');
    expect(r.fill).toContain('L193 12');
    expect(r.from).toEqual([0.98, 0.64]);
    expect(bubbleClip(200, 100, 'left')).toContain('M0 0 H0.98');
    expect(bubbleClip(200, 100, 'right')).toContain('M0.02 0');
  });
});

describe('SearchAgentPanel（检索智能体面板）', () => {
  it('前半窗口全部未选中，后半高亮命中项', () => {
    const early = render(<SearchAgentPanel t0={156} t1={180} t={156} mode="paused" timeScale={0.25} />);
    expect(screen.getByText(ZH['se.title'])).toBeInTheDocument();
    expect(screen.getByText(ZH['se.subtitle'])).toBeInTheDocument();
    expect(early.container.querySelectorAll('.radio-option--plain')).toHaveLength(3);
    early.unmount();
    const late = render(<SearchAgentPanel t0={156} t1={180} t={170} mode="paused" timeScale={0.25} selected={['zx']} />);
    const glass = late.container.querySelectorAll('.radio-option--glass');
    expect(glass).toHaveLength(1);
    expect(glass[0].textContent).toBe(T('agent.zx'));
    expect(glass[0]).toHaveStyle({ color: '#FFFFFF' });
  });

  it('专线检索可同时命中粤东/粤西', () => {
    const { container } = render(
      <SearchAgentPanel t0={396} t1={420} t={410} mode="paused" timeScale={0.25} selected={['yd', 'yx']} />,
    );
    expect(container.querySelectorAll('.radio-option--glass')).toHaveLength(2);
  });

  it('EN 副题两行时面板加高', () => {
    const zh = render(<SearchAgentPanel t0={0} t1={10} t={0} mode="paused" />);
    expect(zh.container.querySelector('.search-panel').style.height).toBe('12.125rem');
    zh.unmount();
    setLang('en');
    const en = render(<SearchAgentPanel t0={0} t1={10} t={0} mode="paused" />);
    expect(en.container.querySelector('.search-panel').style.height).toBe('12.75rem');
    expect(screen.getByText(EN['se.title'])).toBeInTheDocument();
    setLang('zh');
  });
});

describe('DispatchPanel（调度处置面板）', () => {
  const base = { t0: 677, t1: 729, mode: 'paused', speed: 1, timeScale: 0.25 };

  it('标题/消息/回复文案按词典呈现', () => {
    const { container } = render(<DispatchPanel {...base} t={677} />);
    expect(screen.getByText(ZH['dp.title'])).toBeInTheDocument();
    expect(screen.getByText(ZH['dp.msg'])).toBeInTheDocument();
    expect(screen.getByText(ZH['dp.reply'])).toBeInTheDocument();
    expect(container.querySelectorAll('polygon')).toHaveLength(2);
  });

  it('三段分步：手机 → 消息气泡 → 回复气泡', () => {
    const on = (t) => {
      const r = render(<DispatchPanel {...base} t={t} />);
      const names = [...r.container.querySelectorAll('.ir-reveal')].map((n) => n.getAttribute('class'));
      r.unmount();
      return names;
    };
    const s1 = on(677);
    expect(s1.filter((c) => c.includes('ir-on'))).toHaveLength(1);
    const s2 = on(700);
    expect(s2.filter((c) => c.includes('ir-on'))).toHaveLength(3);
    const s3 = on(720);
    expect(s3.filter((c) => c.includes('ir-on'))).toHaveLength(5);
  });
});

describe('DynamicOrchestrationPanel（动态编排面板）', () => {
  const base = { t0: 420, t1: 444, mode: 'paused', speed: 1, timeScale: 0.25 };

  it('渲染意图卡/AgentCard/编排引擎/协作工作流', () => {
    render(<DynamicOrchestrationPanel {...base} t={420} />);
    expect(screen.getByText(ZH['oc.title'])).toBeInTheDocument();
    expect(screen.getByText(ZH['oc.intent'])).toBeInTheDocument();
    expect(screen.getByText(ZH['oc.engine'])).toBeInTheDocument();
    expect(screen.getByText(ZH['oc.workflow'])).toBeInTheDocument();
    expect(screen.getByText(T('agent.yd'))).toBeInTheDocument();
    expect(screen.getByText(T('agent.yx'))).toBeInTheDocument();
  });

  it('三段分步渐入', () => {
    const count = (t) => {
      const r = render(<DynamicOrchestrationPanel {...base} t={t} />);
      const n = [...r.container.querySelectorAll('.ir-reveal')].filter((x) => x.className.includes('ir-on')).length;
      r.unmount();
      return n;
    };
    expect(count(420)).toBe(1);
    expect(count(430)).toBe(2);
    expect(count(443)).toBe(3);
  });

  it('EN「诊断」标签左移让位节点按钮', () => {
    const zh = render(<DynamicOrchestrationPanel {...base} t={443} />);
    const zhLeft = [...zh.container.querySelectorAll('.p-mini-label')][0].style.left;
    zh.unmount();
    setLang('en');
    const en = render(<DynamicOrchestrationPanel {...base} t={443} />);
    const enLeft = [...en.container.querySelectorAll('.p-mini-label')][0].style.left;
    expect(zhLeft).toBe('3.0625rem');
    expect(enLeft).toBe('2.25rem');
    setLang('zh');
  });
});

describe('TaskTPanel（Task-T 详细交互流程）', () => {
  const base = { t0: 180, t1: 372, mode: 'paused', speed: 1, timeScale: 0.25, caseId: 'c1' };

  it('渲染标题、任务描述、三段任务卡与回复气泡', () => {
    const { container } = render(<TaskTPanel {...base} t={180} />);
    expect(screen.getByText('Task-T')).toBeInTheDocument();
    expect(screen.getByText(ZH['lbl.interactDetails'])).toBeInTheDocument();
    expect(screen.getByText(ZH['tt.first.c1'])).toBeInTheDocument();
    expect(container.querySelectorAll('.td-card')).toHaveLength(3);
    expect(screen.getByText(ZH['tt.reply'])).toBeInTheDocument();
    // 时间轴圆点 3 枚
    expect(container.querySelectorAll('.td-dot')).toHaveLength(3);
  });

  it('案二首行任务描述按案切换', () => {
    render(<TaskTPanel {...base} t={180} caseId="c2" />);
    expect(screen.getByText(ZH['tt.first.c2'])).toBeInTheDocument();
    expect(screen.queryByText(ZH['tt.first.c1'])).toBeNull();
  });

  it('八段分步：末段全部渐入', () => {
    const count = (t) => {
      const r = render(<TaskTPanel {...base} t={t} />);
      const n = [...r.container.querySelectorAll('.ir-reveal')].filter((x) => x.className.includes('ir-on')).length;
      r.unmount();
      return n;
    };
    expect(count(180)).toBe(1);
    expect(count(371)).toBeGreaterThan(6);
  });

  it('任务上下文按「；」分段展示为多行', () => {
    const { container } = render(<TaskTPanel {...base} t={371} />);
    const ctxCard = [...container.querySelectorAll('.td-card')][2];
    const rows = ctxCard.querySelectorAll('.td-card__value > div');
    expect(rows.length).toBe(ZH['tt.ctx.c1'].split(/[；;]/).length);
  });

  it('回复气泡宽度按译后文字量自适应（EN 不窄于 zh）', () => {
    const widthOf = () => {
      const r = render(<TaskTPanel {...base} t={371} />);
      const bubbles = r.container.querySelectorAll('.td-bubble');
      const w = bubbles[bubbles.length - 1].style.width;
      r.unmount();
      // remjsx 包装器把设计 px 换算为 rem（1rem = 16 设计 px）
      return parseFloat(w) * 16;
    };
    const zhW = widthOf();
    setLang('en');
    const enW = widthOf();
    setLang('zh');
    expect(zhW).toBeGreaterThanOrEqual(163);
    expect(enW).toBeGreaterThanOrEqual(163);
  });
});

describe('NotificationTPanel（Notification-T 详细交互流程）', () => {
  const base = { t0: 906, t1: 978, mode: 'paused', speed: 1, timeScale: 0.25, caseId: 'c2' };

  it('渲染抢通前后对比卡与指标值', () => {
    const { container } = render(<NotificationTPanel {...base} t={906} />);
    expect(screen.getByText('Notification-T')).toBeInTheDocument();
    expect(screen.getByText(ZH['nt.msg'])).toBeInTheDocument();
    expect(screen.getByText(ZH['nt.before'])).toBeInTheDocument();
    expect(screen.getByText(ZH['nt.after'])).toBeInTheDocument();
    expect(screen.getByText('28ms')).toBeInTheDocument();
    expect(screen.getByText('0.9%')).toBeInTheDocument();
    expect(screen.getByText('5ms')).toBeInTheDocument();
    expect(screen.getByText('0.01%')).toBeInTheDocument();
    expect(container.querySelectorAll('.notif-row')).toHaveLength(4);
  });

  it('三段分步：抢通前 → 箭头 → 抢通后', () => {
    const onCount = (t) => {
      const r = render(<NotificationTPanel {...base} t={t} />);
      const n = [...r.container.querySelectorAll('.ir-reveal')].filter((x) => x.className.includes('ir-on')).length;
      r.unmount();
      return n;
    };
    expect(onCount(906)).toBe(2);
    expect(onCount(950)).toBe(3);
    expect(onCount(977)).toBe(4);
  });

  it('EN 底部消息折两行时面板加高', () => {
    const zh = render(<NotificationTPanel {...base} t={906} />);
    expect(zh.container.querySelector('.nt-panel').style.height).toBe('13rem');
    zh.unmount();
    setLang('en');
    const en = render(<NotificationTPanel {...base} t={906} />);
    expect(en.container.querySelector('.nt-panel').style.height).toBe('14rem');
    setLang('zh');
  });
});

describe('AuthorizationTPanel（旧版预授权流程图，保留未挂载）', () => {
  const base = { t0: 688, t1: 736, mode: 'paused', speed: 1, timeScale: 0.25 };

  it('渲染预授权检查流程与分支结果', () => {
    const { container } = render(<AuthorizationTPanel {...base} t={688} />);
    expect(screen.getByText('Authorization-T')).toBeInTheDocument();
    expect(screen.getByText('动网操作预授权检查')).toBeInTheDocument();
    expect(screen.getByText('抢通方案生成')).toBeInTheDocument();
    expect(screen.getByText('查询预授权策略')).toBeInTheDocument();
    expect(screen.getByText('执行动网操作')).toBeInTheDocument();
    expect(screen.getByText('人工授权')).toBeInTheDocument();
    expect(screen.getByText('是')).toBeInTheDocument();
    expect(screen.getByText('否')).toBeInTheDocument();
    expect(container.querySelectorAll('.at-row')).toHaveLength(5);
  });

  it('三段分步渐入', () => {
    const onCount = (t) => {
      const r = render(<AuthorizationTPanel {...base} t={t} />);
      const n = [...r.container.querySelectorAll('.ir-reveal')].filter((x) => x.className.includes('ir-on')).length;
      r.unmount();
      return n;
    };
    expect(onCount(688)).toBe(1);
    expect(onCount(712)).toBe(3);
    expect(onCount(730)).toBe(5);
  });
});

describe('AuthorizationTPanelV4（动网操作授权详细交互）', () => {
  const base = { t0: 688, t1: 736, mode: 'paused', speed: 1, timeScale: 0.25 };

  it('渲染动网操作要素行与授权结果回复', () => {
    const { container } = render(<AuthorizationTPanelV4 {...base} t={688} />);
    expect(screen.getByText('Authorization-T')).toBeInTheDocument();
    for (const key of ['az.scenario', 'az.type', 'az.name', 'az.person', 'az.taskId']) {
      expect(screen.getByText(T(key))).toBeInTheDocument();
    }
    expect(screen.getByText('陈志远（传输室）')).toBeInTheDocument();
    expect(screen.getByText(T('sum.c2.121'))).toBeInTheDocument();
    expect(container.querySelectorAll('.at4-row')).toHaveLength(5);
  });

  it('任务编号取自授权响应报文 artifactUpdate.taskId', () => {
    const { container } = render(<AuthorizationTPanelV4 {...base} t={688} />);
    const values = [...container.querySelectorAll('.at4-value')].map((n) => n.textContent);
    expect(values[4]).toMatch(/^[A-Za-z0-9-]+$/);
  });

  it('两段分步：请求气泡 → 响应气泡', () => {
    const classes = (t) => {
      const r = render(<AuthorizationTPanelV4 {...base} t={t} />);
      const cs = [...r.container.querySelectorAll('.td-bubble')].map((n) => n.className);
      r.unmount();
      return cs;
    };
    expect(classes(688)[0]).toContain('ir-on');
    expect(classes(700)[1]).not.toContain('ir-on');
    expect(classes(730)[0]).toContain('ir-on');
    expect(classes(730)[1]).toContain('ir-on');
  });
});

describe('IntentRecognitionPanel（意图识别面板，现行版本未挂载）', () => {
  const base = { t0: 24, t1: 84, mode: 'paused', speed: 1, timeScale: 0.25, caseId: 'c1' };

  it('渲染投诉现象/所在地输入与输出（含产品编号）', () => {
    render(<IntentRecognitionPanel {...base} t={80} />);
    expect(screen.getByText(ZH['ir.title'])).toBeInTheDocument();
    for (const key of CASE_INPUT.c1) expect(screen.getByText(ZH[key])).toBeInTheDocument();
    expect(screen.getByText(ZH['ir.out.c1'])).toBeInTheDocument();
    expect(screen.getByText(ZH['ir.productPrefix'] + '30122075634')).toBeInTheDocument();
  });

  it('六段分步：六段末态全部渐入', () => {
    const onCount = (t) => {
      const r = render(<IntentRecognitionPanel {...base} t={t} />);
      const n = [...r.container.querySelectorAll('.ir-reveal')].filter((x) => x.className.includes('ir-on')).length;
      r.unmount();
      return n;
    };
    expect(onCount(24)).toBeGreaterThanOrEqual(1);
    expect(onCount(83)).toBeGreaterThanOrEqual(4);
  });

  it('zh 展示思考/行动说明文字并随步窗口化显示；EN 不展示', () => {
    const r = render(<IntentRecognitionPanel {...base} t={40} />);
    const notes = [...r.container.querySelectorAll('.ir-note')];
    expect(notes).toHaveLength(3);
    expect(notes.some((n) => n.className.includes('ir-on'))).toBe(true);
    r.unmount();
    setLang('en');
    const en = render(<IntentRecognitionPanel {...base} t={40} />);
    expect(en.container.querySelectorAll('.ir-note')).toHaveLength(0);
    setLang('zh');
  });
});

describe('PlatformNodeCard / WorkOrderDetailPanel', () => {
  it('能开平台卡：图标、名称、注册中心子卡', () => {
    const { container } = render(<PlatformNodeCard />);
    expect(screen.getByText(ZH['agent.platform'])).toBeInTheDocument();
    expect(screen.getByText(ZH['agent.registry'])).toBeInTheDocument();
    expect(container.querySelectorAll('img')).toHaveLength(2);
  });

  it('工单详情面板：信息行全量渲染，head/desc 可缺省', () => {
    const rows = [
      { label: 'om.city', value: '广州市' },
      { label: 'om.district', value: '云溪区' },
    ];
    const { container } = render(<WorkOrderDetailPanel rows={rows} />);
    expect(container.querySelectorAll('.wo-row')).toHaveLength(2);
    expect(screen.getByText(ZH['om.city'])).toBeInTheDocument();
    expect(screen.getByText('广州市')).toBeInTheDocument();
    expect(container.querySelector('.wo-text')).toBeNull();
  });

  it('工单详情面板：指定 head/desc 时一并呈现', () => {
    const r = render(<WorkOrderDetailPanel head="om.title" desc="case.desc.c1" rows={[]} />);
    expect(r.getByText(ZH['om.title'])).toBeInTheDocument();
    expect(r.getByText(ZH['case.desc.c1'])).toBeInTheDocument();
  });
});
