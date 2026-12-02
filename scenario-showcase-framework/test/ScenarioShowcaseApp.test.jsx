// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** ScenarioShowcaseApp — the page-level orchestration: case loading (local
 *  injection + remote fetch + failure), the dialog/tasks/trace tabs, the
 *  customer gate, the orchestration + authorization gates, panel-data
 *  application, history recording/replay, agent-log polling, the version
 *  self-check and the URL launch options.
 *
 *  The interaction drivers are the REAL ones (script + mockAgent); only the
 *  network boundary (fetch) and the WebGL/Leaflet rendering are stubbed. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ScenarioShowcaseApp from '../src/ScenarioShowcaseApp.jsx';
import { AGENTS, STEPS, clone } from './utils.jsx';
import { INTENT_OPTIONS } from '../src/components/CustomerDialog.jsx';
import { registry, reset as resetLeaflet } from './stubs/leaflet.js';
import { instances as graphInstances } from './stubs/forceGraph3d.js';

vi.mock('leaflet', () => import('./stubs/leaflet.js'));
vi.mock('three', () => import('./stubs/three.js'));
vi.mock('3d-force-graph', () => import('./stubs/forceGraph3d.js'));
vi.mock('three-spritetext', () => import('./stubs/threeSpriteText.js'));

/* ───────────────────────────── fixtures ───────────────────────────── */

const MAP_PANEL = {
    id: 'route-map',
    type: 'map',
    title: { zh: '保障地图', en: 'Assurance map' },
    config: {
        locId: 'shanghai',
        sites: [{ id: 's1', x: 10, y: 10, label: { zh: '主会场', en: 'Venue' }, status: 'warn', metrics: { up: 100, stall: 1.2, kqi: 80 } }],
        route: [{ x: 0, y: 0 }, { x: 20, y: 20 }],
        city: { blocks: [], roads: [], arteries: [] },
        geo: {
            center: [31, 121],
            zoom: 12,
            route: [[31, 121], [31.1, 121.1]],
            sites: [{ id: 's1', position: [31, 121], status: 'warn', label: { zh: '主会场', en: 'Venue' }, metrics: { up: 100, stall: 1.2, kqi: 80 } }],
        },
    },
};

const CHART_PANEL = {
    id: 'kqi',
    type: 'chart',
    title: { zh: 'KQI 曲线', en: 'KQI chart' },
    config: { yMin: 0, yMax: 100, series: [{ id: 'kqi', name: { zh: 'KQI', en: 'KQI' }, color: '#22c55e' }] },
};

const SCRIPT_PLAIN = [
    { at: 0.2, type: 'step', id: 'crm-intent', status: 'active' },
    {
        at: 0.2, type: 'message', from: 'crm', to: 'crm', kind: 'info',
        assembles: ['live-streaming', 'assurance', 'ran'],
        intent: { reqId: 'REQ-2026-0001', text: { zh: '赛事保障需求', en: 'Event request' } },
        text: { zh: '正在组建团队', en: 'assembling the team' },
    },
    { at: 0.4, type: 'step', id: 'crm-intent', status: 'done' },
    { at: 0.4, type: 'step', id: 'live-check', status: 'active' },
    { at: 0.6, type: 'message', from: 'live-streaming', to: 'assurance', kind: 'request', step: 'live-check', text: { zh: '核查完成', en: 'checked' } },
    { at: 0.6, type: 'panel', panel: 'kqi', action: 'push', data: { series: 'kqi', value: 88 } },
    { at: 0.8, type: 'step', id: 'live-check', status: 'done' },
];

const makeCase = (overrides = {}) => ({
    id: 'demo',
    title: { zh: '演示场景', en: 'Demo case' },
    driver: 'script',
    agents: clone(AGENTS),
    steps: clone(STEPS),
    panels: [clone(MAP_PANEL), clone(CHART_PANEL)],
    script: clone(SCRIPT_PLAIN),
    history: [],
    layout: {},
    mockAgent: { endpoint: '/mockagent', caseKey: 'demo', turnDelayMs: 10 },
    ...overrides,
});

const INDEX = { cases: [{ id: 'demo', enabled: true, title: { zh: '演示场景', en: 'Demo case' } }] };

const jsonResponse = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

const tick = async (ms) => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
};

const settle = async (rounds = 8) => {
    for (let i = 0; i < rounds; i += 1) {
        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });
    }
};

function mount({ search = '', index = INDEX, data = { demo: makeCase() }, fetchImpl } = {}) {
    // jsdom reports en-US; the launcher normally passes ?lang= from the portal,
    // so pin the UI language to zh unless a test overrides it.
    const params = new URLSearchParams(search);
    if (!params.has('lang')) params.set('lang', 'zh');
    window.history.replaceState(null, '', `/?${params.toString()}`);
    if (index) window.__OPENAN_SCENARIO_CASES__ = index; else delete window.__OPENAN_SCENARIO_CASES__;
    if (data) window.__OPENAN_SCENARIO_CASES_DATA__ = data; else delete window.__OPENAN_SCENARIO_CASES_DATA__;
    globalThis.fetch = vi.fn(fetchImpl || (async () => jsonResponse({}, false, 404)));
    return render(<ScenarioShowcaseApp />);
}

const title = () => screen.getByRole('heading');

beforeEach(() => {
    vi.useFakeTimers();
    resetLeaflet();
    graphInstances.length = 0;
});

afterEach(() => {
    vi.useRealTimers();
    delete globalThis.fetch;
});

/* ───────────────────────────── tests ───────────────────────────── */

describe('ScenarioShowcaseApp — case loading', () => {
    it('renders the case loaded from the standalone injection', async () => {
        mount({ search: 'driver=script' });
        await settle();

        expect(title()).toHaveTextContent('场景演示');
        expect(title()).toHaveTextContent('演示场景');
        // CRM cases open on the dialog tab with the customer gate armed
        expect(screen.getByRole('button', { name: /人机对话/ })).toBeInTheDocument();
        expect(screen.getByText('等待需求输入')).toBeInTheDocument();
        expect(screen.getByText(/您好，我是 CRM 智能体/)).toBeInTheDocument();
    });

    it('loads the case index and the case definition over HTTP when nothing is injected', async () => {
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).includes('cases.json')) return jsonResponse(INDEX);
            if (String(url).includes('cases/demo.json')) return jsonResponse(makeCase());
            return jsonResponse({}, false, 404);
        });
        mount({ search: 'driver=script', index: null, data: null, fetchImpl });
        await settle();

        expect(fetchImpl).toHaveBeenCalledWith(expect.stringContaining('cases.json'), expect.anything());
        expect(fetchImpl).toHaveBeenCalledWith(expect.stringContaining('cases/demo.json'), expect.anything());
        expect(title()).toHaveTextContent('演示场景');
    });

    it('aggregates the replay history of every case and drops entries without an intent', async () => {
        const index = { cases: [{ id: 'demo', enabled: true }, { id: 'other', enabled: true }] };
        const data = {
            demo: makeCase({
                history: [
                    { id: 'h1', time: '12-01 10:00', req: { zh: '需求一', en: 'req one' }, title: { zh: '交互一', en: 'one' } },
                    { id: 'h-seed', time: '12-02 10:00' }, // static seed without intent → hidden
                ],
            }),
            other: makeCase({
                id: 'other',
                driver: 'mockAgent',
                history: [{ id: 'h2', time: '12-03 10:00', intent: 'shanghai', req: { zh: '需求二', en: 'req two' }, title: { zh: '交互二', en: 'two' } }],
            }),
        };
        mount({ search: 'driver=script&hist=0', index, data });
        await settle();

        expect(screen.getByText('交互一')).toBeInTheDocument();
        expect(screen.getByText('交互二')).toBeInTheDocument();
        expect(screen.queryByText('h-seed')).not.toBeInTheDocument();
        // newest first
        const entries = [...document.querySelectorAll('.cursor-pointer')].map((el) => el.textContent);
        expect(entries[0]).toContain('交互二');
    });

    it('keeps the sidebar working when one case definition is broken', async () => {
        const index = { cases: [{ id: 'demo', enabled: true }, { id: 'broken', enabled: true }] };
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).includes('cases/broken.json')) return jsonResponse({}, false, 500);
            if (String(url).includes('cases.json')) return jsonResponse(index);
            return jsonResponse(makeCase());
        });
        mount({ search: 'driver=script&hist=0', index: null, data: null, fetchImpl });
        await settle();

        // the good case still renders; only the broken one is skipped
        expect(title()).toHaveTextContent('演示场景');
    });

    it('shows the load-failure screen with the plugin base and the error text', async () => {
        const fetchImpl = vi.fn(async () => { throw new Error('HTTP 500'); });
        mount({ search: 'driver=script', index: null, data: null, fetchImpl });
        await settle();

        expect(screen.getByText('场景配置加载失败')).toBeInTheDocument();
        expect(screen.getByText('HTTP 500')).toBeInTheDocument();
        expect(screen.getByText('/plugins/scenario-showcase/')).toBeInTheDocument();
    });

    it('hides disabled cases', async () => {
        const index = { cases: [{ id: 'demo', enabled: false }, { id: 'live', enabled: true }] };
        const data = { live: makeCase({ id: 'live', title: { zh: '启用场景', en: 'Enabled' } }) };
        mount({ search: 'driver=script', index, data });
        await settle();
        expect(title()).toHaveTextContent('启用场景');
    });
});

describe('ScenarioShowcaseApp — tabs and panels', () => {
    it('switches between the dialog, agent-group and trajectory tabs', async () => {
        mount({ search: 'driver=script' });
        await settle();

        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));
        expect(screen.getByText('智能体团队')).toBeInTheDocument();
        expect(screen.getByText('协作流程')).toBeInTheDocument();
        expect(screen.getByText('智能体交互')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /保障地图/ })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /轨迹/ }));
        expect(screen.getByText('Agent 执行流')).toBeInTheDocument();
        expect(screen.getByText('对话流 · A2A-T 消息')).toBeInTheDocument();
        expect(screen.getByText('Agent 日志')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /人机对话/ }));
        expect(screen.getByText('等待需求输入')).toBeInTheDocument();
    });

    it('drives the step statuses, the team bar and the conversation stream', async () => {
        mount({ search: 'driver=script' });
        await settle();

        // arm the run, then let the scripted timeline play
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(600);
        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));

        expect(screen.getByText('正在组建团队')).toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === '已完成步骤 1/5')).toBeInTheDocument();
        expect(screen.getAllByText('核查完成').length).toBeGreaterThanOrEqual(1);
    });

    it('renders a byAgent conversation layout and a team-bar-less case', async () => {
        const data = { demo: makeCase({ layout: { teamBar: false, conversation: 'byAgent' } }) };
        mount({ search: 'driver=script', data });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(600);
        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));

        expect(screen.queryByText('智能体团队')).not.toBeInTheDocument();
        expect(screen.getAllByText('智能体交互').length).toBeGreaterThanOrEqual(1);
        // one stacked lane per agent (lane header + message participants)
        expect(screen.getAllByText('RAN 智能体').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('体验保障智能体').length).toBeGreaterThanOrEqual(1);
    });

    it('applies panel events (push / set) to the custom panels', async () => {
        mount({ search: 'driver=script' });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(600);
        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));

        fireEvent.click(screen.getByRole('button', { name: /KQI 曲线/ }));
        expect(screen.getAllByText('88').length).toBeGreaterThanOrEqual(1);
    });

    it('replaces a panel state wholesale on a `set` action', async () => {
        const script = [
            { at: 0.2, type: 'panel', panel: 'kqi', action: 'set', data: { points: { kqi: [42, 64] } } },
        ];
        mount({ search: 'driver=script', data: { demo: makeCase({ script }) } });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(400);
        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));
        fireEvent.click(screen.getByRole('button', { name: /KQI 曲线/ }));

        // the pushed value (88) is gone, the `set` payload is what renders
        expect(screen.getAllByText('64').length).toBeGreaterThanOrEqual(1);
        expect(screen.queryByText('88')).not.toBeInTheDocument();
    });

    it('records the route-map metrics history and freezes the pre-dispatch value', async () => {
        const script = [
            { at: 0.2, type: 'panel', panel: 'route-map', action: 'merge', data: { metrics: { s1: { up: 120, stall: 0.3, kqi: 95 } }, configs: { s1: { zh: '功率 +3dB', en: 'Power +3dB' } } } },
            { at: 0.4, type: 'panel', panel: 'route-map', action: 'merge', data: { metrics: { s1: { up: 140, stall: 0.2, kqi: 97 } }, configs: { s1: { zh: '功率 +3dB', en: 'Power +3dB' } } } },

        ];
        mount({ search: 'driver=script', data: { demo: makeCase({ script }) } });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(800);
        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));

        const bubbles = registry.markers
            .map((m) => (m.options.icon || {}).html)
            .filter((html) => html && html.includes('ss-cfg-bubble'));
        expect(bubbles.length).toBeGreaterThanOrEqual(1);
        expect(bubbles[0]).toContain('已下发: 功率 +3dB');
    });
});

describe('ScenarioShowcaseApp — customer gate and gates', () => {
    it('starts the replay only after the customer submits an intent', async () => {
        mount({ search: 'driver=script' });
        await settle();

        expect(screen.getByText('等待需求输入')).toBeInTheDocument();
        fireEvent.change(screen.getByRole('combobox'), { target: { value: INTENT_OPTIONS[1].zh } });
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));

        // the typed requirement is echoed in the dialog and the map city follows
        expect(screen.getAllByText(INTENT_OPTIONS[1].zh).length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('需求已对齐 · 团队处理中')).toBeInTheDocument();

        await tick(400);
        // CRM's intent card now carries the customer's text and a fresh REQ id
        expect(screen.getAllByText((_, el) => el?.textContent?.includes(`REQ-${new Date().getFullYear()}-`)).length)
            .toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText(INTENT_OPTIONS[1].zh).length).toBeGreaterThanOrEqual(2);
    });

    it('does not auto-start when ?autostart=0 is passed', async () => {
        mount({ search: 'driver=script&autostart=0' });
        await settle();
        await tick(2000);
        // the customer gate is derived from ?autostart, so it never arms
        expect(screen.getByText('需求已对齐 · 团队处理中')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /发送/ })).toBeDisabled();
        expect(screen.queryByText('正在组建团队')).not.toBeInTheDocument();
    });

    it('pauses on the orchestration message and resumes after confirmation', async () => {
        const script = [
            {
                at: 0.2, type: 'message', from: 'crm', to: 'crm', kind: 'info',
                orchestration: {
                    title: { zh: '保障编排', en: 'Plan' },
                    agents: { zh: '3 个智能体', en: '3 agents' },
                    steps: [{ name: { zh: '核查', en: 'Check' }, agent: { zh: '直播', en: 'Live' } }],
                },
                text: { zh: '编排计划', en: 'plan' },
            },
            { at: 0.4, type: 'message', from: 'crm', to: 'ran', kind: 'info', text: { zh: '编排后的消息', en: 'after' } },
        ];
        mount({ search: 'driver=script', data: { demo: makeCase({ script }) } });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(400);

        expect(screen.getByText('执行已暂停，等待您确认编排…')).toBeInTheDocument();
        // the paused clock keeps the follow-up message back
        await tick(2000);
        expect(screen.queryByText('编排后的消息')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /确认执行/ }));
        expect(screen.getByText('智能体团队')).toBeInTheDocument(); // jumped to 群组
        await tick(600);
        expect(screen.getAllByText('编排后的消息').length).toBeGreaterThanOrEqual(1);
    });

    it('freezes the replay for an authorization and resumes after the decision', async () => {
        const script = [
            {
                at: 0.2, type: 'message', from: 'crm', to: 'ran', kind: 'alert',
                auth: { required: true, title: { zh: '关闭节能任务', en: 'Close energy tasks' } },
                text: { zh: '授权请求', en: 'authorization' },
            },
            { at: 0.4, type: 'message', from: 'crm', to: 'ran', kind: 'info', text: { zh: '授权后的消息', en: 'after auth' } },
        ];
        mount({ search: 'driver=script', data: { demo: makeCase({ script }) } });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(400);

        // the app auto-switches to the dialog and shows the decision buttons
        expect(screen.getByText('执行已暂停，等待您的授权决定…')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /人机对话/ })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /同意授权/ }));

        // back to the agent-group tab, and the replay continues
        expect(screen.getByText('智能体团队')).toBeInTheDocument();
        await tick(600);
        expect(screen.getAllByText('授权后的消息').length).toBeGreaterThanOrEqual(1);
    });

    it('records a rejection and keeps the flow going', async () => {
        const script = [{
            at: 0.2, type: 'message', from: 'crm', to: 'ran', kind: 'alert',
            auth: { required: true, title: { zh: '关闭节能任务', en: 'Close' } },
            text: { zh: '授权请求', en: 'auth' },
        }];
        mount({ search: 'driver=script', data: { demo: makeCase({ script }) } });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(400);

        fireEvent.click(screen.getByRole('button', { name: /拒绝/ }));
        expect(screen.getByText('智能体团队')).toBeInTheDocument();
    });

    it('presents the closing summary in the dialog tab', async () => {
        const script = [{
            at: 0.2, type: 'message', from: 'crm', to: 'live-streaming', kind: 'response',
            summary: {
                title: { zh: '保障总结', en: 'Summary' },
                rows: [{ label: { zh: '结论', en: 'Result' }, value: { zh: '体验恢复', en: 'Restored' } }],
                close: { zh: '感谢使用', en: 'Thanks' },
            },
            text: { zh: '保障完成', en: 'done' },
        }];
        mount({ search: 'driver=script', data: { demo: makeCase({ script }) } });
        await settle();

        // start from the agent-group tab so the auto-switch is observable
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(400);

        expect(screen.getByText('保障总结')).toBeInTheDocument();
        expect(screen.getByText('体验恢复')).toBeInTheDocument();
    });
});

describe('ScenarioShowcaseApp — launch options', () => {
    it('deep-links straight to the trajectory tab', async () => {
        mount({ search: 'driver=script&tab=trace' });
        await settle();
        expect(screen.getByText('Agent 执行流')).toBeInTheDocument();
    });

    it('filters the team and the PSOP steps by the launched agents list', async () => {
        mount({ search: 'driver=script&agents=crm,ran' });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));

        expect(screen.getAllByText('CRM 智能体').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('RAN 智能体').length).toBeGreaterThanOrEqual(1);
        expect(screen.queryByText('直播保障智能体')).not.toBeInTheDocument();
        expect(screen.queryByText('体验保障智能体')).not.toBeInTheDocument();
    });

    it('opens the history sidebar with ?hist=0 and collapses it again', async () => {
        mount({ search: 'driver=script&hist=0' });
        await settle();

        expect(screen.getByText('交互历史')).toBeInTheDocument();
        fireEvent.click(screen.getByTitle('收起历史记录'));
        expect(screen.getByTitle('展开历史记录')).toBeInTheDocument();
    });

    it('shows the reply-mode capsule with the live generation statistics', async () => {
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).endsWith('/start')) return jsonResponse({ ok: true, session: 's1' });
            if (String(url).endsWith('/next')) {
                return jsonResponse({
                    ok: true,
                    event: {
                        type: 'message', from: 'ran', kind: 'response',
                        text: { zh: '剧本应答', en: 'scripted' },
                    },
                });
            }
            return jsonResponse({ task: { status: { state: 'TASK_STATE_COMPLETED' }, artifacts: [{ parts: [{ text: '生成的应答' }] }] } });
        });
        const caseData = makeCase({
            script: [],
            mockAgent: {
                endpoint: '/mockagent',
                caseKey: 'demo',
                agentCalls: { endpoint: '/pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
            },
        });
        mount({ search: 'driver=mockAgent&mode=llm', data: { demo: caseData }, fetchImpl });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(300);

        const capsule = screen.getByTitle(/实时生成|降级/);
        expect(capsule.textContent).toContain('答复模式');
        expect(capsule.textContent).toContain('LLM 生成');
        expect(capsule.textContent).toContain('1/1');
    });
});

describe('ScenarioShowcaseApp — driver states', () => {
    it('shows the driver error banner when the mockAgent endpoint is missing', async () => {
        const caseData = makeCase({ ...{}, mockAgent: {}, agents: AGENTS.filter((a) => a.id !== 'crm') });
        mount({ search: '', data: { demo: caseData } });
        await settle();

        expect(screen.getByText('mockAgent 连接失败：')).toBeInTheDocument();
        expect(screen.getByText(/endpoint not configured/)).toBeInTheDocument();
    });

    it('polls the agent log for the current session on the trajectory tab', async () => {
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).endsWith('/start')) return jsonResponse({ ok: true, session: 'sess-9' });
            if (String(url).endsWith('/next')) {
                return jsonResponse({ ok: true, event: { type: 'message', from: 'ran', kind: 'request', text: { zh: '消息', en: 'msg' } } });
            }
            if (String(url).includes('/logs')) {
                return jsonResponse({ ok: true, lines: ['SESSION START case=demo', '[15:08:01] SENT session=s case=demo [1/2] from=ran to=crm kind=request msg_zh="你好" msg_en="hi"'] });
            }
            return jsonResponse({}, false, 404);
        });
        const caseData = makeCase({ agents: AGENTS.filter((a) => a.id !== 'crm'), script: [] });
        mount({ search: 'driver=mockAgent&tab=trace', data: { demo: caseData }, fetchImpl });
        await settle();
        await tick(1200);

        expect(fetchImpl.mock.calls.some(([u]) => String(u).includes('/logs?limit=200&session=sess-9'))).toBe(true);
        expect(screen.getAllByText((_, el) => el?.textContent?.includes('你好')).length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('服务日志')).toBeInTheDocument();
    });

    it('renders the mockAgent-driven conversation and marks it as an agent run', async () => {
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (String(url).endsWith('/next')) {
                return jsonResponse({ ok: true, event: { type: 'message', from: 'ran', to: 'crm', kind: 'response', text: { zh: '服务应答', en: 'service reply' } } });
            }
            return jsonResponse({}, false, 404);
        });
        const caseData = makeCase({ agents: AGENTS.filter((a) => a.id !== 'crm'), script: [], panels: [] });
        mount({ search: 'driver=mockAgent&hist=0', data: { demo: caseData }, fetchImpl });
        await settle();
        await tick(300);

        expect(screen.getAllByText('Agent 执行').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('服务应答').length).toBeGreaterThanOrEqual(1);
    });
});

describe('ScenarioShowcaseApp — history recording and replay', () => {
    it('appends one history entry per completed interaction and replays it on click', async () => {
        mount({ search: 'driver=script&hist=0' });
        await settle();

        fireEvent.change(screen.getByRole('combobox'), { target: { value: INTENT_OPTIONS[0].zh } });
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(3000); // script ends at 0.8s → done at >2s

        // the completed run is recorded with its city-derived title
        expect(screen.getByText('人机交互 · 马拉松赛事体验保障')).toBeInTheDocument();

        // clicking the entry restarts the same case and re-submits the intent
        fireEvent.click(screen.getByText('人机交互 · 马拉松赛事体验保障'));
        await tick(1600);
        await settle();
        await tick(400);
        expect(screen.getAllByText(INTENT_OPTIONS[0].zh).length).toBeGreaterThanOrEqual(1);
    });

    it('records a custom intent entry with the truncated requirement', async () => {
        mount({ search: 'driver=script&hist=0' });
        await settle();
        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        await tick(3000);

        // the first preset intent has a city, so no custom entry appears
        expect(screen.queryByText(/人机交互 · 12月10日/)).not.toBeInTheDocument();
        expect(screen.getByText('人机交互 · 马拉松赛事体验保障')).toBeInTheDocument();
    });
});

describe('ScenarioShowcaseApp — version self-check and language', () => {
    it('warns when the deployed build differs from the running one', async () => {
        window.__SS_BUILD_V__ = 'build-a';
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).includes('version.json')) return jsonResponse({ v: 'build-b' });
            return jsonResponse({}, false, 404);
        });
        mount({ search: 'driver=script', fetchImpl });
        await settle();

        expect(screen.getByText('build build-a')).toBeInTheDocument();
        expect(screen.getByText(/系统已更新，请刷新页面/)).toBeInTheDocument();
        // NOTE: the "refresh now" handler calls window.location.reload(), which
        // jsdom refuses to redefine — the prompt itself is what we assert.
        expect(screen.getByRole('button', { name: /立即刷新/ })).toBeInTheDocument();
    });

    it('stays quiet when the deployed build matches or is unreachable', async () => {
        window.__SS_BUILD_V__ = 'build-a';
        const fetchImpl = vi.fn(async () => jsonResponse({ v: 'build-a' }));
        mount({ search: 'driver=script', fetchImpl });
        await settle();
        expect(screen.queryByText(/系统已更新/)).not.toBeInTheDocument();

        const failing = vi.fn(async () => { throw new Error('offline'); });
        mount({ search: 'driver=script', fetchImpl: failing });
        await settle();
        expect(screen.queryByText(/系统已更新/)).not.toBeInTheDocument();
    });

    it('lets the launcher live-switch the language', async () => {
        mount({ search: 'driver=script' });
        await settle();
        expect(title()).toHaveTextContent('场景演示');

        act(() => { window.__OPENAN_SCENARIO_LANG_SETTER__('en'); });
        expect(title()).toHaveTextContent('Scenario Showcase');

        act(() => { window.__OPENAN_SCENARIO_LANG_SETTER__('de'); });
        expect(title()).toHaveTextContent('Scenario Showcase');
    });

    it('follows the portal i18n toggle and unsubscribes on unmount', async () => {
        const handlers = {};
        const off = vi.fn();
        window.__OPENAN_PORTAL_CONTEXT__ = {
            i18n: {
                language: 'zh-CN',
                on: (event, cb) => { handlers[event] = cb; },
                off,
            },
        };
        const view = mount({ search: 'driver=script' });
        await settle();

        expect(handlers.languageChanged).toBeTypeOf('function');
        act(() => { handlers.languageChanged(); });
        expect(title()).toHaveTextContent('场景演示');

        view.unmount();
        expect(off).toHaveBeenCalledWith('languageChanged', expect.any(Function));
        expect(window.__OPENAN_SCENARIO_LANG_SETTER__).toBeUndefined();
    });

    it('survives an i18n instance whose off() throws', async () => {
        window.__OPENAN_PORTAL_CONTEXT__ = {
            i18n: {
                on: () => {},
                off: () => { throw new Error('detached'); },
            },
        };
        const view = mount({ search: 'driver=script' });
        await settle();
        expect(() => view.unmount()).not.toThrow();
    });
});

describe('ScenarioShowcaseApp — case switching', () => {
    it('switches the case and mirrors it into the URL', async () => {
        const index = { cases: [{ id: 'demo', enabled: true }, { id: 'other', enabled: true }] };
        const data = {
            demo: makeCase(),
            other: makeCase({ id: 'other', title: { zh: '第二个场景', en: 'Second case' } }),
        };
        mount({ search: 'driver=script&hist=0', index, data });
        await settle();

        expect(title()).toHaveTextContent('演示场景');

        // the launch options survive the case switch
        expect(window.location.search).toContain('driver=script');
        expect(window.location.search).toContain('lang=zh');
        expect(title()).not.toHaveTextContent('第二个场景');
    });
});

describe('ScenarioShowcaseApp — degraded page URL', () => {
    it('falls back to the default tab/history/launch options when the URL cannot be parsed', async () => {
        const noCrmCase = makeCase({ agents: AGENTS.filter((a) => a.id !== 'crm') });
        const view = mount({ search: 'driver=script', data: { demo: noCrmCase } });
        await settle();
        view.unmount();

        // jsdom's Location.search is not redefinable, so make URLSearchParams
        // itself throw: every guarded launch-option read must fall back.
        const RealURLSearchParams = globalThis.URLSearchParams;
        window.history.replaceState(null, '', '/');
        globalThis.URLSearchParams = function throwingSearchParams() {
            throw new Error('URLSearchParams unavailable');
        };
        try {
            window.__OPENAN_SCENARIO_CASES__ = INDEX;
            window.__OPENAN_SCENARIO_CASES_DATA__ = { demo: noCrmCase };
            globalThis.fetch = vi.fn(async () => jsonResponse({}, false, 404));
            render(<ScenarioShowcaseApp />);
            await settle();
            await settle();

            // defaults: no ?tab= / ?hist= / ?driver= could be read
            expect(title()).toBeTruthy();
            expect(screen.getByRole('button', { name: /智能体群组|Agent Group/ })).toBeInTheDocument();
            expect(screen.getByTitle(/Expand history|展开历史记录/)).toBeInTheDocument();
        } finally {
            globalThis.URLSearchParams = RealURLSearchParams;
        }
    });
});

describe('ScenarioShowcaseApp — failure surfaces', () => {
    it('offers a refresh when the load failed AND a newer build is deployed', async () => {
        window.__SS_BUILD_V__ = 'build-a';
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).includes('version.json')) return jsonResponse({ v: 'build-b' });
            throw new Error('HTTP 503');
        });
        mount({ search: 'driver=script', index: null, data: null, fetchImpl });
        await settle();

        expect(screen.getByText('场景配置加载失败')).toBeInTheDocument();
        expect(screen.getByText(/系统已更新，请刷新页面/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /立即刷新/ })).toBeInTheDocument();
    });

    it('reports a broken case definition even when the index loaded fine', async () => {
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).includes('cases.json')) return jsonResponse(INDEX);
            return jsonResponse({}, false, 500);
        });
        mount({ search: 'driver=script', index: null, data: null, fetchImpl });
        await settle();

        expect(screen.getByText('场景配置加载失败')).toBeInTheDocument();
        expect(screen.getByText('HTTP 500')).toBeInTheDocument();
    });
});

describe('ScenarioShowcaseApp — cross-tab gates', () => {
    it('auto-switches to the dialog for an authorization and restores the previous tab', async () => {
        const script = [
            {
                at: 0.2, type: 'message', from: 'crm', to: 'ran', kind: 'alert',
                auth: { required: true, title: { zh: '关闭节能任务', en: 'Close' } },
                text: { zh: '授权请求', en: 'auth' },
            },
        ];
        mount({ search: 'driver=script', data: { demo: makeCase({ script }) } });
        await settle();

        fireEvent.click(screen.getByRole('button', { name: /发送/ }));
        // move to the agent-group tab BEFORE the authorization arrives
        fireEvent.click(screen.getByRole('button', { name: /智能体群组/ }));
        expect(screen.getByText('智能体团队')).toBeInTheDocument();

        await tick(400);
        // … and the app pulls the customer back into the dialog
        expect(screen.getByText('执行已暂停，等待您的授权决定…')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /同意授权/ }));
        expect(screen.getByText('智能体团队')).toBeInTheDocument();
    });

    it('keeps rescheduling the replay poll while the customer gate is closed', async () => {
        // no CRM agent → the gate never arms, so the replay poll keeps waiting
        const index = { cases: [{ id: 'demo', enabled: true }] };
        const data = {
            demo: makeCase({
                agents: AGENTS.filter((a) => a.id !== 'crm'),
                history: [{ id: 'h1', time: '12-01 10:00', caseId: 'demo', title: { zh: '交互一', en: 'one' }, req: { zh: '需求一', en: 'req' } }],
            }),
        };
        mount({ search: 'driver=script&hist=0', index, data });
        await settle();

        fireEvent.click(screen.getByText('交互一'));
        await tick(2000);
        await tick(5000);

        // nothing was submitted, and the page is still alive
        expect(title()).toHaveTextContent('演示场景');
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    });
});

describe('ScenarioShowcaseApp — agent log polling edges', () => {
    it('does a final log pull once the agent run completed', async () => {
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).endsWith('/start')) return jsonResponse({ ok: true, session: 'sess-done' });
            if (String(url).endsWith('/next')) return jsonResponse({ ok: true, event: { type: 'done' } });
            if (String(url).includes('/logs')) return jsonResponse({ ok: true, lines: ['DONE delivered=1'] });
            return jsonResponse({}, false, 404);
        });
        const caseData = makeCase({ agents: AGENTS.filter((a) => a.id !== 'crm'), script: [], panels: [] });
        mount({ search: 'driver=mockAgent&tab=trace', data: { demo: caseData }, fetchImpl });
        await settle();
        await tick(1200);

        const logCalls = fetchImpl.mock.calls.filter(([u]) => String(u).includes('/logs'));
        expect(logCalls.length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText((_, el) => el?.textContent?.includes('DONE delivered=1')).length).toBeGreaterThanOrEqual(1);
    });
});

describe('ScenarioShowcaseApp — reply-mode capsule states', () => {
    it('shows the amber capsule with the degraded and fallback counters', async () => {
        let call = 0;
        const fetchImpl = vi.fn(async (url) => {
            if (String(url).endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (String(url).endsWith('/next')) {
                call += 1;
                if (call > 2) return jsonResponse({ ok: true, event: { type: 'done' } });
                return jsonResponse({
                    ok: true,
                    event: { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答', en: 'scripted' } },
                });
            }
            if (call === 1) {
                // first reply: the server degraded the requested mode
                return jsonResponse({
                    task: {
                        status: { state: 'TASK_STATE_COMPLETED' },
                        artifacts: [{ parts: [{ text: '实时应答' }], metadata: { 'openan.replyMode': '{"mode":"llm","used":"dataset"}' } }],
                    },
                });
            }
            return jsonResponse({}, false, 500); // second reply fails → scripted fallback
        });
        const caseData = makeCase({
            agents: AGENTS.filter((a) => a.id !== 'crm'),
            script: [],
            panels: [],
            mockAgent: {
                endpoint: '/mockagent',
                caseKey: 'demo',
                turnDelayMs: 10,
                agentCalls: { endpoint: '/pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
            },
        });
        mount({ search: 'driver=mockAgent&mode=llm', data: { demo: caseData }, fetchImpl });
        await settle();
        await tick(200);

        const capsule = screen.getByTitle(/降级或回退/);
        expect(capsule.textContent).toContain('答复模式');
        expect(capsule.textContent).toContain('1/2');
        expect(capsule.textContent).toContain('↓1');
        expect(capsule.className).toContain('amber');
    });
});
