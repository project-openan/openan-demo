// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** Minimal `three-spritetext` stand-in: records label text + style props. */
export default class SpriteText {
    constructor(text) {
        this.text = text;
        this.color = '#ffffff';
        this.textHeight = 10;
        this.fontWeight = '400';
        this.backgroundColor = null;
        this.padding = 0;
        this.borderRadius = 0;
        this.position = {
            x: 0,
            y: 0,
            z: 0,
            set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; },
        };
    }
}
