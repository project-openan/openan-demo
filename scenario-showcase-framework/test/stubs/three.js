// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Minimal `three` stand-in for jsdom.
 *
 * WebGL cannot run under jsdom, but WorkflowGraph3D's own logic (node
 * construction, glow sizing, layout, lane bands, the animation registry) is
 * plain object wiring. The stub keeps that observable: every object records
 * its constructor arguments and material options instead of drawing anything.
 */

class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
        this.x = x;
        this.y = y;
        this.z = z;
    }

    set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
    }

    copy(v) {
        this.x = v.x;
        this.y = v.y;
        this.z = v.z;
        return this;
    }
}

export class Object3D {
    constructor() {
        this.children = [];
        this.position = new Vector3();
        this.rotation = new Vector3();
        this.scale = new Vector3(1, 1, 1);
        this.visible = true;
    }

    add(obj) {
        this.children.push(obj);
        return this;
    }

    remove(obj) {
        const i = this.children.indexOf(obj);
        if (i >= 0) this.children.splice(i, 1);
        return this;
    }

    traverse(cb) {
        cb(this);
        this.children.forEach((c) => c.traverse && c.traverse(cb));
    }
}

export class Scene extends Object3D {
    constructor() {
        super();
        this.fog = null;
        this.isScene = true;
    }
}

export class Group extends Object3D {
    constructor() {
        super();
        this.isGroup = true;
    }
}

export class Mesh extends Object3D {
    constructor(geometry, material) {
        super();
        this.geometry = geometry;
        this.material = material;
        this.isMesh = true;
    }
}

export class Sprite extends Object3D {
    constructor(material) {
        super();
        this.material = material;
        this.isSprite = true;
    }
}

export class Points extends Object3D {
    constructor(geometry, material) {
        super();
        this.geometry = geometry;
        this.material = material;
        this.isPoints = true;
    }
}

export class LineLoop extends Object3D {
    constructor(geometry, material) {
        super();
        this.geometry = geometry;
        this.material = material;
        this.isLineLoop = true;
    }
}

export class BufferGeometry {
    constructor() {
        this.attributes = {};
        this.points = null;
    }

    setAttribute(name, attribute) {
        this.attributes[name] = attribute;
        return this;
    }

    setFromPoints(points) {
        this.points = points;
        return this;
    }
}

export class BufferAttribute {
    constructor(array, itemSize) {
        this.array = array;
        this.itemSize = itemSize;
    }
}

export class Geometry {
    constructor(...args) {
        this.args = args;
    }
}

export class IcosahedronGeometry extends Geometry {}
export class TorusGeometry extends Geometry {}
export class CircleGeometry extends Geometry {}

export class Material {
    constructor(options = {}) {
        Object.assign(this, options);
        this.options = options;
    }
}

export class MeshBasicMaterial extends Material {}
export class SpriteMaterial extends Material {}
export class PointsMaterial extends Material {}
export class LineBasicMaterial extends Material {}

export class CanvasTexture {
    constructor(canvas) {
        this.image = canvas;
    }
}

export class Color {
    constructor(value) {
        this.value = value;
    }
}

export class FogExp2 {
    constructor(color, density) {
        this.color = color;
        this.density = density;
    }
}

export class EllipseCurve {
    constructor(...args) {
        this.args = args;
    }

    /** Deterministic stand-in for the sampled ellipse outline. */
    getPoints(count) {
        const [x, y, rx, rz] = this.args;
        return Array.from({ length: count }, (_, i) => {
            const a = (i / count) * Math.PI * 2;
            return { x: x + Math.cos(a) * rx, y: y + Math.sin(a) * rz };
        });
    }
}

export const AdditiveBlending = 2;
export const DoubleSide = 2;
export const NormalBlending = 1;
