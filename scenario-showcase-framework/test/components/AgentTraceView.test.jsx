// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** AgentTraceView — the per-agent execution timeline: axis ticks on a 15s
 *  grid, step spans (running vs done), message dots, A2A-T diamonds and the
 *  live time cursor. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AgentTraceView from '../../src/components/AgentTraceView.jsx';
import { AGENTS, STEPS, pick, pickEn, tr, trEn } from '../utils.jsx';

const MIN_MESSAGE = { at: 4, from: 'crm', to: 'ran', kind: 'info', text: { zh: '消息' } };

const renderTrace = (props = {}) => render(
    <AgentTraceView
        tr={tr}
        pick={pick}
        agents={AGENTS}
        steps={STEPS}
        messages={[]}
        stepTimes={{}}
        tSec={0}
        {...props}
    />,
);

describe('AgentTraceView', () => {
    it('always ends the axis on a 15s multiple (min 30s)', () => {
        renderTrace();
        expect(screen.getByText('00:00')).toBeInTheDocument();
        expect(screen.getByText('00:30')).toBeInTheDocument();
        expect(screen.queryByText('00:45')).not.toBeInTheDocument();
    });

    it('extends the axis with the replay clock and the message times', () => {
        renderTrace({ tSec: 47, messages: [MIN_MESSAGE] });
        expect(screen.getByText('01:00')).toBeInTheDocument();
        expect(screen.getByText('T 00:47')).toBeInTheDocument();
    });

    it('extends the axis with step timings', () => {
        renderTrace({ stepTimes: { 'crm-intent': { active: 70, done: 95 } } });
        expect(screen.getByText('01:45')).toBeInTheDocument();
    });

    it('renders one lane per agent with its localized name', () => {
        renderTrace();
        for (const agent of AGENTS) {
            expect(screen.getByText(pick(agent.name))).toBeInTheDocument();
        }
    });

    it('draws a running span for an active step and a solid span once done', () => {
        const { container } = renderTrace({
            stepTimes: { 'crm-intent': { active: 1 }, 'crm-assemble': { active: 2, done: 9 } },
            tSec: 12,
        });
        const running = container.querySelector('.ss-shimmer');
        const done = [...container.querySelectorAll('[title]')]
            .find((el) => el.getAttribute('title').startsWith('crm-assemble'));
        expect(running).toBeTruthy();
        expect(done.className).toContain('bg-emerald-500/80');
        expect(done.getAttribute('title')).toContain('00:02 → 00:09');
    });

    it('skips steps that never started', () => {
        const { container } = renderTrace({ stepTimes: { 'crm-intent': { done: 5 } } });
        const spans = [...container.querySelectorAll('[title]')]
            .filter((el) => el.getAttribute('title').includes('·'));
        expect(spans).toHaveLength(1);
        expect(spans[0].getAttribute('title')).toContain('crm-intent');
    });

    it('plots message dots on the author lane and diamonds for A2A-T', () => {
        const { container } = renderTrace({
            messages: [
                MIN_MESSAGE,
                { at: 6, from: 'assurance', to: 'ran', kind: 'a2at', a2at: {}, text: { zh: '协商' } },
            ],
        });
        const dots = [...container.querySelectorAll('span[title*="→"]')];
        expect(dots).toHaveLength(2);
        expect(dots[0].className).toContain('rounded-full');
        expect(dots[1].className).toContain('rotate-45');
        expect(dots[0].getAttribute('title')).toBe('00:04 · crm → ran · 消息');
    });

    it('renders English labels', () => {
        renderTrace({ tr: trEn, pick: pickEn });
        expect(screen.getByText('Agent Execution Flow')).toBeInTheDocument();
        expect(screen.getByText('Step span')).toBeInTheDocument();
        expect(screen.getByText('A2A-T')).toBeInTheDocument();
    });

    it('handles a case without agents, steps or messages', () => {
        const { container } = renderTrace({ agents: [], steps: [], messages: [] });
        expect(container.textContent).toContain('00:30');
    });
});
