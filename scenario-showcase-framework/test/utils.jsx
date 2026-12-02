// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** Shared test utilities: localization helpers, fake-clock helpers, and the
 *  bilingual fixtures every component suite renders. */
import { act } from '@testing-library/react';
import { vi } from 'vitest';
import { triggerResize } from './stubs/env.js';

/** pickLang equivalent for assertions (en falls back to zh and vice versa). */
export function pickValue(lang, value) {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object') {
        return lang === 'zh' ? (value.zh || value.en || '') : (value.en || value.zh || '');
    }
    return String(value);
}

/** `pick` prop as the app passes it (bound to a language). */
export const makePick = (lang = 'zh') => (value) => pickValue(lang, value);

/** `tr` prop as the app passes it — returns the UI-language string. */
export const makeTr = (lang = 'zh') => (key, zhText, enText) => (lang === 'zh' ? zhText : enText);

export const pick = makePick('zh');
export const tr = makeTr('zh');
export const pickEn = makePick('en');
export const trEn = makeTr('en');

/** Flush pending microtasks inside act(). */
export async function flush() {
    await act(async () => { await Promise.resolve(); });
}

/** Advance fake timers (must already be installed) inside act(). */
export async function advance(ms) {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
}

/** Deliver a synthetic ResizeObserver content rect inside act(). */
export function resize(width, height) {
    act(() => {
        triggerResize(width, height);
    });
}

/* ───────────────────────── fixtures ───────────────────────── */

export const AGENTS = [
    {
        id: 'crm',
        name: { zh: 'CRM 智能体', en: 'CRM Agent' },
        color: 'rose',
        role: 'host',
        skills: ['Intent Parsing', 'Team Assembly', 'Handoff', 'Extra Skill'],
    },
    {
        id: 'live-streaming',
        name: { zh: '直播保障智能体', en: 'Live Streaming Agent' },
        color: 'blue',
        role: 'domain',
        skills: ['Live Quality'],
    },
    {
        id: 'assurance',
        name: { zh: '体验保障智能体', en: 'Assurance Agent' },
        color: 'emerald',
        role: 'support',
        skills: [],
    },
    {
        id: 'ran',
        name: { zh: 'RAN 智能体', en: 'RAN Agent' },
        color: 'amber',
        role: 'unknown-role',
        skills: ['Energy Saving', 'Power Arbitration', 'Third Skill'],
    },
];

export const STEPS = [
    { id: 'crm-intent', name: { zh: '接收客户意图', en: 'Receive Intent' }, short: { zh: '意图', en: 'Intent' }, agent: 'crm', type: 'selfloop', skill: 'IntentParsing', task: 'REQ-2026-0001', next: ['live-streaming', 'assurance', 'ran'] },
    { id: 'crm-assemble', name: { zh: '组建保障团队', en: 'Assemble Team' }, short: { zh: '组建', en: 'Assemble' }, agent: 'crm', type: 'selfloop', skill: 'Assembly' },
    { id: 'live-check', name: { zh: '直播质量核查', en: 'Live Check' }, short: { zh: '核查', en: 'Check' }, agent: 'live-streaming', skill: 'QoS', task: 'T-2' },
    { id: 'ran-power', name: { zh: '功率提升', en: 'Power Boost' }, short: { zh: '功率', en: 'Power' }, agent: 'ran', skill: 'Energy' },
    { id: 'assure-verify', name: { zh: '体验复核', en: 'Assurance Verify' }, short: { zh: '复核', en: 'Verify' }, agent: 'assurance' },
];

export const KPI_ATTACHMENT = {
    type: 'kpi',
    items: [
        { icon: 'users', label: { zh: '现场观众', en: 'Audience' }, value: { zh: '5.2万', en: '52K' }, trend: 'up' },
        { icon: 'clock', label: { zh: '直播时长', en: 'Duration' }, value: '3h', trend: 'down' },
        { icon: 'unknown-icon', label: { zh: '赛道小区', en: 'Cells' }, value: '4', trend: 'flat' },
    ],
};

export const TABLE_ATTACHMENT = {
    type: 'table',
    title: { zh: '小区指标', en: 'Cell KPIs' },
    headers: [{ zh: '小区', en: 'Cell' }, 'KQI'],
    rows: [
        [{ zh: 'Cell-1', en: 'Cell-1' }, '92'],
        [{ zh: 'Cell-2', en: 'Cell-2' }, '81'],
    ],
};

export const SPARK_ATTACHMENT = {
    type: 'spark',
    series: [
        { name: { zh: '上行', en: 'Uplink' }, color: '#22c55e', points: [10, 40, 30, 70] },
        { name: { zh: '单点', en: 'Single' }, color: '#f59e0b', points: [5] },
    ],
};

export const LIST_ATTACHMENT = {
    type: 'list',
    items: [
        { icon: 'check', text: { zh: '策略已下发', en: 'Policy dispatched' } },
        { icon: 'video', text: { zh: '直播已恢复', en: 'Stream restored' } },
    ],
};

export const MESSAGES = [
    {
        at: 0.2,
        from: 'live-streaming',
        to: 'assurance',
        kind: 'request',
        step: 'live-check',
        text: { zh: '收到直播保障订阅', en: 'Subscription received' },
        attachments: [KPI_ATTACHMENT, TABLE_ATTACHMENT, SPARK_ATTACHMENT, LIST_ATTACHMENT, { type: 'mystery' }],
    },
    {
        at: 1.5,
        from: 'crm',
        to: 'live-streaming',
        kind: 'info',
        text: { zh: '正在组建团队', en: 'Assembling team' },
        assembles: ['live-streaming', 'assurance'],
        intent: { reqId: 'REQ-2026-1234', text: { zh: '赛事保障需求', en: 'Event assurance request' } },
    },
    {
        at: 2.5,
        from: 'ran',
        to: 'assurance',
        kind: 'a2at',
        step: 'ran-power',
        text: { zh: 'A2A-T 协商请求', en: 'A2A-T negotiation request' },
        a2at: {
            verb: 'NEGOTIATE_REQUEST',
            session: 'a2at-sess-1',
            clauses: [{ k: { zh: '协商标的', en: 'Subject' }, v: { zh: 'Cell-3 节能任务', en: 'Cell-3 energy task' } }],
        },
    },
    {
        at: 3.5,
        from: 'assurance',
        to: 'assurance',
        kind: 'a2at',
        step: 'ran-power',
        text: { zh: 'A2A-T 协商裁定', en: 'A2A-T negotiation result' },
        a2at: { verb: 'NEGOTIATE_RESULT', decision: 'ACCEPTED' },
    },
    {
        at: 4.2,
        from: 'crm',
        to: 'ran',
        kind: 'alert',
        step: 'crm-assemble',
        text: { zh: '配置变更授权请求', en: 'Authorization request' },
        auth: {
            required: true,
            source: 'SLA-ES-019',
            via: { zh: 'A2A-T', en: 'A2A-T' },
            title: { zh: '关闭 50% 节能任务', en: 'Close 50% energy tasks' },
            why: { zh: '赛事保障优先', en: 'Event assurance first' },
            action: { zh: '关闭节能任务', en: 'Close energy tasks' },
            changes: [{ label: { zh: '节能率', en: 'Energy saving' }, from: '31%', to: '18%' }],
            impact: { zh: '能耗上升', en: 'Energy cost up' },
        },
    },
    {
        at: 5.0,
        from: 'crm',
        to: 'crm',
        kind: 'info',
        text: { zh: '编排计划', en: 'Orchestration plan' },
        orchestration: {
            title: { zh: '保障编排', en: 'Assurance orchestration' },
            agents: { zh: '3 个智能体', en: '3 agents' },
            steps: [
                { name: { zh: '核查', en: 'Check' }, agent: { zh: '直播', en: 'Live' } },
                { name: { zh: '功率', en: 'Power' }, agent: { zh: 'RAN', en: 'RAN' } },
            ],
        },
    },
    {
        at: 6.0,
        from: 'crm',
        to: 'live-streaming',
        kind: 'response',
        step: 'crm-intent',
        generated: true,
        degraded: true,
        modeInfo: { used: 'dataset', fallback: 'llm unavailable' },
        text: { zh: '保障完成', en: 'Assurance complete' },
        summary: {
            title: { zh: '保障总结', en: 'Summary' },
            rows: [{ label: { zh: '结论', en: 'Result' }, value: { zh: '体验恢复', en: 'Restored' } }],
            close: { zh: '感谢使用', en: 'Thanks' },
        },
    },
    {
        at: 7.0,
        from: 'ran',
        to: 'live-streaming',
        kind: 'response',
        fallback: true,
        text: { zh: '剧本回退', en: 'Scripted fallback' },
    },
];

/** Deep-copy a fixture so a test cannot pollute the next one. */
export const clone = (value) => JSON.parse(JSON.stringify(value));

/** Build a full case definition for ScenarioShowcaseApp integration tests. */
export function makeCase(overrides = {}) {
    return {
        id: 'test-case',
        title: { zh: '测试场景', en: 'Test Case' },
        driver: 'script',
        agents: clone(AGENTS),
        steps: clone(STEPS),
        panels: [],
        script: [],
        history: [],
        layout: {},
        ...overrides,
    };
}
