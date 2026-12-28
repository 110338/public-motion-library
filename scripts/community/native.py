"""Build native GLBs from three pinned public CC0 downloads. No network or extraction."""
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from struct import pack, unpack_from
from zipfile import ZipFile
import json
import sys

ROOT = Path(__file__).resolve().parents[2] / 'community'
SOURCES = json.loads((ROOT / 'sources.json').read_text(encoding='utf-8'))
DEFAULTS = {'rotation': [0, 0, 0, 1], 'translation': [0, 0, 0], 'scale': [1, 1, 1]}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_zip(folder, key):
    src = SOURCES[key]
    filename = folder / src['archive']
    if not filename.exists():
        filename = folder / (key + '.zip')
    require(sha256(filename.read_bytes()).hexdigest() == src['sha256'], f'{key}: unexpected release')
    with ZipFile(filename) as z:
        # Only fixed, previously reviewed release hashes reach the parser.
        license_text = z.read(src['licenseFile']).decode('utf-8-sig')
        require('CC0' in license_text and 'publicdomain/zero/1.0' in license_text, 'missing grant')
        members = sorted(x for x in z.namelist() if x.endswith('.glb'))
        models = {}
        for path in members:
            raw = z.read(path)
            name = Path(path).stem
            require(name not in models, f'duplicate member {path}')
            models[name] = Glb(raw, path)
    return models


class Glb:
    def __init__(self, raw, path):
        magic, ver, size, n, tag = unpack_from('<4sIII4s', raw)
        require((magic, ver, size, tag) == (b'glTF', 2, len(raw), b'JSON'), 'GLB header')
        self.doc = d = json.loads(raw[20:20+n])
        require(unpack_from('<I4s', raw, 20+n) == (len(raw)-28-n, b'BIN\0'), 'GLB buffer')
        self.bin = raw[28+n:]
        self.path = path
        self.indices = {node['name']: i for i, node in enumerate(d['nodes'])}
        self.parents = {d['nodes'][i]['name']: p['name'] for p in d['nodes'] for i in p.get('children', [])}
        require(not d.get('extensionsUsed') and len(self.indices) == len(d['nodes']), path)
        require(not any('uri' in item for item in d['buffers'] + d.get('images', [])), 'external URI')

    def view(self, index):
        v = self.doc['bufferViews'][index]
        start = v.get('byteOffset', 0)
        return self.bin[start:start + v['byteLength']]

    def node(self, name):
        return self.doc['nodes'][self.indices[name]]

    def output(self, anim, name, path):
        for channel in anim['channels']:
            target = channel['target']
            if target['node'] == self.indices[name] and target['path'] == path:
                acc = anim['samplers'][channel['sampler']]['output']
                return self.view(self.doc['accessors'][acc]['bufferView'])
        raise ValueError(f'{name} {path}')


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def pad(data, byte=b'\0'):
    return data + byte * (-len(data) % 4)


class Reel:
    """Share one author's mannequin per rig, retain original float keys and bind matrices."""
    def __init__(self, base, key):
        self.base = base
        self.key = key
        self.doc = d = deepcopy(base.doc)
        d.update(accessors=[], bufferViews=[], animations=[])
        src = SOURCES[key]
        d['asset'] = {'version': '2.0', 'generator': 'public-motion-library / native',
                      'copyright': src['author'] + ' · CC0-1.0'}
        d['extras'] = {'source': src, 'mannequinFile': base.path}
        self.bin = bytearray()
        self.views = {}
        self.accessors = {}
        for skin in d['skins']:
            skin['inverseBindMatrices'] = self.accessor(base, skin['inverseBindMatrices'])
        for mesh in d['meshes']:
            for primitive in mesh['primitives']:
                require('targets' not in primitive, 'unsupported morph')
                primitive['indices'] = self.accessor(base, primitive['indices'])
                for attr, acc in primitive['attributes'].items():
                    primitive['attributes'][attr] = self.accessor(base, acc)
        for image in d.get('images', []):
            image['bufferView'] = self.view(base, image['bufferView'])
        # The released Blender files place skinned meshes under empty identity
        # wrappers. Make them scene roots per glTF, leaving all bone paths intact.
        roots = d['scenes'][d['scene']]['nodes']
        for i, node in enumerate(d['nodes']):
            if 'skin' not in node:
                continue
            parent = next(p for p in d['nodes'] if i in p.get('children', []))
            require(not any(k in parent for k in (*DEFAULTS, 'matrix')), 'non-identity parent')
            parent['children'].remove(i)
            roots.append(i)

    def view(self, glb, index):
        desc = glb.doc['bufferViews'][index].copy()
        desc.pop('byteOffset', None)
        block = glb.view(index)
        key = (encode(desc), block)
        if key not in self.views:
            self.views[key] = len(self.views)
            self.doc['bufferViews'].append(dict(desc, byteOffset=len(self.bin)))
            self.bin += pad(block)
        return self.views[key]

    def accessor(self, glb, index):
        acc = glb.doc['accessors'][index].copy()
        require('sparse' not in acc, 'unexpected compression')
        acc['bufferView'] = self.view(glb, acc['bufferView'])
        key = encode(acc)
        if key not in self.accessors:
            self.accessors[key] = len(self.accessors)
            self.doc['accessors'].append(acc)
        return self.accessors[key]

    def add(self, glb, original, suffix=''):
        a = deepcopy(original)
        a['extras'] = {'sourceFile': glb.path, 'sourceClip': a['name']}
        a['name'] += suffix
        require(not any(item['name'] == a['name'] for item in self.doc['animations']), a['name'])
        written = set()
        for c in a['channels']:
            target = c['target']
            name = glb.doc['nodes'][target['node']]['name']
            target['node'] = self.base.indices[name]  # Node order changes across files.
            written.add((name, target['path']))
        for i in self.base.doc['skins'][0]['joints']:
            node = self.base.doc['nodes'][i]
            name = node['name']
            require(glb.parents.get(name) == self.base.parents.get(name), name + ' parent')
            for path, default in DEFAULTS.items():
                if (name, path) not in written:
                    x = node.get(path, default)
                    y = glb.node(name).get(path, default)
                    require(max(abs(u-v) for u, v in zip(x, y)) < 1e-5, name + ' ' + path)
        for s in a['samplers']:
            for k in ('input', 'output'):
                s[k] = self.accessor(glb, s[k])
        self.doc['animations'].append(a)

    def save(self, folder, name):
        self.doc['buffers'] = [{'byteLength': len(self.bin)}]
        body = pad(encode(self.doc), b' ')
        data = pack('<4sIII4s', b'glTF', 2, 28+len(body)+len(self.bin), len(body), b'JSON')
        data += body + pack('<I4s', len(self.bin), b'BIN\0') + self.bin
        (folder / (name + '.glb')).write_bytes(data)
        print(name, len(self.doc['animations']), 'tracks', len(data), 'bytes')


def build(folder, out):
    out.mkdir(parents=True, exist_ok=True)
    q = read_zip(folder, 'quaternius')
    base, rm = q['UAL1_Standard'], q['UAL1_Standard_RM']
    reel = Reel(base, 'quaternius')
    for a, b in zip(base.doc['animations'], rm.doc['animations']):
        require(a['name'] == b['name'], 'root motion pairing')
        reel.add(base, a)
        # Exactly ten curves add travel. Keep the rest in one copy.
        if base.output(a, 'root', 'translation') != rm.output(b, 'root', 'translation'):
            reel.add(rm, b, '_RM')
    reel.save(out, 'quaternius')
    k = read_zip(folder, 'kinemiq')
    reel = Reel(k['KinemIQ_Mannequin'], 'kinemiq')
    for name, source in k.items():
        if name != 'KinemIQ_Mannequin':
            reel.add(source, source.doc['animations'][0])
    reel.save(out, 'kinemiq')
    kay = read_zip(folder, 'kaykit')
    for size in ['Medium', 'Large']:
        prefix = 'Rig_' + size + '_'
        reel = Reel(kay[prefix+'General'], 'kaykit')
        saved_pose = False
        for name, source in kay.items():
            if name.startswith(prefix):
                for a in source.doc['animations']:
                    if a['name'] == 'T-Pose':
                        if saved_pose:
                            continue
                        saved_pose = True
                    reel.add(source, a)
        reel.save(out, 'kaykit-' + size.lower())


if __name__ == '__main__':
    build(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'native')
