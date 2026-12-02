// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** WorkflowGraph3D — the 3D PSOP view. WebGL is unavailable under jsdom, so
 *  three / 3d-force-graph / three-spritetext are stubbed: the assertions cover
 *  the component's own work — graph data + layered layout, node objects (core /
 *  shell / glow / rings / label per status), the animation registry, the
 *  lane bands, accessor styling, sizing and the WebGL-less fallback. */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WorkflowGraph3DSafe from '../../src/components/WorkflowGraph3D.jsx';
import { AGENTS, STEPS, pick, pickEn, tr } from '../utils.jsx';
import { behavior, lastInstance, resetInstances } from '../stubs/forceGraph3d.js';
import { resize } from '../utils.jsx';

vi.mock('three', () => import('../stubs/three.js'));
vi.mock('3d-force-graph', () => import('../stubs/forceGraph3d.js'));
vi.mock('three-spritetext', () => import('../stubs/threeSpriteText.js'));

let rafCallbacks;

beforeEach(() => {
    resetInstances();
    behavior.throwOnCreate = false;
    rafCallbacks = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => { rafCallbacks.push(cb); return rafCallbacks.length; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

const render3D = (props = {}) => render(
    <WorkflowGraph3DSafe
        tr={tr}
        pick={pick}
        steps={STEPS}
        agents={AGENTS}
        stepStatus={{ 'crm-intent': 'done', 'crm-assemble': 'active' }}
        {...props}
    />,
);

const meshChildren = (group) => group.children.filter((c) => c.isMesh);

describe('WorkflowGraph3D — scene bootstrap', () => {
    it('configures the force graph and feeds it the built graph data', () => {
        render3D();
        const fg = lastInstance();
        const props = fg.props;

        expect(props.backgroundColor).toBe('rgba(0,0,0,0)');
        expect(props.nodeRelSize).toBe(4.5);
        expect(props.linkOpacity).toBe(0.9);
        expect(props.linkDirectionalParticleSpeed).toBe(0.014);
        expect(props.linkDirectionalArrowRelPos).toBe(0.85);
        expect(fg.callsFor('d3Force')[0]).toEqual(['d3Force', 'charge']);
        expect(fg.calls).toContainEqual(['strength', 'charge', -260]);
        // data was pushed into the instance
        expect(props.graphData.nodes.length).toBe(STEPS.length + 1);
        expect(fg.callNames()).toContain('refresh');
    });

    it('adds the fog and both starfield layers', () => {
        render3D();
        const fg = lastInstance();
        expect(fg.scene().fog.density).toBe(0.0011);
        const stars = fg.scene().children.filter((c) => c.isPoints);
        expect(stars).toHaveLength(2);
        expect(stars[0].geometry.attributes.position.array).toHaveLength(650 * 3);
        expect(stars[1].geometry.attributes.position.array).toHaveLength(110 * 3);
    });

    it('builds one lane band (disc + rim + tag) per agent', () => {
        render3D();
        const scene = lastInstance().scene();
        const laneGroup = scene.children.find((c) => c.isGroup);
        // 4 agents → 4 discs + 4 rims + 4 sprite tags
        expect(laneGroup.children.filter((c) => c.isMesh)).toHaveLength(AGENTS.length);
        expect(laneGroup.children.filter((c) => c.isLineLoop)).toHaveLength(AGENTS.length);
        expect(laneGroup.children.filter((c) => c.text)).toHaveLength(AGENTS.length);
        expect(laneGroup.children.find((c) => c.text).text).toBe('CRM 智能体');
    });

    it('uses the cinematic camera and stops auto-rotation on grab', () => {
        render3D();
        const fg = lastInstance();
        expect(fg.callsFor('cameraPosition')[0][1]).toEqual({ x: -320, y: 150, z: 560 });
        expect(fg.controls().autoRotate).toBe(true);
        expect(fg.controls().autoRotateSpeed).toBe(0.5);

        act(() => { fg.controls().emit('start'); });
        expect(fg.controls().autoRotate).toBe(false);
    });

    it('resizes with the container', () => {
        render3D();
        resize(640, 480);
        expect(lastInstance().callsFor('width')).toHaveLength(1);
        expect(lastInstance().callsFor('height')).toHaveLength(1);
    });

    it('tears the scene down on unmount', () => {
        const view = render3D();
        const fg = lastInstance();
        view.unmount();
        expect(fg.callNames()).toContain('_destructor');
    });
});

describe('WorkflowGraph3D — graph data + layered layout', () => {
    const graphOf = () => lastInstance().props.graphData;

    it('caps the workflow with an END node and links every step', () => {
        render3D();
        const data = graphOf();
        expect(data.nodes.at(-1)).toMatchObject({ id: '__end__', end: true, status: 'pending' });
        expect(data.links.slice(0, 5).map((l) => [l.source, l.target])).toEqual([
            ['crm-intent', 'crm-assemble'],
            ['crm-assemble', 'live-check'],
            ['live-check', 'ran-power'],
            ['ran-power', 'assure-verify'],
            ['assure-verify', '__end__'],
        ]);
        // plus the CRM assembly fan-out declared on the first step
        expect(data.links.filter((l) => l.fanout)).toHaveLength(3);
    });

    it('adds the assembly fan-out links declared by a step', () => {
        render3D({
            steps: [
                { id: 'crm-intent', name: { zh: '意图' }, agent: 'crm', next: ['live-streaming', 'ran', 'assurance'] },
                { id: 'live-check', name: { zh: '核查' }, agent: 'live-streaming' },
                { id: 'ran-power', name: { zh: '功率' }, agent: 'ran' },
                { id: 'assure-verify', name: { zh: '复核' }, agent: 'assurance' },
            ],
        });
        const fanout = graphOf().links.filter((l) => l.fanout);
        // live-streaming is already the sequential next step → skipped
        expect(fanout).toHaveLength(2);
        expect(fanout.map((l) => l.target)).toEqual(['ran-power', 'assure-verify']);
    });

    it('flattens each agent lane left→right and tiers the lanes in depth', () => {
        render3D();
        const nodes = graphOf().nodes;
        const crmNodes = nodes.filter((n) => n.agent === 'crm' && !n.end);
        expect(crmNodes[0].fx).toBeLessThan(crmNodes[1].fx);
        expect(crmNodes[0].fy).toBe(crmNodes[1].fy);
        // different agents sit on different Y lanes and Z tiers
        const ranNode = nodes.find((n) => n.id === 'ran-power');
        expect(ranNode.fy).not.toBe(crmNodes[0].fy);
        expect(ranNode.fz).not.toBe(crmNodes[0].fz);
    });

    it('places the END cap one slot past the last agent task', () => {
        render3D();
        const data = graphOf();
        const end = data.nodes.find((n) => n.end);
        // the END cap sits in the LAST agent lane, past its final task
        const lastLane = data.byLane[AGENTS[AGENTS.length - 1].id];
        expect(end.fy).toBe(lastLane[0].fy);
        expect(end.fx).toBeGreaterThan(lastLane[0].fx);
    });

    it('patches the live statuses onto the existing graph objects', () => {
        const { rerender } = render3D();
        const data = graphOf();

        rerender(
            <WorkflowGraph3DSafe
                tr={tr} pick={pick} steps={STEPS} agents={AGENTS}
                stepStatus={{ 'crm-intent': 'done', 'crm-assemble': 'active', 'live-check': 'done' }}
            />,
        );

        expect(lastInstance().props.graphData).toBe(data); // no layout rebuild
        expect(data.nodes.find((n) => n.id === 'crm-intent').status).toBe('done');
        expect(data.links[0].status).toBe('active');
        expect(lastInstance().callNames()).toContain('refresh');
    });

    it('rebuilds the layout when the step list changes', () => {
        const { rerender } = render3D();
        const first = graphOf();

        rerender(
            <WorkflowGraph3DSafe tr={tr} pick={pick} steps={STEPS.slice(0, 2)} agents={AGENTS} stepStatus={{}} />,
        );

        expect(lastInstance().props.graphData).not.toBe(first);
        expect(lastInstance().props.graphData.nodes).toHaveLength(3);
        // the previous lane group is removed from the scene
        expect(lastInstance().scene().children.filter((c) => c.isGroup)).toHaveLength(1);
    });

    it('handles a case without steps', () => {
        render3D({ steps: [], stepStatus: {} });
        const data = graphOf();
        expect(data.nodes).toHaveLength(0);
        expect(data.links).toHaveLength(0);
    });
});

describe('WorkflowGraph3D — link styling accessors', () => {
    const accessors = () => lastInstance().props;

    it('colors and widths links by replay status', () => {
        render3D();
        const a = accessors();
        expect(a.linkColor({ status: 'done' })).toBe('#34d399');
        expect(a.linkColor({ status: 'active' })).toBe('#38bdf8');
        expect(a.linkColor({ status: 'pending' })).toBe('#27272a');

        expect(a.linkWidth({ status: 'active' })).toBe(2.4);
        expect(a.linkWidth({ status: 'pending', fanout: true })).toBe(1.2);
        expect(a.linkWidth({ status: 'done' })).toBe(1.1);
        expect(a.linkWidth({ status: 'pending' })).toBe(0.5);

        expect(a.linkDirectionalParticles({ status: 'active' })).toBe(6);
        expect(a.linkDirectionalParticles({ status: 'done' })).toBe(2);
        expect(a.linkDirectionalParticles({ status: 'pending' })).toBe(0);

        expect(a.linkDirectionalArrowLength({ status: 'active' })).toBe(4.6);
        expect(a.linkDirectionalArrowLength({ status: 'done' })).toBe(3);
        expect(a.linkDirectionalArrowLength({ status: 'pending' })).toBe(0);

        expect(a.linkDirectionalParticleColor({ status: 'active' })).toBe('#bae6fd');
        expect(a.linkDirectionalParticleColor({ status: 'pending' })).toBe('#6ee7b7');
        expect(a.linkDirectionalArrowColor({ status: 'active' })).toBe('#7dd3fc');
        expect(a.linkDirectionalArrowColor({ status: 'done' })).toBe('#34d399');
        expect(a.linkDirectionalParticleWidth({ status: 'active' })).toBe(5);
    });

    it('curves fan-out links differently from the sequential chain', () => {
        render3D();
        const a = accessors();
        expect(a.linkCurvature({ fanout: true, index: 0 })).toBe(0.35);
        expect(a.linkCurvature({ index: 0 })).toBe(-0.16);
        expect(a.linkCurvature({ index: 1 })).toBe(0.16);
    });

    it('labels nodes with their localized name and agent', () => {
        render3D();
        const a = accessors();
        expect(a.nodeLabel({ id: 'crm-intent', name: { zh: '接收客户意图', en: 'Intent' }, agent: 'crm' }))
            .toBe('接收客户意图 ·crm');
        expect(a.nodeLabel({ id: '__end__', end: true, name: { zh: '结束' }, agent: '' })).toBe('END ·');
    });
});

describe('WorkflowGraph3D — node objects', () => {
    const nodeObjectFor = (nodePatch) => {
        render3D();
        const node = { id: 'n1', name: { zh: '步骤', en: 'Step' }, agent: 'ran', agentColor: 'amber', ...nodePatch };
        return { group: lastInstance().props.nodeThreeObject(node), node };
    };

    it('builds the dim pending node', () => {
        const { group } = nodeObjectFor({ status: 'pending' });
        const [core, shell] = meshChildren(group);
        expect(core.geometry.args[0]).toBe(6);
        expect(core.material.options.color).toBe('#52525b');
        expect(shell.material.options.opacity).toBe(0.16);
        expect(shell.material.options.wireframe).toBe(true);
        expect(shell.material.options.color).toBe('#f59e0b'); // agent color
        const glow = group.children.find((c) => c.isSprite);
        expect(glow.material.options.opacity).toBe(0.14);
        expect(glow.scale.x).toBe(17);
        expect(group.children.find((c) => c.text).color).toBe('#71717a');
    });

    it('builds the bright active node with its orbit rings', () => {
        const { group } = nodeObjectFor({ status: 'active' });
        const meshes = meshChildren(group);
        expect(meshes[0].geometry.args[0]).toBe(7);
        expect(meshes[0].material.options.color).toBe('#ffffff');
        expect(meshes[1].geometry.args[0]).toBe(13);
        expect(meshes[1].material.options.opacity).toBe(0.5);
        // core, shell + two orbit rings
        expect(meshes).toHaveLength(4);
        expect(meshes[2].geometry.args).toEqual([17, 0.5, 8, 64]);
        expect(meshes[3].geometry.args).toEqual([21.5, 0.28, 8, 64]);
        expect(meshes[2].rotation.x).toBeCloseTo(Math.PI / 2.6);
        expect(group.children.find((c) => c.isSprite).material.options.opacity).toBe(0.95);
        expect(group.children.find((c) => c.text).color).toBe('#fafafa');
    });

    it('builds the completed node with its agent glow', () => {
        const { group } = nodeObjectFor({ status: 'done' });
        const [core, shell] = meshChildren(group);
        expect(core.material.options.color).toBe('#f59e0b');
        expect(shell.material.options.opacity).toBe(0.32);
        const glow = group.children.find((c) => c.isSprite);
        expect(glow.material.options.opacity).toBe(0.55);
        expect(glow.scale.x).toBe(33);
    });

    it('builds the neutral END node', () => {
        const { group } = nodeObjectFor({ end: true, status: 'pending' });
        const [core, shell] = meshChildren(group);
        expect(core.material.options.color).toBe('#a1a1aa');
        expect(shell.geometry.args[0]).toBe(9);
        expect(shell.material.options.color).toBe('#71717a');
        expect(group.children.find((c) => c.isSprite).scale.x).toBe(15);
        expect(group.children.find((c) => c.text).text).toBe('END');
    });

    it('falls back to the neutral color for an unknown agent color', () => {
        const { group } = nodeObjectFor({ status: 'done', agentColor: 'chartreuse' });
        expect(meshChildren(group)[0].material.options.color).toBe('#71717a');
    });

    it('prefers the short label and falls back to the full name', () => {
        render3D();
        const nodeLabel = (n) => lastInstance().props.nodeThreeObject(n).children.find((c) => c.text).text;
        expect(nodeLabel({ id: 'a', short: { zh: '短', en: 'S' }, name: { zh: '长名字', en: 'Long' }, agentColor: 'blue' })).toBe('短');
        expect(nodeLabel({ id: 'b', name: { zh: '长名字', en: 'Long' }, agentColor: 'blue' })).toBe('长名字');
    });
});

describe('WorkflowGraph3D — animation + framing', () => {
    it('animates the registered nodes on every frame', () => {
        render3D();
        // register an active and a done node in the animation registry
        const fg = lastInstance();
        const active = fg.props.nodeThreeObject({ id: 'a1', name: { zh: '活动' }, agentColor: 'blue', status: 'active' });
        const done = fg.props.nodeThreeObject({ id: 'd1', name: { zh: '完成' }, agentColor: 'blue', status: 'done' });

        expect(rafCallbacks.length).toBeGreaterThan(0);
        const tick = rafCallbacks[0];
        act(() => { tick(); });

        const activeShell = active.children.find((c) => c.isMesh && c.material.options.wireframe);
        expect(activeShell.rotation.y).not.toBe(0);
        const doneShell = done.children.find((c) => c.isMesh && c.material.options.wireframe);
        expect(doneShell.rotation.y).not.toBe(0);
        // rings spin only for the active node (core, ring, ring2)
        const nonWire = active.children.filter((c) => c.isMesh && !c.material.options.wireframe);
        expect(nonWire).toHaveLength(3);
        expect(nonWire[1].rotation.z).not.toBe(0);
        expect(nonWire[2].rotation.z).not.toBe(0);
        // the frame schedules the next one
        expect(rafCallbacks.length).toBeGreaterThan(1);
    });

    it('frames the layout once the engine settles and after a data swap', () => {
        vi.useFakeTimers();
        render3D();
        const fg = lastInstance();
        act(() => { vi.advanceTimersByTime(700); });
        expect(fg.callsFor('zoomToFit')).toHaveLength(1);
        expect(fg.callsFor('zoomToFit')[0]).toEqual(['zoomToFit', 900, 1.15]);

        act(() => { fg.props.onEngineStop(); });
        expect(fg.callsFor('zoomToFit')).toHaveLength(2);
    });

    it('stops animating after unmount', () => {
        const view = render3D();
        const tick = rafCallbacks[0];
        view.unmount();
        expect(() => act(() => { tick(); })).not.toThrow();
    });
});

describe('WorkflowGraph3D — chrome and fallbacks', () => {
    it('renders the agent legend and the interaction hint', () => {
        render3D();
        expect(screen.getByText('CRM 智能体')).toBeInTheDocument();
        expect(screen.getByText('拖拽旋转 · 滚轮缩放')).toBeInTheDocument();
    });

    it('renders the English hint', () => {
        render3D({ pick: pickEn, tr: (k, zh, en) => en });
        expect(screen.getByText('Drag to rotate · Wheel to zoom')).toBeInTheDocument();
    });

    it('falls back to the 2D swimlane when WebGL is unavailable', () => {
        behavior.throwOnCreate = true;
        render(<WorkflowGraph3DSafe tr={tr} pick={pick} steps={STEPS} agents={AGENTS} stepStatus={{}} />);
        // the 2D graph renders the step cards
        expect(screen.getByText('意图')).toBeInTheDocument();
        expect(screen.queryByText('拖拽旋转 · 滚轮缩放')).not.toBeInTheDocument();
    });

    it('renders the 2D fallback through the error boundary when the 3D view throws', () => {
        // the hint is the only place the 3D view calls `tr`; the 2D fallback
        // never does, so it can render the same case successfully
        const explodingTr = (key, zh) => {
            if (key === 'ss.flow3d.hint') throw new Error('3D scene exploded');
            return zh;
        };
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            render(<WorkflowGraph3DSafe tr={explodingTr} pick={pick} steps={STEPS} agents={AGENTS} stepStatus={{}} />);
            expect(screen.getByText('意图')).toBeInTheDocument();
            expect(screen.queryByText('拖拽旋转 · 滚轮缩放')).not.toBeInTheDocument();
        } finally {
            consoleError.mockRestore();
        }
    });
});
