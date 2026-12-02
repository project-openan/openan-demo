// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** InteractionFlowPanel — the collaboration flow with its three views:
 *  平面 (2D swimlane, default) / 3D / 列表 (PSOP stepper). The 3D view is fed
 *  through the three / 3d-force-graph stubs. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import InteractionFlowPanel from '../../src/components/InteractionFlowPanel.jsx';
import { AGENTS, STEPS, pick, pickEn, tr, trEn } from '../utils.jsx';
import { lastInstance } from '../stubs/forceGraph3d.js';

vi.mock('three', () => import('../stubs/three.js'));
vi.mock('3d-force-graph', () => import('../stubs/forceGraph3d.js'));
vi.mock('three-spritetext', () => import('../stubs/threeSpriteText.js'));

const renderFlow = (props = {}) => render(
    <InteractionFlowPanel
        tr={tr}
        pick={pick}
        steps={STEPS}
        agents={AGENTS}
        stepStatus={{ 'crm-intent': 'done', 'crm-assemble': 'active' }}
        progressPct={55}
        {...props}
    />,
);

describe('InteractionFlowPanel', () => {
    it('defaults to the flat swimlane view and shows the PSOP provenance', () => {
        const { container } = renderFlow();
        expect(screen.getByText('协作流程')).toBeInTheDocument();
        expect(screen.getByText('PSOP · psop_live_event_assurance_en')).toBeInTheDocument();
        expect(screen.getByText('55%')).toBeInTheDocument();
        // 2D graph is mounted (nodes carry the step tooltip), 3D is not
        expect(container.querySelector('[title*="crm-intent ·"]')).toBeTruthy();
        expect(lastInstance()).toBeUndefined();
    });

    it('switches to the list view and renders PSOP step metadata', async () => {
        const { container } = renderFlow();
        await userEvent.click(screen.getByRole('button', { name: '列表' }));

        expect(screen.getByText(/crm-intent · 接收客户意图/)).toBeInTheDocument();
        expect(screen.getAllByText('SelfLoop')).toHaveLength(2);
        expect(screen.getAllByText('AllSuccess')).toHaveLength(STEPS.length - 2);
        expect(screen.getByText('REQ-2026-0001')).toBeInTheDocument();
        expect(screen.getByText('IntentParsing')).toBeInTheDocument();
        // done step icon is the emerald check, active one spins
        expect(container.querySelector('.bg-emerald-500')).toBeTruthy();
        expect(container.querySelector('.animate-spin')).toBeTruthy();
    });

    it('marks the self-loop step type with an icon', async () => {
        const { container } = renderFlow({ steps: [STEPS[0]] });
        await userEvent.click(screen.getByRole('button', { name: '列表' }));
        expect(container.querySelector('svg.lucide-repeat')).toBeTruthy();
    });

    it('switches to the 3D view and mounts the force-graph scene', async () => {
        renderFlow();
        await userEvent.click(screen.getByRole('button', { name: '3D' }));

        const instance = lastInstance();
        expect(instance).toBeTruthy();
        // the node accessor comes from the panel's step data
        const nodeLabel = instance.props.nodeLabel;
        expect(nodeLabel({ id: 'crm-intent', name: { zh: '接收客户意图', en: 'Receive Intent' }, agent: 'crm' }))
            .toBe('接收客户意图 ·crm');
        expect(screen.getByText('拖拽旋转 · 滚轮缩放')).toBeInTheDocument();
    });

    it('switches back to the flat view from 3D', async () => {
        const { container } = renderFlow();
        await userEvent.click(screen.getByRole('button', { name: '3D' }));
        await userEvent.click(screen.getByRole('button', { name: '平面' }));
        expect(container.querySelector('[title*="crm-intent ·"]')).toBeTruthy();
    });

    it('renders English labels and the English PSOP stepper', async () => {
        const { container } = renderFlow({ tr: trEn, pick: pickEn });
        expect(screen.getByText('Collaboration Flow')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'List' }));
        expect(screen.getByText(/crm-intent · Receive Intent/)).toBeInTheDocument();
        expect(container.textContent).toContain('AllSuccess');
    });

    it('handles a case without steps or agents', async () => {
        renderFlow({ steps: [], agents: [], stepStatus: {}, progressPct: 0 });
        expect(screen.getByText('0%')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: '列表' }));
        expect(screen.queryByText('SelfLoop')).not.toBeInTheDocument();
    });

    it('renders a step without an id or agent chip', async () => {
        renderFlow({
            steps: [{ name: { zh: '匿名步骤', en: 'Anonymous' }, agent: 'nobody' }],
            stepStatus: {},
        });
        await userEvent.click(screen.getByRole('button', { name: '列表' }));
        expect(screen.getByText('匿名步骤')).toBeInTheDocument();
    });
});
