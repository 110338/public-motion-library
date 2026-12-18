/**
 * 自包含的 BVH 解析器。无第三方依赖，浏览器与 Node 共用。
 * 支持 ROOT / JOINT / End Site / OFFSET / CHANNELS / MOTION。
 */

export class BvhParseError extends Error {
  constructor(message, line = null) {
    super(line ? `${message}（第 ${line} 行附近）` : message);
    this.name = 'BvhParseError';
    this.line = line;
  }
}

function tokenize(text) {
  const tokens = [];
  let line = 1;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n') { line += 1; i += 1; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r') { i += 1; continue; }
    if (ch === '#') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '{' || ch === '}') {
      tokens.push({ value: ch, line });
      i += 1;
      continue;
    }
    let j = i;
    while (j < text.length && !/[\s{}]/.test(text[j])) j += 1;
    tokens.push({ value: text.slice(i, j), line });
    i = j;
  }
  return tokens;
}

export function parseBvh(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new BvhParseError('文件为空');
  }
  if (text.length > 8 * 1024 * 1024) {
    throw new BvhParseError('BVH 文件超过 8 MB 上限');
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) {
    throw new BvhParseError('文件包含二进制控制字符，不是文本 BVH');
  }
  const tokens = tokenize(text);
  let cursor = 0;
  let totalChannels = 0;
  let jointCount = 0;

  function peek() { return tokens[cursor]; }
  function take(what) {
    const token = tokens[cursor];
    if (!token) throw new BvhParseError(`文件提前结束，需要 ${what}`);
    cursor += 1;
    return token;
  }
  function expectValue(value) {
    const token = take(`“${value}”`);
    if (token.value !== value) {
      throw new BvhParseError(`需要“${value}”，实际是“${token.value}”`, token.line);
    }
    return token;
  }
  function readNumbers(what, count) {
    const numbers = [];
    for (let k = 0; k < count; k += 1) {
      const token = take(`${what} 的 ${count} 个数值`);
      const number = Number(token.value);
      if (!Number.isFinite(number)) {
        throw new BvhParseError(`${what} 中出现非数值“${token.value}”`, token.line);
      }
      numbers.push(number);
    }
    return numbers;
  }

  function parseNode(kindToken, parentName) {
    if (kindToken.value !== 'ROOT' && kindToken.value !== 'JOINT') {
      throw new BvhParseError(`需要 ROOT 或 JOINT，实际是“${kindToken.value}”`, kindToken.line);
    }
    const nameToken = take('关节名称');
    const name = nameToken.value;
    if (name === '{' || name === '}') {
      throw new BvhParseError('关节缺少名称', nameToken.line);
    }
    expectValue('{');
    jointCount += 1;
    const joint = {
      name,
      parent: parentName,
      offset: null,
      channels: [],
      channelStart: 0,
      children: [],
      _children: [],
      line: kindToken.line,
    };
    let offsetRead = false;
    let channelsRead = false;
    while (cursor < tokens.length) {
      const token = peek();
      if (token.value === '}') {
        cursor += 1;
        break;
      }
      if (token.value === 'OFFSET') {
        cursor += 1;
        joint.offset = readNumbers('OFFSET', 3);
        offsetRead = true;
      } else if (token.value === 'CHANNELS') {
        cursor += 1;
        const count = Number(take('通道数量').value);
        if (!Number.isInteger(count) || count < 1 || count > 32) {
          throw new BvhParseError(`CHANNELS 数量无效（${count}）`, token.line);
        }
        const channels = [];
        for (let k = 0; k < count; k += 1) {
          const ch = take('通道名称').value;
          if (!/^[XYZ](position|rotation)$/.test(ch)) {
            throw new BvhParseError(`不支持的通道“${ch}”`, token.line);
          }
          channels.push(ch);
        }
        joint.channels = channels;
        joint.channelStart = totalChannels;
        totalChannels += count;
        channelsRead = true;
      } else if (token.value === 'JOINT' || token.value === 'ROOT') {
        const kind = take('子关节');
        const child = parseNode(kind, name);
        joint.children.push(child.name);
        joint._children.push(child);
      } else if (token.value === 'End') {
        cursor += 1;
        const endToken = take('“Site”');
        if (endToken.value !== 'Site') {
          throw new BvhParseError(`需要“End Site”，实际是“End ${endToken.value}”`, endToken.line);
        }
        expectValue('{');
        let sawOffset = false;
        while (cursor < tokens.length) {
          const inner = peek();
          if (inner.value === '}') { cursor += 1; break; }
          if (inner.value === 'OFFSET') {
            cursor += 1;
            readNumbers('End Site OFFSET', 3);
            sawOffset = true;
          } else {
            throw new BvhParseError(`End Site 中出现意外内容“${inner.value}”`, inner.line);
          }
        }
        if (!sawOffset) throw new BvhParseError('End Site 缺少 OFFSET', token.line);
      } else {
        throw new BvhParseError(`关节块中出现意外内容“${token.value}”`, token.line);
      }
    }
    if (!offsetRead || !Array.isArray(joint.offset)) {
      throw new BvhParseError(`关节 ${name} 缺少 OFFSET`, kindToken.line);
    }
    if (!channelsRead || joint.channels.length === 0) {
      throw new BvhParseError(`关节 ${name} 缺少 CHANNELS`, kindToken.line);
    }
    return joint;
  }

  const first = take('HIERARCHY');
  if (first.value !== 'HIERARCHY') {
    throw new BvhParseError('不是 BVH：第一行应为 HIERARCHY', first.line);
  }
  const rootKind = take('ROOT');
  if (rootKind.value !== 'ROOT') {
    throw new BvhParseError('BVH 需要 ROOT 关节', rootKind.line);
  }
  const root = parseNode(rootKind, null);
  const motionToken = take('MOTION');
  if (motionToken.value !== 'MOTION') {
    throw new BvhParseError('骨架之后需要 MOTION 段', motionToken.line);
  }
  const framesLabel = take('Frames:');
  if (!/^Frames:?$/i.test(framesLabel.value)) {
    throw new BvhParseError('MOTION 段需要 Frames:', framesLabel.line);
  }
  const frameCount = Number(take('帧数').value);
  if (!Number.isInteger(frameCount) || frameCount < 2 || frameCount > 100000) {
    throw new BvhParseError(`帧数无效（${frameCount}），原型支持 2–100000 帧`);
  }
  const timeLabelA = take('Frame Time:');
  let frameTimeToken;
  if (/^Frame$/i.test(timeLabelA.value)) {
    const timeLabelB = take('Time:');
    if (!/^Time:?$/i.test(timeLabelB.value)) throw new BvhParseError('需要 Frame Time:', timeLabelA.line);
    frameTimeToken = take('帧间隔');
  } else if (/^FrameTime:?$/i.test(timeLabelA.value)) {
    frameTimeToken = take('帧间隔');
  } else {
    throw new BvhParseError('需要 Frame Time:', timeLabelA.line);
  }
  const frameTime = Number(frameTimeToken.value);
  if (!Number.isFinite(frameTime) || frameTime <= 0 || frameTime > 10) {
    throw new BvhParseError(`Frame Time 无效（${frameTimeToken.value}）`, frameTimeToken.line);
  }
  if (totalChannels > 600) {
    throw new BvhParseError(`通道总数过多（${totalChannels}）`);
  }
  const expected = frameCount * totalChannels;
  const remaining = tokens.length - cursor;
  if (remaining < expected) {
    throw new BvhParseError(`运动数据不完整：需要 ${expected} 个数，只有 ${remaining} 个`);
  }
  if (remaining > expected) {
    const extra = tokens[cursor + expected];
    throw new BvhParseError(`运动数据比声明的 ${frameCount} 帧多出内容`, extra.line);
  }
  const frames = [];
  for (let frame = 0; frame < frameCount; frame += 1) {
    const row = new Array(totalChannels);
    for (let c = 0; c < totalChannels; c += 1) {
      const token = tokens[cursor];
      cursor += 1;
      const value = Number(token.value);
      if (!Number.isFinite(value)) {
        throw new BvhParseError(`第 ${frame + 1} 帧出现非数值“${token.value}”`, token.line);
      }
      row[c] = value;
    }
    frames.push(row);
  }

  const joints = [];
  (function flatten(node) {
    joints.push({
      name: node.name,
      parent: node.parent,
      offset: node.offset,
      channels: node.channels,
      channelStart: node.channelStart,
    });
    for (const child of node._children) flatten(child);
  })(root);
  return {
    root: root.name,
    joints,
    jointCount,
    frameCount,
    frameTime,
    fps: 1 / frameTime,
    channelCount: totalChannels,
    frames,
  };
}
