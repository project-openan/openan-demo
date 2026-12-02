// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** WorkflowGraph (2D swimlane) — lane bands, node placement, status icons,
 *  sequential + fan-out edges and the END cap. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import WorkflowGraph from '../../src/components/WorkflowGraph.jsx';
import { AGENTS, STEPS, pick, pickEn } from '../utils.jsx';

const renderGraph = (props = {}) => render(
    <WorkflowGraph
        pick={pick}
        steps={STEPS}
        agents={AGENTS}
        stepStatus={{}}
        {...props}
    />,
);

/** Edges live in the lane-field SVG (viewBox 0 0 100 100); icons have paths too. */
const edgePaths = (container) => [
    ...container.querySelector('svg[viewBox="0 0 100 100"]').querySelectorAll('path'),
];

describe('WorkflowGraph', () => {
    it('draws one lane per agent and a node per step', () => {
        const { container } = renderGraph();
        expect(screen.getByText('CRM 智能体')).toBeInTheDocument();
        expect(screen.getAllByTitle(/·/)).toHaveLength(STEPS.length);
        expect(container.textContent).toContain('END');
    });

    it('labels nodes with the short name, falling back to the full name', () => {
        const steps = [...STEPS, { id: 'tail', name: { zh: '收尾步骤', en: 'Tail' }, agent: 'crm' }];
        renderGraph({ steps });
        expect(screen.getByText('意图')).toBeInTheDocument();
        expect(screen.getByText('核查')).toBeInTheDocument();
        // step without `short` → full name
        expect(screen.getByText('收尾步骤')).toBeInTheDocument();
    });

    it('exposes step ids, skills and task ids through the node tooltip', () => {
        renderGraph();
        const node = screen.getByTitle(/crm-intent/);
        expect(node.getAttribute('title')).toContain('REQ-2026-0001');
        expect(node.getAttribute('title')).toContain('IntentParsing');
    });

    it('renders a sequential edge per transition plus one fan-out edge per assembly target', () => {
        const { container } = renderGraph();
        // 5 chain edges (the last lands on END) + 3 fan-out edges for
        // `next: [live-streaming, assurance, ran]` (all of them skip ahead)
        expect(edgePaths(container)).toHaveLength(STEPS.length + 3);
    });

    it('styles edges by the target step status', () => {
        const { container } = renderGraph({
            stepStatus: { 'crm-assemble': 'active', 'live-check': 'done' },
        });
        const paths = edgePaths(container);
        expect(paths.some((p) => p.getAttribute('class').includes('stroke-blue-500'))).toBe(true);
        expect(paths.some((p) => p.getAttribute('class').includes('stroke-emerald-500/70'))).toBe(true);
        expect(paths.some((p) => p.getAttribute('stroke-dasharray') === '3 2')).toBe(true);
        // the fan-out edge is dashed differently
        expect(paths.some((p) => p.getAttribute('stroke-dasharray') === '5 3')).toBe(true);
        expect(paths.some((p) => p.getAttribute('opacity') === '0.85')).toBe(true);
    });

    it('shows the three node states via their icon markup', () => {
        const { container } = renderGraph({
            stepStatus: { 'crm-intent': 'done', 'crm-assemble': 'active' },
        });
        const nodes = [...container.querySelectorAll('[title*="·"]')];
        const done = nodes.find((n) => n.getAttribute('title').includes('crm-intent'));
        const active = nodes.find((n) => n.getAttribute('title').includes('crm-assemble'));
        const pending = nodes.find((n) => n.getAttribute('title').includes('live-check'));

        expect(done.querySelector('.bg-emerald-500')).toBeTruthy();
        expect(active.querySelector('.animate-spin')).toBeTruthy();
        expect(active.className).toContain('ring-2');
        expect(pending.textContent).toContain('核查');
        expect(pending.className).not.toContain('ring-2');
    });

    it('renders English labels', () => {
        renderGraph({ pick: pickEn });
        expect(screen.getByText('Live Streaming Agent')).toBeInTheDocument();
        expect(screen.getByText('Check')).toBeInTheDocument();
    });

    it('handles a case with no steps (END cap only)', () => {
        const { container } = renderGraph({ steps: [], stepStatus: {} });
        expect(edgePaths(container)).toHaveLength(0);
        expect(container.textContent).toContain('END');
    });

    it('handles an agent whose steps are missing from the lane map', () => {
        const orphan = [{ id: 'ghost-step', name: { zh: '幽灵步骤', en: 'Ghost' }, agent: 'nobody' }];
        const { container } = renderGraph({ steps: orphan, stepStatus: {} });
        expect(screen.getByText('幽灵步骤')).toBeInTheDocument();
        expect(edgePaths(container)).toHaveLength(1);
    });
});
