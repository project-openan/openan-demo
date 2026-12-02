// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** AgentTeamBar — team size, per-agent role/skills and the live "speaking"
 *  marker. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AgentTeamBar from '../../src/components/AgentTeamBar.jsx';
import { AGENTS, pick, pickEn, tr, trEn } from '../utils.jsx';

const renderBar = (props = {}) => render(
    <AgentTeamBar
        tr={tr}
        pick={pick}
        agents={AGENTS}
        speakingAgent={null}
        doneCount={2}
        totalSteps={5}
        {...props}
    />,
);

describe('AgentTeamBar', () => {
    it('summarizes the team size and step progress', () => {
        renderBar();
        expect(screen.getByText('智能体团队')).toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === '4 个智能体')).toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === '已完成步骤 2/5')).toBeInTheDocument();
    });

    it('renders one card per agent with its localized name', () => {
        const { container } = renderBar();
        expect(container.querySelectorAll('section > div.overflow-x-auto > div')).toHaveLength(4);
        expect(screen.getByText('CRM 智能体')).toBeInTheDocument();
        expect(screen.getByText('RAN 智能体')).toBeInTheDocument();
    });

    it('maps roles to labels and falls back to the raw role string', () => {
        renderBar();
        expect(screen.getByText('工作流宿主')).toBeInTheDocument();
        expect(screen.getByText('专业域')).toBeInTheDocument();
        expect(screen.getByText('支撑')).toBeInTheDocument();
        expect(screen.getByText('unknown-role')).toBeInTheDocument();
    });

    it('shows at most two skills plus the overflow counter', () => {
        renderBar();
        expect(screen.getByText('Intent Parsing')).toBeInTheDocument();
        expect(screen.getByText('Team Assembly')).toBeInTheDocument();
        expect(screen.queryByText('Handoff')).not.toBeInTheDocument();
        expect(screen.getByText('+2')).toBeInTheDocument();
        expect(screen.getByText('+1')).toBeInTheDocument();
    });

    it('marks exactly the speaking agent as LIVE', () => {
        renderBar({ speakingAgent: 'live-streaming' });
        expect(screen.getAllByText('交互中')).toHaveLength(1);
        expect(screen.getByText('交互中')).toHaveClass('bg-blue-500');
    });

    it('labels the speaking badge in English when the UI language is English', () => {
        renderBar({ speakingAgent: 'crm', tr: trEn, pick: pickEn });
        expect(screen.getAllByText('LIVE')).toHaveLength(1);
    });

    it('renders English labels when the UI language is English', () => {
        renderBar({ tr: trEn, pick: pickEn });
        expect(screen.getByText('Agent Team')).toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === 'Steps done 2/5')).toBeInTheDocument();
        expect(screen.getByText('Workflow Host')).toBeInTheDocument();
    });

    it('survives an empty team', () => {
        renderBar({ agents: [], doneCount: 0, totalSteps: 0 });
        expect(screen.getByText((_, el) => el?.textContent === '0 个智能体')).toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === '已完成步骤 0/0')).toBeInTheDocument();
    });
});
