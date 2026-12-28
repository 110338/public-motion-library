"""Adapt the CC0 head, hair, eyebrows, eyes and hands only. Inputs are never extracted.

The rest of the character (outfit, shoes, reference skeleton and shape keys)
is authored locally. The vertex colors bake samples of the source materials.
"""
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from struct import pack
import subprocess
import sys
from zipfile import ZipFile

import numpy as np
from PIL import Image
from rig import align, unit
from native import require, ROOT

HASH = 'fdbf1804c90dfc1ea03e992bff7da2dfd1a79318e13270a660180f9308455f40'
BASE = 'Universal Base Characters[Standard]/'
BODY = BASE + 'Base Characters/Godot - UE/Superhero_Male_FullBody.gltf'
HAIR = BASE + 'Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/Hair_SimpleParted.gltf'


class Asset:
    def __init__(self, archive, name):
        self.archive, self.folder = archive, name.rsplit('/', 1)[0] + '/'
        self.doc = d = json.loads(archive.read(name))
        self.raw = archive.read(self.folder + d['buffers'][0]['uri'])
        skin = d['skins'][0]
        self.joints = [d['nodes'][i]['name'] for i in skin['joints']]
        inverse = self.array(skin['inverseBindMatrices']).reshape(-1, 4, 4)
        self.bind = dict(zip(self.joints, np.linalg.inv(inverse.transpose(0, 2, 1))))

    def array(self, i):
        a = self.doc['accessors'][i]
        v = self.doc['bufferViews'][a['bufferView']]
        n = {'MAT4': 16, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'SCALAR': 1}[a['type']]
        dtype = {5126: '<f', 5123: '<u2', 5121: 'u1', 5125: '<u4'}[a['componentType']]
        return np.frombuffer(self.raw, dtype, count=a['count']*n,
                             offset=v.get('byteOffset', 0)+a.get('byteOffset', 0)).reshape(-1, n)

    def part(self, i, region=None):
        p = self.doc['meshes'][i]['primitives'][0]
        c = {key: self.array(idx) for key, idx in p['attributes'].items()}
        faces = self.array(p['indices']).reshape(-1, 3)
        if region:
            faces = faces[region(c['POSITION'])[faces].all(axis=1)]
        selected, remap = np.unique(faces.flatten(), return_inverse=True)
        material = self.doc['materials'][p['material']]['pbrMetallicRoughness']
        tex = self.doc['textures'][material['baseColorTexture']['index']]
        uri = self.doc['images'][tex['source']]['uri']
        albedo = np.asarray(Image.open(BytesIO(self.archive.read(self.folder + uri))).convert('RGB'))
        uv = c['TEXCOORD_0'][selected]
        h, w = albedo.shape[:2]
        colors = albedo[(uv[:, 1]*h).astype(int) % h, (uv[:, 0]*w).astype(int) % w].astype(float)
        return {k: v[selected] for k, v in c.items()}, colors, remap


def patch(data, colors, faces, pos, normals=None, weights=None):
    # 15 bytes per vertex. Local positions in 1/16384 m, authored unit normals,
    # sRGB colors, two joint indices and the weight of the second joint.
    count = len(pos)
    if normals is None:
        normals = data['NORMAL']
    if weights is None:
        weights = np.zeros((count, 3))
    require(np.max(abs(pos)) < 1. and count < 65536 and faces.max() < count, 'part bounds')
    coords = np.rint(pos*16384).astype('<i2').view('u1')
    vectors = np.rint(unit(normals)*127).astype('i1').view('u1')
    rgb = np.rint(np.clip(colors, 0, 255)).astype('u1')
    values = np.column_stack([coords, vectors, rgb, weights.astype('u1')])
    return b64encode(pack('<HH', count, len(faces)) + values.tobytes() + faces.astype('<u2').tobytes()).decode()


def skin_rgb(rgb):
    # Preserve value differences at eyelids, lips and knuckles.
    return rgb * [1.24, 1.35, 1.42] + [13, 9, 8]


def head_parts(body, hair):
    for name, asset, i in [('face', body, 2), ('eyes', body, 1), ('brows', body, 0), ('hair', hair, 0)]:
        def region(v):
            return (v[:, 1] > 1.49) & (abs(v[:, 0]) < .115)
        c, rgb, f = asset.part(i, region if name == 'face' else None)
        origin = asset.bind['Head'][:3, 3]
        v = c['POSITION'] - origin
        if name in ('hair', 'brows'):
            rgb = (rgb/138)**1.55 * ([45, 36, 35] if name == 'hair' else [60, 43, 38])
        if name == 'face':
            rgb = skin_rgb(rgb)
            # Taper the neck into the jacket's collar.
            neck = np.clip((-v[:, 1]-.024)/.051, 0., 1.)
            v[:, 0] *= 1-.26*neck
            v[:, 2] = v[:, 2]*(1-.34*neck)+.015*neck
        if name == 'eyes':
            rgb = rgb * [1.14, 1.16, 1.17]
        yield name, patch(c, rgb, f, v)


def hand_part(body, target, side):
    left = side == 'left'
    sign, suffix = (1, '_l') if left else (-1, '_r')
    c, rgb, f = body.part(2, lambda v: v[:, 0]*sign > .655)
    p, n = c['POSITION'], c['NORMAL']
    origin = body.bind['hand'+suffix][:3, 3]
    axis = np.array([[0., 0., -sign], [-sign, 0., 0.], [0., 1., 0.]])
    positions = np.zeros_like(p, dtype=float)
    normals = np.zeros_like(p, dtype=float)
    w = np.zeros((len(p), len(target['order'])))
    for i, name in enumerate(body.joints):
        weight = (c['WEIGHTS_0']*(c['JOINTS_0'] == i)).sum(axis=1)
        if weight.max() < 1e-8:
            continue
        if name.startswith(('lowerarm', 'hand')):
            key = side+'Hand'
            pos = (p-origin) @ axis.T * [.79, .8, .83]
            normal = n @ axis.T
        else:
            finger, part = name.split('_')[:2]
            key = side+('Little' if finger == 'pinky' else finger.title())+str(min(3, int(part)))
            bone = body.bind[name]
            turn = align(axis @ bone[:3, 1], [0., -1., 0.]) @ axis
            pos = (p-bone[:3, 3]) @ turn.T * [.84, .91, .86]
            pos += np.asarray(target['bind'][key])-target['bind'][side+'Hand']
            normal = n @ turn.T
        positions += pos*weight[:, None]
        normals += normal*weight[:, None]
        w[:, target['order'].index(key)] += weight
    indices = np.argsort(-w, kind='stable')[:, :2]
    weights = np.take_along_axis(w, indices, axis=1)
    require(weights[:, 0].min() > 0, 'unweighted hand')
    blend = np.rint(255*weights[:, 1]/weights.sum(axis=1))
    indices[blend == 0, 1] = 0
    return patch(c, skin_rgb(rgb), f, positions, normals, np.column_stack([indices, blend]))


def drawing_head(body):
    # Sculpting reference for the optional face layer, without hair or clothing.
    for i, part_name in enumerate(('brows', 'eyes', 'face')):
        def region(v):
            return (v[:, 1] > 1.50) & (abs(v[:, 0]) < .11)
        c, rgb, f = body.part(i, region if i == 2 else None)
        v = c['POSITION'] - body.bind['Head'][:3, 3]
        yield 'xian_' + part_name, patch(c, rgb, f, v)


def build(archive, out):
    require(sha256(archive.read_bytes()).hexdigest() == HASH, 'Unexpected release')
    code = """import {createRig} from './src/performer/rig.js';
const r=createRig('heng','full');
console.log(JSON.stringify({bind:r.bind,order:r.joints.map(j=>j.name)}));"""
    target = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', code], cwd=ROOT.parent))
    with ZipFile(archive) as z:
        require(b'CC0 1.0' in z.read(BASE+'License_Standard.txt'), 'missing license')
        body, hair = Asset(z, BODY), Asset(z, HAIR)
        parts = dict(head_parts(body, hair))
        parts.update(drawing_head(Asset(z, BODY.replace('Male', 'Female'))))
        for side in ('left', 'right'):
            parts[side] = hand_part(body, target, side)
    text = '// Quaternius · Universal Base Characters [Standard] · CC0-1.0\n'
    text += '// Generated by scripts/community/character.py. See community/README.md.\n'
    text += 'export const PART_DATA=' + json.dumps(parts, indent=2) + ';\n'
    out.write_text(text, encoding='utf-8')
    print('Visible character parts', len(parts), len(text), 'bytes')


if __name__ == '__main__':
    build(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT.parent/'src/performer/standard-parts.js')
